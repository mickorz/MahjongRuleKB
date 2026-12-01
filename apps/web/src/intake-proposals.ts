// 需求分析第 5 步：把「提取出的原子需求 + 第 3 步的确认回答」变成规则卡提案
//
// 边界：本文件在 apps 层（允许 I/O）。提案的 Schema 校验、目标路径推导、原子写
// 全部复用 proposals-api.ts 的 createProposalRecord，不另造一套写入通道。
//
// 决策映射（回答 → 提案操作）：
//   沿用杭州        → inherit（不重写正文，逐字复用基座片段）
//   修改杭州        → modify（需要正文；无模型时留占位并标 blocked）
//   新增规则        → add（杭州没有这条，需要正文；同样标 blocked 待补）
//   本玩法不适用    → 不进提案，记为覆盖矩阵的 not_applicable
//   原文写错了      → 不进提案，要求人工重写原文后重新提取
//   未回答          → 不进提案，列为待确认
//
// 为什么没有「自动补正文」：修改/新增卡的正文必须是对规则的准确重述，
// 交给模型自由发挥等于让 AI 补全未决规则（AGENTS.md 关键约束 5 明令禁止）。
// 因此正文缺失时生成「带占位的草案」并明确标 blocked，由人补。

import { readExtraction } from "./extraction-runner.ts";
import { answerKeyOf, readAnswers, type IntakeAnswers } from "./intake-progress.ts";
import { createProposalRecord } from "./proposals-api.ts";
import { configMatchScore, matchScore } from "./intake-tools.ts";
import { slotDefinitions } from "../../../packages/schema/src/slot-definitions.ts";
import type { RuleType } from "../../../packages/schema/src/rule.ts";
import { buildSnapshot } from "../../../packages/studio-runtime/src/query/rules.ts";
import type { ConfigProposalInput, RuleProposalInput } from "../../../packages/kb-domain/src/contracts/rule-proposal.ts";

export type DecisionAction = "inherit" | "modify" | "add" | "not_applicable" | "rewrite" | "pending" | "unanswered";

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

/** 提取阶段判定的 change_intent → 决策动作（没有人工问题时用） */
export function intentToAction(intent: string): DecisionAction {
  if (intent === "inherit") return "inherit";
  if (intent === "modify") return "modify";
  if (intent === "add") return "add";
  if (intent === "not_applicable") return "not_applicable";
  return "unanswered";
}

/** 「沿用杭州」「修改杭州」等中文回答 → 决策动作 */
/**
 * 选项文案 → 处置动作。
 *
 * 用精确映射而不是关键词包含判断：文案之间会互相包含
 * （「不要修改规则，沿用基座规则」同时含「修改」和「沿用」），
 * 靠 includes 的先后顺序决定结果太脆。
 */
const CHOICE_ACTIONS: Record<string, DecisionAction> = {
  // 现行文案
  "新增变体玩法规则": "add",
  "覆盖基座规则": "modify",
  "不要修改规则，沿用基座规则": "inherit",
  "玩法规则有误，不纳入当前变体": "not_applicable",
  // 历史文案（已存在的答案必须仍能读懂，否则老数据全部退化成「未确认」）
  "沿用杭州": "inherit",
  "修改杭州": "modify",
  "新增规则": "add",
  "本玩法不适用": "not_applicable",
  "我指定基座卡": "modify",
  "暂不确定": "unanswered",
};

export function actionOfChoice(choice: string | undefined, skipped?: boolean): DecisionAction {
  if (skipped || !choice) return "unanswered";
  const exact = CHOICE_ACTIONS[choice.trim()];
  if (exact) return exact;
  // 自定义回答：按关键词兜底。「不要修改」必须先于「修改」判，
  // 否则「不要修改规则」会被当成覆盖基座。
  const text = choice;
  if (text.includes("不要修改") || text.includes("沿用")) return "inherit";
  if (text.includes("覆盖") || text.includes("修改")) return "modify";
  if (text.includes("新增")) return "add";
  if (text.includes("不适用") || text.includes("不纳入") || text.includes("有误")) return "not_applicable";
  if (text.includes("重写")) return "rewrite";
  return "unanswered";
}

/**
 * 从结构化答案取动作。
 *
 * 优先读 action 字段：动作由界面的按钮决定，不进自然语言里猜。
 * 只有旧数据（没有 action）才退回按 choice 文案推断。
 */
export function actionOfAnswer(
  answer: { action?: string; choice?: string; note?: string; skipped?: boolean } | undefined,
): DecisionAction {
  if (!answer) return "unanswered";
  const action = answer.action;
  if (action === "inherit" || action === "modify" || action === "add" || action === "not_applicable" || action === "rewrite" || action === "pending") {
    return action;
  }
  if (answer.skipped) return "pending";
  return actionOfChoice(answer.choice, answer.skipped);
}

/** ID 类型字母 → 规则卡类型（用于查槽位表） */
const LETTER_TO_TYPE: Record<string, RuleType> = {
  R: "judgment",
  T: "timing",
  N: "counter",
  M: "record",
  F: "formula",
  K: "lookup",
  P: "settlement",
  V: "static-ui",
  I: "interaction",
  A: "animation",
};

/**
 * 骨架正文：槽位标题齐全（能过 Schema 与校验），内容标「待补」。
 *
 * 为什么不直接用模型写正文：AGENTS.md 关键约束 5「未决项不准 AI 自行补全」。
 * 需求陈述已经过人工确认，但把它展开成规则条款需要准确的条件与数值，
 * 这些只有规则方知道。所以生成的是可编辑骨架，不是最终卡。
 */
