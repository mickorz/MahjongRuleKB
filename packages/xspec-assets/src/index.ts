// 口径资产的唯一定义（技能 + 差异口径 + 知识库）：哪些文件算「口径」、怎么算内容哈希
//
// 两端共用：
// - `apps/cli/src/import-xspec.ts`：导入时算一次，写进工作区来源记录；
// - `apps/web/src/xspec-intake/clarify.ts`：分析前算一次，说明「这次用的是哪一版口径」。
// 同一套文件、同一个算法，日志里的哈希才能对得上。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

export const XSPEC_SKILLS_DIR = ".opencode/skills";
export const XSPEC_RULES_FILE = `${XSPEC_SKILLS_DIR}/xspec-structure-diff/references/rules.md`;
export const XSPEC_KNOWLEDGE_DIR = "knowledge";

const ASSET_SPECS: Array<{ from: string; match?: RegExp }> = [
  { from: XSPEC_SKILLS_DIR, match: /SKILL\.md$/i },
  { from: XSPEC_RULES_FILE },
  { from: XSPEC_KNOWLEDGE_DIR, match: /\.md$/i },
];

/** 参与口径哈希的文件（相对根、正斜杠、排序后稳定） */
export function xspecAssetFiles(root: string): string[] {
  const out: string[] = [];
  for (const spec of ASSET_SPECS) {
    const abs = join(root, spec.from);
    if (!existsSync(abs)) continue;
    if (statSync(abs).isFile()) {
      out.push(spec.from);
      continue;
    }
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        const child = join(dir, entry.name);
        if (entry.isDirectory()) walk(child);
        else if (entry.isFile() && (!spec.match || spec.match.test(entry.name))) {
          out.push(relative(root, child).split("\\").join("/"));
        }
      }
    };
    walk(abs);
  }
  return [...new Set(out)].sort();
}

/** 口径内容哈希：技能全文 + rules.md + 知识库 Markdown */
export function hashXspecAssets(root: string): { contentHash: string; files: string[] } {
  const files = xspecAssetFiles(root);
  const hash = createHash("sha256");
  for (const rel of files) {
    hash.update(rel);
    hash.update("\u0000");
    hash.update(readFileSync(join(root, rel)));
    hash.update("\u0000");
  }
  return { contentHash: hash.digest("hex"), files };
}

/** 缺哪些口径资产（按读取顺序列，便于错误提示直接指路） */
export function missingXspecAssets(root: string): string[] {
  const missing: string[] = [];
  const skills = join(root, XSPEC_SKILLS_DIR);
  if (!existsSync(skills)) missing.push(XSPEC_SKILLS_DIR);
  if (!existsSync(join(root, XSPEC_RULES_FILE))) missing.push(XSPEC_RULES_FILE);
  const knowledge = join(root, XSPEC_KNOWLEDGE_DIR);
  if (!existsSync(knowledge)) missing.push(XSPEC_KNOWLEDGE_DIR);
  else if (readdirSync(knowledge, { withFileTypes: true }).every((entry) => !entry.isDirectory())) {
    missing.push(`${XSPEC_KNOWLEDGE_DIR}/<玩法>`);
  }
  return missing;
}