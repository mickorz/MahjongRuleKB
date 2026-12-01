// xspec Intake 五步状态与访问门禁
//
// 与麻将版 intake-progress 的区别：那边状态来自 .rule-studio/intake.json + extraction 产物；
// 这边状态必须从 xspec 自己的事实文件推导（session.json / baseline.md / atoms.md / check.md）。
// 好处：用 OpenCode Skill 在命令行推进到第 3 步时，UI 刷新后立刻一致，不需要两边同步。
//
// P0 只实现「第 1 步可选原文、其余锁定」；后续阶段逐个解除锁定，
// 但门禁函数从第一天起就是唯一判定处，避免页面各自判断。
import { existsSync } from "node:fs";
import { resolveInside, xspecPaths } from "./paths.ts";
import { checkSource, readSession, type XspecSession } from "./session.ts";

export const XSPEC_STEPS = ["select", "atoms", "confirm", "cards", "commit"] as const;
export type XspecStep = (typeof XSPEC_STEPS)[number];

export const XSPEC_STEP_LABELS: Readonly<Record<XspecStep, string>> = {
  select: "选择原文",
  atoms: "原子点与模块稿",
  confirm: "确认问题",
  cards: "卡片预览",
  commit: "检查与写入",
};

export type StepKind = "done" | "current" | "pending" | "locked";

export interface XspecStepState {
  step: XspecStep;
  label: string;
  done: boolean;
  visitable: boolean;
  kind: StepKind;
  /** 不可访问时的人话原因 */
  reason?: string;
  /** 进度摘要 */
  summary?: string;
}

export interface XspecState {
  game?: string;
  session?: XspecSession;
  steps: XspecStepState[];
  /** 会话/原文级问题（有值时后续步骤全部锁定） */
  problems: string[];
}

/** 判定文件存在（逻辑路径在项目根内） */
function hasFile(root: string, logicalPath: string): boolean {
  try {
    return existsSync(resolveInside(root, logicalPath));
  } catch {
    return false;
  }
}

/**
 * 计算五步状态。
 *
 * 事实来源优先级：会话 → 原文 hash → baseline.md → atoms.md/modules → check.md。
 * 任一层不成立，后续全部锁定；锁定原因必须是用户能直接照做的说明。
 */
export function computeXspecSteps(root: string, game?: string): XspecState {
  if (!game) {
    return {
      steps: XSPEC_STEPS.map((step) => ({
        step,
        label: XSPEC_STEP_LABELS[step],
        done: false,
        visitable: step === "select",
        kind: step === "select" ? "current" : "locked",
        ...(step === "select" ? {} : { reason: "先选择原文与目标玩法" }),
      })),
      problems: [],
    };
  }

  const problems: string[] = [];
  const session = readSession(root, game);
  let sourceValid = false;

  if (!session) {
    problems.push("还没有会话：请选择原文并确定目标玩法");
  } else {
    const status = checkSource(root, session);
    sourceValid = status.sourceValid;
    if (!status.sourceValid) problems.push(status.reason ?? "原文不可用");
  }

  const hasBaseline = session ? hasFile(root, xspecPaths.baseline(game)) : false;
  const atomsPath = `${xspecPaths.diffDir(game)}/atoms.md`;
  const hasAtoms = session ? hasFile(root, atomsPath) : false;

  const done: Record<XspecStep, boolean> = {
    select: Boolean(session) && sourceValid,
    // P1 起：baseline.md 状态为「已确认」才算完成基线 Gate；本阶段只要求存在
    atoms: hasAtoms,
    confirm: false,
    cards: false,
    commit: false,
  };

  const summary: Record<XspecStep, string | undefined> = {
    select: session ? (sourceValid ? "原文已锁定" : "原文已变更") : "未开始",
    atoms: hasAtoms ? "已有过程稿" : hasBaseline ? "待拆解" : "待确认基线",
    confirm: undefined,
    cards: undefined,
    commit: undefined,
  };

  const steps: XspecStepState[] = XSPEC_STEPS.map((step) => ({
    step,
    label: XSPEC_STEP_LABELS[step],
    done: done[step],
    visitable: false, // 下面统一算
    kind: "pending",
    ...(summary[step] ? { summary: summary[step] } : {}),
  }));

  // 门禁：select 永远可进；atoms 需会话 + 原文有效；更后步骤在 P0 一律锁定
  const gate: Record<XspecStep, string | undefined> = {
    select: undefined,
    atoms: !session ? "先选择原文与目标玩法" : !sourceValid ? "原文已变更，请重新选择" : undefined,
    confirm: "P2 未开放：先完成基线确认与原子点拆解",
    cards: "P3 未开放：先完成原子点与问题确认",
    commit: "P4 未开放：先完成卡片预览",
  };

  for (const step of steps) {
    const blocked = gate[step.step];
    if (step.done) {
      step.kind = "done";
      step.visitable = true;
      continue;
    }
    if (!blocked) {
      step.visitable = true;
      step.kind = "pending";
      continue;
    }
    step.kind = "locked";
    step.reason = blocked;
  }

  // 只保留一个 current：第一个可访问且未完成的步骤
  const firstOpen = steps.find((s) => s.visitable && !s.done);
  if (firstOpen) firstOpen.kind = "current";

  return { game, ...(session ? { session } : {}), steps, problems };
}

/** 手输 URL 的兜底：不允许的步骤返回最靠前的可访问步骤 */
export function fallbackStep(state: XspecState, wanted: XspecStep): XspecStep {
  const target = state.steps.find((s) => s.step === wanted);
  if (target?.visitable) return wanted;
  return state.steps.find((s) => s.visitable)?.step ?? "select";
}

export function isXspecStep(value: string): value is XspecStep {
  return (XSPEC_STEPS as readonly string[]).includes(value);
}
