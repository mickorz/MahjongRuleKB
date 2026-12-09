// Intake 任务状态 Projection：从业务产物推导 12 个节点的完成态，与记录态合并，聚合五步，生成摘要
//
// 铁律（v2 §5.2）：业务产物是唯一事实源，状态库只存推导不出的。
//   derive(ctx) 从产物算 → 覆盖记录态里的完成判定；running / failed / interrupted 只信记录态。
// 这里不写盘；ctx 由调用方一次性读好传入（纯函数，可测）。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  STEP_LABELS,
  STEP_OF_SUB,
  SUB_STEP_KEYS,
  type ActiveRun,
  type IntakeTaskStatus,
  type NavPoint,
  type StepNo,
  type SubStepKey,
  type SubStatus,
  type SubProgress,
} from "./schema.ts";
import { inboxHasDoc } from "./migration.ts";

/* ---------------- 事实上下文：一次性读好 ---------------- */

export interface ProposalFact {
  id: string;
  status: string;
  target_variant?: string;
  /** 正文里「（待补）」的个数；非 rule 类提案为 undefined */
  pendingSlots?: number;
}

export interface StepContext {
  kbRoot: string;
  variant?: string;
  changeId?: string;
  /** 1.4 确认后记的源文件路径（相对） */
  sourcePath?: string;
  /** draft：_inbox 有没有原文 */
  inboxHasDoc: boolean;
  /** extraction.json（取 changeId 对应的或最新） */
  extraction?: { target_variant: string; questions: number; change_id?: string };
  /** answers 键数 */
  answersCount: number;
  /** 该变体的提案 */
  proposals: ProposalFact[];
  /** pid 是否存活（判 activeRun 是否 interrupted） */
  pidAlive: (pid: number) => boolean;
}

/** 从磁盘读出 ctx。只读；任何一项读不到就当作「没有」 */
export function readContext(kbRoot: string, task: IntakeTaskStatus): StepContext {
  const root = resolve(kbRoot);
  const ctx: StepContext = {
    kbRoot: root,
    variant: task.variant,
    changeId: task.changeId,
    sourcePath: task.sourcePath,
    inboxHasDoc: false,
    answersCount: 0,
    proposals: [],
    pidAlive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
  };

  // draft 才看 _inbox
  if (task.taskId === "draft") ctx.inboxHasDoc = inboxHasDoc(root);

  // extraction：优先任务记的 changeId，否则最新
  const activeDir = join(root, ".rule-studio", "changes", "active");
  const pickChange = (): string | undefined => {
    if (!existsSync(activeDir)) return undefined;
    if (task.changeId && existsSync(join(activeDir, task.changeId, "extraction", "extraction.json"))) return task.changeId;
    const cands = readdirSync(activeDir)
      .filter((n) => /^CHG-\d{3}$/.test(n))
      .filter((n) => existsSync(join(activeDir, n, "extraction", "extraction.json")))
      .map((n) => ({ n, m: statMtime(join(activeDir, n, "extraction", "extraction.json")) }))
      .sort((a, b) => b.m - a.m);
    return cands[0]?.n;
  };
  const change = pickChange();
  if (change) {
    try {
      const ex = JSON.parse(readFileSync(join(activeDir, change, "extraction", "extraction.json"), "utf8")) as {
        batch?: { target_variant?: string };
        questions?: unknown[];
      };
      const tv = ex.batch?.target_variant;
      if (tv && tv === task.variant) {
        ctx.extraction = { target_variant: tv, questions: ex.questions?.length ?? 0, change_id: change };
        ctx.changeId = change;
      }
    } catch {
      /* 坏文件当作没有 */
    }
    // answers 按同一个 change
    const answersFile = join(activeDir, change, "intake-answers.json");
    if (existsSync(answersFile)) {
      try {
        ctx.answersCount = Object.keys(JSON.parse(readFileSync(answersFile, "utf8")) as object).length;
      } catch {
        ctx.answersCount = 0;
      }
    }
  }

  // proposals：只取本变体的
  const pDir = join(root, ".rule-studio", "proposals");
  if (existsSync(pDir) && task.variant) {
    ctx.proposals = readdirSync(pDir)
      .filter((n) => n.endsWith(".json") && !n.endsWith(".tmp") && !n.includes(".tmp-"))
      .flatMap((n) => {
        try {
          const p = JSON.parse(readFileSync(join(pDir, n), "utf8")) as {
            id: string;
            status: string;
            target_variant?: string;
            proposal_type?: string;
            input?: { content?: { body?: string } };
          };
          if (p.target_variant !== task.variant) return [];
          const body = p.proposal_type === "rule" ? p.input?.content?.body : undefined;
          return [
            {
              id: p.id,
              status: p.status,
              target_variant: p.target_variant,
              ...(body !== undefined ? { pendingSlots: (body.match(/（待补）/g) ?? []).length } : {}),
            } satisfies ProposalFact,
          ];
        } catch {
          return [];
        }
      });
  }
  return ctx;
}

function statMtime(p: string): number {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}

