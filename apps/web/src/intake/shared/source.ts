// 源文件读取与切块：清单、按标题分块（证据锚点用）、提取产物是否还绑着现存源文件。
//
// 三个函数都被多个节点使用（1.1 列清单、2.x 校验、5.x 前置），所以放 shared/。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** 读取某变体已登记的源文件清单（.rule-studio/changes/active/<CHG>/sources.json 或目录扫描） */
export function listSourceFiles(kbRoot: string, variant: string): Array<{ name: string; path: string; bytes: number }> {
  const dir = join(kbRoot, "rulebook", "sources", variant);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => {
      const full = join(dir, name);
      const text = readFileSync(full, "utf8");
      return { name, path: `rulebook/sources/${variant}/${name}`, bytes: Buffer.byteLength(text, "utf8") };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 把 Markdown 按标题切块并带行号：为提取与证据锚点提供定位 */
export function splitByHeading(
  text: string,
): Array<{ headingPath: string[]; lineRange: [number, number]; content: string }> {
  const lines = text.split(/\r?\n/);
  const out: Array<{ headingPath: string[]; lineRange: [number, number]; content: string }> = [];
  const stack: Array<{ level: number; title: string }> = [];
  // 初始块：文档可能完全没有标题，此时整体作为一块（headingPath 为空）
  let current: { headingPath: string[]; start: number; lines: string[] } | null = { headingPath: [], start: 1, lines: [] };

  const flush = (endLine: number): void => {
    if (!current) return;
    const content = current.lines.join("\n").trim();
    if (content) {
      out.push({ headingPath: current.headingPath, lineRange: [current.start, endLine], content });
    }
    current = null;
  };

  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) {
      flush(index); // 上一块到标题前一行结束
      const level = match[1]!.length;
      while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
      stack.push({ level, title: match[2]!.trim() });
      current = { headingPath: stack.map((s) => s.title), start: index + 1, lines: [] };
      return;
    }
    if (current) current.lines.push(line);
  });
  flush(lines.length);
  return out;
}

/**
 * 提取产物是否仍绑定到现存源文件。
 *
 * 为什么要查：删掉源文件后 extraction.json 还躺在 .rule-studio 里，
 * 不校验的话会用过期结果继续生成提案——证据链就断了。
 * 判据：<CHG-NNN>-*.md 的文件内容 hash 必须命中产物里的 file_sha256。
 */
export function extractionStillValid(kbRoot: string, variant: string, extraction: { batch: { source_record_ids?: string[]; requirements?: Array<{ evidence_anchor?: { file_sha256?: string } }> } }, changeId: string | undefined): boolean {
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

export function readdirSafe(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
