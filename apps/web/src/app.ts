// W3-1：本地只读工作台服务端
// 边界：
// - 只监听 127.0.0.1；Host 必须命中白名单（防 DNS rebinding）
// - 读接口只接受 variant + 固定产物名，绝不接受客户端路径
// - 写入接口（W3-3 起）要求 Origin 同源 + 自定义头；当前阶段只读，写请求一律 405
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { SECTION_TITLES } from "../../../packages/studio-runtime/src/pipeline/render.ts";
import { viewerHtml } from "./viewer.ts";
import { settingsHtml } from "./settings.ts";
import { galleryHtml } from "./gallery.ts";
import { addMutation, createSession } from "../../../packages/studio-runtime/src/edit/session.ts";
import { applySession } from "../../../packages/studio-runtime/src/edit/apply-batch.ts";
import { checkMutation, computeBaseRevision, mutationSchema, mutationToProposalInput } from "../../../packages/studio-runtime/src/edit/mutation.ts";
import { documentSchema } from "../../../packages/kb-domain/src/contracts/document.ts";
import { applyDocumentProposal } from "../../../packages/studio-runtime/src/transaction/apply.ts";
import { listRevisions, revisionDiff, revisionOverridesBackup } from "./revisions.ts";
import { allRefIds, resolveNames } from "./ref-names.ts";
import { AssistantUnavailable, proposeEdit, EditProposalError } from "./assistant.ts";
import { loadOnboarding, loadProvidersRaw, mergeProviders, onboardingState, providersPath, providersView, requireProvidersConfig, saveOnboarding, saveProvidersRaw } from "./providers-store.ts";
import { ASK_TOOL_SPEC, READ_ONLY_TOOLS } from "../../../packages/studio-runtime/src/assistant/tools.ts";
import { createIntakeTools } from "./intake/tools.ts";
import { listSourceFiles } from "./intake/shared/source.ts";
import { handleProposals } from "./proposals-api.ts";
import { idPrefixOf, readExtraction, runExtraction } from "./extraction-runner.ts";
import { ASK_USER_QUESTION_TOOL_NAME, buildQuestionnaireResponse, outcomeResult } from "../../../packages/studio-runtime/src/assistant/ask-user/core.ts";
import {
  appendAnswerRecord,
  bumpLease,
  listPendingQuestions,
  nextAnswerRecordId,
  readMessageSnapshot,
  readPendingQuestion,
  saveMessageSnapshot,
  savePendingQuestion,
  snapshotRejectReason,
  tryUpdatePendingQuestion,
} from "./pending-store.ts";
import {
  answerContentHash,
  classifyAnswerSubmission,
  pendingQuestionSchema,
  type AskUserQuestionResult,
  type PendingQuestion,
} from "../../../packages/kb-domain/src/contracts/pending-question.ts";
import { createHash } from "node:crypto";
import {
  INTAKE_MAX_BYTES,
  duplicateSourceReason,
  rejectUploadReason,
  sanitizeSourceFileName,
} from "../../../packages/kb-domain/src/contracts/intake.ts";
// 工作区管理：main 一侧只有基础 CRUD，本分支补了导出/导入（zip 与文件夹）
import {
  createWorkspace,
  createWorkspaceFromDoc,
  deleteWorkspace,
  exportWorkspace,
  exportWorkspaceToFile,
  importFolderToLibrary,
  importWorkspace,
  importZipToLibrary,
  listWorkspaces,
  readConfigKbDir,
  resolveWorkspaceKey,
  renameWorkspace,
  resolveUserDataDir,
  resolveWorkspacesSettings,
  saveWorkspacesSettings,
  switchWorkspace,
  type WorkspacesEnv,
} from "./workspaces-store.ts";
import { workspacesHtml } from "./workspaces.ts";
import { baselineAssetsReady, baselineOptions, recommendBaseline } from "./intake/step-1-upload/2-recommend-baseline/index.ts";
import { listInbox, removeInboxDoc, saveInboxDoc } from "./intake/step-1-upload/1-upload-doc/index.ts";
import { confirmBaseline } from "./intake/step-1-upload/4-confirm-baseline/index.ts";
import { BASELINE_CLIENT_JS } from "./intake/step-1-upload/2-recommend-baseline/client.ts";
import { importXspecAssets } from "../../cli/src/xspec-assets.ts";
import { DEFAULT_CLARIFY_ROOT } from "./xspec-intake/clarify.ts";
import { intakeHtml } from "./intake/index.ts";
import { canVisit, computeSteps, defaultStep, isIntakeStep, writeProgressFile } from "./intake/registry.ts";
import { buildProposalPlan } from "./intake/step-5-proposals/1-plan/index.ts";
import { generateProposals } from "./intake/step-5-proposals/2-generate/index.ts";
import { readAnswers, writeAnswer } from "./intake/step-3-confirm/1-answer/index.ts";
import { readProposalBody, updateProposalBody } from "./proposals-api.ts";
import { syncCoverageFromAnswers } from "./intake/step-3-confirm/1-answer/coverage.ts";
import { createVariantSkeleton } from "./variant-create.ts";
import { snapshotsHtml } from "./snapshots.ts";
import { createSnapshot, diffAgainstCurrent, listSnapshots, readSnapshot, restoreSnapshot } from "../../cli/src/snapshot-store.ts";
import { SNAPSHOT_SCOPE } from "../../../packages/studio-runtime/src/snapshot/manifest.ts";

/** 导出目录：优先环境变量，否则 ~/Downloads/RuleStudio（用户一眼能找到；桌面端同样适用） */
function exportDir(): string {
  return process.env.RULE_STUDIO_EXPORT_DIR ?? join(homedir(), "Downloads", "RuleStudio");
}

/** 工作区管理相关目录：桌面端 spawn 时经环境变量传入；浏览器直启时按默认约定推导 */
function workspacesEnv(kbRoot: string): WorkspacesEnv {
  // 浏览器直启时没有 Electron 传环境变量 → 靠 config.json 或默认推导
  const settings = resolveWorkspacesSettings(kbRoot);
  return {
    workspacesDir: settings.workspacesDir,
    userDataDir: resolveUserDataDir(),
    ...(settings.templateDir ? { templateDir: settings.templateDir } : {}),
    currentKb: kbRoot,
  };
}

/** POST /api/snapshots/{create,restore,diff}：版本快照（恢复前自动存 before-restore） */
function snapshotAction(res: ServerResponse, kbRoot: string, pathname: string, body: Record<string, unknown>): void {
  const id = typeof body.id === "string" ? body.id : "";
  try {
    if (pathname === "/api/snapshots/create") {
      const label = typeof body.label === "string" ? body.label.trim() : "";
      if (!label) return json(res, 400, { error: "bad_label", message: "请填写快照标签" });
      return json(res, 200, { ok: true, snapshot: createSnapshot(kbRoot, { label, kind: "manual" }) });
    }
    if (pathname === "/api/snapshots/diff") {
      if (!id) return json(res, 400, { error: "bad_id" });
      const result = diffAgainstCurrent(kbRoot, id);
      if (!result) return json(res, 404, { error: "snapshot_not_found" });
      return json(res, 200, { ok: true, ...result });
    }
    if (pathname === "/api/snapshots/restore") {
      if (!id) return json(res, 400, { error: "bad_id" });
      if (!readSnapshot(kbRoot, id)) return json(res, 404, { error: "snapshot_not_found" });
      return json(res, 200, restoreSnapshot(kbRoot, id));
    }
    return json(res, 404, { error: "not_found" });
  } catch (e) {
    return json(res, 400, { error: "snapshot_error", message: (e as Error).message });
  }
}

/** POST /api/workspaces/{create,switch,import,delete}：返回 { ok, ... } 或人话错误 */
function workspaceAction(res: ServerResponse, kbRoot: string, pathname: string, body: Record<string, unknown>): void {
  const env = workspacesEnv(kbRoot);
  // 界面只传 key（目录哈希），不暴露绝对路径；CLI/桌面端仍可传 dir
  const bodyKey = typeof body.key === "string" ? body.key : "";
  const dir = bodyKey
    ? (() => {
        try {
          return resolveWorkspaceKey(env, bodyKey);
        } catch {
          return "";
        }
      })()
    : typeof body.dir === "string" ? body.dir : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  try {
    if (pathname === "/api/workspaces/create") {
      if (!name) return json(res, 400, { error: "bad_name", message: "请填写工作区名称" });
      // includeSources：是否继承模板的原始资料（默认否，让「导入资料」那步有实际意义）
      const includeSources = body.includeSources === true;
      return json(res, 200, { ok: true, needsRestart: false, workspace: createWorkspace(env, name, { includeSources }) });
    }
    if (pathname === "/api/workspaces/switch") {
      if (!dir) return json(res, 400, { error: "bad_dir" });
      return json(res, 200, { ...switchWorkspace(env, dir), message: "已切换工作区" });
    }
    if (pathname === "/api/workspaces/import") {
      if (!dir) return json(res, 400, { error: "bad_dir" });
      return json(res, 200, { ok: true, workspace: importWorkspace(env, dir) });
    }
    if (pathname === "/api/workspaces/export") {
      const target = typeof body.dir === "string" && body.dir ? body.dir : kbRoot;
      const result = exportWorkspaceToFile(target, exportDir());
      console.log(`[workspaces] 导出 ${target} → ${result.path}（${result.fileCount} 文件，${(result.bytes / 1024).toFixed(1)} KB）`);
      return json(res, 200, { ok: true, ...result });
    }
    if (pathname === "/api/workspaces/reveal") {
      // 在资源管理器里定位导出文件（Windows：explorer /select,<path>）
      const target = typeof body.path === "string" ? body.path : "";
      if (!target || !existsSync(target)) return json(res, 404, { error: "file_not_found" });
      if (process.platform === "win32") spawn("explorer.exe", [`/select,${target}`], { detached: true, stdio: "ignore" }).unref();
      else spawn(process.platform === "darwin" ? "open" : "xdg-open", [process.platform === "darwin" ? "-R" : dirname(target)], { detached: true, stdio: "ignore" }).unref();
      return json(res, 200, { ok: true });
    }
    if (pathname === "/api/workspaces/import-copy") {
      // 文件夹导入：复制进库（自包含，别人发来的目录也能收）
      if (!dir) return json(res, 400, { error: "bad_dir" });
      const nameOverride = typeof body.name === "string" ? body.name : undefined;
      return json(res, 200, { ok: true, workspace: importFolderToLibrary(env, dir, nameOverride) });
    }
    if (pathname === "/api/workspaces/delete") {
      if (!dir) return json(res, 400, { error: "bad_dir" });
      return json(res, 200, deleteWorkspace(env, dir));
    }
    return json(res, 404, { error: "not_found" });
  } catch (e) {
    return json(res, 400, { error: "workspace_error", message: (e as Error).message });
  }
}
import { keywordOf, runAssistant, SkillResumeError, type ChatMessage } from "../../../packages/studio-runtime/src/assistant/runtime.ts";
import { fallbackProviderConfig, loadProvidersConfig } from "../../../packages/studio-runtime/src/generate/llm-generator.ts";
import { defaultModelKey, listProviderModels, providersFileInputSchema } from "../../../packages/studio-runtime/src/generate/providers.ts";
import { ChatModelUnavailable, createChatClient, resolveChatModel } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";
import { createSkillProvider } from "./skills/provider.ts";
import { workspaceEntry } from "./workspace-entry.ts";
import { makeExtractionStatusSink, recordConfirm, recordNames, recordRecommend, recordUpload } from "./intake/status/writers.ts";
import { taskForVariant, touch } from "./intake/status/navigation.ts";
const STEP_NO: Record<string, 1 | 2 | 3 | 4 | 5> = { upload: 1, analyze: 2, confirm: 3, requirements: 4, proposals: 5 };
import { readStatus } from "./intake/status/store.ts";
import { projectTask, readContext } from "./intake/status/projection.ts";
import { createWorkspaceTools, WORKSPACE_WRITE_ROOT } from "./workspace-tools.ts";
import { WORKSPACE_META } from "../../../packages/compiler/src/paths.ts";
import { createRunRecorder, isRunId, listRuns, newRunId, readRun, readRunEventsAfter } from "./skill-events.ts";
import { createPolicy } from "../../../packages/workspace-core/src/index.ts";
import { openWorkspace } from "../../../packages/workspace-core/src/node.ts";
import { runsHtml } from "./runs.ts";
import { getConfig } from "../../../packages/studio-runtime/src/query/configs.ts";
import { searchRules } from "../../../packages/studio-runtime/src/query/rules.ts";

const variantPattern = /^[a-z][a-z0-9-]*$/;
/** 请求体里的 model key：provider/model-id（modelId 里允许出现点号与斜杠，如 a/b/c） */
const modelKeyPattern = /^[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9._/-]{1,100}$/;

/** 只读产物白名单：客户端只能按名字要这几份，不能拼路径 */
const readableArtifacts = [
  "document.json",
  "quality-report.json",
  "diff-warnings.json",
  "changes.json",
  "需求全文.md",
  "差异视图.md",
  "对照视图.md",
] as const;
type ReadableArtifact = (typeof readableArtifacts)[number];

