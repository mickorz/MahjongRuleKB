// 规则卡正文解析：front matter、槽位名、正文里的规则引用。纯字符串处理。
import { parse as parseYaml } from "yaml";

/** 解析 Markdown 的 YAML front matter 和正文 */
export function splitFrontMatter(text: string): { meta: unknown; body: string } {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error("缺少 YAML front matter");
  return { meta: parseYaml(m[1]), body: m[2] };
}

/** 提取正文里的槽位名：形如 `- **触发**：` 或 `- **触发**:` */
export function extractSlots(body: string): Set<string> {
  const slots = new Set<string>();
  const re = /^\s*[-*]\s*\*\*(.+?)\*\*\s*[：:]/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) slots.add(m[1].trim());
  return slots;
}

/** 提取正文里引用的规则 ID */
export function extractBodyRefs(body: string): string[] {
  const ids: string[] = [];
  const re = /`((?:HJ|XS)-[RTNMFKPVIA]-[A-Z0-9]+(?:-[A-Z0-9]+)*)`/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) ids.push(m[1]);
  return ids;
}
