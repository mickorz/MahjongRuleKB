// 导入路径迁移：按「旧路径前缀 → 新路径前缀」重算所有 .ts/.mjs 里的相对导入
// 用途：目录重构（如 server/ → apps/web/src/）后一次性修引用，比手改可靠。
// 用法（仓库根）：
//   node packages/dev-tools/src/migrate-imports.ts <oldPrefix> <newPrefix> [<old2> <new2> ...] [--dry]
// 例：node packages/dev-tools/src/migrate-imports.ts server/ apps/web/src/ --dry
// 边界：只改相对导入（./ ../），不碰包名导入；跳过 node_modules/.git/thirdparties/vendor/dist。
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { isMain } from "./main.ts";

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", ".git", "thirdparties", "vendor", "dist", "out", "build", ".rule-studio"]);
const SEP = "/";

const toPosix = (p: string): string => p.split("\\").join(SEP);

export interface MigrateResult {
  touched: number;
  rewrites: number;
  changed: string[];
}

export function migrate(prefixes: Array<[string, string]>, options: { dry?: boolean; root?: string } = {}): MigrateResult {
  const root = options.root ?? ROOT;
  const map = (repoPath: string): string => {
    for (const [from, to] of prefixes) if (repoPath.startsWith(from)) return to + repoPath.slice(from.length);
    return repoPath;
  };

  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(ts|mjs|js)$/.test(e.name)) files.push(toPosix(relative(root, full)));
    }
  };
  walk(root);

  const result: MigrateResult = { touched: 0, rewrites: 0, changed: [] };
  for (const oldFile of files) {
    const newFile = map(oldFile);
    const absNew = join(root, newFile);
    if (!existsSync(absNew)) continue;
    const src = readFileSync(absNew, "utf8");
    const out = src.replace(/(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']*)\2/g, (all, lead: string, q: string, spec: string) => {
      const oldTarget = resolve(root, dirname(oldFile), spec);
      const oldRel = toPosix(relative(root, oldTarget));
      const newTarget = map(oldRel);
      if (newTarget === oldRel) return all;
      let rel = toPosix(relative(dirname(absNew), join(root, newTarget)));
      if (!rel.startsWith(".")) rel = "./" + rel;
      result.rewrites += 1;
      return lead + q + rel + q;
    });
    if (out !== src) {
      result.touched += 1;
      result.changed.push(newFile);
      if (!options.dry) writeFileSync(absNew, out, "utf8");
    }
  }
  return result;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2).filter((a) => a !== "--dry");
  const dry = process.argv.includes("--dry");
  if (args.length === 0 || args.length % 2 !== 0) {
    console.error("用法：node packages/dev-tools/src/migrate-imports.ts <old> <new> [<old2> <new2> …] [--dry]");
    process.exit(1);
  }
  const pairs = Array.from({ length: args.length / 2 }, (_, i) => [args[i * 2]!, args[i * 2 + 1]!] as [string, string]);
  const result = migrate(pairs, { dry });
  console.log(`${dry ? "[dry] " : ""}改写 ${result.rewrites} 处导入，涉及 ${result.touched} 个文件`);
  for (const file of result.changed) console.log("  ", file);
}