export type ApiRoute =
  | { kind: "index" }
  | { kind: "document"; variant: string }
  | { kind: "outline"; variant: string }
  | { kind: "checks"; variant: string }
  | { kind: "diffs"; variant: string }
  | { kind: "artifact"; variant: string; name: ReadableArtifact }
  | { kind: "segment"; variant: string; segmentId: string }
  | { kind: "refs"; variant: string }
  | { kind: "revisions"; variant: string }
  | { kind: "revision-diff"; variant: string; revisionId: string }
  | { kind: "gallery" }
  | { kind: "settings" }
  | { kind: "assistant-models" }
  | { kind: "assistant-pending" }
  | { kind: "proposals-list" }
  | { kind: "extraction-read"; variant: string }
  | { kind: "chat-widget"; name: "chat-lib.js" | "chat-lib.css" }
  | { kind: "settings-widget"; name: "settings-lib.js" | "settings-lib.css" }
  | { kind: "fonts-css" }
  | { kind: "font-file"; name: string }
  | { kind: "providers" }
  | { kind: "onboarding" }
  | { kind: "workspaces" }
  | { kind: "workspaces-settings" }
  | { kind: "workspaces-page" }
  | { kind: "workspaces-export" }
  | { kind: "snapshots" }
  | { kind: "snapshots-page" }
  | { kind: "runs-page" }
  | { kind: "assistant-runs" }
  | { kind: "assistant-run"; id: string }
  | { kind: "assistant-run-events"; id: string }
  | { kind: "assistant-artifact" }
  | { kind: "intake-page"; step: string }
  | { kind: "intake-baseline-redirect" }
  | { kind: "intake-baseline-js" }
  | { kind: "intake-baseline-options" }
  | { kind: "intake-inbox" }
  | { kind: "intake-inbox-delete" }
  | { kind: "intake-baseline-recommend" }
  | { kind: "intake-baseline-names" }
  | { kind: "intake-status" }
  | { kind: "intake-baseline-confirm" }
  | { kind: "intake-knowledge-import" }
  | { kind: "variant-sources"; variant: string }
  | { kind: "intake-plan"; variant: string }
  | { kind: "proposal-body"; id: string }
  | { kind: "not-found" };

/** 需要工作区才能用的路由（其余是工作区管理、设置、静态资源） */
function routeNeedsWorkspace(route: ApiRoute): boolean {
  switch (route.kind) {
    case "workspaces-page":
    case "workspaces":
    case "workspaces-settings":
    case "workspaces-export":
    case "settings":
    case "providers":
    case "onboarding":
    case "assistant-models":
    case "gallery":
    case "chat-widget":
    case "settings-widget":
    case "fonts-css":
    case "font-file":
    case "not-found":
      return false;
    default:
      return true;
  }
}

/** 浏览器导航（要 HTML）还是接口调用（要 JSON） */
function wantsHtml(req: IncomingMessage): boolean {
  const accept = String(req.headers.accept ?? "");
  return accept.includes("text/html");
}
/** 纯函数路由解析：便于单测，不碰文件系统 */
const fontFilePattern = /^[A-Za-z0-9_-]+\.woff2$/;
// 静态资源根：默认与本文件同级（源码运行 / esbuild 单文件 bundle 都成立）。
// 单文件可执行（Bun compile 等）没有同级目录，用 RULE_STUDIO_STATIC_DIR 指向运行时解出的位置。
const staticRoot = process.env.RULE_STUDIO_STATIC_DIR ?? dirname(fileURLToPath(import.meta.url));
const fontsDir = join(staticRoot, "fonts");
const chatWidgetDir = join(staticRoot, "chat-widget");
const settingsWidgetDir = join(staticRoot, "settings-widget");

export function resolveRoute(pathname: string): ApiRoute {
  // 首页 = 工作区（先选/看工作区，再进文档工作台）
  if (pathname === "/" || pathname === "/index.html") return { kind: "workspaces-page" };
  if (pathname === "/workbench" || pathname === "/workbench.html") return { kind: "index" };
  if (pathname === "/gallery" || pathname === "/gallery.html") return { kind: "gallery" };
  if (pathname === "/settings" || pathname === "/settings.html") return { kind: "settings" };
  if (pathname === "/api/assistant/models") return { kind: "assistant-models" };
  if (pathname === "/api/providers") return { kind: "providers" };
  if (pathname === "/api/onboarding") return { kind: "onboarding" };
  if (pathname === "/api/assistant/pending") return { kind: "assistant-pending" };
  if (pathname === "/api/assistant/runs") return { kind: "assistant-runs" };
  if (pathname === "/api/assistant/artifact") return { kind: "assistant-artifact" };
  if (/^\/api\/assistant\/runs\/[A-Za-z0-9_-]+$/.test(pathname)) return { kind: "assistant-run", id: pathname.split("/")[4]! };
  if (/^\/api\/assistant\/runs\/[A-Za-z0-9_-]+\/events$/.test(pathname))
    return { kind: "assistant-run-events", id: pathname.split("/")[4]! };
  if (pathname === "/runs" || pathname === "/runs.html") return { kind: "runs-page" };
  if (pathname === "/api/proposals") return { kind: "proposals-list" };
  if (/^\/api\/variant\/[a-z][a-z0-9-]*\/extraction$/.test(pathname)) return { kind: "extraction-read", variant: pathname.split("/")[3]! };
  if (pathname === "/api/workspaces") return { kind: "workspaces" };
  if (pathname === "/api/workspaces/settings") return { kind: "workspaces-settings" };
  if (pathname === "/api/workspaces/export") return { kind: "workspaces-export" };
  if (pathname === "/api/snapshots") return { kind: "snapshots" };
  if (pathname === "/snapshots" || pathname === "/snapshots.html") return { kind: "snapshots-page" };
  if (pathname === "/intake" || pathname === "/intake.html") return { kind: "intake-page", step: "" };
  if (pathname === "/intake/baseline") return { kind: "intake-baseline-redirect" };
  if (pathname === "/intake-baseline.js") return { kind: "intake-baseline-js" };
  if (pathname === "/api/intake/baseline/options") return { kind: "intake-baseline-options" };
  if (pathname === "/api/intake/inbox") return { kind: "intake-inbox" };
  if (pathname === "/api/intake/inbox/delete") return { kind: "intake-inbox-delete" };
  if (pathname === "/api/intake/baseline/recommend") return { kind: "intake-baseline-recommend" };
  if (pathname === "/api/intake/baseline/names") return { kind: "intake-baseline-names" };
  if (pathname === "/api/intake/status") return { kind: "intake-status" };
  if (pathname === "/api/intake/baseline/confirm") return { kind: "intake-baseline-confirm" };
  if (pathname === "/api/intake/knowledge-import") return { kind: "intake-knowledge-import" };
  if (/^\/intake\/[a-z]+$/.test(pathname)) return { kind: "intake-page", step: pathname.split("/")[2]! };
  if (/^\/api\/variant\/[a-z][a-z0-9-]*\/sources$/.test(pathname)) return { kind: "variant-sources", variant: pathname.split("/")[3]! };
  if (/^\/api\/variant\/[a-z][a-z0-9-]*\/intake\/plan$/.test(pathname)) return { kind: "intake-plan", variant: pathname.split("/")[3]! };
  if (/^\/api\/proposals\/[A-Z]{2}-\d{3}\/body$/.test(pathname)) return { kind: "proposal-body", id: pathname.split("/")[3]! };
  if (pathname === "/workspaces" || pathname === "/workspaces.html") return { kind: "workspaces-page" };
  if (pathname === "/chat-widget/chat-lib.js") return { kind: "chat-widget", name: "chat-lib.js" };
  if (pathname === "/chat-widget/chat-lib.css") return { kind: "chat-widget", name: "chat-lib.css" };
  if (pathname === "/settings-widget/settings-lib.js") return { kind: "settings-widget", name: "settings-lib.js" };
  if (pathname === "/settings-widget/settings-lib.css") return { kind: "settings-widget", name: "settings-lib.css" };
  if (pathname === "/fonts.css") return { kind: "fonts-css" };
  if (pathname.startsWith("/fonts/")) {
    const name = pathname.slice("/fonts/".length);
    // 只接受 Google 的哈希文件名：无斜杠、无点号穿越
    return fontFilePattern.test(name) ? { kind: "font-file", name } : { kind: "not-found" };
  }
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "api") return { kind: "not-found" };

  if ((parts[1] === "doc" || parts[1] === "checks" || parts[1] === "diffs") && parts.length === 3) {
    const variant = parts[2];
    if (!variantPattern.test(variant)) return { kind: "not-found" };
    if (parts[1] === "doc") return { kind: "document", variant };
    if (parts[1] === "checks") return { kind: "checks", variant };
    return { kind: "diffs", variant };
  }

  if (parts[1] === "outline" && parts.length === 3 && variantPattern.test(parts[2])) {
    return { kind: "outline", variant: parts[2] };
  }

  if (parts[1] === "artifact" && parts.length === 4) {
    const variant = parts[2];
    const name = parts[3];
    if (!variantPattern.test(variant)) return { kind: "not-found" };
    // 名称必须精确命中白名单（不做后缀匹配，防 ../ 与同前缀绕过）
    if (!(readableArtifacts as readonly string[]).includes(name)) return { kind: "not-found" };
    return { kind: "artifact", variant, name: name as ReadableArtifact };
  }

  if (parts[1] === "refs" && parts.length === 3 && variantPattern.test(parts[2])) {
    return { kind: "refs", variant: parts[2] };
  }
  if (parts[1] === "revisions" && parts.length === 3 && variantPattern.test(parts[2])) {
    return { kind: "revisions", variant: parts[2] };
  }
  if (parts[1] === "revisions" && parts.length === 4 && variantPattern.test(parts[2])) {
    return { kind: "revision-diff", variant: parts[2], revisionId: parts[3] };
  }


  if (parts[1] === "segment" && parts.length === 4) {
    const variant = parts[2];
    if (!variantPattern.test(variant)) return { kind: "not-found" };
    return { kind: "segment", variant, segmentId: parts[3] };
  }

  return { kind: "not-found" };
}

export interface WorkbenchOptions {
  kbRoot?: string;
  /**
   * 每请求解析当前工作区根（热切换）：返回有效工作区目录时覆盖 kbRoot。
   * 缺省不解析（kbRoot 固定）——测试与嵌入式调用不受用户全局 config 影响；
   * 入口（apps/web/src/index.ts）显式传 readConfigKbDir 才启用热切换。
   */
  kbResolver?: () => string | undefined;
  /**
   * 工作区状态（热切换 + 删光工作区守卫）：只有入口传 readWorkspaceState 才启用；
   * 缺省不读用户全局 config —— 测试与嵌入式调用仍以 kbRoot 为准。
   */
  workspaceStateResolver?: () => { configured: boolean; dir?: string };
  /** 允许的 Host（含端口）；缺省按实际端口生成 */
  allowedHosts?: string[];
}

import type { BlockView, RawSegment, SegmentOut } from "./content-cards/types.ts";
import { projectBlocks } from "./content-cards/projection.ts";

export type { SegmentOut } from "./content-cards/types.ts";

/** 对外投影：直接复用投影契约，不再维护第二份字段重复的类型 */
export type BlockOut = BlockView;

/** 读取文档并投影成前端需要的结构（只读投影，不改事实源） */
export function projectDocument(kbRoot: string, variant: string): { ruleset_id: string; document_version: number; base_binding?: unknown; blocks: BlockView[] } | undefined {
  const file = join(kbRoot, "documents", variant, "document.json");
  if (!existsSync(file)) return undefined;
  const doc = JSON.parse(readFileSync(file, "utf8")) as {
    ruleset_id: string;
    document_version: number;
    base_binding?: unknown;
    blocks: Array<{ block_id: string; section_id: string; type?: string; content: RawSegment[] }>;
  };
  return {
    ruleset_id: doc.ruleset_id,
    document_version: doc.document_version,
    ...(doc.base_binding ? { base_binding: doc.base_binding } : {}),
    blocks: projectBlocks(
      doc.blocks.map((b) => ({
        block_id: b.block_id,
        section_id: b.section_id,
        title: SECTION_TITLES[b.section_id] ?? b.section_id,
        type: b.type,
        segments: b.content.map(
          (seg): SegmentOut => ({
            ...seg,
            refs_display: {
              rules: resolveNames(kbRoot, variant, seg.references?.rule_refs ?? [], "rule"),
              configs: resolveNames(kbRoot, variant, seg.references?.config_refs ?? [], "config"),
            },
          }),
        ),
      })),
    ),
  };
}

/** 本地开发工具：一律不缓存，避免改了 HTML/API 却看到旧页面 */
const NO_STORE = { "cache-control": "no-store, must-revalidate" } as const;

const json = (res: ServerResponse, status: number, payload: unknown) => {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
};

