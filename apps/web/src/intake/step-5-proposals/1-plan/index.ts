// 5.1 提案计划：原子需求 + 第 3 步回答 → 每条要生成什么（只算不写）。
//
// 界面先展示计划让人过一眼，再点「生成提案」。
// 决策映射在 shared/decision.ts：3.1 的覆盖矩阵同步要用同一张表。
import { readExtraction } from "../../shared/extraction.ts";
import { answerKeyOf, readAnswers, type IntakeAnswers } from "../../shared/answers.ts";
import { actionOfAnswer, actionOfChoice, intentToAction, type DecisionAction } from "../../shared/decision.ts";
import { configMatchScore, matchScore } from "../../shared/match.ts";
import { skeletonBody } from "../../shared/skeleton.ts";
import { buildSnapshot } from "../../../../../../packages/studio-runtime/src/query/rules.ts";

export { actionOfChoice, actionOfAnswer, intentToAction, type DecisionAction } from "../../shared/decision.ts";
export const STATUS_KEY = "5.1" as const;

export interface ProposalPlanItem {
  requirement_id: string;
  statement: string;
  /** 基座卡（没有则说明这是新增规则） */
  base_rule_ref?: string;
  action: DecisionAction;
  /** 人类可读的决策依据（来自第 3 步的回答） */
  basis: string;
  /** 拟生成的提案操作 */
  proposal_operation?: "add" | "modify" | "inherit";
  rule_id?: string;
  /** 为什么不能直接生成（缺基座卡等） */
  blocked?: string;
  /** 正文是骨架，槽位需人工补齐 */
  skeleton?: boolean;
  /** 骨架里还有几个槽位标着「待补」 */
  pendingSlots?: number;
  evidence: { requirement_id: string; source_ref: string; anchor: string };
}

export interface ProposalPlan {
  variant: string;
  change_id?: string;
  items: ProposalPlanItem[];
  /** 不生成提案的条目（not_applicable / rewrite / unanswered），供界面展示 */
  skipped: ProposalPlanItem[];
  /** 可立即生成的数量 */
  generatable: number;
}

/** action 强度：同一张卡被多条需求指向时，取最强的处置 */
const ACTION_STRENGTH: Record<DecisionAction, number> = {
  add: 3,
  modify: 2,
  inherit: 1,
  not_applicable: 0,
  rewrite: 0,
  pending: 0,
  unanswered: 0,
};

/**
 * 按 rule_id 合并计划条目。
 * evidence 合并为全部 requirement_id，basis 拼接，pendingSlots 取最大。
 */
export function mergeByRuleId(items: readonly ProposalPlanItem[]): ProposalPlanItem[] {
  const byRule = new Map<string, ProposalPlanItem>();
  for (const item of items) {
    const key = item.rule_id ?? item.requirement_id;
    const prev = byRule.get(key);
    if (!prev) {
      byRule.set(key, { ...item });
      continue;
    }
    const stronger = ACTION_STRENGTH[item.action] > ACTION_STRENGTH[prev.action] ? item : prev;
    // evidence.requirement_id 必须保持单值（契约要求匹配 ^[XX]-[A-Z]-\d{3}$），
    // 合并进来的其它需求写进 basis，供人追溯
    const extra = [prev.evidence.requirement_id, item.evidence.requirement_id].filter(
      (id) => id !== stronger.evidence.requirement_id,
    );
    byRule.set(key, {
      ...stronger,
      basis: [stronger.basis, ...extra.map((id) => `另由 ${id} 指向同一张卡`)]
        .filter((b, i, arr) => arr.indexOf(b) === i)
        .join("；"),
      pendingSlots: Math.max(prev.pendingSlots ?? 0, item.pendingSlots ?? 0) || undefined,
    });
  }
  return [...byRule.values()];
}

/** 变体 ID 前缀：xs → XS，tl → TL；未知变体取前两位大写 */
export function variantPrefix(variant: string): string {
  const known: Record<string, string> = { xiaoshan: "XS", tonglu: "TL", chunan: "CA", shaoxing: "SX" };
  if (known[variant]) return known[variant]!;
  return variant.slice(0, 2).toUpperCase();
}

