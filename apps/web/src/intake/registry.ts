// Intake 五步注册表：步骤顺序、标签、进度文件、访问裁判。
//
// 唯一真源：顺序即依赖，不许跳过；页面壳与 app.ts 路由都从这里取。
// 节点级状态（12 个状态节点）在 status/，这里只管「第几步」。
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeJsonAtomic } from "../../../../packages/workspace-core/src/atomic.ts";
import { readExtraction } from "../extraction-runner.ts";
import { answerKeyOf, readAnswers } from "./shared/answers.ts";
import { extractionStillValid, listSourceFiles, readdirSafe } from "./shared/source.ts";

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

export interface IntakeProgressFile {
  version: 1;
  variant: string;
  /** 上次停留的步骤 */
  current_step: IntakeStep;
  updated_at: string;
}

export function progressPath(kbRoot: string): string {
  return join(kbRoot, ".rule-studio", "intake.json");
}

export function readProgressFile(kbRoot: string): IntakeProgressFile | undefined {
  const file = progressPath(kbRoot);
  if (!existsSync(file)) return undefined;
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as IntakeProgressFile;
    if (data?.version !== 1) return undefined;
    return data;
  } catch {
    return undefined;
  }
}

/** 记录停留位置（原子写）；变体变了就整份重建，避免跨工作区/跨变体串位 */
export function writeProgressFile(kbRoot: string, variant: string, step: IntakeStep): IntakeProgressFile {
  const file = progressPath(kbRoot);
  const previous = readProgressFile(kbRoot);
  const next: IntakeProgressFile = {
    version: 1,
    variant,
    current_step: previous && previous.variant === variant ? step : step,
    updated_at: new Date().toISOString(),
  };
  mkdirSync(join(kbRoot, ".rule-studio"), { recursive: true });
  writeJsonAtomic(file, next);
  return next;
}

/** 单步事实：只描述「这一步的数据在不在」，不含访问权限 */
interface StepFact {
  done: boolean;
  summary?: string;
}

/**
 * 计算单步事实。全部现算，不缓存——源文件被手工删掉时第 1 步应该退回未完成。
 */
function stepFact(kbRoot: string, variant: string, step: IntakeStep): StepFact {
  switch (step) {
    case "upload": {
      const files = listSourceFiles(kbRoot, variant);
      return { done: files.length > 0, summary: files.length > 0 ? `${files.length} 个文件` : "还没有资料" };
    }
    case "analyze": {
      const data = readExtraction(kbRoot);
      // 提取产物必须属于当前变体，否则视为没有
      if (!data || data.batch.target_variant !== variant) return { done: false, summary: "还没分析" };
      // 源文件被删或内容变了：产物失效，必须重新分析
      if (!extractionStillValid(kbRoot, variant, data, data.change_id)) {
        return { done: false, summary: "源文件已变更，需重新分析" };
      }
      const reqs = data.batch.requirements.length;
      const qs = data.questions.length;
      return { done: true, summary: `${reqs} 条需求 · ${qs} 个待确认` };
    }
    case "confirm": {
      const data = readExtraction(kbRoot);
      if (!data || data.batch.target_variant !== variant) return { done: false, summary: "待分析" };
      if (!extractionStillValid(kbRoot, variant, data, data.change_id)) return { done: false, summary: "需重新分析" };
      const total = data.questions.length;
      if (total === 0) return { done: true, summary: "没有问题需要确认" };
      const answers = readAnswers(kbRoot, data.change_id ?? "CHG-001");
      const settled = data.questions.filter((q, index) => answers[answerKeyOf(q, index)]).length;
      return { done: settled >= total, summary: `${settled} / ${total} 已处理` };
    }
    case "requirements": {
      const data = readExtraction(kbRoot);
      if (!data || data.batch.target_variant !== variant) return { done: false, summary: "待分析" };
      if (!extractionStillValid(kbRoot, variant, data, data.change_id)) return { done: false, summary: "需重新分析" };
      return { done: true, summary: `${data.batch.requirements.length} 条` };
    }
    case "proposals": {
      const count = countProposals(kbRoot, variant);
      return { done: count > 0, summary: count > 0 ? `${count} 条提案` : "还没有提案" };
    }
  }
}

/** 该变体下的提案数（只看 ready / approved / applied） */
function countProposals(kbRoot: string, variant: string): number {
  const dir = join(kbRoot, ".rule-studio", "proposals");
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const name of readdirSafe(dir)) {
    if (!name.endsWith(".json") || name.endsWith(".tmp")) continue;
    try {
      const p = JSON.parse(readFileSync(join(dir, name), "utf8")) as { target_variant?: string; status?: string };
      if (p.target_variant === variant && ["ready", "approved", "applied"].includes(p.status ?? "")) count += 1;
    } catch {
      // 坏文件跳过，不影响其它提案
    }
  }
  return count;
}

/**
 * 计算五步状态与访问权限。
 *
 * 规则（对应方案文档 §4.3）：
 * - done      已完成，可自由回看
 * - current   最靠后的「未完成但前置已满足」那一步
 * - pending   前置已满足但还没做（可进）
 * - locked    前置未完成（不可进，给原因）
 */
export function computeSteps(kbRoot: string, variant: string): StepState[] {
  const facts = INTAKE_STEPS.map((step) => ({ step, ...stepFact(kbRoot, variant, step) }));

  // 前置链：某一步可进 ⇔ 它之前的步骤全部 done
  const states: StepState[] = [];
  let blockedBy: { step: IntakeStep; label: string } | undefined;
  let currentAssigned = false;

  for (const fact of facts) {
    const label = STEP_LABELS[fact.step];
    // 前置未完成时，即使自身数据存在也不能算完成（例如需求清单依赖确认完成）
    const done = fact.done && !blockedBy;
    const visitable = !blockedBy;
    let kind: StepStateKind;
    if (done) {
      kind = "done";
    } else if (!visitable) {
      kind = "locked";
    } else if (!currentAssigned) {
      kind = "current";
      currentAssigned = true;
    } else {
      kind = "pending";
    }

    states.push({
      step: fact.step,
      label,
      done,
      visitable,
      kind,
      ...(blockedBy ? { reason: `先完成「${blockedBy.label}」` } : {}),
      ...(fact.summary ? { summary: fact.summary } : {}),
    });

    // 当前步未完成 → 后续全部锁住
    if (!done && !blockedBy) blockedBy = { step: fact.step, label };
  }

  return states;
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