const text = (res: ServerResponse, status: number, body: string, contentType = "text/plain; charset=utf-8") => {
  res.writeHead(status, {
    "content-type": contentType,
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
};

/** 主机白名单：拒绝 localhost.evil.com 这类后缀伪装 */
export function hostAllowed(hostHeader: string | undefined, allowed: ReadonlyArray<string>): boolean {
  if (!hostHeader) return false;
  return allowed.includes(hostHeader.toLowerCase());
}

/** widget 产物响应：URL 带 mtime 版本号可长缓存；按 Accept-Encoding 压一遍（600KB+ 走 chunked 时浏览器侧容易卡住） */
function sendWidgetFile(req: IncomingMessage, res: ServerResponse, file: string, name: string): void {
  const type = name.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8";
  const body = readFileSync(file);
  const useGzip = String(req.headers["accept-encoding"] ?? "").includes("gzip");
  const payload = useGzip ? gzipSync(body) : body;
  res.writeHead(200, {
    "content-type": type,
    "content-length": payload.byteLength,
    "cache-control": "public, max-age=31536000, immutable",
    ...(useGzip ? { "content-encoding": "gzip", vary: "accept-encoding" } : {}),
  });
  res.end(payload);
}

export function createWorkbenchServer(options: WorkbenchOptions = {}): Server {
  const defaultKbRoot = options.kbRoot ?? ".";
  const resolveKb = options.kbResolver ?? (() => undefined);
  const server = createServer((req, res) => {
    // 每请求解析：工作区热切换后无需重启服务
    const resolvedKb = resolveKb();
    const kbRoot = resolvedKb ?? defaultKbRoot;
    // 是否真有工作区可用：入口（index.ts）传了状态解析才启用守卫；
    // 测试与嵌入式调用不传 → 始终以 kbRoot 为准，不因用户全局 config 被挡
    const workspaceState = options.workspaceStateResolver?.();
    const hasWorkspace =
      !options.workspaceStateResolver
        ? true
        : workspaceState?.configured
          ? Boolean(resolvedKb)
          : resolvedKb
            ? existsSync(resolvedKb)
            : existsSync(join(defaultKbRoot, WORKSPACE_META));
    const port = (server.address() as { port: number } | null)?.port ?? 0;
    const allowed = (options.allowedHosts ?? [`127.0.0.1:${port}`, `localhost:${port}`]).map((h) => h.toLowerCase());

    if (!hostAllowed(req.headers.host, allowed)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Host 不被允许");
      return;
    }
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

    // 写入接口：必须带自定义头 + 同源 Origin（评审 P1-5）
    if (req.method === "POST") {
      handleWrite(req, res, { kbRoot, url }).catch((e: Error) =>
        json(res, 500, { error: "internal_error", message: e.message }),
      );
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "content-type": "text/plain; charset=utf-8", allow: "GET, HEAD, POST" });
      res.end("工作台只支持 GET / POST");
      return;
    }

    const route = resolveRoute(url.pathname);
    if (!hasWorkspace && routeNeedsWorkspace(route)) {
      // 页面类：跳回工作区页并带上提示；接口类：明确 409，别让前端以为拿到了空数据
      if (req.method === "GET" && wantsHtml(req)) {
        res.writeHead(303, { location: "/workspaces?need=workspace" });
        res.end();
        return;
      }
      return json(res, 409, {
        error: "no_workspace",
        message: "当前没有工作区：先在 /workspaces 新建或导入一个，工作台才可用",
      });
    }


    if (route.kind === "index") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      const widgetFile = join(chatWidgetDir, "chat-lib.js");
      const chatWidget = existsSync(widgetFile);
      // 产物 mtime 当版本号：重新构建后浏览器不会复用旧 bundle
      const chatWidgetVersion = chatWidget ? Math.round(statSync(widgetFile).mtimeMs) : 0;
      const settingsFile = join(settingsWidgetDir, "settings-lib.js");
      const settingsWidget = existsSync(settingsFile);
      const settingsWidgetVersion = settingsWidget ? Math.round(statSync(settingsFile).mtimeMs) : 0;
      text(res, 200, viewerHtml({ localFonts, chatWidget, chatWidgetVersion, settingsWidget, settingsWidgetVersion }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "settings") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      const settingsFile = join(settingsWidgetDir, "settings-lib.js");
      const settingsWidget = existsSync(settingsFile);
      const settingsWidgetVersion = settingsWidget ? Math.round(statSync(settingsFile).mtimeMs) : 0;
      text(res, 200, settingsHtml({ localFonts, settingsWidget, settingsWidgetVersion }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "runs-page") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      text(res, 200, runsHtml({ localFonts }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "assistant-runs") {
      return json(res, 200, { runs: listRuns(kbRoot) });
    }
    if (route.kind === "assistant-run") {
      if (!isRunId(route.id)) return json(res, 400, { ok: false, error: "bad_run_id" });
      const run = readRun(kbRoot, route.id);
      if (!run) return json(res, 404, { ok: false, error: "run_not_found" });
      return json(res, 200, { ok: true, meta: { ...run.meta, events: run.events.length }, events: run.events });
    }
    if (route.kind === "assistant-run-events") {
      if (!isRunId(route.id)) return json(res, 400, { ok: false, error: "bad_run_id" });
      const after = Number(url.searchParams.get("after") ?? "0");
      const events = readRunEventsAfter(kbRoot, route.id, Number.isFinite(after) ? after : 0);
      return json(res, 200, { ok: true, run_id: route.id, events, last_sequence: events.at(-1)?.sequence ?? after });
    }
    if (route.kind === "assistant-artifact") {
      const path = url.searchParams.get("path") ?? "";
      try {
        // 只读产出目录里的文本产物（不能借这个口子读正式规则或工作区外文件）
        const workspace = openWorkspace({
          root: kbRoot,
          policy: createPolicy({ read: [`${WORKSPACE_WRITE_ROOT}/**`], write: [] }),
          maxReadBytes: 64 * 1024,
        });
        const data = workspace.readFile(path, { maxBytes: 64 * 1024 });
        const truncated = data.length >= 64 * 1024;
        return json(res, 200, { ok: true, path, text: data, truncated });
      } catch (error) {
        return json(res, 400, { ok: false, error: "artifact_unavailable", message: (error as Error).message });
      }
    }
    if (route.kind === "snapshots-page") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      text(res, 200, snapshotsHtml({ localFonts }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "intake-baseline-redirect") {
      // 判定基线是第 1 步的一部分，不再单独一个页面
      res.writeHead(303, { location: "/intake/upload" });
      res.end();
      return;
    }
    if (route.kind === "intake-baseline-js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      res.end(BASELINE_CLIENT_JS);
      return;
    }
    if (route.kind === "intake-baseline-options") {
      const candidates = baselineOptions(kbRoot);
      return json(res, 200, {
        ...candidates,
        assets: baselineAssetsReady(kbRoot),
      });
    }
    // 任务状态（页面加载时读 1.2/1.3 已存结果，刷新不丢）
    if (route.kind === "intake-status") {
      const taskId = url.searchParams.get("task") ?? "draft";
      const file = readStatus(kbRoot);
      const task = file.tasks[taskId];
      if (!task) return json(res, 200, { ok: true, task: null, revision: file.revision });
      const projected = projectTask(task, readContext(kbRoot, task));
      return json(res, 200, { ok: true, revision: file.revision, task: { taskId, subs: projected.subs, lastVisited: projected.lastVisited, resume: projected.resume, summary: projected.summary, activeRun: projected.task.activeRun } });
    }    if (route.kind === "intake-inbox") {
      return json(res, 200, { files: listInbox(kbRoot) });
    }
    if (route.kind === "intake-page") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      // 变体：工作区里全部非基座变体；?v= 指定时校验后用指定值
      const currentWs = listWorkspaces(workspacesEnv(kbRoot)).find((w) => w.current);
      const allVariants = currentWs?.variants ?? [];
      const targets = allVariants.filter((v) => v !== "hangzhou");
      const requested = url.searchParams.get("v") ?? "";
      const variant =
        requested && targets.includes(requested)
          ? requested
          : targets[0] ?? allVariants[0] ?? "xiaoshan";
      const states = computeSteps(kbRoot, variant);

      // 未指定步骤：落到最靠后的未完成步骤
      const wanted = route.step && isIntakeStep(route.step) ? route.step : defaultStep(states);
      // 手输 URL 绕过权限：重定向回允许的步骤并提示
      const verdict = canVisit(states, wanted);
      if (!verdict.ok) {
        res.writeHead(303, { location: `/intake/${verdict.fallback}?blocked=${encodeURIComponent(wanted)}` });
        res.end();
        return;
      }
      writeProgressFile(kbRoot, variant, wanted);
      // v2：记用户访问位置（lastVisited），不动 subs；失败不影响页面
      void touch(kbRoot, taskForVariant(kbRoot, variant), STEP_NO[wanted]).catch(() => {});
      text(
        res,
        200,
        intakeHtml({
          localFonts,
          step: wanted,
          states,
          variant,
          variants: targets.length > 0 ? targets : [variant],
          ...(currentWs?.name ? { workspaceName: currentWs.name } : {}),
        }),
        "text/html; charset=utf-8",
      );
      return;
    }
    if (route.kind === "variant-sources") {
      return json(res, 200, { variant: route.variant, files: listSourceFiles(kbRoot, route.variant) });
    }
    if (route.kind === "intake-plan") {
      return json(res, 200, buildProposalPlan(kbRoot, route.variant));
    }
    if (route.kind === "proposal-body") {
      const body = readProposalBody(kbRoot, route.id);
      return body === undefined ? json(res, 404, { error: "no_body" }) : json(res, 200, { id: route.id, body });
    }
    if (route.kind === "workspaces-page") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      text(res, 200, workspacesHtml({ localFonts }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "providers") {
      const file = loadProvidersRaw(kbRoot);
      return json(res, 200, {
        version: 1,
        ...(file?.default ? { default: file.default } : {}),
        providers: file ? providersView(file) : [],
      });
    }
    if (route.kind === "onboarding") {
      return json(res, 200, onboardingState(kbRoot));
    }
    if (route.kind === "workspaces-settings") {
      return json(res, 200, resolveWorkspacesSettings(kbRoot));
    }
    if (route.kind === "workspaces") {
      // current 只在真有工作区时给路径：删光工作区后应为 null（避免显示成服务启动的 fallback 根）
      const list = listWorkspaces(workspacesEnv(kbRoot));
      const currentEntry = list.find((entry) => entry.current);
      // 每个工作区带上「点卡片该去哪」：intake 没走完的回 intake，走完的进工作台
      // 卡片入口与摘要：draft 优先（确认前），否则当前变体
      const preferred = (url.searchParams.get("v") ?? currentEntry?.variants?.find((v) => v !== "hangzhou"));
      const withEntry = list.map((entry) => ({ ...entry, entry: workspaceEntry(entry.dir, entry.variants, entry.current ? preferred : undefined) }));
      return json(res, 200, { current: currentEntry ? currentEntry.dir : null, workspaces: withEntry });
    }
    if (route.kind === "workspaces-export") {
      const dir = url.searchParams.get("dir") ?? kbRoot;
      try {
        const { zip, fileName, fileCount } = exportWorkspace(dir);
        console.log(`[workspaces] 导出 ${dir} → ${fileName}（${fileCount} 文件，${(zip.length / 1024).toFixed(1)} KB）`);
        res.writeHead(200, {
          "content-type": "application/zip",
          "content-length": zip.length,
          // 中文文件名用 RFC 5987 编码，避免头部乱码
          "content-disposition": `attachment; filename="workspace.zip"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "cache-control": "no-store",
        });
        res.end(zip);
      } catch (e) {
        json(res, 400, { error: "export_failed", message: (e as Error).message });
      }
      return;
    }
    if (route.kind === "snapshots") {
      return json(res, 200, { scope: [...SNAPSHOT_SCOPE], snapshots: listSnapshots(kbRoot) });
    }
    if (route.kind === "refs") {
      // 全量 ID → 中文名映射，前端用它把正文里的 ID 换成名字（悬停仍可看 ID）
      const index = { rules: {}, configs: {} } as { rules: Record<string, string>; configs: Record<string, string> };
      for (const kind of ["rules", "configs"] as const) {
        for (const id of allRefIds(kbRoot, route.variant, kind)) {
          const [hit] = resolveNames(kbRoot, route.variant, [id], kind === "rules" ? "rule" : "config");
          index[kind][id] = hit.name;
        }
      }
      return json(res, 200, index);
    }
    if (route.kind === "revisions") {
      return json(res, 200, { revisions: listRevisions(kbRoot, route.variant) });
    }
    if (route.kind === "revision-diff") {
      try {
        return json(res, 200, revisionDiff(kbRoot, route.variant, route.revisionId));
      } catch (e) {
        return json(res, 404, { error: "revision_not_found", message: (e as Error).message });
      }
    }
    if (route.kind === "assistant-models") {
      return assistantModels(res, kbRoot);
    }
    if (route.kind === "assistant-pending") {
      return assistantPendingList(res, kbRoot);
    }
    if (route.kind === "proposals-list") {
      return handleProposals(res, { kbRoot, action: "list" }, {});
    }
    if (route.kind === "extraction-read") {
      const data = readExtraction(kbRoot);
      if (!data) return json(res, 404, { error: "no_extraction" });
      // 必须带上已保存的回答：第 3 步靠它回显「哪几条已经处理过」，
      // 少了这个字段刷新后全部显示成未答，用户会以为作答丢了。
      const answers = readAnswers(kbRoot, data.change_id ?? "CHG-001");
      return json(res, 200, { ...data, answers });
    }
    if (route.kind === "gallery") {
      const localFonts = existsSync(join(fontsDir, "fonts.css"));
      text(res, 200, galleryHtml({ localFonts }), "text/html; charset=utf-8");
      return;
    }
    if (route.kind === "chat-widget") {
      const file = join(chatWidgetDir, route.name);
      if (!existsSync(file)) return json(res, 404, { error: "chat_widget_not_built" });
      sendWidgetFile(req, res, file, route.name);
      return;
    }
    if (route.kind === "settings-widget") {
      const file = join(settingsWidgetDir, route.name);
      if (!existsSync(file)) return json(res, 404, { error: "settings_widget_not_built" });
      sendWidgetFile(req, res, file, route.name);
      return;
    }
    if (route.kind === "fonts-css") {
      const file = join(fontsDir, "fonts.css");
      if (!existsSync(file)) return json(res, 404, { error: "fonts_not_fetched" });
      text(res, 200, readFileSync(file, "utf8"), "text/css; charset=utf-8");
      return;
    }
    if (route.kind === "font-file") {
      const file = join(fontsDir, route.name);
      if (!existsSync(file)) return json(res, 404, { error: "font_not_found" });
      res.writeHead(200, {
        "content-type": "font/woff2",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      });
      res.end(readFileSync(file));
      return;
    }
    if (route.kind === "not-found") {
      json(res, 404, { error: "not_found" });
      return;
    }
    if (route.kind === "document") {
      const doc = projectDocument(kbRoot, route.variant);
      if (!doc) return json(res, 404, { error: "document_not_found", variant: route.variant });
      return json(res, 200, doc);
    }
    if (route.kind === "outline") {
      const doc = projectDocument(kbRoot, route.variant);
      if (!doc) return json(res, 404, { error: "document_not_found" });
      return json(res, 200, doc.blocks.map((b) => ({ section_id: b.section_id, title: b.title, segments: b.segments.length })));
    }
    if (route.kind === "checks" || route.kind === "diffs") {
      const file = join(kbRoot, "documents", route.variant, route.kind === "checks" ? "quality-report.json" : "diff-warnings.json");
      if (!existsSync(file)) return json(res, 404, { error: "artifact_not_found" });
      return json(res, 200, JSON.parse(readFileSync(file, "utf8")));
    }
    if (route.kind === "artifact") {
      const file = join(kbRoot, "documents", route.variant, route.name);
      if (!existsSync(file)) return json(res, 404, { error: "artifact_not_found", name: route.name });
      const content = readFileSync(file, "utf8");
      return route.name.endsWith(".md") ? text(res, 200, content, "text/markdown; charset=utf-8") : json(res, 200, JSON.parse(content));
    }
    if (route.kind === "segment") {
      const doc = projectDocument(kbRoot, route.variant);
      if (!doc) return json(res, 404, { error: "document_not_found" });
      for (const block of doc.blocks) {
        const seg = block.segments.find((s) => s.segment_id === route.segmentId);
        if (seg) return json(res, 200, { ...seg, section_id: block.section_id, section_title: block.title });
      }
      return json(res, 404, { error: "segment_not_found", segment_id: route.segmentId });
    }
    json(res, 404, { error: "not_found" });
  });
  return server;
}

const readBody = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      // 非 UTF-8 请求体会被解成 U+FFFD，写进去就是永久乱码（Windows 控制台 curl 的典型坑）
      if (raw.includes("\uFFFD")) {
        reject(new Error("请求体不是合法 UTF-8，请以 UTF-8 编码发送"));
        return;
      }
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch (e) {
        reject(new Error(`请求体不是合法 JSON：${(e as Error).message}`));
      }
    });
    req.on("error", reject);
  });

interface WriteContext {
  kbRoot: string;
  url: URL;
}

/** 写接口统一入口：来源校验 → 分流到 proposal / apply / review */
async function handleWrite(req: IncomingMessage, res: ServerResponse, ctx: WriteContext): Promise<void> {
  // CSRF：必须带自定义头（浏览器跨源表单无法自由添加）
  if (req.headers["x-rule-studio"] !== "1") {
    return json(res, 403, { error: "missing_csrf_header", hint: "写入请求必须带 X-Rule-Studio: 1" });
  }
  // Origin：给了就必须同源；缺失视为同源工具调用（curl/测试）
  const origin = req.headers.origin;
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      return json(res, 403, { error: "bad_origin" });
    }
    if (originHost.toLowerCase() !== (req.headers.host ?? "").toLowerCase()) {
      return json(res, 403, { error: "cross_origin_denied" });
    }
  }

  // ---- 以下三个分支处理「原始字节体」，必须在 readBody（按 JSON 解析）之前分流 ----

  // 拖入需求文档：新建工作区并把文档放进原始资料目录（intake 第 1 步直接能看到）
  if (ctx.url.pathname === "/api/workspaces/from-doc") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const rawName = String(req.headers["x-file-name"] ?? "");
    const fileName = rawName ? decodeURIComponent(rawName) : "需求文档.md";
    try {
      const result = createWorkspaceFromDoc(workspacesEnv(ctx.kbRoot), { fileName, bytes: body });
      // 新库顺手带上判定基线要用的口径资产（knowledge/ + .opencode/skills）；拷不了不影响建库
      let assets: { copied: string[]; files: number } | undefined;
      let assetsError: string | undefined;
      try {
        const source = process.env.RULE_STUDIO_CLARIFY_ROOT ?? process.env.XSPEC_PROJECT_ROOT ?? DEFAULT_CLARIFY_ROOT;
        const imported = importXspecAssets({ from: source, to: result.workspace.dir });
        assets = { copied: imported.copied, files: imported.files };
        console.log(`[workspaces] 已拷入口径资产：${imported.copied.join("、") || "(跳过)"}（${imported.files} 文件）`);
      } catch (e) {
        assetsError = (e as Error).message;
        console.log(`[workspaces] 口径资产未拷入：${assetsError}`);
      }
      console.log(`[workspaces] 拖入需求文档：${fileName} → ${result.workspace.dir}（${result.relativePath}）`);
      return json(res, 200, { ok: true, ...result, ...(assets ? { assets } : {}), ...(assetsError ? { assetsError } : {}) });
    } catch (e) {
      return json(res, 400, { error: "from_doc_failed", message: (e as Error).message });
    }
  }
  // 第 1 步上传：只落到 _inbox，不绑定玩法（绑定在判定基线之后）
  if (ctx.url.pathname === "/api/intake/inbox") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const rawName = String(req.headers["x-file-name"] ?? "");
    try {
      const saved = saveInboxDoc(ctx.kbRoot, { fileName: rawName ? decodeURIComponent(rawName) : "需求文档.md", bytes: Buffer.concat(chunks) });
      // 新上传重置 draft：旧 1.2/1.3 判的是上一篇，作废。写失败不拦上传，响应里告知
      const status = await recordUpload(ctx.kbRoot);
      return json(res, 200, { ok: true, file: saved, ...(status.warning ? { statusWarning: status.warning } : {}) });
    } catch (e) {
      return json(res, 400, { error: "inbox_failed", message: (e as Error).message });
    }
  }
  // 工作区 zip 导入（用户分享的整包 .zip）
  if (ctx.url.pathname === "/api/workspaces/import-zip") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const zipBuffer = Buffer.concat(chunks);
    const rawName = String(req.headers["x-workspace-name"] ?? "");
    const name = rawName ? decodeURIComponent(rawName) : undefined;
    try {
      const workspace = importZipToLibrary(workspacesEnv(ctx.kbRoot), zipBuffer, name);
      console.log(`[workspaces] 导入压缩包 ${(zipBuffer.length / 1024).toFixed(1)} KB → ${workspace.dir}`);
      return json(res, 200, { ok: true, workspace });
    } catch (e) {
      return json(res, 400, { error: "import_failed", message: (e as Error).message });
    }
  }

  // 规则/配置提案：自带 target_variant，在 variant 校验前分流
  const proposalMatch = /^\/api\/proposals(?:\/(PR-\d{3})\/(approve|apply))?$/.exec(ctx.url.pathname);
  if (proposalMatch) {
    let body: Record<string, unknown> = {};
    try {
      body = (await readBody(req)) as Record<string, unknown>;
    } catch (e) {
      return json(res, 400, { error: "bad_body", message: (e as Error).message });
    }
    const id = proposalMatch[1];
    const verb = proposalMatch[2];
    return handleProposals(
      res,
      { kbRoot: ctx.kbRoot, action: id ? (verb as "approve" | "apply") : "create", ...(id ? { proposalId: id } : {}) },
      body,
    );
  }

  // 需求分析第 2 步（流式）：边跑边推进度，避免只看到一句「正在调用模型」
  const extractStreamMatch = /^\/api\/variant\/([^/]+)\/extract\/stream$/.exec(ctx.url.pathname);
  if (extractStreamMatch) {
    let body: Record<string, unknown> = {};
    try {
      body = (await readBody(req)) as Record<string, unknown>;
    } catch (e) {
      return json(res, 400, { error: "bad_body", message: (e as Error).message });
    }
    return variantExtractStream(res, ctx.kbRoot, decodeURIComponent(extractStreamMatch[1]!), body);
  }

  // 需求分析第 5 步：查看提案计划
  const planMatch = /^\/api\/variant\/([^/]+)\/intake\/plan$/.exec(ctx.url.pathname);
  if (planMatch) {
    return json(res, 200, buildProposalPlan(ctx.kbRoot, decodeURIComponent(planMatch[1]!)));
  }

  // 需求分析第 5 步：编辑 ready 提案的正文（补骨架槽位）
  const bodyMatch = /^\/api\/proposals\/([A-Z]{2}-\d{3})\/body$/.exec(ctx.url.pathname);
  if (bodyMatch) {
    let body: Record<string, unknown> = {};
    try {
      body = (await readBody(req)) as Record<string, unknown>;
    } catch (e) {
      return json(res, 400, { error: "bad_body", message: (e as Error).message });
    }
    const text = typeof body.body === "string" ? body.body : "";
    const result = updateProposalBody(ctx.kbRoot, bodyMatch[1]!, text);
    if (!result.ok) {
      return json(res, result.status, { error: result.error, ...(result.message ? { message: result.message } : {}) });
    }
    return json(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined } });
  }

  // 需求分析第 5 步：按确认结论生成提案（并把 not_applicable 等结论同步进覆盖矩阵）
  const genMatch = /^\/api\/variant\/([^/]+)\/intake\/generate$/.exec(ctx.url.pathname);
  if (genMatch) {
    const variant = decodeURIComponent(genMatch[1]!);
    try {
      const result = generateProposals(ctx.kbRoot, variant);
      // 覆盖矩阵：不生成提案的处置（尤其 not_applicable）也要有账
      const coverage = syncCoverageFromAnswers(ctx.kbRoot, variant);
      return json(res, 200, { ok: true, ...result, coverage });
    } catch (e) {
      return json(res, 500, { error: "generate_failed", message: (e as Error).message });
    }
  }

  // 需求分析第 3 步：记录一条问题回答
  const answerMatch = /^\/api\/variant\/([^/]+)\/intake\/answer$/.exec(ctx.url.pathname);
  if (answerMatch) {
    let body: Record<string, unknown> = {};
    try {
      body = (await readBody(req)) as Record<string, unknown>;
    } catch (e) {
      return json(res, 400, { error: "bad_body", message: (e as Error).message });
    }
    // change_id：显式传入优先；否则从最新提取产物推断（前端不需要知道 Change 号）
    const earliest = readExtraction(ctx.kbRoot);
    const changeId =
      typeof body.change_id === "string" && /^CHG-\d{3}$/.test(body.change_id)
        ? body.change_id
        : earliest?.change_id ?? "CHG-001";
    // 答案键：优先用需求 ID（重新提取后问题重排也不会错位）；
    // 兼容旧前端传来的 index（退化成 idx:N）。
    const key =
      typeof body.key === "string" && body.key.trim()
        ? body.key.trim().slice(0, 64)
        : typeof body.index === "number" && body.index >= 0
          ? `idx:${Math.floor(body.index)}`
          : "";
    if (!key) return json(res, 400, { error: "bad_key", message: "缺少 key 或 index" });
    const answers = writeAnswer(ctx.kbRoot, changeId, key, {
      choice: typeof body.choice === "string" ? body.choice.slice(0, 200) : "",
      skipped: body.skipped === true,
      answered_at: new Date().toISOString(),
    });
    return json(res, 200, { ok: true, answers });
  }

  // 原子需求提取（需要真实模型，耗时较长）
  const extractMatch = /^\/api\/variant\/([^/]+)\/extract$/.exec(ctx.url.pathname);
  if (extractMatch) {
    let body: Record<string, unknown> = {};
    try {
      body = (await readBody(req)) as Record<string, unknown>;
    } catch (e) {
      return json(res, 400, { error: "bad_body", message: (e as Error).message });
    }
    return variantExtract(res, ctx.kbRoot, decodeURIComponent(extractMatch[1]!), body);
  }

  // 变体资料导入：raw body（不是 JSON），必须在 readBody 之前分流
  const intakeMatch = /^\/api\/variant\/([^/]+)\/intake$/.exec(ctx.url.pathname);
  if (intakeMatch) {
    return variantIntake(req, res, ctx.kbRoot, decodeURIComponent(intakeMatch[1]!), ctx.url);
  }

  let body: Record<string, unknown>;
  try {
    body = (await readBody(req)) as Record<string, unknown>;
  } catch (e) {
    return json(res, 400, { error: "bad_body", message: (e as Error).message });
  }

  // 工作区库目录/模板设置：无 variant 概念
  if (ctx.url.pathname === "/api/workspaces/settings") {
    try {
      const saved = saveWorkspacesSettings({
        ...(typeof body.workspacesDir === "string" ? { workspacesDir: body.workspacesDir } : {}),
        ...(typeof body.templateDir === "string" ? { templateDir: body.templateDir } : {}),
      });
      return json(res, 200, { ok: true, ...saved });
    } catch (e) {
      return json(res, 400, { error: "save_failed", message: (e as Error).message });
    }
  }

  // 删除 _inbox 里的一篇原文（第 1 步列表右侧垃圾桶）
  if (ctx.url.pathname === "/api/intake/inbox/delete") {
    const file = typeof body.file === "string" ? body.file : "";
    if (!file) return json(res, 400, { error: "bad_file", message: "缺少 file" });
    try {
      removeInboxDoc(ctx.kbRoot, file);
      return json(res, 200, { ok: true, file });
    } catch (e) {
      return json(res, 400, { error: "delete_failed", message: (e as Error).message });
    }
  }
  // 判定基线：模型只从候选里挑一个
  if (ctx.url.pathname === "/api/intake/baseline/recommend") {
    const file = typeof body.file === "string" ? body.file : "";
    if (!file) return json(res, 400, { error: "bad_file", message: "请选择一篇原文" });
    try {
      const result = await recommendBaseline(ctx.kbRoot, { fileName: file, ...(typeof body.model === "string" && modelKeyPattern.test(body.model) ? { modelKey: body.model } : {}) });
      // 1.2 结果落盘：刷新不重调模型。写失败不拦判定，但要在响应里告知
      const saved = await recordRecommend(ctx.kbRoot, result, { status: result.recommended ? "done" : "failed", ...(result.recommended ? {} : { error: { message: (result.problems ?? []).join("；") || "模型没有给出可用基线" } }) });
      return json(res, 200, { ...result, ...(saved.warning ? { statusWarning: saved.warning } : {}) });
    } catch (e) {
      return json(res, 400, { error: "baseline_failed", message: (e as Error).message });
    }
  }

  // 1.3 名称自动保存（防抖由页面做）
  if (ctx.url.pathname === "/api/intake/baseline/names") {
    const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim().slice(0, 60) : "";
    const gameSlug = typeof body.gameSlug === "string" ? body.gameSlug.trim().toLowerCase().slice(0, 20) : "";
    const taskId = typeof body.task === "string" && body.task ? body.task : "draft";
    const saved = await recordNames(ctx.kbRoot, workspaceName, gameSlug, taskId);
    return json(res, saved.ok ? 200 : 500, { ok: saved.ok, ...(saved.warning ? { message: saved.warning } : {}) });
  }

  // 确认基线：建玩法骨架 + 移文档
  if (ctx.url.pathname === "/api/intake/baseline/confirm") {
    const file = typeof body.file === "string" ? body.file : "";
    const game = typeof body.game === "string" ? body.game : "";
    const baseline = typeof body.baseline === "string" ? body.baseline : "";
    if (!file || !game || !baseline) return json(res, 400, { error: "bad_body", message: "需要 file / game / baseline" });
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    let result: ReturnType<typeof confirmBaseline>;
    try {
      result = confirmBaseline(ctx.kbRoot, { fileName: file, game, baseline, ...(displayName ? { displayName } : {}) });
      // 工作区名由第 1 步给定：先占位的「未命名玩法」在这里改成用户填的名字
      if (displayName) renameWorkspace(workspacesEnv(ctx.kbRoot), ctx.kbRoot, displayName);
    } catch (e) {
      return json(res, 400, { error: "confirm_failed", message: (e as Error).message });
    }
    // 1.4 落盘：draft → variant 与 sourcePath 同一次写入。
    // 产物已建、状态没写成：明确告诉用户「再点一次就行」——confirmBaseline 幂等，不要求重传原文（评审 P1-1）
    try {
      await recordConfirm(ctx.kbRoot, {
        variant: result.variant,
        sourcePath: result.sourcePath,
        baseline: result.baseline.path,
        ...(displayName ? { workspaceName: displayName } : {}),
        ...(game ? { gameSlug: game } : {}),
      });
    } catch (e) {
      return json(res, 500, {
        error: "status_not_saved",
        message: `玩法 ${result.variant} 已建好，但任务状态未保存：${(e as Error).message}。再点一次「确认」即可补齐，不用重新上传原文。`,
      });
    }
    return json(res, 200, { ok: true, ...result, ...(displayName ? { workspaceName: displayName } : {}) });
  }

  // 从 xc-spec-clarify 拷 knowledge/ 与 skills 进工作区（缺依据时界面上的一键按钮）
  if (ctx.url.pathname === "/api/intake/knowledge-import") {
    try {
      const source = process.env.RULE_STUDIO_CLARIFY_ROOT ?? process.env.XSPEC_PROJECT_ROOT ?? DEFAULT_CLARIFY_ROOT;
      const result = importXspecAssets({ from: source, to: ctx.kbRoot });
      console.log(`[intake] 已拷入口径资产：${result.copied.join("、") || "(已存在跳过)"}（${result.files} 文件）`);
      return json(res, 200, { ok: true, ...result });
    } catch (e) {
      return json(res, 400, { error: "import_failed", message: (e as Error).message });
    }
  }
  // 新建玩法变体（需求分析第一步的「＋新建玩法」）
  if (ctx.url.pathname === "/api/workspaces/variant") {
    const name = typeof body.variant === "string" ? body.variant : "";
    if (!name) return json(res, 400, { error: "bad_variant", message: "请提供玩法名" });
    try {
      const result = createVariantSkeleton(ctx.kbRoot, name);
      return json(res, 200, {
        ok: true,
        variant: result.variant,
        dir: result.dir,
        base_version: result.base.version,
        created: result.created,
        message: result.created ? "已创建玩法骨架" : "该玩法已存在，未做改动",
      });
    } catch (e) {
      return json(res, 400, { error: "create_variant_failed", message: (e as Error).message });
    }
  }

  // provider 配置与 onboarding：无 variant 概念，分流在 variant 校验前
  if (ctx.url.pathname === "/api/providers") return providersSave(res, ctx.kbRoot, body);
  if (ctx.url.pathname.startsWith("/api/workspaces/")) return workspaceAction(res, ctx.kbRoot, ctx.url.pathname, body);
  if (ctx.url.pathname.startsWith("/api/snapshots/")) return snapshotAction(res, ctx.kbRoot, ctx.url.pathname, body);
  if (ctx.url.pathname === "/api/workspaces-create") return workspaceAction(res, ctx.kbRoot, "/api/workspaces/create", body);
  if (ctx.url.pathname === "/api/providers/test") return providersTest(res, ctx.kbRoot, body);
  if (ctx.url.pathname === "/api/onboarding") return onboardingPost(res, ctx.kbRoot, body);

  const variant = typeof body.variant === "string" ? body.variant : "";
  if (!variantPattern.test(variant)) return json(res, 400, { error: "bad_variant" });

  if (ctx.url.pathname === "/api/proposal") return proposalPreview(res, ctx.kbRoot, variant, body);
  if (ctx.url.pathname === "/api/apply") return applyBatch(res, ctx.kbRoot, variant, body);
  if (ctx.url.pathname === "/api/restore") return restoreRevision(res, ctx.kbRoot, variant, body);
  if (ctx.url.pathname === "/api/assistant") return assistantReply(res, variant, body, ctx.kbRoot);
  if (ctx.url.pathname === "/api/assistant/stream") return assistantStream(res, variant, body, ctx.kbRoot);
  if (ctx.url.pathname === "/api/assistant/edit") return assistantEdit(res, ctx.kbRoot, variant, body);
  if (ctx.url.pathname === "/api/assistant/answer") return assistantAnswer(res, ctx.kbRoot, variant, body);
  return json(res, 404, { error: "not_found" });
}

function loadDocument(kbRoot: string, variant: string) {
  const file = join(kbRoot, "documents", variant, "document.json");
  if (!existsSync(file)) return undefined;
  return documentSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

/** POST /api/providers：整写 providers.json；apiKey 留空沿用已存值；保存成功即置 onboarding completed */
function providersSave(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): void {
  const parsed = providersFileInputSchema.safeParse(body);
  if (!parsed.success) {
    return json(res, 400, {
      error: "bad_providers",
      issues: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`),
    });
  }
  const merged = mergeProviders(loadProvidersRaw(kbRoot), parsed.data);
  if (merged.error || !merged.file) {
    return json(res, 400, { error: "bad_providers", message: merged.error ?? "配置不完整" });
  }
  saveProvidersRaw(kbRoot, merged.file);
  // 保存过配置就算完成引导（首次保存场景）；已 skipped/completed 的状态也一并收敛为 completed
  saveOnboarding(kbRoot, "completed");
  console.log(`[providers] ${JSON.stringify({ ts: new Date().toISOString(), action: "save", providers: merged.file.providers.length, default: merged.file.default ?? null })}`);
  return json(res, 200, {
    ok: true,
    default: merged.file.default ?? null,
    providers: providersView(merged.file),
  });
}

/**
 * POST /api/providers/test：用 baseUrl + key 发一条最小请求（GET /models）。
 * 双用途：测试连接（带 model 字段时校验到模型连通性）与模型发现（返回服务端模型清单）。
 * apiKey 留空时用 providerId 查已存的 key（编辑场景，完整 key 不回显所以前端拿不到）。
 * 结果不影响已存配置；临时输入的 key 不落日志。
 */
async function providersTest(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): Promise<void> {
  const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  if (!/^https?:\/\//i.test(baseUrl)) {
    return json(res, 400, { error: "bad_base_url", message: "Base URL 必须以 http(s):// 开头" });
  }
  let apiKey = typeof body.apiKey === "string" ? body.apiKey : "";
  const providerId = typeof body.providerId === "string" ? body.providerId : "";
  if (!apiKey && providerId) {
    apiKey = loadProvidersRaw(kbRoot)?.providers.find((p) => p.id === providerId)?.apiKey ?? "";
  }
  if (!apiKey) {
    return json(res, 400, { error: "no_api_key", message: "缺少 API Key（编辑已有服务商时可留空沿用已存值）" });
  }
  const startedAt = Date.now();
  try {
    const r = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await r.text();
    if (!r.ok) {
      // 服务端报错可能回显 key 片段：截断并过滤 Bearer 串
      const safe = text.slice(0, 200).replaceAll(apiKey, "****");
      return json(res, 200, { ok: false, message: `服务端返回 ${r.status}：${safe}` });
    }
    let models: string[] = [];
    try {
      const parsed = JSON.parse(text) as { data?: Array<{ id?: string }> };
      models = (parsed.data ?? []).map((m) => m?.id ?? "").filter((id) => id.length > 0);
    } catch {
      // 非 OpenAI 兼容的响应：连接成功但没有清单
    }
    console.log(`[providers] ${JSON.stringify({ ts: new Date().toISOString(), action: "test", ok: true, ms: Date.now() - startedAt, models: models.length })}`);
    return json(res, 200, { ok: true, models });
  } catch (e) {
    console.log(`[providers] ${JSON.stringify({ ts: new Date().toISOString(), action: "test", ok: false, ms: Date.now() - startedAt })}`);
    const message = (e as Error).name === "TimeoutError" ? "请求超时（15s）" : `网络错误：${(e as Error).message}`;
    return json(res, 200, { ok: false, message });
  }
}

/** POST /api/onboarding：只接受 skipped（completed 由保存 provider 自动触发，pending 不允许手动回退） */
function onboardingPost(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): void {
  const status = body.status;
  if (status !== "skipped") {
    return json(res, 400, { error: "bad_status", message: "只支持 status: skipped（完成引导请保存 provider 配置）" });
  }
  saveOnboarding(kbRoot, "skipped");
  return json(res, 200, { ok: true, ...onboardingState(kbRoot) });
}

/** POST /api/proposal：只预览，不写盘 */
function proposalPreview(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): void {
  const document = loadDocument(kbRoot, variant);
  if (!document) return json(res, 404, { error: "document_not_found" });

  const parsed = mutationSchema.safeParse(body.mutation);
  if (!parsed.success) {
    return json(res, 400, {
      error: "bad_mutation",
      issues: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`),
    });
  }
  const check = checkMutation(parsed.data, { document, targetVariant: variant, isBaseDocument: variant === "hangzhou" });
  if (!check.ok) return json(res, 403, { ok: false, reasons: check.reasons });

  const proposal = mutationToProposalInput({
    mutation: parsed.data,
    document,
    rulesetId: document.ruleset_id,
    targetVariant: variant,
  });
  const revision = computeBaseRevision(kbRoot, variant, [`documents/${variant}/editorial-overrides.yaml`]);
  return json(res, 200, {
    ok: true,
    before: check.segment?.before ?? null,
    after: proposal.after_text ?? null,
    proposal,
    base_revision: revision,
  });
}

/** POST /api/apply：一批 mutation 作为一次会话提交（全或无） */
function applyBatch(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): void {
  const document = loadDocument(kbRoot, variant);
  if (!document) return json(res, 404, { error: "document_not_found" });

  const raw = Array.isArray(body.mutations) ? body.mutations : [];
  if (raw.length === 0) return json(res, 400, { error: "no_mutations" });

  const mutations = [];
  for (const item of raw) {
    const parsed = mutationSchema.safeParse(item);
    if (!parsed.success) {
      return json(res, 400, {
        error: "bad_mutation",
        issues: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`),
      });
    }
    mutations.push(parsed.data);
  }

  const sessionId = typeof body.session_id === "string" ? body.session_id : `SES-${String(Date.now()).slice(-4)}`;
  try {
    createSession({
      kbRoot,
      sessionId,
      rulesetId: document.ruleset_id,
      targetVariant: variant,
      documentVersion: document.document_version,
    });
    for (const m of mutations) addMutation(kbRoot, variant, sessionId, m);
    const result = applySession({
      kbRoot,
      variant,
      sessionId,
      ...(typeof body.transaction_id === "string" ? { transactionId: body.transaction_id } : {}),
      ...(typeof body.proposal_id === "string" ? { proposalId: body.proposal_id } : {}),
    });
    return json(res, result.ok ? 200 : 409, result);
  } catch (e) {
    return json(res, 409, { ok: false, error: "apply_failed", message: (e as Error).message });
  }
}

/**
 * POST /api/restore：把某个历史版本的「表达层」恢复回来。
 *
 * 为什么不能直接写 document.json：按权限矩阵，document.json 只能由 stage 生成，
 * 事务不得写入（它是产物，不是输入）。真实的输入是 editorial-overrides.yaml，
 * 所以恢复只回写 overrides，文档需要重新生成才能反映。
 */
function restoreRevision(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): void {
  const revisionId = typeof body.revision_id === "string" ? body.revision_id : "";
  if (!revisionId) return json(res, 400, { error: "bad_revision" });
  if (!listRevisions(kbRoot, variant).some((r) => r.id === revisionId)) {
    return json(res, 404, { error: "revision_not_found" });
  }

  const backup = revisionOverridesBackup(kbRoot, variant, revisionId);
  if (!backup) return json(res, 409, { ok: false, error: "no_expression_layer", message: "这一版没有表达层快照" });
  if (!backup.existedBefore) {
    return json(res, 409, { ok: false, error: "no_expression_layer", message: "这一版之前还没有表达层改动，无需恢复" });
  }
  if (backup.content === null) {
    return json(res, 409, { ok: false, error: "backup_missing" });
  }

  const current = loadDocument(kbRoot, variant);
  if (!current) return json(res, 404, { error: "document_not_found" });
  const txId = nextId(kbRoot, ".rule-studio/transactions", "TX-");
  const proposalId = nextId(kbRoot, ".rule-studio/changes/active", "DOC-P-");
  try {
    const result = applyDocumentProposal({
      kbRoot,
      transactionId: txId,
      proposalId,
      baseDocumentVersion: current.document_version,
      intent: "apply-expression",
      targetPath: `documents/${variant}/editorial-overrides.yaml`,
      targetContent: backup.content,
    });
    return json(res, 200, {
      ok: true,
      transaction_id: result.transactionId,
      note: "表达层已恢复；document.json 需重新生成才会反映",
    });
  } catch (e) {
    return json(res, 409, { ok: false, error: "restore_failed", message: (e as Error).message });
  }
}

/** 生成下一个 TX-### / DOC-P-### 编号（3 位，存在即递增） */
function nextId(kbRoot: string, relDir: string, prefix: string): string {
  const dir = join(kbRoot, relDir);
  const used = existsSync(dir)
    ? readdirSync(dir)
        .map((n) => new RegExp(`^${prefix}(\d{3})$`).exec(n)?.[1])
        .filter((v): v is string => typeof v === "string")
        .map(Number)
    : [];
  const next = (used.length > 0 ? Math.max(...used) : 0) + 1;
  return prefix + String(next).padStart(3, "0");
}

/** POST /api/assistant：把对话转发给已配置模型；只读上下文，不写任何文件 */
/**
 * POST /api/assistant：走 Assistant Runtime（六个只读工具 + 预算 + grounding + 预检索降级）。
 * 不写任何规则文件；审计写到 .rule-studio/assistant/<session>/tool-calls.jsonl。
 */
function assistantReply(res: ServerResponse, variant: string, body: Record<string, unknown>, kbRoot: string): void {
  const turns = Array.isArray(body.messages) ? body.messages : [];
  const messages = turns
    .filter((m): m is { role: string; content: string } =>
      typeof m === "object" && m !== null &&
      (((m as Record<string, unknown>).role === "user") || ((m as Record<string, unknown>).role === "assistant")) &&
      typeof (m as Record<string, unknown>).content === "string")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 4000) }));
  if (messages.length === 0) {
    console.log(`[assistant] ${JSON.stringify({ ts: new Date().toISOString(), status: 400, variant, error: "no_messages" })}`);
    return json(res, 400, { error: "no_messages" });
  }

  const title = typeof body.title === "string" ? body.title : undefined;
  const excerpt = typeof body.excerpt === "string" ? body.excerpt.slice(0, 60000) : undefined;
  const model = typeof body.model === "string" && modelKeyPattern.test(body.model) ? body.model : undefined;
  const sessionId = typeof body.session_id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.session_id)
    ? body.session_id
    : `AS-${Date.now().toString(36)}`;

  // 观测：一次请求一行，成功与失败都记，便于区分「没连上」与「被拒」
  const startedAt = Date.now();
  const logAssistant = (status: number, extra: Record<string, unknown> = {}): void => {
    console.log(
      `[assistant] ${JSON.stringify({
        ts: new Date().toISOString(),
        status,
        variant,
        session: sessionId,
        messages: messages.length,
        ms: Date.now() - startedAt,
        ...extra,
      })}`,
    );
  };

  let client;
  try {
    const providers = requireProvidersConfig(kbRoot);
    client = createChatClient(resolveChatModel(model, { kbRoot, providersFile: providers.file }));
  } catch (e) {
    if (e instanceof ChatModelUnavailable) {
      logAssistant(503, { error: "assistant_unavailable", message: e.message });
      return json(res, 503, { error: "assistant_unavailable", message: e.message });
    }
    throw e;
  }

  const question = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const runId = newRunId();
  const recorder = createRunRecorder({ kbRoot, runId, sessionId, variant, model: client.model });

  runAssistant(
    { messages },
    {
      client,
      tools: toolsForVariant(kbRoot, variant),
      skills: createSkillProvider({ kbRoot }),
      audit: { root: kbRoot, sessionId },
      onEvent: (event) => recorder.record(event as unknown as { type: string }),
      context: { ...(title ? { title } : {}), ...(excerpt ? { excerpt } : {}) },
      // 无 tool_calls 能力时：服务端按关键词预检索一次规则，再让模型基于结果作答
      preRetrieval: async () => {
        const query = keywordOf(question);
        const hits = searchRules({ variant, query, limit: 8 }, { root: kbRoot });
        const configs = getConfig({ variant, query, include_base_fallback: true }, { root: kbRoot });
        return [
          { tool: "search_rules", result: hits },
          { tool: "get_config", result: configs },
        ];
      },
    },
  )
    .then((result) => {
      recorder.finish(result.pendingQuestion ? "waiting_user" : "completed");
      logAssistant(200, {
        mode: result.mode,
        rounds: result.rounds,
        tools: result.toolCalls.map((t) => t.name),
        tool_failures: result.toolCalls.filter((t) => !t.ok).map((t) => `${t.name}:${t.code}`),
        grounded: result.grounded,
        claims: result.claims.length,
        budget_exceeded: result.budgetExceeded,
        run: runId,
      });
      return json(res, 200, {
        ok: true,
        variant,
        run_id: runId,
        session_id: sessionId,
        model: client.model,
        model_key: client.modelKey,
        text: result.text,
        claims: result.claims,
        grounded: result.grounded,
        mode: result.mode,
        rounds: result.rounds,
        tool_calls: result.toolCalls,
        injected_ids: result.injectedIds.slice(0, 40),
        budget_exceeded: result.budgetExceeded,
        loaded_skills: result.loadedSkills,
        ...(result.pendingQuestion ? { pending_question: result.pendingQuestion } : {}),
      });
    })
    .catch((e: Error) => {
      recorder.finish("failed", { error: e.message });
      logAssistant(502, { error: "assistant_failed", message: e.message.slice(0, 200) });
      return json(res, 502, { error: "assistant_failed", message: e.message, run_id: runId });
    });
}

