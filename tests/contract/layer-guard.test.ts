// 分层守卫（ratchet）：领域层必须保持纯函数。
//
// 依据（CLAUDE.md / AGENTS.md 既定架构）：
//   packages/schema · packages/calculator · studio 的大部分 → 纯计算与契约，不读写磁盘、不读 process
//   磁盘、argv、网络只允许出现在 I/O 适配层（server/、studio/paths、studio/*/run-*.ts 等）
//
// 做法：白名单记录「当前已经带 node:* 的文件」，其余文件一旦出现 node:* 立即失败。
// 这样不需要一次性大改，但能挡住回退（新增文件不得偷偷引入 I/O）。
//
// 新增白名单条目 = 把 I/O 放进领域层，需要在 PR 里说明理由。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SCANNED_DIRS = ["packages/schema", "packages/calculator", "compiler", "studio"];
const NODE_IMPORT = /^\s*import[^;]*from\s+["']node:/m;

/**
 * 允许 import node:* 的文件（I/O 适配与编排层）。
 * 目标：compiler/compile.ts 与 compiler/validator.ts 的 I/O 迁进 cli/ 后从本表移除。
 */
const I_O_ALLOWLIST = new Set([
  "compiler/compile.ts",
  "compiler/validator.ts",
  "studio/assistant/runtime.ts",
  "studio/audit/log.ts",
  "studio/change/manager.ts",
  "studio/edit/apply-batch.ts",
  "studio/edit/mutation.ts",
  "studio/edit/session.ts",
  "studio/generate/llm-generator.ts",
  "studio/generate/model-tiers.ts",
  "studio/graph/artifacts.ts",
  "studio/paths/fs-guard.ts",
  "studio/paths/registry.ts",
  "studio/paths/stage-writer.ts",
  "studio/pipeline/diff-review.ts",
  "studio/pipeline/goldset.ts",
  "studio/pipeline/lock.ts",
  "studio/pipeline/run-log.ts",
  "studio/pipeline/run-p0a.ts",
  "studio/pipeline/run-p0b.ts",
  "studio/pipeline/run-p1.ts",
  "studio/pipeline/run-w1.ts",
  "studio/pipeline/run-w2.ts",
  "studio/query/configs.ts",
  "studio/query/rules.ts",
  "studio/query/sources.ts",
  "studio/transaction/apply.ts",
]);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const files = SCANNED_DIRS.flatMap((d) => walk(join(ROOT, d))).map((f) => relative(ROOT, f).replace(/\\/g, "/"));
const withNodeImports = files.filter((f) => NODE_IMPORT.test(readFileSync(join(ROOT, f), "utf8")));

describe("分层守卫：领域层纯度", () => {
  it("扫描到预期数量的源文件（防止目录改名后守卫静默失效）", () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it("除白名单外，不得 import node:*", () => {
    const offenders = withNodeImports.filter((f) => !I_O_ALLOWLIST.has(f));
    expect(offenders).toEqual([]);
  });

  it("白名单不得过期（文件已不存在或不含 node:* 就应删条目）", () => {
    const stale = [...I_O_ALLOWLIST].filter((f) => !withNodeImports.includes(f));
    expect(stale).toEqual([]);
  });

  it("schemas 与 calculators 始终纯函数", () => {
    const offenders = withNodeImports.filter(
      (f) => f.startsWith("packages/schema/") || f.startsWith("packages/calculator/"),
    );
    expect(offenders).toEqual([]);
  });

  it("契约层（studio/contracts）不得依赖 I/O", () => {
    const offenders = withNodeImports.filter((f) => f.startsWith("studio/contracts/"));
    expect(offenders).toEqual([]);
  });
});