/* ---------------- 12 个节点的 derive ---------------- */

interface Derived {
  status: SubStatus;
  progress?: SubProgress;
  partial?: boolean;
}

type Derive = (ctx: StepContext, recorded: IntakeTaskStatus["subs"][SubStepKey] | undefined) => Derived | undefined;

/** 1.1 上传：draft 看 _inbox；正式任务看 sourcePath 文件在不在（不看 _inbox，确认后不会退回） */
const d11: Derive = (ctx) => {
  if (ctx.variant) {
    if (ctx.sourcePath && existsSync(join(ctx.kbRoot, ctx.sourcePath))) return { status: "done" };
    return undefined; // 没记 sourcePath → 交给记录态
  }
  return ctx.inboxHasDoc ? { status: "done" } : { status: "pending" };
};

/** 1.2 / 1.3：无产物，只用记录态 */
const dPass: Derive = () => undefined;

/** 1.4 建玩法：manifest 存在 */
const d14: Derive = (ctx) => (ctx.variant && existsSync(join(ctx.kbRoot, "rulebook", "specs", "variants", ctx.variant, "manifest.yaml")) ? { status: "done" } : undefined);

/** 2.1 / 2.3：extraction 存在且是本变体的 */
const d2x: Derive = (ctx) => (ctx.extraction ? { status: "done" } : undefined);

/** 2.2：extraction 落盘就是 done（产物是事实）；succeeded/failed 决定 partial / failed */
const d22: Derive = (ctx, recorded) => {
  if (!ctx.extraction) return undefined; // 没产物：信记录态（running / failed 都由事件写）
  const p = recorded?.progress;
  if (p?.succeeded !== undefined && p?.failed !== undefined) {
    if (p.succeeded === 0) return { status: "failed", partial: false };
    return { status: "done", partial: p.failed + (p.partial ?? 0) > 0, progress: p };
  }
  return { status: "done" };
};

/** 3.1 作答：settled >= total */
const d31: Derive = (ctx) => {
  if (!ctx.extraction) return undefined;
  const total = ctx.extraction.questions;
  if (total === 0) return { status: "done", progress: { done: 0, total: 0 } };
  const settled = Math.min(ctx.answersCount, total);
  return { status: settled >= total ? "done" : "active", progress: { done: settled, total } };
};

/** 5.2 生成提案：有本变体的提案就算 done（生成过） */
const d52: Derive = (ctx) => (ctx.proposals.length > 0 ? { status: "done" } : undefined);

/** 5.3 补槽位：所有 rule 提案正文都没有「（待补）」才 done；ready 不算 */
const d53: Derive = (ctx) => {
  const withBody = ctx.proposals.filter((p) => p.pendingSlots !== undefined);
  if (withBody.length === 0) return undefined;
  const pending = withBody.filter((p) => p.pendingSlots! > 0).length;
  return { status: pending === 0 ? "done" : "active", progress: { done: withBody.length - pending, total: withBody.length } };
};

/** 5.4 批准：全部 approved 或更后 */
const d54: Derive = (ctx) => (ctx.proposals.length > 0 && ctx.proposals.every((p) => ["approved", "applied"].includes(p.status)) ? { status: "done" } : undefined);

/** 5.5 应用：全部 applied */
const d55: Derive = (ctx) => (ctx.proposals.length > 0 && ctx.proposals.every((p) => p.status === "applied") ? { status: "done" } : undefined);

export const DERIVERS: Record<SubStepKey, Derive> = {
  "1.1": d11,
  "1.2": dPass,
  "1.3": dPass,
  "1.4": d14,
  "2.1": d2x,
  "2.2": d22,
  "2.3": d2x,
  "3.1": d31,
  "5.2": d52,
  "5.3": d53,
  "5.4": d54,
  "5.5": d55,
};

/* ---------------- 合并 ---------------- */

export interface ProjectedTask {
  task: IntakeTaskStatus;
  /** 合并后的 12 节点 */
  subs: IntakeTaskStatus["subs"];
  /** 五步聚合 */
  steps: Array<{ n: StepNo; label: string; status: SubStatus | "locked"; done: number; total: number }>;
  /** 卡片一行摘要 */
  summary: string;
  /** 系统建议恢复位置 */
  resume: NavPoint;
  /** 用户最后访问位置 */
  lastVisited: NavPoint | undefined;
  /** 整体是否完成 */
  completed: boolean;
  /** 投影后的运行态：pid 死了已是 interrupted（记录态不动） */
  activeRun: ActiveRun | null;
}

/** 推导覆盖记录里的完成判定；running/failed/interrupted 只信记录 */
export function mergeSubs(ctx: StepContext, recorded: IntakeTaskStatus["subs"]): IntakeTaskStatus["subs"] {
  const out = { ...recorded };
  for (const key of SUB_STEP_KEYS) {
    const rec = recorded[key];
    const derived = DERIVERS[key](ctx, rec);
    if (!derived) continue;
    if (rec?.status === "running" || rec?.status === "failed" || rec?.status === "interrupted") {
      // 记录态是进行中/失败：只有推导出更高的完成态才覆盖（例如 2.2 记录 running 但 extraction 已落盘）
      if (derived.status === "done" && key === "2.2") out[key] = { ...rec, ...derived, status: "done", updatedAt: rec.updatedAt };
      continue;
    }    out[key] = { ...rec, ...derived, status: derived.status, ...(derived.progress ? { progress: derived.progress } : {}), ...(derived.partial !== undefined ? { partial: derived.partial } : {}) };
  }
  return out;
}

