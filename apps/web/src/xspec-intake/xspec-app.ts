// xspec Intake 服务器装配
//
// 独立于麻将版 app.ts 的理由：两边的数据根、路由语义、产物格式完全不同。
// 复用只发生在「同源写保护 / 只监听 127.0.0.1 / 静态资源服务」这些与领域无关的薄层，
// 一旦把 xspec 塞进 app.ts，麻将的 /api/variant/* 与 xspec 的 /api/xspec/* 会互相污染。
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { hostAllowed } from "../app.ts";
import { baselineCandidates, listStageFiles, scanKnowledge } from "./knowledge.ts";
import { baselineView, confirmBaseline, readBaseline, writeBaseline } from "./baseline.ts";
import { readAtomWorkspace, readAtomsText, saveAtoms } from "./atoms.ts";
import { buildQuestionBoard, parseQuestions, readAnswers, saveAnswers, type AnswerSubmission } from "./questions.ts";
import { commitCards, existingStageFiles, parseCandidates, planCommit, type CommitPlan } from "./cards.ts";
import { runBaselineCandidates, runCheckCards } from "./check.ts";
import { analyzeWithModel } from "./ai.ts";
import { readAtomWorkspace as readAtomsWs } from "./atoms.ts";
import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";
import { escapeHtml, xspecPageHtml } from "./page.ts";
import { computeXspecSteps, fallbackStep, isXspecStep, type XspecStep } from "./progress.ts";
import { createSession, readSession } from "./session.ts";
import { INTAKE_MAX_BYTES, listUploadedSources, saveUploadedSource } from "./upload.ts";

const NO_STORE = { "cache-control": "no-store, must-revalidate" } as const;

function json(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
}

function html(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
}

/**
 * 静态资源根：源码运行与 Bun 单文件（解到 RULE_STUDIO_STATIC_DIR）都成立。
 * 本文件在 xspec-intake/ 子目录，因此源码运行时要上跳一层到 apps/web/src（与 app.ts 同级）。
 */
const staticRoot = process.env.RULE_STUDIO_STATIC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const fontsDir = join(staticRoot, "fonts");

export interface XspecServerOptions {
  /** xspec 项目根（含 knowledge/ 与 .opencode/skills/xspec-structure-diff/） */
  projectRoot: string;
  allowedHosts?: string[];
}

/**
 * 写请求守卫：同源 + 自定义头（与麻将工作台同一套约束）。
 *
 * 不 import app.ts 的实现是因为它的 handleWrite 绑定了麻将上下文；
 * 安全判据本身必须一致，因此规则只写一次在这两个函数里，改一处要两边同步。
 */
function writeGuard(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.headers["x-rule-studio"] !== "1") {
    json(res, 403, { error: "missing_csrf_header", hint: "写入请求必须带 X-Rule-Studio: 1" });
    return false;
  }
  const origin = req.headers.origin;
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      json(res, 403, { error: "bad_origin" });
      return false;
    }
    if (originHost.toLowerCase() !== (req.headers.host ?? "").toLowerCase()) {
      json(res, 403, { error: "cross_origin_denied" });
      return false;
    }
  }
  return true;
}