/** 规则 ID 由基座卡推导：HJ-R-CAISHEN → XS-R-CAISHEN；无基座卡时按需求序号生成 */
function ruleIdFor(variant: string, baseRef: string | undefined, index: number, category: string): string {
  const prefix = variantPrefix(variant);
  if (baseRef) {
    // 基座前缀换成变体前缀，保持类型字母与编码不变
    return baseRef.replace(/^[A-Z]{2}-/, `${prefix}-`);
  }
  const letterByCategory: Record<string, string> = {
    rule: "R",
    config: "C",
    formula: "F",
    settlement: "P",
    timing: "T",
    ui: "V",
  };
  const letter = letterByCategory[category] ?? "R";
  return `${prefix}-${letter}-AUTO-${String(index + 1).padStart(2, "0")}`;
}

/**
 * 补全基座卡：提取阶段没给候选时会留下空 base_rule_refs，
 * 导致「沿用杭州」无处落地。这里按需求陈述去匹配杭州基座卡。
 * 匹配分数低于阈值就当没匹配到（宁可让人补，也不猜）。
 */
/**
 * 给需求找杭州基座：配置类只找配置，其余只找规则卡。
 *
 * 两类严格分开是硬约束——混着找会出真错：配置「8 局」曾被匹配到
 * 规则卡「吃」（HJ-R-CHI），因为规则卡的名称/正文打分对短配置名毫无意义。
 * 宁可返回 undefined（界面显示「基座未定义」），也不拿相似名称凑数。
 */
function resolveBaseRef(kbRoot: string, statement: string, category: string): string | undefined {
  const snap = buildSnapshot("hangzhou", { root: kbRoot });
  if (!snap.ok) return undefined;

  if (category === "config") {
    let bestConfig: { id: string; score: number } | undefined;
    for (const record of snap.data.configs.values()) {
      const score = configMatchScore(statement, record.name, record.value);
      if (!bestConfig || score > bestConfig.score) bestConfig = { id: record.id, score };
    }
    // 阈值 0.6：至少名称命中两个字，或名称+取值同时命中
    return bestConfig && bestConfig.score >= 0.6 ? bestConfig.id : undefined;
  }

  let best: { id: string; score: number } | undefined;
  for (const record of snap.data.rules.values()) {
    const score = matchScore(statement, record);
    if (!best || score > best.score) best = { id: record.meta.id, score };
  }
  // 阈值 0.35：至少要有一个名称二元组或明显的正文重合，避免乱配
  return best && best.score >= 0.35 ? best.id : undefined;
}

/**
 * 计算提案计划：只做映射与阻塞判断，不写任何文件。
 * 界面先展示计划让人过一眼，再点「生成提案」。
 */
