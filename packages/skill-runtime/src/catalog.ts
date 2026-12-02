// Skill 候选检索与排序（纯函数，确定性，不额外调用 LLM）
//
// 规则：
// - 用户点名（`/name` 或整词出现）优先，命中即排第一；
// - 其余按「名称命中 4 分、描述命中 1 分」打分；
// - 中文按二元组、英文按整词切分；只用于本地候选排序，不做语义理解。
import { SKILL_LIMITS, type SkillDescriptor } from "./types.ts";

const IGNORE = new Set(["the", "and", "with", "for", "skill", "use", "帮我", "我要", "可以", "一下", "这个", "那份", "技能"]);

export function terms(value: string, maxChars = 1200): Set<string> {
  const out = new Set<string>();
  const text = String(value ?? "").slice(0, maxChars).toLowerCase();
  const chunks = text.match(/[a-z0-9]+|\p{Script=Han}+/gu) ?? [];
  for (const chunk of chunks) {
    const chars = Array.from(chunk);
    if (chars.length < 2) continue;
    if (/^\p{Script=Han}/u.test(chunk)) {
      for (let i = 1; i < chars.length; i += 1) out.add(chars[i - 1]! + chars[i]!);
    } else if (!/^\d+$/.test(chunk)) {
      out.add(chunk);
    }
  }
  for (const word of IGNORE) out.delete(word);
  return out;
}

/** 用户在消息里点名的 Skill：`/name` 或整词出现；多个命中取最长的名字 */
export function namedSkill(message: string, skills: readonly SkillDescriptor[]): string | undefined {
  const text = String(message ?? "");
  if (!text) return undefined;
  const slash = [...text.matchAll(/\/([a-z][a-z0-9-]{0,63})\b/g)].map((m) => m[1]!);
  const hits = new Set<string>();
  for (const candidate of slash) {
    if (skills.some((skill) => skill.name === candidate)) hits.add(candidate);
  }
  for (const skill of skills) {
    const pattern = new RegExp(`(^|[^a-z0-9-])${skill.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9-]|$)`, "i");
    if (pattern.test(text)) hits.add(skill.name);
  }
  return [...hits].sort((a, b) => b.length - a.length)[0];
}

export interface RankedSkill {
  skill: SkillDescriptor;
  score: number;
}

/** 本地相关性排序（只比名称与描述，不读正文） */
export function rankSkills(
  skills: readonly SkillDescriptor[],
  query: string,
  limit: number = SKILL_LIMITS.maxCatalogCandidates,
): SkillDescriptor[] {
  const queryTerms = terms(query);
  if (queryTerms.size === 0) return [];
  const scored: RankedSkill[] = [];
  for (const skill of skills) {
    const nameTerms = terms(skill.name);
    const descTerms = terms(skill.description);
    let score = 0;
    for (const term of queryTerms) {
      if (nameTerms.has(term)) score += 4;
      else if (descTerms.has(term)) score += 1;
    }
    if (score > 0) scored.push({ skill, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name))
    .slice(0, Math.max(1, limit))
    .map((item) => item.skill);
}

/** 本轮要摆给模型看的候选：Skill 少就全给，多了只给相关的前 N 个 */
export function catalogFor(
  skills: readonly SkillDescriptor[],
  message: string,
  inlineMax: number = SKILL_LIMITS.maxCatalogInline,
  maxCandidates: number = SKILL_LIMITS.maxCatalogCandidates,
): SkillDescriptor[] {
  if (skills.length <= inlineMax) return [...skills];
  const named = namedSkill(message, skills);
  if (named) {
    const explicit = skills.find((skill) => skill.name === named);
    const rest = rankSkills(skills.filter((skill) => skill.name !== named), message, maxCandidates - 1);
    return explicit ? [explicit, ...rest] : rest;
  }
  return rankSkills(skills, message, maxCandidates);
}