/**
 * GET /api/assistant/models：provider × model 明细（界面下拉用）。
 * 不暴露 key / baseUrl；未启用的 provider 保留并标注（前端置灰，不隐藏）。
 * providers.json 还没配时，暴露兑底 provider（env / models.json）的单条列表；全无则给引导提示。
 */
function assistantModels(res: ServerResponse, kbRoot: string): void {
  // 用 providers-store 的读取（用户级固定位置），不要用 studio-runtime 的 loadProvidersConfig
  // ——后者只看 <kbRoot>/.rule-studio/providers.json，两条路径会分叉（配置在用户级时读不到）
  const file = loadProvidersRaw(kbRoot);
  if (!file) {
    const fb = fallbackProviderConfig();
    if (fb && fb.modelIds.length > 0) {
      const items = fb.modelIds.map((m) => ({ key: `${fb.provider}/${m}`, label: `${fb.provider} · ${m}`, available: true }));
      return json(res, 200, { models: items, default: items[0].key, source: "fallback" });
    }
    return json(res, 200, { models: [], default: null, message: "尚未配置任何模型 provider，请到设置页配置" });
  }
  const def = defaultModelKey(file);
  json(res, 200, {
    models: listProviderModels(file),
    default: def.key ?? null,
    ...(def.warning ? { warning: def.warning } : {}),
  });
}

