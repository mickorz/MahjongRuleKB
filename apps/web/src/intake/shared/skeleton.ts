// 规则卡骨架正文：槽位标题齐全（能过 Schema 与校验），内容统一标「待补」。
//
// 为什么不直接用模型写的正文：AGENTS.md 关键约束 5「未决项不准 AI 自行补全」。
// 需求陈述已过人工确认，但展开成条款需要准确的条件与数值，只有规则方知道。
import { slotDefinitions } from "../../../../../packages/schema/src/slot-definitions.ts";
import type { RuleType } from "../../../../../packages/schema/src/rule.ts";

/** ID 类型字母 → 规则卡类型（用于查槽位表） */
export const LETTER_TO_TYPE: Record<string, RuleType> = {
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
