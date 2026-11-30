// 原子需求的枚举取值（单独成文件，避免 requirement.ts 与 coverage.ts 循环引用）
// 覆盖六类与既有 11 类规则卡的映射关系，但不复用 RuleType —— 需求分类是「文档表达」维度，
// 与「规则卡类型」不是同一概念（一条公式需求可能产出一张 formula 卡 + 一张 lookup 卡）。

/** 需求类别：与 v1.2 FR-3.2 一致，对应可产出的卡片族 */
export const requirementCategoryValues = [
  "rule", // 判定类（触发/条件/否则/结果/验收）
  "config", // 配置项
  "formula", // 算分公式
  "settlement", // 入账与分配
  "timing", // 时序流程
  "ui", // 界面静态/交互/动效
] as const;
export type RequirementCategory = (typeof requirementCategoryValues)[number];

/** 相对基座的变更意图 */
export const requirementIntentValues = [
  "inherit", // 沿用基座，无需改动
  "modify", // 修改基座行为
  "add", // 基座没有的新规则
  "not_applicable", // 本玩法不适用
  "unknown", // 原文未明确，待拷问
] as const;
export type RequirementIntent = (typeof requirementIntentValues)[number];

/** 需求类别 → 可能产出的规则卡类型（供生成阶段参考，不做强约束） */
export const categoryToRuleTypes: Readonly<Record<RequirementCategory, readonly string[]>> = {
  rule: ["judgment", "interaction"],
  config: [],
  formula: ["formula", "lookup"],
  settlement: ["settlement", "counter"],
  timing: ["timing", "record"],
  ui: ["static-ui", "interaction", "animation"],
};
