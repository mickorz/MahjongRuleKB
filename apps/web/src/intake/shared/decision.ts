// 第 3 步的回答 → 处置动作（沿用/覆盖/新增/不适用/重写/未答）。
//
// 3.1 的覆盖矩阵同步与 5.1 的提案计划共用这张映射表，放 shared/ 免得跨步 import。
export type DecisionAction = "inherit" | "modify" | "add" | "not_applicable" | "rewrite" | "pending" | "unanswered";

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
