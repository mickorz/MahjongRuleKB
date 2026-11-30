// Vitest 配置
// 只收集本仓库 tests/ 下的测试。thirdparties/（如 thirdparties 下的子模块）与 dev-examples/ 里有各自的测试文件，
// 不属于知识库的测试体系；没有本配置时 Vitest 会扫描整个仓库，把子模块的测试一并跑进来。
//
// 工作区物理分离（2026-11-30）：仓库不再包含数据（documents/、rulebook/）。
// 读真实数据的测试（下列清单）需要 RULE_STUDIO_WORKSPACE 指向工作区才运行；
// 未设置时自动排除（CI / 新克隆环境照常全绿）。指向开发工作区时全部恢复。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

/** 读真实工作区数据的测试：需要 RULE_STUDIO_WORKSPACE */
const REAL_DATA_TESTS = [
  "tests/studio/pipeline/generate-ai.test.ts",
  "tests/studio/pipeline/lock.test.ts",
  "tests/studio/pipeline/p0a.test.ts",
  "tests/studio/pipeline/p0b.test.ts",
  "tests/studio/pipeline/p1p2.test.ts",
  "tests/studio/pipeline/p3.test.ts",
  "tests/studio/pipeline/run-w1.test.ts",
  "tests/studio/pipeline/w1-checks.test.ts",
  "tests/studio/pipeline/w2.test.ts",
  "tests/studio/pipeline/w5.test.ts",
  "tests/studio/pipeline/w5-multivariant.test.ts",
  "tests/compiler/compile.test.ts",
  "tests/compiler/compile-purity.test.ts",
  "tests/compiler/reading-questions.test.ts",
  "tests/compiler/rule-ids.test.ts",
  "tests/compiler/ruleset-kind.test.ts",
  "tests/compiler/structure.test.ts",
  "tests/compiler/variant-refs.test.ts",
  "tests/compiler/paths.test.ts",
  "tests/regression/gold-set.test.ts",
  "tests/contract/ref-inline.test.ts",
  "tests/studio/query/compare.test.ts",
  "tests/studio/query/configs.test.ts",
  "tests/studio/query/rules.test.ts",
  "tests/studio/query/sources.test.ts",
  "tests/studio/query/unresolved.test.ts",
  "tests/studio/assistant/runtime.test.ts",
].map((file) => `**/${file}`);

const workspaceReady =
  process.env.RULE_STUDIO_WORKSPACE && existsSync(join(process.env.RULE_STUDIO_WORKSPACE, "workspace.json"));

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: workspaceReady ? [] : REAL_DATA_TESTS,
  },
});
