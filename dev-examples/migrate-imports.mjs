// 一次性迁移工具：按「旧路径前缀 → 新路径前缀」重算相对导入。
// 用法：node -e "import('./dev-examples/migrate-imports.mjs').then(({migrate})=>console.log(migrate([...])))"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", ".git", "thirdparties", "vendor", "dev-examples", "documents"]);
const SEP = "/";

function toPosix(p) {
  return p.split("\\").join(SEP);
}

export function migrate(prefixes) {
  const map = (repoPath) => {
    for (const [from, to] of prefixes) {
      if (repoPath.startsWith(from)) return to + repoPath.slice(from.length);
    }
    return repoPath;
  };

  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(".ts") || e.name.endsWith(".mjs")) files.push(toPosix(relative(ROOT, full)));
    }
  };
  walk(ROOT);

  let touched = 0;
  let rewrites = 0;
  const changed = [];
  for (const oldFile of files) {
    const newFile = map(oldFile);
    const absNew = join(ROOT, newFile);
    if (!existsSync(absNew)) continue;
    const src = readFileSync(absNew, "utf8");
    const out = src.replace(/(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']*)\2/g, (all, lead, q, spec) => {
      const oldTarget = resolve(ROOT, dirname(oldFile), spec);
      const oldRel = toPosix(relative(ROOT, oldTarget));
      const newTarget = map(oldRel);
      if (newTarget === oldRel) return all;
      let rel = toPosix(relative(dirname(absNew), join(ROOT, newTarget)));
      if (!rel.startsWith(".")) rel = "./" + rel;
      rewrites += 1;
      return lead + q + rel + q;
    });
    if (out !== src) {
      writeFileSync(absNew, out, "utf8");
      touched += 1;
      changed.push(newFile);
    }
  }
  return { touched, rewrites, changed };
}