async function readJsonBody(req: IncomingMessage, limit = 64 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += (chunk as Buffer).length;
    if (total > limit) throw new XspecPathError("body_too_large", `请求体超过 ${limit} 字节`);
    chunks.push(chunk as Buffer);
  }
  if (total === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

export function createXspecServer(options: XspecServerOptions): Server {
  const root = options.projectRoot;

  // 回调声明成 async：候选/检查要 spawn 脚本，handler 内部 await；抛错统一兜成 500
  const server = createServer(async (req, res) => {
    try {
    const port = (server.address() as { port: number } | null)?.port ?? 0;
    const allowed = (options.allowedHosts ?? [`127.0.0.1:${port}`, `localhost:${port}`]).map((h) => h.toLowerCase());
    if (!hostAllowed(req.headers.host, allowed)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Host 不被允许");
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

    if (req.method === "POST") {
      if (!writeGuard(req, res)) return;
      // 上传走原始字节体，必须在 JSON 解析之前分流
      if (url.pathname === "/api/xspec/intake/upload") {
        handleUpload(req, res, url, root).catch((e: Error) => {
          if (!res.headersSent) json(res, 500, { error: "upload_failed", message: e.message });
        });
        return;
      }
      handlePost(req, res, url, root).catch((e: Error) => {
        const status = e instanceof XspecPathError ? 400 : 500;
        json(res, status, { error: (e as XspecPathError).code ?? "internal_error", message: e.message });
      });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "content-type": "text/plain; charset=utf-8", allow: "GET, HEAD, POST" });
      res.end("只支持 GET / POST");
      return;
    }

    const path = url.pathname;

    /* ---------- 静态资源 ---------- */
    if (path === "/fonts.css") {
      const file = join(fontsDir, "fonts.css");
      if (!existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "text/css; charset=utf-8", ...NO_STORE });
      res.end(readFileSync(file));
      return;
    }
    if (path.startsWith("/fonts/")) {
      // 只接受 Google 的哈希文件名：无斜杠、无点号穿越（与 app.ts 同一判据）
      const name = path.slice("/fonts/".length);
      const file = join(fontsDir, name);
      if (!/^[A-Za-z0-9_-]+\.woff2$/.test(name) || !existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" });
      res.end(readFileSync(file));
      return;
    }

    /* ---------- API ---------- */
    if (path === "/api/xspec/intake/library") {
      const scan = scanKnowledge(root);
      const candidates = baselineCandidates(scan);
      return json(res, 200, {
        root,
        libraries: scan.libraries,
        problems: scan.problems,
        baseline: {
          full: candidates.full.map((l) => l.name),
          variants: candidates.variants.map((l) => l.name),
          rejected: candidates.rejected,
        },
      });
    }

    if (path === "/api/xspec/intake/state") {
      const game = url.searchParams.get("game") ?? undefined;
      try {
        return json(res, 200, computeXspecSteps(root, game));
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "state_error", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/atoms") {
      const game = url.searchParams.get("game") ?? "";
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        const ws = readAtomWorkspace(root, game);
        return json(res, 200, { ...ws, text: readAtomsText(root, game) ?? null });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "atoms_error", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/candidates") {
      const game = url.searchParams.get("game") ?? "";
      const stage = url.searchParams.get("stage") ?? "";
      if (!game || !stage) return json(res, 400, { error: "missing_params", message: "需要 game 与 stage" });
      try {
        const run = await runBaselineCandidates(root, game, stage);
        return json(res, 200, { ...run, candidates: run.markdown ? parseCandidates(run.markdown) : [] });
      } catch (e) {
        return json(res, 400, { error: "candidates_failed", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/questions") {
      const game = url.searchParams.get("game") ?? "";
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        const file = resolveInside(root, `${xspecPaths.diffDir(game)}/questions.md`);
        const parsed = existsSync(file) ? parseQuestions(readFileSync(file, "utf8")) : { questions: [], raw: "" };
        return json(res, 200, buildQuestionBoard(parsed, readAnswers(root, game)));
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "questions_error", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/check") {
      const game = url.searchParams.get("game") ?? "";
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        const run = await runCheckCards(root, game);
        return json(res, 200, run);
      } catch (e) {
        return json(res, 400, { error: "check_failed", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/baseline") {
      const game = url.searchParams.get("game") ?? "";
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        const scan = scanKnowledge(root);
        const view = baselineView(scan, game);
        return json(res, 200, { ...view, current: view.current ?? readBaseline(root, game) ?? null });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "baseline_error", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/sources") {
      const game = url.searchParams.get("game") ?? "";
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        return json(res, 200, { game, sources: listUploadedSources(root, game), maxBytes: INTAKE_MAX_BYTES });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "bad_game", message: (e as Error).message });
      }
    }

    if (path === "/api/xspec/intake/files") {
      const lib = url.searchParams.get("lib") ?? "";
      try {
        return json(res, 200, { library: lib, files: listStageFiles(root, lib) });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "bad_library", message: (e as Error).message });
      }
    }

    /* ---------- 页面 ---------- */
    if (path === "/" || path === "/intake" || path === "/intake.html" || path.startsWith("/intake/")) {
      const rawStep = path.startsWith("/intake/") ? path.slice("/intake/".length) : "";
      const game = url.searchParams.get("game") ?? undefined;
      const state = computeXspecSteps(root, game);
      const wanted: XspecStep = rawStep && isXspecStep(rawStep) ? rawStep : "select";
      // 没带 game 访问具体步骤：不静默跳回第 1 步（那样看起来像"点击没生效"），
      // 而是把已存在的会话列出来让人选一个继续，避免用户以为流程丢了。
      if (rawStep && isXspecStep(rawStep) && rawStep !== "select" && !game) {
        const sessions = listExistingSessions(root);
        return html(
          res,
          200,
          pickSessionHtml({ step: rawStep, sessions, projectRoot: root }),
        );
      }
      const step = fallbackStep(state, wanted);
      if (step !== wanted) {
        const q = new URLSearchParams({ blocked: wanted });
        if (game) q.set("game", game);
        res.writeHead(303, { location: `/intake/${step}?${q.toString()}` });
        res.end();
        return;
      }
      const scan = scanKnowledge(root);
      // 基线候选常驻：没有会话也要能先看清有哪些知识库可选（确认时才需要目标玩法）
      const baseline = baselineView(scan, game ?? "");
      const atomsView = game ? readAtomsWs(root, game) : undefined;
      const questionsFile = game ? resolveInside(root, `${xspecPaths.diffDir(game)}/questions.md`) : "";
      const uploaded = game ? listUploadedSources(root, game) : [];
      const cardsView = atomsView && game ? await buildCardsView(root, game, atomsView) : undefined;
      const checkView = game && existsSync(resolveInside(root, `${xspecPaths.diffDir(game)}/check-mechanical.md`))
        ? await runCheckCards(root, game).catch(() => undefined)
        : undefined;
      const questionsView =
        game && questionsFile && existsSync(questionsFile)
          ? buildQuestionBoard(parseQuestions(readFileSync(questionsFile, "utf8")), readAnswers(root, game))
          : undefined;
      return html(
        res,
        200,
        xspecPageHtml({
          step,
          steps: state.steps,
          libraries: scan.libraries,
          localFonts: existsSync(join(fontsDir, "fonts.css")),
          projectRoot: root,
          problems: state.problems,
          ...(baseline ? { baseline: { ...baseline, current: game ? readBaseline(root, game) ?? undefined : undefined } } : {}),
          ...(uploaded.length > 0 ? { uploaded } : {}),
          ...(game ? { gameParam: game } : {}),
          ...(atomsView ? { atoms: atomsView, atomsText: readAtomsText(root, game!) ?? undefined } : {}),
          ...(questionsView ? { questions: questionsView } : {}),
          ...(cardsView ? { cards: cardsView } : {}),
          ...(checkView ? { check: { ...checkView, ranAt: new Date().toISOString() } } : {}),
          ...(state.session ? { session: { source_path: state.session.source_path, target_game: state.session.target_game } } : {}),
        }),
      );
    }

    /* ---------- 其它 ---------- */
    if (path === "/api/xspec/intake/session") {
      const game = url.searchParams.get("game") ?? undefined;
      if (!game) return json(res, 400, { error: "missing_game" });
      try {
        return json(res, 200, { session: readSession(root, game) ?? null });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "bad_game", message: (e as Error).message });
      }
    }

    json(res, 404, { error: "not_found" });
    } catch (e) {
      if (!res.headersSent) {
        json(res, 500, { error: (e as XspecPathError).code ?? "internal_error", message: (e as Error).message });
      } else {
        res.end();
      }
    }
  });

  return server;
}

