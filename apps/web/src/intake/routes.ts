// Intake 路由处理：1.x 页面与状态、3.1 作答、5.1/5.2 提案计划与生成
//
// 边界（评审 §4 三层）：本文件只做「HTTP 装配 + 调节点」，不写业务规则、不碰状态文件；
// 状态的唯一写入口是 status/writers，页面状态由 status/projection 投影得出。
// app.ts 保留 URL 表（唯一的路径真源），这里只认 branch 名字，不重复解析 URL。
import type { IncomingMessage, ServerResponse } from "node:http";

import { json, text } from "../http-response.ts";
import { readExtraction } from "./shared/extraction.ts";
import { idPrefixOf, runExtraction } from "./step-2-analyze/index.ts";
import type { ExtractionProgressEvent } from "./step-2-analyze/events.ts";
import { makeExtractionStatusSink } from "./status/writers.ts";
import { listSourceFiles } from "./shared/source.ts";
import { createVariantSkeleton } from "../variant-create.ts";
import { listWorkspaces } from "../workspaces-store.ts";
import { importXspecAssets } from "../../../cli/src/xspec-assets.ts";
import { DEFAULT_CLARIFY_ROOT } from "../xspec-intake/clarify.ts";

import { canVisit, defaultStep, isIntakeStep } from "./registry.ts";
import { stepStates } from "./steps.ts";
import { intakeHtml } from "./index.ts";
import { readStatus } from "./status/store.ts";
import { projectTask, readContext } from "./status/projection.ts";
import { taskForVariant, touch } from "./status/navigation.ts";
import { recordConfirm, recordNames, recordRecommend, recordUpload } from "./status/writers.ts";

import { listInbox, removeInboxDoc, saveInboxDoc } from "./step-1-upload/1-upload-doc/index.ts";
import { BASELINE_CLIENT_JS } from "./step-1-upload/2-recommend-baseline/client.ts";
import { baselineAssetsReady, baselineOptions, recommendBaseline } from "./step-1-upload/2-recommend-baseline/index.ts";
import { confirmBaseline } from "./step-1-upload/4-confirm-baseline/index.ts";
import { writeAnswer } from "./step-3-confirm/1-answer/index.ts";
import { syncCoverageFromAnswers } from "./step-3-confirm/1-answer/coverage.ts";
import { buildProposalPlan } from "./step-5-proposals/1-plan/index.ts";
import { readProposalBody, updateProposalBody } from "../proposals/edit-body.ts";
import { readProposal } from "../proposals/store.ts";
import { generateProposals } from "./step-5-proposals/2-generate/index.ts";

/** 模型键 modelKey（provider/model）：与其它模型入口同一形状 */
const MODEL_KEY = /^[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9._/-]{1,100}$/;

/** 五步 id ↔ 序号（touch 用序号，页面用 id） */
const STEP_NO: Readonly<Record<string, 1 | 2 | 3 | 4 | 5>> = {
  upload: 1,
  analyze: 2,
  confirm: 3,
  requirements: 4,
  proposals: 5,
};

/* ---------------- 读：页面与状态 ---------------- */

export interface IntakePageOptions {
  localFonts: boolean;
  /** 工作区里全部非基座变体（下拉可切换） */
  variants: readonly string[];
  workspaceName?: string;
  /** 1.4 确认后改名用；由 app.ts 注入（工作区库不在 intake 层） */
  renameWorkspaceName?: (kbRoot: string, name: string) => void;
}

/**
 * 页面：算五步状态（唯一判据 = 投影）→ 越权重定向 → 记 lastVisited → 渲染。
 * 不再写旧 intake.json（它只留给 migration 读一次）。
 */
