// 阶段 4 补丁：server/ → apps/web/src/ 之后重算所有相对导入（含 tests 里指向 server 的导入）
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const sep = (p) => p.split("\\").join("/");

const TO_OLD = [["apps/web/src/", "server/"]];
const TO_NEW = [["server/", "apps/web/src/"]];

const apply = (rules, p) => {
  for (const [from, to] of rules) if (p.startsWith(from)) return to + p.slice(from.length);
  return p;
};

const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules") continue;
    const f = join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name.endsWith(".ts")) files.push(sep(relative(ROOT, f)));
  }
};
for (const d of ["apps/web/src", "tests", "packages", "apps/cli/src"]) walk(join(ROOT, d));

let touched = 0;
let rewrites = 0;
for (const newFile of files) {
  const absNew = join(ROOT, newFile);
  // 只有 apps/web/src 下的文件换过位置；tests/packages 位置没变
  const oldFile = apply(TO_OLD, newFile);
  if (oldFile === newFile) continue;
  const src = readFileSync(absNew, "utf8");
  const out = src.replace(/(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']*)\2/g, (all, lead, q, spec) => {
    const oldTarget = sep(relative(ROOT, resolve(ROOT, dirname(oldFile), spec)));
    const newTarget = apply(TO_NEW, oldTarget);
    const absTarget = join(ROOT, newTarget);
    if (!existsSync(absTarget)) {
      console.log("未解析", newFile, "->", spec);
      return all;
    }
    let rel = sep(relative(dirname(absNew), absTarget));
    if (!rel.startsWith(".")) rel = "./" + rel;
    if (rel === spec) return all;
    rewrites += 1;
    return lead + q + rel + q;
  });
  if (out !== src) {
    writeFileSync(absNew, out, "utf8");
    touched += 1;
  }
}

// tests 里指向 server/ 的导入：按新位置重算
for (const file of files.filter((f) => f.startsWith("tests/"))) {
  const abs = join(ROOT, file);
  const src = readFileSync(abs, "utf8");
  const out = src.replace(/(from\s+|import\s*\(\s*)(["'])(\.{1,2}\/[^"']*)\2/g, (all, lead, q, spec) => {
    const target = sep(relative(ROOT, resolve(ROOT, dirname(file), spec)));
    const mapped = apply(TO_NEW, target);
    if (mapped === target) return all;
    let rel = sep(relative(dirname(abs), join(ROOT, mapped)));
    if (!rel.startsWith(".")) rel = "./" + rel;
    rewrites += 1;
    return lead + q + rel + q;
  });
  if (out !== src) {
    writeFileSync(abs, out, "utf8");
    touched += 1;
  }
}

console.log("files rewritten", touched, "specifiers", rewrites);