/**
 * 上传变体差异文档：原始字节体 + X-Filename 头（URL 编码）。
 *
 * 为什么不用 multipart：本地上传只需要一个文件，multipart 解析器是纯粹的额外复杂度；
 * 麻将版 Intake 也是这么做的，保持一致。
 */
async function handleUpload(req: IncomingMessage, res: ServerResponse, url: URL, root: string): Promise<void> {
  const game = url.searchParams.get("game") ?? "";
  const rawName = req.headers["x-filename"];
  if (!game) return json(res, 400, { error: "missing_game", message: "需要 ?game=<玩法名>" });
  if (!rawName || typeof rawName !== "string") return json(res, 400, { error: "missing_filename" });
  let fileName = rawName;
  try {
    fileName = decodeURIComponent(rawName);
  } catch {
    // 非法编码就按原样用，交给契约里的文件名检查兜住
  }

  const chunks: Buffer[] = [];
  let total = 0;
  let tooBig = false;
  for await (const chunk of req) {
    total += (chunk as Buffer).length;
    if (tooBig) continue; // 已超限：丢弃后续数据但不断连
    if (total > INTAKE_MAX_BYTES) {
      tooBig = true;
      chunks.length = 0;
      continue;
    }
    chunks.push(chunk as Buffer);
  }
  if (tooBig) return json(res, 413, { error: "file_too_large", limit: INTAKE_MAX_BYTES });
  if (total === 0) return json(res, 400, { error: "empty_file" });

  try {
    const saved = saveUploadedSource(root, game, fileName, Buffer.concat(chunks));
    console.log(`[xspec] 上传原文：${saved.path}（${(saved.bytes / 1024).toFixed(1)} KB）`);
    return json(res, 200, { ok: true, source: saved });
  } catch (e) {
    const code = (e as XspecPathError).code ?? "upload_failed";
    return json(res, code === "duplicate_source" ? 409 : 400, { error: code, message: (e as Error).message });
  }
}