export function intakePage(res: ServerResponse, kbRoot: string, url: URL, opts: IntakePageOptions): void {
  const targets = opts.variants.filter((v) => v !== "hangzhou");
  const requested = url.searchParams.get("v") ?? "";
  const variant = requested && targets.includes(requested) ? requested : targets[0] ?? opts.variants[0] ?? "xiaoshan";

  const states = stepStates(kbRoot, variant);
  const rawStep = url.pathname.replace(/^\/intake\/?/, "").replace(/\.html$/, "");
  const wanted = isIntakeStep(rawStep) ? rawStep : defaultStep(states);
  const verdict = canVisit(states, wanted);
  if (!verdict.ok) {
    res.writeHead(303, { location: `/intake/${verdict.fallback}?blocked=${encodeURIComponent(wanted)}` });
    res.end();
    return;
  }

  // 记用户访问位置（lastVisited），不动 subs；失败不影响页面
  void touch(kbRoot, taskForVariant(kbRoot, variant), STEP_NO[wanted] ?? 1).catch(() => {});
  text(
    res,
    200,
    intakeHtml({
      localFonts: opts.localFonts,
      step: wanted,
      states,
      variant,
      variants: targets.length > 0 ? [...targets] : [variant],
      ...(opts.workspaceName ? { workspaceName: opts.workspaceName } : {}),
    }),
    "text/html; charset=utf-8",
  );
}

/** 旧路由：判定基线是第 1 步的一部分 */
export function intakeBaselineRedirect(res: ServerResponse): void {
  res.writeHead(303, { location: "/intake/upload" });
  res.end();
}

/** 第 1 步浏览器脚本 */
export function intakeBaselineJs(res: ServerResponse): void {
  res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
  res.end(BASELINE_CLIENT_JS);
}

export function intakeBaselineOptions(res: ServerResponse, kbRoot: string): void {
  json(res, 200, { ...baselineOptions(kbRoot), assets: baselineAssetsReady(kbRoot) });
}

/** 任务状态：页面加载时读 1.2/1.3 已存结果，刷新不丢 */
export function intakeStatus(res: ServerResponse, kbRoot: string, url: URL): void {
  const taskId = url.searchParams.get("task") ?? "draft";
  const file = readStatus(kbRoot);
  const task = file.tasks[taskId];
  if (!task) return json(res, 200, { ok: true, task: null, revision: file.revision });
  const projected = projectTask(task, readContext(kbRoot, task));
  return json(res, 200, {
    ok: true,
    revision: file.revision,
    task: { taskId, subs: projected.subs, lastVisited: projected.lastVisited, resume: projected.resume, summary: projected.summary, activeRun: projected.task.activeRun },
  });
}

export function intakeInbox(res: ServerResponse, kbRoot: string): void {
  json(res, 200, { files: listInbox(kbRoot) });
}

export function intakePlan(res: ServerResponse, kbRoot: string, variant: string): void {
  json(res, 200, buildProposalPlan(kbRoot, variant));
}

/* ---------------- 写：1.x ---------------- */

/** 第 1 步上传（原始字节体）：只落 _inbox，不绑定玩法 */
export async function intakeInboxUpload(req: IncomingMessage, res: ServerResponse, kbRoot: string): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const rawName = String(req.headers["x-file-name"] ?? "");
  try {
    const saved = saveInboxDoc(kbRoot, { fileName: rawName ? decodeURIComponent(rawName) : "需求文档.md", bytes: Buffer.concat(chunks) });
    // 新上传重置 draft：旧 1.2/1.3 判的是上一篇，作废。写失败不拦上传，响应里告知
    const status = await recordUpload(kbRoot);
    json(res, 200, { ok: true, file: saved, ...(status.warning ? { statusWarning: status.warning } : {}) });
  } catch (e) {
    json(res, 400, { error: "inbox_failed", message: (e as Error).message });
  }
}

export function intakeInboxDelete(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): void {
  const file = typeof body.file === "string" ? body.file : "";
  if (!file) return json(res, 400, { error: "bad_file", message: "缺少 file" });
  try {
    removeInboxDoc(kbRoot, file);
    return json(res, 200, { ok: true, file });
  } catch (e) {
    return json(res, 400, { error: "delete_failed", message: (e as Error).message });
  }
}

