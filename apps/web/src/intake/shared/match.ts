// 需求陈述 ↔ 基座卡的相似度打分：2.2 挑候选卡、5.1 补基座卡都用它。
import type { RuleRecord } from "../../../../../packages/studio-runtime/src/query/rules.ts";

/** 需求陈述与基座卡的匹配打分：名称命中权重最高，其次是正文关键词 */
export function matchScore(statement: string, record: RuleRecord): number {
  const needle = statement.replace(/\s+/g, "");
  const name = record.meta.name;
  let score = 0;
  if (needle.includes(name)) score += 0.6;
  // 名称的二元组在陈述中出现
  const bigrams = new Set<string>();
  for (let i = 0; i + 2 <= name.length; i++) bigrams.add(name.slice(i, i + 2));
  let hit = 0;
  for (const bg of bigrams) if (needle.includes(bg)) hit += 1;
  if (bigrams.size > 0) score += (hit / bigrams.size) * 0.3;
  // 正文关键词（取长度 >= 2 的中文片段）
  const bodyTokens = new Set(record.body.match(/[\u4e00-\u9fa5]{2,6}/g) ?? []);
  let bodyHit = 0;
  for (const token of bodyTokens) if (needle.includes(token)) bodyHit += 1;
  if (bodyTokens.size > 0) score += Math.min(0.1, (bodyHit / bodyTokens.size) * 0.2);
  return score;
}

export function matchReason(statement: string, record: RuleRecord): string {
  if (statement.includes(record.meta.name)) return `需求陈述中直接出现基座卡名「${record.meta.name}」`;
  return `与基座卡「${record.meta.name}」正文有词汇重合`;
}