async function handlePost(req: IncomingMessage, res: ServerResponse, url: URL, root: string): Promise<void> {
  if (url.pathname === "/api/xspec/intake/session") {
    const body = await readJsonBody(req);
    const sourcePath = typeof body.source_path === "string" ? body.source_path : "";
    const targetGame = typeof body.target_game === "string" ? body.target_game : "";
    const overwrite = body.overwrite === true;
    if (!sourcePath || !targetGame) return json(res, 400, { error: "missing_fields", message: "需要 source_path 与 target_game" });
    try {
      const session = createSession(root, { sourcePath, targetGame, overwrite });
      console.log(`[xspec] 会话建立：${session.source_path} → knowledge/${session.target_game}/`);
      return json(res, 200, { ok: true, session });
    } catch (e) {
      const err = e as XspecPathError;
      // 已有会话：返回 409 + 现有会话，前端可提示"继续 / 覆盖"
      if (err.code === "session_exists") {
        const existing = readSession(root, targetGame);
        return json(res, 409, { error: err.code, message: err.message, session: existing ?? null });
      }
      return json(res, 400, { error: err.code ?? "session_error", message: err.message });
    }
  }
  if (url.pathname === "/api/xspec/intake/cards/preview") {
    const body = await readJsonBody(req, 2 * 1024 * 1024);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    const drafts = Array.isArray(body.drafts) ? (body.drafts as Array<{ fileName: string; text: string }>) : [];
    if (!game) return json(res, 400, { error: "missing_game" });
    if (drafts.length === 0) return json(res, 400, { error: "no_drafts", message: "没有要预览的卡片" });
    try {
      const plan = planCommit({ root, game, drafts, candidateIdsByStage: await candidateIds(root, game, drafts) });
      return json(res, 200, { ok: true, plan: slimPlan(plan) });
    } catch (e) {
      return json(res, 400, { error: (e as XspecPathError).code ?? "preview_failed", message: (e as Error).message });
    }
  }

  if (url.pathname === "/api/xspec/intake/cards/commit") {
    const body = await readJsonBody(req, 2 * 1024 * 1024);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    const previewId = typeof body.preview_id === "string" ? body.preview_id : "";
    const drafts = Array.isArray(body.drafts) ? (body.drafts as Array<{ fileName: string; text: string }>) : [];
    if (!game || !previewId) return json(res, 400, { error: "missing_params", message: "需要 target_game 与 preview_id" });
    if (body.confirm !== true) return json(res, 400, { error: "not_confirmed", message: "写入必须显式 confirm: true" });
    try {
      // 重新算计划：中途数据变了就拒绝（这就是二次确认的服务端落实）
      const plan = planCommit({ root, game, drafts, candidateIdsByStage: await candidateIds(root, game, drafts) });
      const result = commitCards(plan, previewId);
      console.log(`[xspec] 写入 knowledge/${game}/：${result.written.length} 个文件`);
      return json(res, 200, { ok: true, ...result });
    } catch (e) {
      const code = (e as XspecPathError).code ?? "commit_failed";
      return json(res, 400, { error: code, message: (e as Error).message });
    }
  }

  if (url.pathname === "/api/xspec/intake/check") {
    const body = await readJsonBody(req);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    if (!game) return json(res, 400, { error: "missing_game" });
    try {
      const run = await runCheckCards(root, game);
      console.log(`[xspec] check-cards.js 跑完：${run.ok ? "通过" : "未通过"}（${game}）`);
      return json(res, 200, run);
    } catch (e) {
      return json(res, 400, { error: "check_failed", message: (e as Error).message });
    }
  }

  if (url.pathname === "/api/xspec/intake/analyze") {
    const body = await readJsonBody(req);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    if (!game) return json(res, 400, { error: "missing_game", message: "需要 target_game" });
    const modelKey = typeof body.model === "string" && body.model ? body.model : undefined;
    const overwrite = body.overwrite === true;
    try {
      const started = Date.now();
      // 口径源 = 本工程（xspec flavor 下它就是目标工程）；快照落工作区（未配工作区时落系统临时目录）
      const workspaceRoot = process.env.RULE_STUDIO_WORKSPACE?.trim() || undefined;
      const result = await analyzeWithModel({
        root,
        game,
        clarifyRoot: root,
        ...(workspaceRoot ? { workspaceRoot } : {}),
        ...(modelKey ? { modelKey } : {}),
        overwrite,
      });
      console.log(
        `[xspec] AI 拆解完成：${result.atoms} 条原子点 / ${result.modules} 个模块稿 / ${result.questions} 个问题` +
          `（${result.chunks} 段，${result.model}，${((Date.now() - started) / 1000).toFixed(1)}s）`,
      );
      console.log(
        `[xspec] 分析口径：技能 ${result.basis.skill}${result.basis.skillPath ? `（${result.basis.skillPath}）` : ""}` +
          ` / rules ${result.basis.rulesChars} 字 / 基座卡片 ${result.basis.knowledgeCards} 条`,
      );
      console.log(
        `[xspec] 口径快照：${result.basis.copied ? "新复制" : "复用"} ${result.basis.files} 个文件 → ${result.basis.root}` +
          `（源 ${result.basis.sourceRoot}，hash ${result.basis.contentHash.slice(0, 8)}）`,
      );
      return json(res, 200, { ok: true, ...result });
    } catch (e) {
      const code = (e as XspecPathError).code ?? "analyze_failed";
      return json(res, code === "internal_error" ? 500 : 400, { error: code, message: (e as Error).message });
    }
  }

  if (url.pathname === "/api/xspec/intake/atoms") {
    const body = await readJsonBody(req, 1024 * 1024);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    const text = typeof body.text === "string" ? body.text : "";
    if (!game) return json(res, 400, { error: "missing_game", message: "需要 target_game" });
    if (!text.trim()) return json(res, 400, { error: "atoms_empty", message: "内容为空" });
    try {
      const parsed = saveAtoms(root, game, text);
      // 保存后立刻回报交叉校验结果，别让用户以为存了就对了
      const ws = readAtomWorkspace(root, game);
      console.log(`[xspec] atoms.md 已保存：${parsed.atoms.length} 条（${game}），校验问题 ${ws.problems.length} 项`);
      return json(res, 200, { ok: true, atoms: parsed.atoms.length, problems: ws.problems, warnings: ws.warnings });
    } catch (e) {
      return json(res, 400, { error: (e as XspecPathError).code ?? "atoms_error", message: (e as Error).message });
    }
  }

  if (url.pathname === "/api/xspec/intake/answers") {
    const body = await readJsonBody(req);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    const raw = body.answers;
    if (!game) return json(res, 400, { error: "missing_game", message: "需要 target_game" });
    if (!raw || typeof raw !== "object") return json(res, 400, { error: "missing_answers", message: "需要 answers 对象" });
    const qFile = resolveInside(root, `${xspecPaths.diffDir(game)}/questions.md`);
    if (!existsSync(qFile)) return json(res, 400, { error: "no_questions", message: "还没有 questions.md" });
    const parsed = parseQuestions(readFileSync(qFile, "utf8"));
    const submissions: Record<string, AnswerSubmission> = {};
    for (const [id, value] of Object.entries(raw as Record<string, AnswerSubmission>)) submissions[id] = value;
    const saved = saveAnswers(root, game, parsed, submissions);
    const board = buildQuestionBoard(parsed, saved);
    console.log(`[xspec] answers.json 已更新：提交 ${Object.keys(submissions).length} 条（${game}）`);
    return json(res, 200, { ok: true, answers: saved, board });
  }

  if (url.pathname === "/api/xspec/intake/baseline") {
    const body = await readJsonBody(req);
    const game = typeof body.target_game === "string" ? body.target_game : "";
    const path = typeof body.path === "string" ? body.path : "";
    const confirm = body.confirm === true;
    if (!game) return json(res, 400, { error: "missing_game", message: "需要 target_game" });
    const scan = scanKnowledge(root);
    if (!path) {
      // 不带 path = 确认已有推荐（等价于用户点「确认」而没改选）
      try {
        return json(res, 200, { ok: true, baseline: confirmBaseline(scan, game) });
      } catch (e) {
        return json(res, 400, { error: (e as XspecPathError).code ?? "baseline_error", message: (e as Error).message });
      }
    }
    try {
      const baseline = writeBaseline({ scan, targetGame: game, path, confirm });
      console.log(`[xspec] 基线${confirm ? "已确认" : "待确认"}：${baseline.recommendedPath} → ${game}`);
      return json(res, 200, { ok: true, baseline });
    } catch (e) {
      return json(res, 400, { error: (e as XspecPathError).code ?? "baseline_error", message: (e as Error).message });
    }
  }

  return json(res, 404, { error: "not_found" });
}