/**
 * POST /api/variant/:variant/extract/stream：SSE 版提取
 *
 * 事件：start / chunk_start / chunk_done / chunk_error / assembling / done / error
 * 为什么单独一个端点：提取要跑 20-60 秒，阻塞请求期间用户只能看到一句话，
 * 不知道卡在哪一段、有没有报错。
 */
async function variantExtractStream(
  res: ServerResponse,
  kbRoot: string,
  variant: string,
  body: Record<string, unknown>,
): Promise<void> {
  if (!variantPattern.test(variant)) return json(res, 400, { error: "bad_variant" });

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  const send = (payload: unknown): void => {
    res.write(`data: ${JSON.stringify(payload)}

`);
  };

  const sources = listSourceFiles(kbRoot, variant);
  if (sources.length === 0) {
    send({ type: "error", message: `变体 ${variant} 下没有已登记的源文件，请先导入` });
    res.end();
    return;
  }
  const sourcePath = typeof body.source_path === "string" ? body.source_path : sources[0]!.path;
  const changeId = typeof body.change_id === "string" && /^CHG-\d{3}$/.test(body.change_id) ? body.change_id : "CHG-001";
  const sourceRecordId = typeof body.source_record_id === "string" && /^SRC-\d{6}$/.test(body.source_record_id)
    ? body.source_record_id
    : "SRC-000001";
  const model = typeof body.model === "string" && modelKeyPattern.test(body.model) ? body.model : undefined;
  const maxChunks = typeof body.max_chunks === "number" && body.max_chunks > 0 ? Math.min(body.max_chunks, 40) : undefined;

  let sink: ReturnType<typeof makeExtractionStatusSink> | undefined;
  try {
    // 2.2 进度落盘：每个 chunk 事件写一次（约 22 次/篇，单次 1–2ms），刷新后能看到跑到第几段。
    // 写失败只打日志：提取产物才是事实源，不能因状态写盘拖垮分析。
    const runId = `run-${Date.now().toString(36)}`;
    const statusSink = makeExtractionStatusSink(kbRoot, variant, runId);
    sink = statusSink;
    const result = await runExtraction({
      kbRoot,
      variant,
      changeId,
      sourceRecordId,
      sourcePath,
      idPrefix: idPrefixOf(variant),
      ...(model ? { model } : {}),
      ...(maxChunks ? { maxChunks } : {}),
      onProgress: (event) => {
        statusSink(event).catch((e: Error) => console.error(`[intake] 状态写盘失败（不影响分析）：${e.message}`));
        send(event);
      },
    });
    // done 事件已由 runExtraction 发出，这里补一个汇总方便前端收口
    send({
      type: "result",
      ok: true,
      model: result.model,
      change_id: changeId,
      requirements: result.batch.requirements.length,
      questions: result.questions.length,
      rejected: result.rejected.length,
      chunks: { processed: result.chunksProcessed, total: result.chunksTotal },
      saved_to: result.savedTo,
    });
  } catch (err) {
    const message = (err as Error).message;
    send({ type: "error", message: message.slice(0, 300) });
    // 2.2 也要落成 failed 并清掉 activeRun，否则页面永远停在「运行中」（评审 P1-2）。
    // 等队列写完再结束响应，不然进程一退出就丢这次写。
    if (sink) {
      try {
        await sink({ type: "error", message });
      } catch (e) {
        console.error(`[intake] 失败状态未落盘（不影响已保存的产物）：${(e as Error).message}`);
      }
    }
  } finally {
    res.end();
  }
}

