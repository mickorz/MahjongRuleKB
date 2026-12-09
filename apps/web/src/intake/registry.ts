// Intake 五步注册表：步骤顺序、标签、StepState 形状、访问裁判
//
// 唯一真源：顺序即依赖，不许跳过；页面壳与 app.ts 路由都从这里取。
// 「每一步做完没」不在这里算——判据只有 status/projection 一处（见 intake/steps.ts）。
/** 五步固定顺序：顺序即依赖，不允许跳过 */
export const INTAKE_STEPS = ["upload", "analyze", "confirm", "requirements", "proposals"] as const;
export type IntakeStep = (typeof INTAKE_STEPS)[number];

export const STEP_LABELS: Readonly<Record<IntakeStep, string>> = {
  upload: "导入资料",
  analyze: "AI 拆解",
  confirm: "确认问题",
  requirements: "需求清单",
  proposals: "规则卡提案",
};

export type StepStateKind = "done" | "current" | "pending" | "locked";

export interface StepState {
  step: IntakeStep;
  label: string;
  /** 该步自身是否已完成 */
  done: boolean;
  /** 是否允许进入（前置满足或已完成） */
  visitable: boolean;
  kind: StepStateKind;
  /** 不可进入时的原因（人话） */
  reason?: string;
  /** 该步的进度摘要，如「2 个文件」「5 条需求 · 3 个待确认」 */
  summary?: string;
}

/**
 * 默认落地步骤：总是第 1 步（导入资料）。
 *
 * 为什么不落到「最靠后的未完成步骤」：那样新建/重开时会直接跳到中间，
 * 用户看不出前面几步做了什么、为什么被跳过了。从头走一遍更直白；
 * 已经完成的步骤仍可从顶部 stepper 直接点进去。
 */
export function defaultStep(_states?: readonly StepState[]): IntakeStep {
  return INTAKE_STEPS[0]!;
}

export function isIntakeStep(value: string): value is IntakeStep {
  return (INTAKE_STEPS as readonly string[]).includes(value);
}

/** 访问校验：返回 ok 或原因（用于 URL 手输时的重定向） */
/**
 * 越权重定向的落点：最靠后的可访问步骤。
 *
 * 与 defaultStep 的区别：defaultStep 是「入口落地」（总第 1 步，让人从头看），
 * 这里要「尽量靠近用户想去的步骤」——想去 confirm 但前置 analyze 未完成时，
 * 回 analyze 比回第 1 步更合理。
 */
export function lastVisitableStep(states: readonly StepState[]): IntakeStep {
  let last: IntakeStep = INTAKE_STEPS[0]!;
  for (const s of states) {
    if (s.visitable) last = s.step;
  }
  return last;
}

export function canVisit(states: readonly StepState[], step: IntakeStep): { ok: true } | { ok: false; reason: string; fallback: IntakeStep } {
  const target = states.find((s) => s.step === step);
  const fallback = lastVisitableStep(states);
  if (!target) return { ok: false, reason: "未知步骤", fallback };
  if (target.visitable) return { ok: true };
  return { ok: false, reason: target.reason ?? "前置步骤未完成", fallback };
}
