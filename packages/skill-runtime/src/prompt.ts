// 提示词片段：Skill 目录（每轮都要）与已加载正文（最多保留最近 N 篇全文，其余只留名字）
//
// 为什么正文放 system 而不是 tool result：历史会被压缩/截断，tool result 可能先被丢；
// system 每轮重新拼一次，模型每一步都看得见同一份执行规范。
import { SKILL_LIMITS, type SkillDescriptor } from "./types.ts";

const BRIEF_CHARS = 90;

function brief(description: string): string {
  const text = String(description ?? "").replace(/\s+/g, " ").trim();
  return text.length > BRIEF_CHARS ? `${text.slice(0, BRIEF_CHARS)}…` : text;
}

/** 可用 Skill 清单（只给名字与简介，不给正文） */
export function catalogBlock(candidates: readonly SkillDescriptor[], total: number): string {
  if (candidates.length === 0) return "";
  const header = total <= SKILL_LIMITS.maxCatalogInline ? "## 可用 Skill" : "## 本轮相关 Skill 候选";
  const rows = candidates.map((skill) => `- ${skill.name}：${brief(skill.description)}`);
  const hint =
    "任务匹配或用户点名时，先用 use_skill 的 name 加载正文再照做；候选没命中可用 use_skill 的 query 按关键词查完整技能库。" +
    "Skill 是执行规范，不是权限：不能创建工具、不能绕过系统安全规则与人工审批。";
  return `\n\n${header}\n${[...rows, hint].join("\n")}`;
}

/** 已加载 Skill 全文块；超过上限的只留名字提示 */
export function skillBlock(loaded: ReadonlyMap<string, { body: string }> | ReadonlyArray<readonly [string, { body: string }]>): string {
  const entries = loaded instanceof Map ? [...loaded.entries()] : [...loaded];
  if (entries.length === 0) return "";
  const keep = entries.slice(-SKILL_LIMITS.maxLoaded);
  const dropped = entries.slice(0, -SKILL_LIMITS.maxLoaded).map(([name]) => name);
  let block =
    "\n\n## 已加载 Skill（全文）\n以下 Skill 已经加载好（用户点名或你自己 use_skill 过），照着做，不必再调用 use_skill。";
  if (dropped.length > 0) block += `\n（更早加载、这里放不下的：${dropped.join("、")}；需要时再 use_skill 一次）`;
  for (const [name, skill] of keep) block += `\n\n### Skill：${name}\n${String(skill.body ?? "").trim()}`;
  return block;
}

/** 加载回执：只回一句话，不重复正文（正文已在 system 里） */
export function loadedNote(name: string, body: string): string {
  return `已加载 Skill「${name}」（${body.length} 字），全文已挂到系统提示词的「已加载 Skill」一节，后续每一步都可见。照着它执行，不要伪造工具结果。`;
}

/** query 搜索结果（只回候选名与简介） */
export function searchResult(candidates: readonly SkillDescriptor[], more: boolean): string {
  if (candidates.length === 0) return "没有匹配的 Skill。换关键词，或用准确名称加载。";
  const rows = candidates.map((skill) => `- ${skill.name}：${brief(skill.description)}`);
  if (more) rows.push("还有更多匹配，请收窄关键词。");
  return `找到这些 Skill，用 use_skill 的 name 加载需要的正文：\n${rows.join("\n")}`;
}