/**
 * POST /api/variant/:variant/extract
 * body: { change_id?, source_record_id?, source_path?, model?, max_chunks? }
 *
 * 需要真实模型，可能耗时数十秒。失败原因分三类返回：
 * - 无源文件 → 400
 * - 模型不可用 → 503
 * - 模型返回无法解析 → 200 但 batch.requirements 为空（附 rawLengths 便于排查）
 */
async function variantExtract(
  res: ServerResponse,
  kbRoot: string,
  variant: string,
  body: Record<string, unknown>,
): Promise<void> {
  if (!variantPattern.test(variant)) return json(res, 400, { error: "bad_variant" });

  const sources = listSourceFiles(kbRoot, variant);
  if (sources.length === 0) {
    return json(res, 400, { error: "no_source", message: "变体 " + variant + " 下没有已登记的源文件，请先导入" });
  }
  const sourcePath = typeof body.source_path === "string" ? body.source_path : sources[0]!.path;
  const changeId = typeof body.change_id === "string" && /^CHG-\d{3}$/.test(body.change_id) ? body.change_id : "CHG-001";
  const sourceRecordId = typeof body.source_record_id === "string" && /^SRC-\d{6}$/.test(body.source_record_id)
    ? body.source_record_id
    : "SRC-000001";
  const model = typeof body.model === "string" && modelKeyPattern.test(body.model) ? body.model : undefined;
  const maxChunks = typeof body.max_chunks === "number" && body.max_chunks > 0 ? Math.min(body.max_chunks, 20) : undefined;

  try {
    const result = await runExtraction({
      kbRoot,
      variant,
      changeId,
      sourceRecordId,
      sourcePath,
      idPrefix: idPrefixOf(variant),
      ...(model ? { model } : {}),
      ...(maxChunks ? { maxChunks } : {}),
    });
    json(res, 200, {
      ok: true,
      model: result.model,
      change_id: changeId,
      chunks: { processed: result.chunksProcessed, total: result.chunksTotal },
      requirements: result.batch.requirements.length,
      questions: result.questions.length,
      rejected: result.rejected.length,
      suspected_duplicates: result.suspectedDuplicates.length,
      saved_to: result.savedTo,
      raw_lengths: result.rawLengths,
    });
  } catch (err) {
    const message = (err as Error).message;
    if (/模型不可用/.test(message)) return json(res, 503, { error: "assistant_unavailable", message });
    json(res, 500, { error: "extract_failed", message: message.slice(0, 300) });
  }
}