/** 1.2 判定基线：模型只从候选里挑一个；结果落盘（刷新不重调模型） */
export async function intakeRecommend(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): Promise<void> {
  const file = typeof body.file === "string" ? body.file : "";
  if (!file) return json(res, 400, { error: "bad_file", message: "请选择一篇原文" });
  try {
    const result = await recommendBaseline(kbRoot, {
      fileName: file,
      ...(typeof body.model === "string" && MODEL_KEY.test(body.model) ? { modelKey: body.model } : {}),
    });
    const saved = await recordRecommend(kbRoot, result, {
      status: result.recommended ? "done" : "failed",
      ...(result.recommended ? {} : { error: { message: (result.problems ?? []).join("；") || "模型没有给出可用基线" } }),
    });
    json(res, 200, { ...result, ...(saved.warning ? { statusWarning: saved.warning } : {}) });
  } catch (e) {
    json(res, 400, { error: "baseline_failed", message: (e as Error).message });
  }
}

/** 1.3 名称自动保存（防抖由页面做） */
export async function intakeNames(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): Promise<void> {
  const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim().slice(0, 60) : "";
  const gameSlug = typeof body.gameSlug === "string" ? body.gameSlug.trim().toLowerCase().slice(0, 20) : "";
  const taskId = typeof body.task === "string" && body.task ? body.task : "draft";
  const saved = await recordNames(kbRoot, workspaceName, gameSlug, taskId);
  json(res, saved.ok ? 200 : 500, { ok: saved.ok, ...(saved.warning ? { message: saved.warning } : {}) });
}