/* ---------- 第 4 步辅助 ---------- */

/** 每阶段跑一次候选脚本，取「修改」卡允许的 ID 集合 */
async function candidateIds(
  root: string,
  game: string,
  drafts: Array<{ fileName: string; text: string }>,
): Promise<Record<string, Set<string>>> {
  const stages = drafts
    .filter((d) => /^ST-\d+/.test(d.fileName))
    .map((d) => (d.fileName.match(/^(ST-\d+)/) ?? [])[1]!)
    .filter((v, i, a) => a.indexOf(v) === i);
  const out: Record<string, Set<string>> = {};
  for (const stage of stages) {
    try {
      const run = await runBaselineCandidates(root, game, stage);
      if (run.ok && run.markdown) out[stage] = new Set(parseCandidates(run.markdown).map((c) => c.id));
    } catch {
      // 脚本缺失或失败：不阻断预览，但 cards.ts 在有候选集时才校验「修改卡归属」
    }
  }
  return out;
}

/**
 * 页面渲染用的卡视图：只读当前卡片与阶段清单。
 *
 * 候选脚本按阶段懒加载（/api/xspec/intake/candidates）：11 个阶段 × ~1.5s 会让首屏等十几秒，
 * 而用户一次只看一两个阶段。
 */
async function buildCardsView(
  root: string,
  game: string,
  atoms: { modules: Array<{ stage: string; fileName: string; atoms: Array<{ id: string }> }> },
): Promise<{
  stages: Array<{ stage: string; fileName: string; atoms: number; current: string; candidates: ReturnType<typeof parseCandidates>; candidateError?: string }>;
  unmanaged: string[];
}> {
  const existing = existingStageFiles(root, game);
  const stages = [];
  for (const mod of atoms.modules) {
    if (!/^ST-\d+/.test(mod.fileName)) continue; // 超出范围.md 不写卡
    const target = resolveInside(root, `${xspecPaths.knowledge(game)}/${mod.fileName}`);
    const current = existsSync(target) ? readFileSync(target, "utf8") : "";
    stages.push({ stage: mod.stage, fileName: mod.fileName, atoms: mod.atoms.length, current, candidates: [] });
  }
  const draftedNames = new Set(stages.map((s) => s.fileName));
  return { stages, unmanaged: existing.filter((name) => !draftedNames.has(name)) };
}