/** activeRun：pid 死了就标 interrupted，不永久 running */
export function projectActiveRun(run: ActiveRun | null, pidAlive: (pid: number) => boolean): ActiveRun | null {
  if (!run) return null;
  if (run.status === "running" && !pidAlive(run.pid)) return { ...run, status: "interrupted" };
  return run;
}

/** 五步聚合：步内所有节点 done 才 done；否则最靠前的非 done 节点决定步状态 */
export function aggregateSteps(subs: IntakeTaskStatus["subs"]): ProjectedTask["steps"] {
  const of = (k: SubStepKey) => subs[k] ?? { status: "pending" as const };
  return ([1, 2, 3, 4, 5] as StepNo[]).map((n) => {
    if (n === 4) {
      // 第 4 步只读：跟随第 2 步（有 extraction 就能看）
      const ok = of("2.3").status === "done";
      return { n, label: STEP_LABELS[n], status: ok ? ("done" as const) : ("locked" as const), done: ok ? 1 : 0, total: 1 };
    }
    const keys = SUB_STEP_KEYS.filter((k) => STEP_OF_SUB[k] === n);
    const done = keys.filter((k) => of(k).status === "done").length;
    if (done === keys.length) return { n, label: STEP_LABELS[n], status: "done" as const, done, total: keys.length };
    const current = keys.find((k) => of(k).status !== "done")!;
    return { n, label: STEP_LABELS[n], status: of(current).status, done, total: keys.length };
  });
}

/** 恢复位置：最靠后的 visitable 且未 done 的步；全 done 则最后一步 */
export function computeResume(steps: ProjectedTask["steps"]): NavPoint {
  const firstNotDone = steps.find((s) => s.status !== "done");
  if (!firstNotDone) return { step: 5 };
  return { step: firstNotDone.n };
}

/** 卡片摘要 */
export function summarize(taskId: string, steps: ProjectedTask["steps"], subs: IntakeTaskStatus["subs"], activeRun: ActiveRun | null): string {
  if (activeRun?.status === "interrupted") return "上次分析中断，需重新开始";
  if (activeRun?.status === "running" && activeRun.sub === "2.2") {
    const p = subs["2.2"]?.progress;
    return p ? `第 2 步 · AI 拆解 ${p.done}/${p.total}` : "第 2 步 · AI 拆解中";
  }
  const cur = steps.find((s) => s.status !== "done");
  if (!cur) return "已完成";
  const label = `第 ${cur.n} 步 · ${cur.label}`;
  if (cur.n === 3) {
    const p = subs["3.1"]?.progress;
    return p ? `${label} ${p.done}/${p.total}` : label;
  }
  if (cur.n === 5) {
    const p = subs["5.3"]?.progress;
    return p && p.total > 0 ? `${label} · 槽位 ${p.done}/${p.total}` : label;
  }
  if (cur.n === 1 && subs["1.1"]?.status === "done" && subs["1.2"]?.status === "done") return `${label} · 已推荐基线，待确认`;
  if (cur.status === "failed") return `${label} · 失败`;
  return label;
}

/** 入口：记录态 + 产物 → 投影。ctx 必须由 readContext(kbRoot, task) 构造 */
export function projectTask(task: IntakeTaskStatus, ctx: StepContext): ProjectedTask {
  const subs = mergeSubs(ctx, task.subs);
  const activeRun = projectActiveRun(task.activeRun, ctx.pidAlive);
  const steps = aggregateSteps(subs);
  const resume = computeResume(steps);
  return {
    task,
    subs,
    steps,
    summary: summarize(task.taskId, steps, subs, activeRun),
    resume,
    lastVisited: task.navigation.lastVisited,
    completed: steps.every((s) => s.status === "done"),
    activeRun,
  };
}

/* ---------------- 多任务投影 ---------------- */

export interface WorkspaceProjection {
  /** 当前该恢复的任务（config 指向的 variant，否则 draft） */
  activeTaskId?: string;
  tasks: Record<string, ProjectedTask>;
}

export function projectWorkspace(kbRoot: string, tasks: Record<string, IntakeTaskStatus>, preferredVariant?: string): WorkspaceProjection {
  const out: WorkspaceProjection = { tasks: {} };
  for (const [id, task] of Object.entries(tasks)) {
    out.tasks[id] = projectTask(task, readContext(kbRoot, task));
  }
  out.activeTaskId = preferredVariant && out.tasks[preferredVariant] ? preferredVariant : (out.tasks.draft ? "draft" : Object.keys(out.tasks)[0]);
  return out;
}