/**
 * POST /api/variant/:variant/intake?filename=xxx.md
 *
 * 为什么不用 multipart：本仓库零依赖，手写 multipart 解析器是安全敏感且易错代码。
 * 改为 raw body（content-type: text/markdown 或 application/octet-stream）+ query 传文件名，
 * 同样满足 v1.2 FR-2 的全部安全要求，且流式上限、UTF-8 校验、原子写入都更直接。
 *
 * 安全要求逐条落地：
 * - 流式接收，超过 5MB 立即中断并清理
 * - 只接受 .md；文件名白名单（业务层 sanitize）；拒路径分隔符
 * - UTF-8 校验（出现 U+FFFD 视为非 UTF-8）
 * - 目标目录逃逸检查 + 符号链接拒绝
 * - 临时文件 + 原子 rename
 * - 不原地覆盖：文件名带 CHG-NNN- 前缀；相同 sha256 拒绝重复登记
 */
async function variantIntake(
  req: IncomingMessage,
  res: ServerResponse,
  kbRoot: string,
  variant: string,
  url: URL,
): Promise<void> {
  if (!variantPattern.test(variant)) return json(res, 400, { error: "bad_variant" });

  const rawName = url.searchParams.get("filename") ?? "";
  if (!rawName) return json(res, 400, { error: "missing_filename", hint: "需要 ?filename=xxx.md" });

  // 扩展名与文件名形状先挡一层（sanitize 之前，避免奇怪输入进入后续流程）
  const extCheck = rejectUploadReason(rawName, 1);
  if (extCheck && !/文件超过/.test(extCheck)) return json(res, 400, { error: "bad_filename", message: extCheck });

  // Change 号：取当前活跃 Change 数 + 1（单工作台场景足够；多 Change 并发是后续阶段）
  const activeDir = join(kbRoot, ".rule-studio", "changes", "active");
  let changeSeq = 1;
  if (existsSync(activeDir)) {
    const names = readdirSync(activeDir).filter((n) => /^CHG-\d{3}$/.test(n));
    changeSeq = names.length + 1;
  }
  const changeId = `CHG-${String(changeSeq).padStart(3, "0")}`;

  const safeName = sanitizeSourceFileName(rawName, changeId);
  const targetDir = join(kbRoot, "rulebook", "sources", variant);
  const targetPath = join(targetDir, safeName);

  // 目录逃逸检查：解析后的 targetPath 必须落在 sources/<variant>/ 下
  // （safeName 已由 sanitizeSourceFileName 白名单化，这里是纵深防御的第二道）
  const resolvedDir = resolve(targetDir);
  const resolvedTarget = resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedDir + sep)) {
    return json(res, 400, { error: "path_escape" });
  }
  // 符号链接拒绝：sources/<variant> 本身不得是链接
  if (existsSync(targetDir) && lstatSync(targetDir).isSymbolicLink()) {
    return json(res, 400, { error: "symlink_denied", message: "来源目录不得是符号链接" });
  }

  // 流式接收，超限立即停止累积（排空剩余数据以保响应通道可用）
  const chunks: Buffer[] = [];
  let total = 0;
  let tooBig = false;
  await new Promise<void>((resolve) => {
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (tooBig) return; // 已超限：丢弃后续数据，但不断连
      if (total > INTAKE_MAX_BYTES) {
        tooBig = true;
        chunks.length = 0; // 释放已累积的部分
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve());
    req.on("error", () => resolve());
  });

  if (tooBig) return json(res, 413, { error: "file_too_large", limit: INTAKE_MAX_BYTES });
  if (total === 0) return json(res, 400, { error: "empty_file" });

  const raw = Buffer.concat(chunks);
  const text = raw.toString("utf8");
  if (text.includes(String.fromCharCode(0xFFFD))) return json(res, 400, { error: "not_utf8", message: "文件不是合法 UTF-8" });

  const sha256 = createHash("sha256").update(raw).digest("hex");

  // 已登记判重：同一变体下相同内容不重复落盘
  mkdirSync(targetDir, { recursive: true });
  const existing: Array<{ source_record_id: string; path: string; sha256: string }> = [];
  for (const name of readdirSync(targetDir)) {
    if (!name.endsWith(".md")) continue;
    const full = join(targetDir, name);
    try {
      const hash = createHash("sha256").update(readFileSync(full)).digest("hex");
      existing.push({ source_record_id: name.replace(/^CHG-\d{3}-/, "SRC-"), path: `rulebook/sources/${variant}/${name}`, sha256: hash });
    } catch {
      // 读不了就跳过，不影响新文件写入
    }
  }
  const dupReason = duplicateSourceReason(
    existing.map((e, i) => ({ ...e, source_record_id: `SRC-${String(i + 1).padStart(6, "0")}`, bytes: 1, original_filename: "", origin: "upload" as const, received_at: new Date().toISOString(), received_by: "x", change_id: changeId, target_variant: variant })) as never[],
    sha256,
  );
  if (dupReason) return json(res, 409, { error: "duplicate_source", message: dupReason });

  // 原子写：临时文件 + rename
  const tmp = `${targetPath}.tmp`;
  writeFileSync(tmp, raw);
  renameSync(tmp, targetPath);

  // 登记源文件记录（供后续提取与证据锚点引用）
  const sourceRecord = {
    source_record_id: `SRC-${String(changeSeq).padStart(6, "0")}`,
    change_id: changeId,
    target_variant: variant,
    path: `rulebook/sources/${variant}/${safeName}`,
    original_filename: rawName,
    sha256,
    bytes: total,
    origin: "upload" as const,
    received_at: new Date().toISOString(),
    received_by: "local-user",
  };
  const recDir = join(kbRoot, ".rule-studio", "changes", "active", changeId);
  mkdirSync(recDir, { recursive: true });
  writeFileSync(join(recDir, "sources.json"), `${JSON.stringify([sourceRecord], null, 2)}
`);

  json(res, 200, { ok: true, change_id: changeId, source: sourceRecord });
}

/**
 * 按阶段选工具集（v1.2 FR-3.1）：
 * - 变体目录已有规则卡 → 现有 6 个 Rule Copilot 工具（读结构化规则集）
 * - 尚无卡（刚导入原始文档）→ Intake 工具（读原文 + 基座清单 + 匹配候选）
 * 两套不混用，避免模型在原始文档阶段假装已有变体快照。
 */
function toolsForVariant(kbRoot: string, variant: string) {
  const specsDir = join(kbRoot, "rulebook", "specs", "variants", variant);
  const hasCards = existsSync(specsDir) && readdirSync(specsDir, { withFileTypes: true }).some((d) => d.isDirectory());
  const domain = hasCards ? [...READ_ONLY_TOOLS, ASK_TOOL_SPEC] : [...createIntakeTools(kbRoot, variant), ASK_TOOL_SPEC];
  // 工作区文件工具两个阶段都可用：读资料 → 写产出，但写只到 workspace-files/output/
  return [...createWorkspaceTools(kbRoot), ...domain];
}

/** 默认 Change：工作台单会话场景下用一个固定 Change 承载 pending 与答案记录 */
const DEFAULT_CHANGE_ID = "CHG-001";
/** 快照代码版本：用于恢复时 stale 判定 */
const CODE_VERSION = "0.1.0";

/** GET /api/assistant/pending：列出仍在等待或待恢复的提问 */
function assistantPendingList(res: ServerResponse, kbRoot: string): void {
  const all = listPendingQuestions(kbRoot, DEFAULT_CHANGE_ID);
  const items = all
    .filter((q) => q.status === "pending" || q.status === "answered" || q.status === "resuming")
    .map((q) => ({
      question_id: q.question_id,
      status: q.status,
      questions: q.questions,
      created_at: q.created_at,
      answered_at: q.answered_at ?? null,
    }));
  json(res, 200, { change_id: DEFAULT_CHANGE_ID, pending: items });
}

/**
 * POST /api/assistant/answer：用户提交答案 → 写 AnswerRecord（唯一事实源）→ 恢复 Runtime。
 * 请求：{ question_id, answers: AskUserQuestionAnswer[], cancelled?: boolean, model?, session_id? }
 * 幂等：相同答案返回当前状态；不同答案 409；终态 409。
 */
