// 需求分析五步向导的进度模型
//
// 边界：本文件在 apps 层（允许磁盘 I/O）。
// 为什么进度存服务端而不是 localStorage（参考站的做法）：
// 需求确认的结果最终要进 Change 审计——谁在什么时候确认了什么。
// 放浏览器里等于把审计线索交给用户清缓存。
//
// 数据文件：<ws>/.rule-studio/intake.json
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { listSourceFiles } from "./intake-tools.ts";
import { readExtraction } from "./extraction-runner.ts";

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
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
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

/**
 * 提取产物是否仍绑定到现存源文件。
 *
 * 为什么要查：删掉源文件后 extraction.json 还躺在 .rule-studio 里，
 * 不校验的话会用过期结果继续生成提案——证据链就断了。
 * 判据：<CHG-NNN>-*.md 的文件内容 hash 必须命中产物里的 file_sha256。
 */
function extractionStillValid(kbRoot: string, variant: string, extraction: { batch: { source_record_ids?: string[]; requirements?: Array<{ evidence_anchor?: { file_sha256?: string } }> } }, changeId: string | undefined): boolean {
  const hashes = new Set(
    (extraction.batch.requirements ?? [])
      .map((r) => r.evidence_anchor?.file_sha256)
      .filter((h): h is string => typeof h === "string" && h.length === 64),
  );
  if (hashes.size === 0) return true; // 没有 hash 可校验，不阻塞

  const dir = join(kbRoot, "rulebook", "sources", variant);
  if (!existsSync(dir)) return false;
  const allMd = readdirSafe(dir).filter((n) => n.endsWith(".md"));
  // 优先比对该 Change 名下的文件；但迁移来的旧源文件没有 CHG- 前缀
  // （如 xiaoshan-rules.md），过滤后可能为空 —— 此时退回全目录比对，
  // 否则正常产物会被误判成「源文件已变更」。
  const prefixed = changeId ? allMd.filter((n) => n.startsWith(`${changeId}-`)) : [];
  const files = prefixed.length > 0 ? prefixed : allMd;
  if (files.length === 0) return false;

  for (const name of files) {
    try {
      const hash = createHash("sha256").update(readFileSync(join(dir, name))).digest("hex");
      if (hashes.has(hash)) return true;
    } catch {
      // 读不了就继续看下一个
    }
  }
  return false;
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

function readdirSafe(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

// ── 确认问题的回答（第 3 步的落盘） ──

/**
 * 决策动作。这是第 3 步结论的唯一事实源：
 * 代码只认这个枚举，不再从选项文案里猜业务含义
 * （「不要修改规则，沿用基座规则」同时含「修改」和「沿用」，
 * 靠关键词判断迟早出错）。
 */
export const intakeActionValues = [
  "inherit", // 沿用杭州现有规则
  "modify", // 修改杭州现有规则
  "add", // 新增本玩法规则
  "not_applicable", // 本玩法不采用这项规则
  "rewrite", // 原文有误，需要修正
  "pending", // 暂不判断（保留未决）
] as const;
export type IntakeAction = (typeof intakeActionValues)[number];

export interface IntakeAnswer {
  /** 决策动作；旧数据没有这个字段，读取时按 choice 兜底推断 */
  action?: IntakeAction;
  /** 选中的选项标签：只用于界面回显，不参与判定 */
  choice: string;
  /** 补充说明：用户按所选操作填的具体内容（修改了什么 / 新增什么 / 为何不采用） */
  note?: string;
  /** 兼容旧数据：等价于 action=pending */
  skipped?: boolean;
  answered_at: string;
}

export type IntakeAnswers = Record<string, IntakeAnswer>;

function answersPath(kbRoot: string, changeId: string): string {
  return join(kbRoot, ".rule-studio", "changes", "active", changeId, "intake-answers.json");
}

export function readAnswers(kbRoot: string, changeId: string): IntakeAnswers {
  const file = answersPath(kbRoot, changeId);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as IntakeAnswers;
  } catch {
    return {};
  }
}

/**
 * 问题答案的稳定键。
 *
 * 不能用「问题在数组里的下标」当键：重新提取后问题会重排（聚类、增删），
 * 已作答的答案就会错位到别的问题上——看起来像是答错了题。
 * 用关联需求 ID（取第一个）作键，只要需求不变，答案就跟着需求走。
 * 无关联需求的问题（范围确认类）退回到题目文本前缀。
 */
export function answerKeyOf(question: { requirement_ids?: string[]; question?: string }, index: number): string {
  const first = question.requirement_ids?.[0];
  if (first) return first;
  const text = (question.question ?? "").slice(0, 24);
  return text ? `q:${text}` : `idx:${index}`;
}

/** 写入一条回答（按稳定键），原子替换整份文件 */
export function writeAnswer(kbRoot: string, changeId: string, key: string, answer: IntakeAnswer): IntakeAnswers {
  const file = answersPath(kbRoot, changeId);
  const current = readAnswers(kbRoot, changeId);
  const next = { ...current, [key]: answer };
  mkdirSync(join(kbRoot, ".rule-studio", "changes", "active", changeId), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return next;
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