export function skeletonBody(ruleId: string, statement: string, operation: "add" | "modify"): string {
  const letter = ruleId.split("-")[1] ?? "R";
  const type = LETTER_TO_TYPE[letter] ?? "judgment";
  const slots = slotDefinitions[type] ?? slotDefinitions.judgment;
  return slots
    .map((slot) => {
      if (slot === "差异") return `- **差异**：${statement}`;
      if (slot === "杭麻") {
        return operation === "modify"
          ? `- **杭麻**：（待补：杭州原有的对应条款）`
          : `- **杭麻**：本玩法新增，杭州无对应条款`;
      }
      return `- **${slot}**：（待补）`;
    })
    .join("\n");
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

    // 沿用不需要提案：杭州已有这张卡，再生成一张是重复。
    // 之前 inherit 也进 items，导致第 5 步「可生成」里全是无需生成的条目。
    if (action === "inherit") {
      skipped.push({ ...item, blocked: "沿用杭州现有规则，无需生成提案" });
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

    // 到这里只剩 modify：必须能定位到要改哪张卡
    if (!baseRef) {
      skipped.push({
        ...item,
        blocked: "杭州基座里没有明显对应的规则卡，无法定位要修改哪条",
      });
      return;
    }
    const ruleId = ruleIdFor(variant, baseRef, index, req.category);
    // 修改必须带正文骨架：正文只有规则方知道，这里只给槽位框架
    const body = skeletonBody(ruleId, req.statement, "modify");
    items.push({
      ...item,
      proposal_operation: "modify",
      rule_id: ruleId,
      skeleton: true,
      pendingSlots: (body.match(/（待补）/g) ?? []).length,
    });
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

export interface GenerateResult {
  created: Array<{ id: string; operation: string; rule_id: string; target_path: string }>;
  failed: Array<{ requirement_id: string; error: string; issues?: string[] }>;
  blocked: Array<{ requirement_id: string; reason: string }>;
}

/**
 * 实际生成提案（写 .rule-studio/proposals/）。
 * 只生成「不需要正文」的 inherit 提案；modify/add 因缺正文一律阻塞。
 */
export function generateProposals(kbRoot: string, variant: string): GenerateResult {
  const plan = buildProposalPlan(kbRoot, variant);
  const result: GenerateResult = { created: [], failed: [], blocked: [] };

  for (const item of plan.items) {
    if (item.blocked) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: item.blocked });
      continue;
    }
    if (!item.proposal_operation || !item.rule_id) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: "缺少生成所需信息" });
      continue;
    }
    // add 不需要基座卡；inherit / modify 必须有
    if (item.proposal_operation !== "add" && !item.base_rule_ref) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: "缺少基座卡，无法沿用或修改" });
      continue;
    }

    const op = item.proposal_operation;
    const common = {
      proposal_type: "rule" as const,
      rule_id: item.rule_id,
      target_variant: variant,
      rationale: `需求分析生成（${item.basis}）；${
        op === "inherit" ? "正文逐字复用基座片段" : "正文为骨架，槽位需人工补齐后再应用"
      }`,
      evidence: [
        {
          requirement_id: item.evidence.requirement_id,
          source_ref: item.evidence.source_ref,
          anchor: item.evidence.anchor,
        },
      ],
    };

    // inherit 只声明沿用（不带正文）；add/modify 用骨架正文
    const letter = (item.rule_id.split("-")[1] ?? "R");
    const ruleType = LETTER_TO_TYPE[letter] ?? "judgment";
    const meta = {
      id: item.rule_id,
      origin: "variant" as const,
      type: ruleType,
      name: item.rule_id,
      scope: "four_player_friend_room" as const,
      status: "unresolved" as const,
      release_blocker: false,
      sources: [{ source: `rulebook/sources/${variant}/`, section: item.evidence.anchor }],
      depends_on: [],
      // modify 卡的 meta 必须带 base_rule_ref（variantRuleMetaSchema 强约束）；added 反之不能带
      ...(op === "modify" && item.base_rule_ref ? { base_rule_ref: item.base_rule_ref } : {}),
      change_type: op === "add" ? ("added" as const) : ("modified" as const),
      compares_to: [],
      not_applicable_slots: [],
    };

    const input: RuleProposalInput =
      op === "inherit"
        ? ({
            ...common,
            operation: "inherit",
            base_rule_ref: item.base_rule_ref,
            not_applicable_slots: [],
          } as unknown as RuleProposalInput)
        : ({
            ...common,
            operation: op,
            // add 的 schema 是 strict 且不含 base_rule_ref：不能带这个键（即使是 undefined）
            ...(item.base_rule_ref ? { base_rule_ref: item.base_rule_ref } : {}),
            content: { meta, body: skeletonBody(item.rule_id, item.statement, op === "add" ? "add" : "modify") },
          } as unknown as RuleProposalInput);

    const created = createProposalRecord(kbRoot, {
      proposal_type: "rule",
      input,
      ...(plan.change_id ? { change_id: plan.change_id } : {}),
    });
    if (created.ok) {
      result.created.push({
        id: created.proposal.id,
        operation: item.proposal_operation,
        rule_id: item.rule_id,
        target_path: created.proposal.target_path,
      });
    } else {
      result.failed.push({
        requirement_id: item.requirement_id,
        error: created.error,
        ...(created.issues ? { issues: created.issues } : {}),
      });
    }
  }

  return result;
}

/** 是否存在提取产物（第 5 步前置检查） */
export function hasExtraction(kbRoot: string, variant: string): boolean {
  const data = readExtraction(kbRoot);
  return !!data && data.batch.target_variant === variant;
}

