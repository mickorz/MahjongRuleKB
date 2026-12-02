// 工作区初始化/迁移：把旧仓库布局（<repo>/documents + <repo>/packages/rulebook）
// 转成自包含工作区布局（<to>/documents + <to>/rulebook + workspace.json）。
// 用法：
//   node apps/cli/src/init-workspace.ts --from E:\WorkProjects\MahjongRuleKB --to E:\KBWorkspaces\mahjong [--name 杭州-萧山知识库] [--force]
// 2026-11-30 工作区物理分离（设计：dev-docs/design/2026-11-30-工作区物理分离设计.md）
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { checkXspecSource, importXspecAssets } from "./xspec-assets.ts";

interface Args {
  from: string;
  to: string;
  name?: string;
  force: boolean;
  /** 可选：xc-spec-clarify 根，给了就把技能与知识库一起导入工作区 */
  xspecSource?: string;
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const from = get("--from");
  const to = get("--to");
  if (!from || !to) {
    console.error("用法：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录> [--name <名称>] [--force]");
    process.exit(1);
  }
  const xspecSource = get("--xspec-source");
  return {
    from: resolve(from),
    to: resolve(to),
    name: get("--name"),
    force: argv.includes("--force"),
    ...(xspecSource ? { xspecSource: resolve(xspecSource) } : {}),
  };
}

/** 递归统计文件数（对账用） */
function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += countFiles(full);
    else total += 1;
  }
  return total;
}

/** 数规则卡：compiled/<variant>/ 下 front matter 含 id: 的 .md */
function countCards(compiledDir: string): Record<string, number> {
  const out: Record<string, number> = {};
  if (!existsSync(compiledDir)) return out;
  for (const variant of readdirSync(compiledDir, { withFileTypes: true })) {
    if (!variant.isDirectory()) continue;
    let cards = 0;
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".md")) {
          const body = readFileSync(full, "utf8");
          if (/^id:\s*\S+/m.test(body) && /^type:\s*\S+/m.test(body)) cards += 1;
        }
      }
    };
    walk(join(compiledDir, variant.name));
    out[variant.name] = cards;
  }
  return out;
}


/** 文本文件（yaml/md/json）逐个拷贝并把 CRLF 标准化为 LF；其余原样复制 */
function copyNormalized(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyNormalized(s, d);
      continue;
    }
    if (new RegExp("\.(yaml|yml|md|json)$").test(entry.name)) {
      writeFileSync(d, readFileSync(s, "utf8").replace(new RegExp("\r\n", "g"), "\n"), "utf8");
      continue;
    }
    cpSync(s, d);
  }
}

const args = parseArgs(process.argv.slice(2));

// 源检查：旧仓库布局的两个数据目录必须都在
const srcDocuments = join(args.from, "documents");
const srcRulebook = join(args.from, "packages", "rulebook");
for (const dir of [srcDocuments, srcRulebook]) {
  if (!existsSync(dir)) {
    console.error(`[init-workspace] 源缺失：${dir}（--from 必须指向含 documents/ 与 packages/rulebook/ 的旧仓库根）`);
    process.exit(1);
  }
}

// 目标检查：非空目录需要 --force
if (existsSync(args.to) && readdirSync(args.to).length > 0 && !args.force) {
  console.error(`[init-workspace] 目标已存在且非空：${args.to}（确认覆盖请加 --force）`);
  process.exit(1);
}

// 迁移前对账
const beforeCompiled = countCards(join(srcRulebook, "compiled"));
const beforeDocFiles = countFiles(srcDocuments);

// 拷贝：documents/ 与 packages/rulebook/ 转 rulebook/（文本文件 CRLF 统一转 LF：Windows git checkout 出的产物是 CRLF，正则与 diff 两侧都吃亏，工作区数据一律标准化）
mkdirSync(args.to, { recursive: true });
copyNormalized(srcDocuments, join(args.to, "documents"));
copyNormalized(srcRulebook, join(args.to, "rulebook"));
// .rule-studio 运行时数据（可选）：存在则一并带走（会话/审计/providers 跟着工作区走）
const srcRuntime = join(args.from, ".rule-studio");
if (existsSync(srcRuntime)) cpSync(srcRuntime, join(args.to, ".rule-studio"), { recursive: true });

// 工作区元数据
const variants = Object.keys(beforeCompiled).sort();
const meta = {
  version: 1,
  name: args.name ?? "知识库工作区",
  createdAt: new Date().toISOString(),
  variants,
  migratedFrom: args.from,
};
writeFileSync(join(args.to, "workspace.json"), `${JSON.stringify(meta, null, 2)}\n`, "utf8");

// 迁移后对账
const afterCompiled = countCards(join(args.to, "rulebook", "compiled"));
const afterDocFiles = countFiles(join(args.to, "documents"));
const cardsMatch = JSON.stringify(beforeCompiled) === JSON.stringify(afterCompiled);
const docsMatch = beforeDocFiles === afterDocFiles;

console.log(`[init-workspace] 工作区就绪：${args.to}`);
console.log(`  名称：${meta.name}`);
console.log(`  玩法：${variants.join("、")}`);
console.log(`  规则卡对账：${cardsMatch ? "一致" : "不一致！"} ${JSON.stringify(beforeCompiled)}`);
console.log(`  文档文件对账：${docsMatch ? "一致" : "不一致！"} ${beforeDocFiles} → ${afterDocFiles}`);
if (!cardsMatch || !docsMatch) {
  console.error("[init-workspace] 对账失败，请检查目标目录后重试");
  process.exit(1);
}
console.log(`[init-workspace] 后续使用：设置环境变量 RULE_STUDIO_WORKSPACE=${args.to}`);
