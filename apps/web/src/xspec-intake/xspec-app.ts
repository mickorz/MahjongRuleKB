// xspec Intake 服务器装配
//
// 独立于麻将版 app.ts 的理由：两边的数据根、路由语义、产物格式完全不同。
// 复用只发生在「同源写保护 / 只监听 127.0.0.1 / 静态资源服务」这些与领域无关的薄层，
// 一旦把 xspec 塞进 app.ts，麻将的 /api/variant/* 与 xspec 的 /api/xspec/* 会互相污染。
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { hostAllowed } from "../app.ts";
import { baselineCandidates, listStageFiles, scanKnowledge } from "./knowledge.ts";
import { baselineView, confirmBaseline, readBaseline, writeBaseline } from "./baseline.ts";
import { readAtomWorkspace, readAtomsText, saveAtoms } from "./atoms.ts";
import { buildQuestionBoard, parseQuestions, readAnswers, saveAnswers, type AnswerSubmission } from "./questions.ts";
import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";
import { xspecPageHtml } from "./page.ts";
import { computeXspecSteps, fallbackStep, isXspecStep, type XspecStep } from "./progress.ts";
import { createSession, readSession } from "./session.ts";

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

  const server = createServer((req, res) => {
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
      const step = fallbackStep(state, wanted);
      if (step !== wanted) {
        const q = new URLSearchParams({ blocked: wanted });
        if (game) q.set("game", game);
        res.writeHead(303, { location: `/intake/${step}?${q.toString()}` });
        res.end();
        return;
      }
      const libName = url.searchParams.get("lib") ?? state.session?.source_path.split("/")[1];
      const scan = scanKnowledge(root);
      const baseline = game ? baselineView(scan, game) : undefined;
      const atomsView = game ? readAtomWorkspace(root, game) : undefined;
      const questionsFile = game ? resolveInside(root, `${xspecPaths.diffDir(game)}/questions.md`) : "";
      const questionsView =
        game && questionsFile && existsSync(questionsFile)
          ? buildQuestionBoard(parseQuestions(readFileSync(questionsFile, "utf8")), readAnswers(root, game))
          : undefined;
      const activeLibrary = libName ? scan.libraries.find((l) => l.name === libName) : undefined;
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
          ...(baseline ? { baseline: { ...baseline, current: readBaseline(root, game!) ?? undefined } } : {}),
          ...(atomsView ? { atoms: atomsView, atomsText: readAtomsText(root, game!) ?? undefined } : {}),
          ...(questionsView ? { questions: questionsView } : {}),
          ...(state.session ? { session: { source_path: state.session.source_path, target_game: state.session.target_game } } : {}),
          ...(activeLibrary ? { activeLibrary: { name: activeLibrary.name, files: libName ? listStageFiles(root, libName) : [] } } : {}),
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
  });

  return server;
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
