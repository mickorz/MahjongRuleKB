// Assistant 运行事件记录（P0-08 / P1-13）
//
// 落点：<kbRoot>/.rule-studio/assistant/runs/<RUN-ID>/events.jsonl + run.json
// 边界：
// - 只记结构化事件（Skill / 工具 / 轮次 / 结束），不记模型内部推理与正文流；
// - 参数与结果只留摘要（截断），不写文件内容；
// - 运行目录名走白名单正则，读取侧不接受任意路径。
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface RunEvent {
  run_id: string;
  sequence: number;
  ts: string;
  type: string;
  [key: string]: unknown;
}

export interface RunMeta {
  run_id: string;
  session_id: string;
  variant: string;
  started_at: string;
  finished_at?: string;
  status: "running" | "completed" | "failed" | "waiting_user";
  model?: string;
  skills: string[];
  artifacts: string[];
  tools: number;
  error?: string;
}

const RUN_ID_PATTERN = /^RUN-[A-Za-z0-9_-]{1,48}$/;
const SUMMARY_CHARS = 400;

/** 只保留可安全展示的字段，参数/结果一律截断 */
function summarize(value: unknown): unknown {
  const text = JSON.stringify(value ?? null);
  if (text === undefined) return null;
  return text.length > SUMMARY_CHARS ? `${text.slice(0, SUMMARY_CHARS)}…` : value;
}

function runsRoot(kbRoot: string): string {
  return join(kbRoot, ".rule-studio", "assistant", "runs");
}

function runDir(kbRoot: string, runId: string): string {
  if (!RUN_ID_PATTERN.test(runId)) throw new Error(`非法 run id：${runId}`);
  return join(runsRoot(kbRoot), runId);
}

export function newRunId(): string {
  return `RUN-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isRunId(value: string): boolean {
  return RUN_ID_PATTERN.test(value);
}

/** 事件落盘：先写盘再推送（调用方在 onEvent 里先 record 再 send） */
export function createRunRecorder(input: {
  kbRoot: string;
  runId: string;
  sessionId: string;
  variant: string;
  model?: string;
}): {
  record: (event: { type: string } & Record<string, unknown>) => void;
  finish: (status: RunMeta["status"], extra?: { error?: string }) => void;
  meta: RunMeta;
} {
  const dir = runDir(input.kbRoot, input.runId);
  mkdirSync(dir, { recursive: true });
  const eventsFile = join(dir, "events.jsonl");
  const metaFile = join(dir, "run.json");
  const meta: RunMeta = {
    run_id: input.runId,
    session_id: input.sessionId,
    variant: input.variant,
    started_at: new Date().toISOString(),
    status: "running",
    ...(input.model ? { model: input.model } : {}),
    skills: [],
    artifacts: [],
    tools: 0,
  };
  writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
  let sequence = 0;
  let started = false;
  let finished = false;
  let metaDirty = false;
  let metaTimer: ReturnType<typeof setTimeout> | undefined;
  // events.jsonl 必须逐条同步落盘；run.json 只是汇总视图，节流写避免长任务阻塞事件循环。
  const META_FLUSH_MS = 300;

  const persistMeta = (): void => {
    metaDirty = false;
    metaTimer = undefined;
    try {
      writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    } catch (error) {
      // 运行目录已被删除（清理/测试）时汇总写失败不影响事件本身：events.jsonl 才是事实源。
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  };

  const scheduleMetaPersist = (): void => {
    if (finished) return;
    metaDirty = true;
    if (metaTimer) return;
    metaTimer = setTimeout(() => {
      if (metaDirty) persistMeta();
    }, META_FLUSH_MS);
    // 定时器不拖住进程退出：没 flush 的汇总下次读 run.json 时按 events 重建也能接受
    metaTimer.unref?.();
  };

  const flushMeta = (): void => {
    if (metaTimer) clearTimeout(metaTimer);
    if (metaDirty || metaTimer) persistMeta();
  };

  const append = (event: { type: string } & Record<string, unknown>): void => {
    sequence += 1;
    const entry: RunEvent = {
      run_id: input.runId,
      sequence,
      ts: new Date().toISOString(),
      ...event,
      ...(event.args !== undefined ? { args: summarize(event.args) } : {}),
    };
    appendFileSync(eventsFile, `${JSON.stringify(entry)}\n`, "utf8");

    if (event.type === "skill_loaded" && typeof event.name === "string" && !meta.skills.includes(event.name)) {
      meta.skills.push(event.name);
    }
    if (event.type === "tool_start") {
      meta.tools += 1;
      const args = event.args as { path?: unknown } | undefined;
      if (event.name === "write_workspace_file" && args && typeof args.path === "string" && !meta.artifacts.includes(args.path)) {
        meta.artifacts.push(args.path);
      }
    }
    if (event.type === "pending_question") meta.status = "waiting_user";
    scheduleMetaPersist();
  };

  const record = (event: { type: string } & Record<string, unknown>): void => {
    if (!started) {
      started = true;
      append({ type: "run_started", variant: input.variant, session_id: input.sessionId });
    }
    append(event);
  };

  const finish = (status: RunMeta["status"], extra: { error?: string } = {}): void => {
    if (finished) return;
    finished = true;
    if (!started) {
      started = true;
      append({ type: "run_started", variant: input.variant, session_id: input.sessionId });
    }
    append({
      type: status === "failed" ? "run_failed" : "run_completed",
      status,
      ...(extra.error ? { error: extra.error.slice(0, SUMMARY_CHARS) } : {}),
    });
    meta.status = status;
    meta.finished_at = new Date().toISOString();
    if (extra.error) meta.error = extra.error.slice(0, SUMMARY_CHARS);
    // finish 是崩溃恢复与页面状态的关键点，必须强制落盘，不等节流计时器。
    metaDirty = true;
    flushMeta();
  };

  return { record, finish, meta };
}

export interface RunSummary extends RunMeta {
  events: number;
}

function readMeta(kbRoot: string, runId: string): RunMeta | undefined {
  const file = join(runDir(kbRoot, runId), "run.json");
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as RunMeta;
  } catch {
    return undefined;
  }
}

export function listRuns(kbRoot: string, limit = 50): RunSummary[] {
  const root = runsRoot(kbRoot);
  if (!existsSync(root)) return [];
  const out: RunSummary[] = [];
  for (const name of readdirSync(root, { withFileTypes: true })) {
    if (!name.isDirectory() || !isRunId(name.name)) continue;
    const meta = readMeta(kbRoot, name.name);
    if (!meta) continue;
    const events = readRunEvents(kbRoot, name.name, 10_000).length;
    out.push({ ...meta, events });
  }
  return out.sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, limit);
}

/** 从某个 sequence 之后继续读（断线续读用：刷新后拿 after=最后一条即可） */
export function readRunEventsAfter(kbRoot: string, runId: string, after: number, limit = 2000): RunEvent[] {
  return readRunEvents(kbRoot, runId, Number.MAX_SAFE_INTEGER).filter((event) => event.sequence > after).slice(0, limit);
}

export function readRunEvents(kbRoot: string, runId: string, limit = 2000): RunEvent[] {
  const file = join(runDir(kbRoot, runId), "events.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .slice(0, limit)
    .map((line) => JSON.parse(line) as RunEvent);
}

export function readRun(kbRoot: string, runId: string): { meta: RunMeta; events: RunEvent[] } | undefined {
  const meta = readMeta(kbRoot, runId);
  if (!meta) return undefined;
  return { meta, events: readRunEvents(kbRoot, runId) };
}