/** 预览回给浏览器时去掉绝对路径（不把服务器文件系统路径交给前端） */
function slimPlan(plan: CommitPlan): Omit<CommitPlan, "files"> & { files: Array<Omit<CommitPlan["files"][number], "target">> } {
  return {
    ...plan,
    files: plan.files.map(({ target: _target, ...rest }) => rest),
  };
}

/* ---------- 缺少 game 时让人选会话 ---------- */

/** 列出 xtemp/<玩法>/diff/session.json 里已有的玩法（按更新时间倒序） */
function listExistingSessions(root: string): Array<{ game: string; sourcePath: string; updatedAt: string }> {
  const xtemp = resolveInside(root, "xtemp");
  if (!existsSync(xtemp)) return [];
  const out: Array<{ game: string; sourcePath: string; updatedAt: string }> = [];
  for (const name of readdirSync(xtemp)) {
    try {
      const session = readSession(root, name);
      if (session) out.push({ game: name, sourcePath: session.source_path, updatedAt: session.updated_at });
    } catch {
      // 目录名不合法或没有会话：跳过
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function pickSessionHtml(input: {
  step: string;
  sessions: Array<{ game: string; sourcePath: string; updatedAt: string }>;
  projectRoot: string;
}): string {
  const rows = input.sessions.length
    ? input.sessions
        .map(
          (s) =>
            `<li><a href="/intake/${encodeURIComponent(input.step)}?game=${encodeURIComponent(s.game)}">${escapeHtml(s.game)}</a>
              <span class="muted small">${escapeHtml(s.sourcePath)}</span></li>`,
        )
        .join("")
    : `<li class="muted">还没有任何会话：先回第 1 步选原文。</li>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
<title>选择继续哪个玩法</title>
<style>body{font:14px/1.6 "Noto Sans SC",-apple-system,"Segoe UI",sans-serif;color:#2A2420;background:#FBF8F1;margin:0}
main{max-width:720px;margin:60px auto;padding:0 20px}
h1{font:600 20px/1.3 "Noto Serif SC",serif}
ul{padding-left:18px}li{margin:8px 0}a{color:#A8842E}
.muted{color:#7B7160}.small{font-size:12px}code{background:#F4EFE4;padding:1px 5px;border-radius:4px}</style>
</head><body><main>
<h1>要继续哪个玩法？</h1>
<p class="muted small">这个链接没有带玩法参数；项目根：<code>${escapeHtml(input.projectRoot)}</code></p>
<ul>${rows}</ul>
<p><a href="/intake">回到第 1 步</a></p>
</main></body></html>`;
}