/** 1.4 确认建玩法：产物与状态分两段，状态失败可原样重试（confirmBaseline 幂等） */
export async function intakeConfirm(
  res: ServerResponse,
  kbRoot: string,
  body: Record<string, unknown>,
  deps: { renameWorkspaceName?: (kbRoot: string, name: string) => void } = {},
): Promise<void> {
  const file = typeof body.file === "string" ? body.file : "";
  const game = typeof body.game === "string" ? body.game : "";
  const baseline = typeof body.baseline === "string" ? body.baseline : "";
  if (!file || !game || !baseline) return json(res, 400, { error: "bad_body", message: "需要 file / game / baseline" });

  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  let result: ReturnType<typeof confirmBaseline>;
  try {
    result = confirmBaseline(kbRoot, { fileName: file, game, baseline, ...(displayName ? { displayName } : {}) });
    // 工作区名由第 1 步给定：先占位的「未命名玩法」在这里改成用户填的名字
    if (displayName) deps.renameWorkspaceName?.(kbRoot, displayName);
  } catch (e) {
    return json(res, 400, { error: "confirm_failed", message: (e as Error).message });
  }
  try {
    await recordConfirm(kbRoot, {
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
  json(res, 200, { ok: true, ...result, ...(displayName ? { workspaceName: displayName } : {}) });
}

/** 缺知识库/技能时的一键拷入（从 xc-spec-clarify 拷 knowledge/ 与 .opencode/skills） */
export function intakeKnowledgeImport(res: ServerResponse, kbRoot: string): void {
  try {
    const source = process.env.RULE_STUDIO_CLARIFY_ROOT ?? process.env.XSPEC_PROJECT_ROOT ?? DEFAULT_CLARIFY_ROOT;
    const result = importXspecAssets({ from: source, to: kbRoot });
    console.log(`[intake] 已拷入口径资产：${result.copied.join("、") || "(已存在跳过)"}（${result.files} 文件）`);
    json(res, 200, { ok: true, ...result });
  } catch (e) {
    json(res, 400, { error: "import_failed", message: (e as Error).message });
  }
}

/** 第 1 步「＋新建玩法」：建最小骨架（幂等） */
export function intakeCreateVariant(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): void {
  const name = typeof body.variant === "string" ? body.variant : "";
  if (!name) return json(res, 400, { error: "bad_variant", message: "请提供玩法名" });
  try {
    const result = createVariantSkeleton(kbRoot, name);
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

/* ---------------- 写：3.1 / 5.1-5.2 ---------------- */

/** 3.1 记录一条问题回答（键用需求 ID，重新提取后不会错位） */
export async function intakeAnswer(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): Promise<void> {
  // change_id：显式传入优先；否则从最新提取产物推断（前端不需要知道 Change 号）
  const earliest = readExtraction(kbRoot);
  const changeId =
    typeof body.change_id === "string" && /^CHG-\d{3}$/.test(body.change_id) ? body.change_id : earliest?.change_id ?? "CHG-001";
  const key =
    typeof body.key === "string" && body.key.trim()
      ? body.key.trim().slice(0, 64)
      : typeof body.index === "number" && body.index >= 0
        ? `idx:${Math.floor(body.index)}`
        : "";
  if (!key) return json(res, 400, { error: "bad_key", message: "缺少 key 或 index" });
  const INTENT_ACTIONS = ["inherit", "modify", "add", "not_applicable", "rewrite", "pending"] as const;
  const rawAction = typeof body.action === "string" ? body.action : "";
  const action = (INTENT_ACTIONS as readonly string[]).includes(rawAction)
    ? (rawAction as (typeof INTENT_ACTIONS)[number])
    : undefined;
  const answers = writeAnswer(kbRoot, changeId, key, {
    ...(action ? { action } : {}),
    choice: typeof body.choice === "string" ? body.choice.slice(0, 200) : "",
    ...(typeof body.note === "string" && body.note.trim() ? { note: body.note.trim().slice(0, 500) } : {}),
    skipped: body.skipped === true || action === "pending",
    answered_at: new Date().toISOString(),
  });
  json(res, 200, { ok: true, answers });
}

/** 5.2 生成提案 + 同步覆盖矩阵（not_applicable 也要有账） */
export async function intakeGenerate(res: ServerResponse, kbRoot: string, variant: string): Promise<void> {
  try {
    const result = await generateProposals(kbRoot, variant);
    const coverage = syncCoverageFromAnswers(kbRoot, variant);
    json(res, 200, { ok: true, ...result, coverage });
  } catch (e) {
    json(res, 500, { error: "generate_failed", message: (e as Error).message });
  }
}

/** 工作区列表（页面壳要用当前工作区的名字与变体） */
export function intakeWorkspaceContext(kbRoot: string, env: Parameters<typeof listWorkspaces>[0]): { variants: string[]; workspaceName?: string } {
  const current = listWorkspaces(env).find((w) => w.current);
  return { variants: current?.variants ?? [], ...(current?.name ? { workspaceName: current.name } : {}) };
}

/* ---------------- 写：2.2 提取（HTTP 传输，不含编排） ---------------- */

/** 变体名：与 URL 表同一形状 */
const VARIANT = /^[a-z][a-z0-9-]*$/;

const CHANGE_ID = /^CHG-\d{3}$/;
const SOURCE_RECORD = /^SRC-\d{6}$/;

interface ExtractParams {
  sourcePath: string;
  changeId: string;
  sourceRecordId: string;
  model?: string;
  maxChunks?: number;
}

function parseExtractParams(kbRoot: string, variant: string, body: Record<string, unknown>, maxChunkCap: number): ExtractParams | undefined {
  const sources = listSourceFiles(kbRoot, variant);
  if (sources.length === 0) return undefined;
  return {
    sourcePath: typeof body.source_path === "string" ? body.source_path : sources[0]!.path,
    changeId: typeof body.change_id === "string" && CHANGE_ID.test(body.change_id) ? body.change_id : "CHG-001",
    sourceRecordId:
      typeof body.source_record_id === "string" && SOURCE_RECORD.test(body.source_record_id) ? body.source_record_id : "SRC-000001",
    ...(typeof body.model === "string" && MODEL_KEY.test(body.model) ? { model: body.model } : {}),
    ...(typeof body.max_chunks === "number" && body.max_chunks > 0 ? { maxChunks: Math.min(body.max_chunks, maxChunkCap) } : {}),
  };
}

/**
 * POST /api/variant/:variant/extract/stream：SSE 版提取
 *
 * 事件：start / chunk_start / chunk_done / chunk_error / assembling / done / error
 * 为什么单独一个端点：提取要跑 20-60 秒，阻塞请求期间用户只能看到一句话，
 * 不知道卡在哪一段、有没有报错。
 */
export async function intakeExtractStream(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): Promise<void> {
  if (!VARIANT.test(variant)) return json(res, 400, { error: "bad_variant" });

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

  const params = parseExtractParams(kbRoot, variant, body, 40);
  if (!params) {
    send({ type: "error", message: `变体 ${variant} 下没有已登记的源文件，请先导入` });
    res.end();
    return;
  }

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
      changeId: params.changeId,
      sourceRecordId: params.sourceRecordId,
      sourcePath: params.sourcePath,
      idPrefix: idPrefixOf(variant),
      ...(params.model ? { model: params.model } : {}),
      ...(params.maxChunks ? { maxChunks: params.maxChunks } : {}),
      onProgress: (event: ExtractionProgressEvent) => {
        statusSink(event).catch((e: Error) => console.error(`[intake] 状态写盘失败（不影响分析）：${e.message}`));
        send(event);
      },
    });
    // done 事件已由 runExtraction 发出，这里补一个汇总方便前端收口
    send({
      type: "result",
      ok: true,
      model: result.model,
      change_id: params.changeId,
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
export async function intakeExtract(res: ServerResponse, kbRoot: string, variant: string, body: Record<string, unknown>): Promise<void> {
  if (!VARIANT.test(variant)) return json(res, 400, { error: "bad_variant" });

  const params = parseExtractParams(kbRoot, variant, body, 20);
  if (!params) {
    return json(res, 400, { error: "no_source", message: "变体 " + variant + " 下没有已登记的源文件，请先导入" });
  }
  try {
    const result = await runExtraction({
      kbRoot,
      variant,
      changeId: params.changeId,
      sourceRecordId: params.sourceRecordId,
      sourcePath: params.sourcePath,
      idPrefix: idPrefixOf(variant),
      ...(params.model ? { model: params.model } : {}),
      ...(params.maxChunks ? { maxChunks: params.maxChunks } : {}),
    });
    json(res, 200, {
      ok: true,
      model: result.model,
      change_id: params.changeId,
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

/* ---------------- 写：5.3 补槽位（HTTP 适配） ---------------- */

/** GET /api/proposals/:id/body：给编辑器预填（带 revision，前端提交时回传做乐观并发） */
export function proposalBodyGet(res: ServerResponse, kbRoot: string, id: string): void {
  const proposal = readProposal(kbRoot, id);
  const body = readProposalBody(kbRoot, id);
  if (!proposal || body === undefined) return json(res, 404, { error: "no_body" });
  json(res, 200, { id, body, revision: proposal.revision });
}

/** POST /api/proposals/:id/body：写回正文 */
export async function proposalBodyUpdate(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): Promise<void> {
  const text = typeof body.body === "string" ? body.body : "";
  // 传了但类型错 → 400，不能静默降级成「不校验」
  if ("expected_revision" in body && body.expected_revision !== undefined) {
    const raw = body.expected_revision;
    if (!(typeof raw === "number" && Number.isInteger(raw) && raw >= 0)) {
      return json(res, 400, { error: "bad_request", message: "expected_revision 必须是非负整数（不传表示不校验）" });
    }
  }
  const expected = typeof body.expected_revision === "number" ? body.expected_revision : undefined;
  const result = await updateProposalBody(kbRoot, id, text, expected);
  if (!result.ok) {
    return json(res, result.status, {
      error: result.error,
      ...(result.message ? { message: result.message } : {}),
      ...(result.current ? { current_revision: result.current.revision, current_body: (result.current.input as { content?: { body?: string } }).content?.body } : {}),
    });
  }
  json(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined } });
}