export function buildProposalPlan(kbRoot: string, variant: string): ProposalPlan {
  const extraction = readExtraction(kbRoot);
  if (!extraction || extraction.batch.target_variant !== variant) {
    return { variant, items: [], skipped: [], generatable: 0 };
  }
  const changeId = extraction.change_id;
  const answers: IntakeAnswers = readAnswers(kbRoot, changeId ?? "CHG-001");
  const questions = extraction.questions;

  const items: ProposalPlanItem[] = [];
  const skipped: ProposalPlanItem[] = [];

  extraction.batch.requirements.forEach((req, index) => {
    // 该需求对应的问题：按 requirement_id 匹配（问题里带 requirement_ids）。
    // 答案用需求 ID 作键，重新提取后问题重排也不会错位。
    const questionIndex = questions.findIndex((q) => q.requirement_ids.includes(req.requirement_id));
    const answer = questionIndex >= 0 ? answers[answerKeyOf(questions[questionIndex]!, questionIndex)] : undefined;
    // 没有对应问题（提取时置信度足够）→ 按提取阶段判定的意图直接走
    const action: DecisionAction = questionIndex < 0
      ? intentToAction(req.change_intent)
      : actionOfAnswer(answer);

    // 提取阶段没匹配到基座卡时，这里按陈述补一次（只对需要基座的操作）
    const needsBase = action === "inherit" || action === "modify";
    // 配置类需求忽略模型给的 base_rule_refs：模型手上只有规则卡清单，
    // 硬挑出来的多半是错的（8 局 → 吃）。改用配置匹配重算。
    let baseRef: string | undefined = req.category === "config" ? undefined : req.base_rule_refs[0];
    if (!baseRef && needsBase) baseRef = resolveBaseRef(kbRoot, req.statement, req.category);
    const anchor = req.evidence_anchor;
    const evidence = {
      requirement_id: req.requirement_id,
      source_ref: `rulebook/sources/${variant}/`,
      anchor: `${(anchor.heading_path ?? []).join(" > ")} L${anchor.line_range[0]}-${anchor.line_range[1]}`,
    };

    const item: ProposalPlanItem = {
      requirement_id: req.requirement_id,
      statement: req.statement,
      ...(baseRef ? { base_rule_ref: baseRef } : {}),
      action,
      basis: answer?.choice || answer?.note
        ? `第 3 步：${answer.action ? `动作 ${answer.action}` : `「${answer.choice}」`}${answer.note ? `；说明「${answer.note}」` : ""}`
        : questionIndex < 0
          ? `提取阶段判定意图：${req.change_intent}（无需人工确认）`
          : "第 3 步未回答",
      evidence,
    };

    // 未回答 / 需要重写原文 / 不适用 → 不生成提案
    if (action === "unanswered") {
      skipped.push({ ...item, blocked: "还没有在「确认问题」里处理这条" });
      return;
    }
    if (action === "rewrite") {
      skipped.push({ ...item, blocked: "原文有误，需修正资料后重新提取；本次不生成提案" });
      return;
    }
    if (action === "pending") {
      skipped.push({ ...item, blocked: "暂不判断（未决），本次不生成提案" });
      return;
    }
    if (action === "not_applicable") {
      skipped.push({ ...item, blocked: "本玩法不适用，记入覆盖矩阵而非提案" });
      return;
    }

    // 配置类不生成规则卡提案：底分、局数这些要改的是 config.yaml，
    // 走规则卡通道会产出 XS-C-JUSHU.md 这种不存在的卡。
    // ponytail: 配置提案通道未做，先如实报告而不是生成错产物；
    // 要支持时在 proposals-api 增加 config 目标类型。
    if (req.category === "config") {
      skipped.push({
        ...item,
        blocked: action === "inherit"
          ? "配置沿用杭州，无需生成提案"
          : "配置项变更需修改 config.yaml，当前提案通道只支持规则卡（后续版本支持）",
      });
      return;
    }

    // 新增规则：不需要基座卡
    if (action === "add") {
      const ruleId = ruleIdFor(variant, undefined, index, req.category);
      // 生成骨架提案：能落盘、能审阅，正文槽位标待补由人补
      const body = skeletonBody(ruleId, req.statement, "add");
      items.push({
        ...item,
        proposal_operation: "add",
        rule_id: ruleId,
        skeleton: true,
        pendingSlots: (body.match(/（待补）/g) ?? []).length,
      });
      return;
    }

    // inherit / modify 都需要基座卡
    if (!baseRef) {
      // 没有明显对应基座卡不是错误：沿用的可能本来就在 config.yaml 里（上面已拦），
      // 规则类沿用可能是本玩法独有——让人回确认步骤改选「新增规则」。
      skipped.push({
        ...item,
        blocked: action === "inherit"
          ? "杭州基座里没有明显对应的规则卡。如果这是本玩法独有，请回到确认步骤改选「新增规则」"
          : "杭州基座里没有明显对应的规则卡，无法定位要修改哪条",
      });
      return;
    }
    const ruleId = ruleIdFor(variant, baseRef, index, req.category);
    // inherit 也生成提案记录：显式留痕「这条沿用杭州」，审计链上才有账；正文不可编（no_body）
    const operation = action === "inherit" ? "inherit" : "modify";
    items.push({ ...item, proposal_operation: operation, rule_id: ruleId });

    if (action === "modify") {
      // 修改必须带正文骨架：正文只有规则方知道，这里只给槽位框架
      const last = items[items.length - 1]!;
      const body = skeletonBody(last.rule_id!, req.statement, "modify");
      last.skeleton = true;
      last.pendingSlots = (body.match(/（待补）/g) ?? []).length;
    }
  });

  // 多条需求可能落到同一张基座卡（同一 rule_id）→ 合并成一条提案
  // 否则会生成 N 条互相冲突的同 ID 提案
  return {
    variant,
    ...(changeId ? { change_id: changeId } : {}),
    items: mergeByRuleId(items),
    skipped,
    generatable: mergeByRuleId(items).filter((i) => !i.blocked).length,
  };
}

/** 是否存在提取产物（第 5 步前置检查） */
export function hasExtraction(kbRoot: string, variant: string): boolean {
  const data = readExtraction(kbRoot);
  return !!data && data.batch.target_variant === variant;
}
