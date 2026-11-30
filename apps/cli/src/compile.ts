// 编译入口：校验 + 编译 + 写产物。磁盘写入只在这里。
// 用法：node apps/cli/src/compile.ts
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify as toYaml } from "yaml";
import type { VariantRuleMeta } from "../../../packages/schema/src/rule.ts";
import type { UnresolvedEntry } from "../../../packages/schema/src/unresolved.ts";
import { compileBase, compileVariant, dirFor, type CompileResult } from "../../../packages/compiler/src/compile.ts";
import { DEFAULT_PATHS, type CompilePaths } from "../../../packages/compiler/src/paths.ts";
import { resolveWorkspaceRoot } from "./workspace-root.ts";
import { createSnapshot } from "./snapshot-store.ts";
import { validateRuleset } from "../../../packages/compiler/src/validate.ts";
import { loadRuleset } from "./load-ruleset.ts";

/** 写产物 */
function writeOutput(dir: string, result: CompileResult, unresolved: UnresolvedEntry[]) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const dirs = new Set<string>(["guize", "shixu", "zhuangtai", "gongshi", "biaoge", "jiesuan", "jiemian"]);
  for (const d of dirs) mkdirSync(join(dir, d), { recursive: true });

  for (const r of result.rules) {
    const { meta, ..._ } = { meta: r.meta };
    // 产物 front matter：去掉 origin/change_type/base_rule_ref（保留溯源在 rule-index.json），加 compiled_origin
    const m = r.meta as Record<string, unknown>;
    const fm: Record<string, unknown> = {
      id: m.id,
      compiled_origin: r.origin,
      type: m.type,
      name: m.name,
      scope: m.scope,
      status: m.status,
      release_blocker: m.release_blocker,
      depends_on: m.depends_on,
      sources: m.sources,
    };
    if (r.origin === "variant") {
      const vm = m as unknown as VariantRuleMeta;
      fm.base_rule_ref = vm.base_rule_ref ?? null;
      fm.change_type = vm.change_type;
      fm.compares_to = vm.compares_to;
    }
    const content = `---\n${toYaml(fm).trimEnd()}\n---\n${r.body}`;
    const file = join(dir, dirFor(r.meta.id), `${r.meta.id.toLowerCase()}.md`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  writeFileSync(join(dir, "config.yaml"), toYaml(result.config.map((c) => ({ ...c, compiled_origin: c.origin }))), "utf8");
  writeFileSync(join(dir, "config.ui.yaml"), toYaml(result.configUi), "utf8");
  writeFileSync(join(dir, "manifest.yaml"), toYaml(result.manifest), "utf8");
  writeFileSync(join(dir, "rule-index.json"), JSON.stringify({ rule_aliases: result.ruleAliases }, null, 2) + "\n", "utf8");
  if (unresolved.length) writeFileSync(join(dir, "unresolved.yaml"), toYaml(unresolved), "utf8");

  // 编译报告
  const byType: Record<string, number> = {};
  for (const r of result.rules) byType[r.origin] = (byType[r.origin] ?? 0) + 1;
  const report = [
    `# 编译报告：${result.manifest.ruleset_id}`,
    "",
    `- 基础规则集：${(result.manifest.compiled_from as Record<string, string>).ruleset_id}@${(result.manifest.compiled_from as Record<string, string>).version}`,
    `- 规则总数：${result.rules.length}（继承自杭州 ${byType.base ?? 0}，来自萧山 ${byType.variant ?? 0}）`,
    `- 继承（inherited，不生成新卡）：${result.counts.inherited}`,
    `- 替换（modified）：${result.counts.replaced}`,
    `- 新增（added）：${result.counts.added}`,
    `- 配置合并：${result.counts.configMerged} 项`,
    `- 可发布：${result.manifest.releasable ? "是" : "否"}`,
    "",
    "## 阻塞项",
    "",
    ...(result.blockers.length ? result.blockers.map((b) => `- ${b}`) : ["无"]),
    "",
    "## 规则 ID 映射",
    "",
    "```json",
    JSON.stringify(result.ruleAliases, null, 2),
    "```",
    "",
  ].join("\n");
  writeFileSync(join(dir, "compile-report.md"), report, "utf8");
}

/** 主流程：校验并编译基础规则集与变种目录下全部变种，写入编译产物目录 */
export function main(paths: CompilePaths = DEFAULT_PATHS) {
  const base = loadRuleset(paths.baseDir, "base");
  if (validateRuleset(base).length) throw new Error(`${paths.baseDir} 校验未通过，先跑 node apps/cli/src/validate.ts`);

  writeOutput(join(paths.compiledDir, "hangzhou"), compileBase(base), []);

  for (const name of readdirSync(paths.variantsDir)) {
    const vdir = join(paths.variantsDir, name);
    if (!statSync(vdir).isDirectory()) continue;
    const variant = loadRuleset(vdir, "variant");
    const errs = validateRuleset(variant, base);
    if (errs.length) throw new Error(`${vdir} 校验未通过：\n${errs.map((e) => `  ${e.file} ${e.path} ${e.message}`).join("\n")}`);
    const result = compileVariant(base, variant);
    writeOutput(join(paths.compiledDir, name), result, variant.unresolved);
    console.log(`[compiled] ${name}: ${result.rules.length} 条规则（继承 ${result.counts.inherited} / 替换 ${result.counts.replaced} / 新增 ${result.counts.added}），配置 ${result.config.length} 项，${result.manifest.releasable ? "可发布" : `不可发布（${result.blockers.length} 个阻塞）`}`);
  }
  console.log(`[compiled] hangzhou: ${base.rules.length} 条规则（pass-through）`);
}

// 直接运行时执行（argv[1] 是本文件路径）；被测试 import 时不跑主流程
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolveWorkspaceRoot();
  // 编译前自动留还原点：specs 被误改、编译报错时能回到上一次可用状态
  try {
    const snap = createSnapshot(root, { label: "编译前自动快照", kind: "before-compile" });
    console.log(`[compile] 已留还原点 ${snap.id}（${snap.fileCount} 文件）`);
  } catch (e) {
    console.warn(`[compile] 自动快照失败（不阻塞编译）：${(e as Error).message}`);
  }
  const rel = (dir: string) => dir; // DEFAULT_PATHS 已是工作区相对路径
  void rel;
  main({ baseDir: join(root, DEFAULT_PATHS.baseDir), variantsDir: join(root, DEFAULT_PATHS.variantsDir), compiledDir: join(root, DEFAULT_PATHS.compiledDir) });
}
