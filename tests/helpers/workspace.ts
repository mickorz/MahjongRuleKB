// 工作区物理分离后的测试辅助：
// 仓库不再包含数据（documents/、rulebook/），读真实数据的测试必须指向开发工作区。
// 用法：
//   const ws = devWorkspaceRoot();
//   it.skipIf(!ws)("...", () => { readBaseRuleSet(join(ws!, PATHS.baseDir)); ... });
// 未设置 RULE_STUDIO_WORKSPACE 时这类测试自动跳过（CI 无数据环境照常绿）。
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { PATHS, WORKSPACE_META } from "../../packages/compiler/src/paths.ts";

/** 开发工作区根（RULE_STUDIO_WORKSPACE 环境变量）；未设置或无效返回 undefined */
export function devWorkspaceRoot(): string | undefined {
  const env = process.env.RULE_STUDIO_WORKSPACE;
  if (env && existsSync(join(env, WORKSPACE_META))) return resolve(env);
  return undefined;
}

/** 工作区内路径便捷拼接（根未设置时抛错，提示补环境变量） */
export function wsPath(...parts: string[]): string {
  const root = devWorkspaceRoot();
  if (!root) throw new Error(`未设置 RULE_STUDIO_WORKSPACE：读真实数据的测试需要指向工作区（含 ${WORKSPACE_META}）`);
  return join(root, ...parts);
}

/** 常用子目录快捷方式 */
export const ws = {
  root: () => wsPath(),
  baseDir: () => wsPath(PATHS.baseDir),
  variantsDir: () => wsPath(PATHS.variantsDir),
  compiledDir: () => wsPath(PATHS.compiledDir),
  sourcesDir: () => wsPath(PATHS.sourcesDir),
  documents: (variant: string) => wsPath("documents", variant),
  /** 变体规则集目录 */
  variantSpec: (name: string) => wsPath(PATHS.variantsDir, name),
  /** 编译产物变体目录 */
  compiledVariant: (name: string) => wsPath(PATHS.compiledDir, name),
};
