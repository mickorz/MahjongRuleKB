// 把 xc-spec-clarify 的技能与知识库导入工作区（工作区创建时跑一次；之后 intake 只读工作区）
//
// 用法：
//   node apps/cli/src/import-xspec.ts --to <工作区> --from <xc-spec-clarify 根> [--force]
// 也可以配合工作区初始化：
//   node apps/cli/src/init-workspace.ts --from <旧仓库> --to <工作区> --xspec-source <xc-spec-clarify 根>
import { importXspecAssets, checkXspecSource } from "./xspec-assets.ts";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

function get(argv: string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

const argv = process.argv.slice(2);
const from = get(argv, "--from") ?? process.env.XSPEC_PROJECT_ROOT;
const to = get(argv, "--to") ?? process.env.RULE_STUDIO_WORKSPACE;

if (!from || !to) {
  console.error("用法：node apps/cli/src/import-xspec.ts --to <工作区> --from <xc-spec-clarify 根> [--force]");
  process.exit(1);
}

const source = resolve(from);
const workspace = resolve(to);
const missing = checkXspecSource(source);
if (missing.length > 0) {
  console.error(`[import-xspec] 口径源缺少：${missing.join("、")}（${source}）`);
  process.exit(1);
}
if (!existsSync(workspace)) {
  console.error(`[import-xspec] 工作区不存在：${workspace}（先创建工作区或用 init-workspace）`);
  process.exit(1);
}

try {
  const result = importXspecAssets({ from: source, to: workspace, force: argv.includes("--force") });
  console.log(`[import-xspec] 导入完成：${result.workspace}`);
  console.log(`  来源：${result.source}`);
  console.log(`  已复制：${result.copied.join("、") || "(无)"}${result.skipped.length ? `；已存在跳过：${result.skipped.join("、")}（需覆盖加 --force）` : ""}`);
  console.log(`  文件数：${result.files}，内容哈希：${result.contentHash.slice(0, 12)}`);
  console.log(`  来源记录：${result.sourceFile}`);
} catch (error) {
  console.error(`[import-xspec] 失败：${(error as Error).message}`);
  process.exit(1);
}