function assistantAnswer(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): void {
  const questionId = typeof body.question_id === "string" ? body.question_id : "";
  if (!questionId) return json(res, 400, { error: "bad_question_id" });

  const pending = readPendingQuestion(kbRoot, DEFAULT_CHANGE_ID, questionId);
  if (!pending) return json(res, 404, { error: "question_not_found", question_id: questionId });

  const answersInput = Array.isArray(body.answers) ? body.answers : [];
  const cancelled = body.cancelled === true;
  const result: AskUserQuestionResult = {
    cancelled,
    answers: answersInput as AskUserQuestionResult["answers"],
  };

  const hash = createHash("sha256").update(answerContentHash(result)).digest("hex");
  const verdict = classifyAnswerSubmission(pending, hash);
  if (verdict === "conflict") {
    return json(res, 409, { error: "answer_conflict", message: "该问题已提交过不同答案，请先重开该问题" });
  }
  if (verdict === "terminal") {
    return json(res, 409, { error: "question_closed", status: pending.status });
  }
  if (verdict === "duplicate_same") {
    return json(res, 200, { ok: true, duplicate: true, status: pending.status, question_id: questionId });
  }

  const now = new Date().toISOString();
  // 1) 先落答案记录（唯一事实源），再推进状态
  const record = {
    answer_record_id: nextAnswerRecordId(kbRoot, DEFAULT_CHANGE_ID),
    question_id: questionId,
    change_id: DEFAULT_CHANGE_ID,
    result,
    answer_hash: hash,
    submitted_at: now,
    submitted_by: typeof body.submitted_by === "string" && body.submitted_by ? body.submitted_by.slice(0, 40) : "local-user",
  };
  appendAnswerRecord(kbRoot, record);

  const answered: PendingQuestion = {
    ...pending,
    status: "answered",
    revision: pending.revision + 1,
    answer_record_id: record.answer_record_id,
    answer_hash: hash,
    answered_at: now,
  };
  if (!tryUpdatePendingQuestion(kbRoot, answered)) {
    return json(res, 409, { error: "state_conflict", message: "状态已被其它请求推进，请刷新后重试" });
  }

  // 2) 校验快照可回放
  const snapshot = readMessageSnapshot(kbRoot, DEFAULT_CHANGE_ID, questionId);
  if (!snapshot) return json(res, 500, { error: "snapshot_missing", message: "找不到对话快照，无法恢复；请重新提问" });
  const reject = snapshotRejectReason(snapshot, answered);
  if (reject) {
    tryUpdatePendingQuestion(kbRoot, { ...answered, status: "stale", revision: answered.revision + 1, stale_reason: reject });
    return json(res, 409, { error: "snapshot_stale", message: reject });
  }

  // 3) 拿租约 → resuming
  const lease = bumpLease(answered.lease, "web", Date.now());
  const resuming: PendingQuestion = { ...answered, status: "resuming", revision: answered.revision + 1, lease };
  if (!tryUpdatePendingQuestion(kbRoot, resuming)) {
    return json(res, 409, { error: "lease_conflict", message: "另一个恢复任务正在处理该问题" });
  }

  // 4) 恢复执行：快照已含 assistant tool_calls，只追加 tool result
  const envelope = outcomeResult({ kind: "answered", result }, { questions: pending.questions });
  const resumedMessages: ChatMessage[] = [
    ...(snapshot.messages as ChatMessage[]),
    { role: "tool" as never, tool_call_id: pending.tool_call_id, name: ASK_USER_QUESTION_TOOL_NAME, content: JSON.stringify(envelope) } as never,
  ];

  let client;
  try {
    const model = typeof body.model === "string" && modelKeyPattern.test(body.model) ? body.model : undefined;
    const providers = requireProvidersConfig(kbRoot);
    client = createChatClient(resolveChatModel(model, { kbRoot, providersFile: providers.file }));
  } catch (e) {
    // 模型不可用：答案已存，状态停在 answered 等下次恢复
    tryUpdatePendingQuestion(kbRoot, { ...answered, lease: null } as PendingQuestion, lease.lease_token);
    return json(res, 503, { error: "assistant_unavailable", message: (e as Error).message });
  }

  const sessionId = pending.session_id;
  const runId = newRunId();
  const recorder = createRunRecorder({ kbRoot, runId, sessionId, variant, model: client.model });
  recorder.record({ type: "runtime_resumed", question_id: questionId });
  runAssistant(
    { messages: [] },
    {
      client,
      tools: toolsForVariant(kbRoot, variant),
      skills: createSkillProvider({ kbRoot }),
      audit: { root: kbRoot, sessionId },
      onEvent: (event) => recorder.record(event as unknown as { type: string }),
      resumeMessages: resumedMessages,
      resumeSkills: snapshot.loaded_skills,
      onAskUserQuestion: ({ toolCallId, args, messages, loadedSkills }) => {
        const qid = `PQ-${sessionId}-${Date.now().toString(36)}`;
        saveMessageSnapshot(kbRoot, DEFAULT_CHANGE_ID, qid, {
          messages,
          tool_call_id: toolCallId,
          code_version: pending.code_version,
          loaded_skills: loadedSkills,
        });
        recorder.record({ type: "checkpoint_saved", question_id: qid, skills: loadedSkills.map((s) => s.name) });
        savePendingQuestion(kbRoot, {
          ...pendingQuestionSchema.parse({
            ...pending,
            question_id: qid,
            tool_call_id: toolCallId,
            questions: args.questions,
            status: "pending",
            revision: 1,
            lease: null,
            answer_record_id: null,
            answer_hash: null,
            answered_at: null,
            completed_at: null,
            stale_reason: null,
            created_at: new Date().toISOString(),
            messages_path: `pending/${qid}.messages.json`,
          }),
        } as PendingQuestion);
        return { questionId: qid };
      },
    },
  )
    .then((r) => {
      recorder.finish(r.pendingQuestion ? "waiting_user" : "completed");
      const done: PendingQuestion = { ...resuming, status: "completed", revision: resuming.revision + 1, lease: null, completed_at: new Date().toISOString() };
      tryUpdatePendingQuestion(kbRoot, done, lease.lease_token);
      json(res, 200, {
        ok: true,
        question_id: questionId,
        run_id: runId,
        status: "completed",
        variant,
        text: r.text,
        claims: r.claims,
        pending_question: r.pendingQuestion ?? null,
        rounds: r.rounds,
        tool_calls: r.toolCalls,
      });
    })
    .catch((e: Error) => {
      recorder.finish("failed", { error: e.message });
      if (e instanceof SkillResumeError) {
        // Skill 在暂停期间变了：任务标记 stale，不静默用新版本继续
        tryUpdatePendingQuestion(
          kbRoot,
          { ...answered, status: "stale", revision: answered.revision + 1, lease: null, stale_reason: e.message } as PendingQuestion,
          lease.lease_token,
        );
        return json(res, 409, { error: "skill_stale", message: e.message, question_id: questionId });
      }
      // 恢复失败：状态回到 answered，可重试（租约已释放）
      tryUpdatePendingQuestion(kbRoot, { ...answered, lease: null } as PendingQuestion, lease.lease_token);
      json(res, 502, { error: "resume_failed", message: e.message.slice(0, 300), question_id: questionId });
    });
}

/**
 * POST /api/assistant/stream：与 /api/assistant 同一条 Runtime，只是把进度边跑边推。
 * 事件形如 data: {"type":"tool_start",...}

；结束时一条 {"type":"result",...}。
 * 模型不可用时还没写响应头，直接返回普通 JSON 503，客户端回退非流式请求。
 */
function assistantStream(res: ServerResponse, variant: string, body: Record<string, unknown>, kbRoot: string): void {
  const turns = Array.isArray(body.messages) ? body.messages : [];
  const messages = turns
    .filter((m): m is { role: string; content: string } =>
      typeof m === "object" && m !== null &&
      (((m as Record<string, unknown>).role === "user") || ((m as Record<string, unknown>).role === "assistant")) &&
      typeof (m as Record<string, unknown>).content === "string")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 4000) }));
  if (messages.length === 0) return json(res, 400, { error: "no_messages" });

  const title = typeof body.title === "string" ? body.title : undefined;
  const excerpt = typeof body.excerpt === "string" ? body.excerpt.slice(0, 60000) : undefined;
  const model = typeof body.model === "string" && modelKeyPattern.test(body.model) ? body.model : undefined;
  const sessionId = typeof body.session_id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.session_id)
    ? body.session_id
    : `AS-${Date.now().toString(36)}`;

  const startedAt = Date.now();
  const logAssistant = (status: number, extra: Record<string, unknown> = {}): void => {
    console.log(
      `[assistant] ${JSON.stringify({
        ts: new Date().toISOString(),
        status,
        variant,
        session: sessionId,
        messages: messages.length,
        ms: Date.now() - startedAt,
        stream: true,
        ...extra,
      })}`,
    );
  };

  let client;
  try {
    const providers = requireProvidersConfig(kbRoot);
    client = createChatClient(resolveChatModel(model, { kbRoot, providersFile: providers.file }));
  } catch (e) {
    if (e instanceof ChatModelUnavailable) {
      logAssistant(503, { error: "assistant_unavailable" });
      return json(res, 503, { error: "assistant_unavailable", message: e.message });
    }
    throw e;
  }

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  const send = (payload: unknown): void => {
    res.write(`data: ${JSON.stringify(payload)}

`);
  };
  const runId = newRunId();
  const recorder = createRunRecorder({ kbRoot, runId, sessionId, variant, model: client.model });
  send({ type: "start", session_id: sessionId, run_id: runId, model: client.model, model_key: client.modelKey });

  const question = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  runAssistant(
    { messages },
    {
      client,
      tools: toolsForVariant(kbRoot, variant),
      skills: createSkillProvider({ kbRoot }),
      audit: { root: kbRoot, sessionId },
      context: { ...(title ? { title } : {}), ...(excerpt ? { excerpt } : {}) },
      onEvent: (event) => {
        // 先落盘再推送：界面刷新/重连能补回同一条时间线
        recorder.record(event as unknown as { type: string });
        send(event);
      },
      onAskUserQuestion: ({ toolCallId, args, messages, loadedSkills }) => {
        const qid = `PQ-${sessionId}-${Date.now().toString(36)}`;
        const now = new Date().toISOString();
        saveMessageSnapshot(kbRoot, DEFAULT_CHANGE_ID, qid, {
          messages,
          tool_call_id: toolCallId,
          code_version: CODE_VERSION,
          loaded_skills: loadedSkills,
        });
        recorder.record({ type: "checkpoint_saved", question_id: qid, skills: loadedSkills.map((s) => s.name) });
        savePendingQuestion(kbRoot, {
          question_id: qid,
          change_id: DEFAULT_CHANGE_ID,
          session_id: sessionId,
          tool_call_id: toolCallId,
          questions: args.questions,
          status: "pending",
          revision: 1,
          lease: null,
          answer_record_id: null,
          answer_hash: null,
          messages_path: `pending/${qid}.messages.json`,
          snapshot_has_assistant_call: true,
          schema_version: 1,
          code_version: CODE_VERSION,
          created_at: now,
          answered_at: null,
          completed_at: null,
          stale_reason: null,
          target_variant: variantPattern.test(variant) ? variant : "hangzhou",
        } as PendingQuestion);
        // 立即推给前端展示卡片，不必等 result
        send({
          type: "pending_question",
          question_id: qid,
          tool_call_id: toolCallId,
          questions: args.questions,
        });
        return { questionId: qid };
      },
      preRetrieval: async () => {
        const query = keywordOf(question);
        const hits = searchRules({ variant, query, limit: 8 }, { root: kbRoot });
        const configs = getConfig({ variant, query, include_base_fallback: true }, { root: kbRoot });
        return [
          { tool: "search_rules", result: hits },
          { tool: "get_config", result: configs },
        ];
      },
    },
  )
    .then((result) => {
      recorder.finish(result.pendingQuestion ? "waiting_user" : "completed");
      logAssistant(200, {
        mode: result.mode,
        rounds: result.rounds,
        tools: result.toolCalls.map((t) => t.name),
        tool_failures: result.toolCalls.filter((t) => !t.ok).map((t) => `${t.name}:${t.code}`),
        grounded: result.grounded,
        claims: result.claims.length,
        budget_exceeded: result.budgetExceeded,
        run: runId,
      });
      send({
        type: "result",
        ok: true,
        run_id: runId,
        variant,
        session_id: sessionId,
        model: client.model,
        model_key: client.modelKey,
        text: result.text,
        claims: result.claims,
        grounded: result.grounded,
        mode: result.mode,
        rounds: result.rounds,
        tool_calls: result.toolCalls,
        injected_ids: result.injectedIds.slice(0, 40),
        budget_exceeded: result.budgetExceeded,
        loaded_skills: result.loadedSkills,
        ...(result.pendingQuestion ? { pending_question: result.pendingQuestion } : {}),
      });
      res.end();
    })
    .catch((e: Error) => {
      recorder.finish("failed", { error: e.message });
      logAssistant(502, { error: "assistant_failed", message: e.message.slice(0, 200) });
      send({ type: "error", error: "assistant_failed", message: e.message, run_id: runId });
      res.end();
    });
}

/** 可改段落：变体自有且未被数值/公式锁定的片段 */
function editCandidates(document: {
  blocks: Array<{ content: Array<{ segment_id: string; text: string; lineage: string; editable: boolean }> }>;
}) {
  const out: Array<{ segment_id: string; preview: string; text: string }> = [];
  for (const block of document.blocks) {
    for (const seg of block.content) {
      const own = seg.lineage === "modified" || seg.lineage === "added";
      if (!own || !seg.editable) continue;
      out.push({ segment_id: seg.segment_id, preview: seg.text.slice(0, 60), text: seg.text });
    }
  }
  return out;
}

/**
 * POST /api/assistant/edit：让模型挑一段并给出改写，服务端校验后只返回提案。
 * 这里不写盘；应用仍走 POST /api/apply（同一套权限矩阵与事务）。
 */
function assistantEdit(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): void {
  const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) return json(res, 400, { error: "no_instruction" });
  const document = loadDocument(kbRoot, variant);
  if (!document) return json(res, 404, { error: "document_not_found" });

  const candidates = editCandidates(document as never);
  const wanted = typeof body.segment_id === "string" ? body.segment_id : "";
  const pool = wanted ? candidates.filter((c) => c.segment_id === wanted) : candidates;
  if (pool.length === 0) return json(res, 409, { error: "no_editable_segment" });

  const providers = requireProvidersConfig(kbRoot);
  proposeEdit({
    instruction,
    candidates: pool.map((c) => ({ segment_id: c.segment_id, preview: c.preview })),
    kbRoot,
    providersFile: providers.file,
  })
    .then(({ proposal, model }) => {
      const before = pool.find((c) => c.segment_id === proposal.segment_id)?.text ?? "";
      if (proposal.after_text === before) {
        return json(res, 409, { ok: false, error: "no_change", message: "模型给回的文本与原文一致" });
      }
      // 防截断/防漏引用：篇幅、反引号配对、规则 ID 集合都必须与原文一致
      const problems: string[] = [];
      if (proposal.after_text.length < before.length * 0.5) {
        problems.push("篇幅只有原文的 " + Math.round((proposal.after_text.length / before.length) * 100) + "%");
      }
      const ticks = (v: string) => (v.match(/`/g) ?? []).length;
      if (ticks(proposal.after_text) !== ticks(before)) {
        problems.push("反引号数量不一致（原文 " + ticks(before) + "，提案 " + ticks(proposal.after_text) + "）");
      }
      const refRe = /(?:HJ|XS)-[A-Z0-9]+(?:-[A-Z0-9]+)*/g;
      const beforeRefs = new Set(before.match(refRe) ?? []);
      const afterRefs = new Set(proposal.after_text.match(refRe) ?? []);
      const missing = [...beforeRefs].filter((r) => !afterRefs.has(r));
      const added = [...afterRefs].filter((r) => !beforeRefs.has(r));
      if (missing.length) problems.push("漏掉引用 " + missing.join("、"));
      if (added.length) problems.push("凭空新增引用 " + added.join("、"));
      if (problems.length) {
        return json(res, 422, {
          ok: false,
          error: "bad_proposal",
          message: "提案不可用：" + problems.join("；") + "。请重试或换个说法。",
        });
      }
      return json(res, 200, {
        ok: true,
        model,
        variant,
        segment_id: proposal.segment_id,
        before,
        after: proposal.after_text,
        reason: proposal.reason,
      });
    })
    .catch((e: Error) => {
      if (e instanceof AssistantUnavailable) return json(res, 503, { error: "assistant_unavailable", message: e.message });
      if (e instanceof EditProposalError) return json(res, 422, { error: "bad_proposal", message: e.message });
      return json(res, 502, { error: "assistant_failed", message: e.message });
    });
}

export { viewerHtml };
