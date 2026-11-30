// 分层守卫：领域层（packages/schema · packages/calculator · packages/compiler）必须保持纯函数，
// studio 的 I/O 存量用白名单棘轮控制，新增文件不得偷带 I/O。
//
// 依据 CLAUDE.md：磁盘、argv、网络只允许出现在 apps/（cli、web）与 studio 的适配/编排层。
// node:crypto / node:path / node:url 属于纯计算，不算 I/O。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const STUDIO_DIR = "studio";
const PURE_PACKAGES = ["packages/schema", "packages/calculator", "packages/compiler"];

/** 真 I/O 模块（crypto/path/url 是纯计算，放行） */
const IO_MODULE = /^\s*import[^;]*from\s+["']node:(fs|child_process|worker_threads|net|http|https|os|cluster|dgram|tls|dns|readline|vm|module|perf_hooks)(\/[a-z]+)?["']/m;
const PROCESS_REACH = /\bprocess\.(argv|env|cwd|chdir|exit|stdin|stdout)\b/;

/** studio 里允许 I/O 的存量文件；新增条目等于把 I/O 塞回领域层，需在 PR 说明 */
const STUDIO_IO_ALLOWLIST = new Set([
  "studio/assistant/runtime.ts",
  "studio/audit/log.ts",
  "studio/change/manager.ts",
  "studio/edit/apply-batch.ts",
  "studio/edit/mutation.ts",
  "studio/edit/session.ts",
  "studio/generate/llm-generator.ts",
  "studio/generate/model-tiers.ts",
  "studio/paths/fs-guard.ts",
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
  "studio/query/compare.ts",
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

const rel = (files: string[]) => files.map((f) => relative(ROOT, f).split("\\").join("/"));
const pureFiles = rel(PURE_PACKAGES.flatMap((d) => walk(join(ROOT, d))));
const studioFiles = rel(walk(join(ROOT, STUDIO_DIR)));
const ioOf = (files: string[]) =>
  files.filter((f) => {
    const src = readFileSync(join(ROOT, f), "utf8");
    return IO_MODULE.test(src) || PROCESS_REACH.test(src);
  });

describe("分层守卫：领域层纯度", () => {
  it("扫描到预期数量的源文件（目录改名后不许静默失效）", () => {
    expect(pureFiles.length).toBeGreaterThan(15);
    expect(studioFiles.length).toBeGreaterThan(50);
  });

  it("packages/{schema,calculator,compiler} 不碰磁盘 / 进程", () => {
    expect(ioOf(pureFiles)).toEqual([]);
  });

  it("studio 的 I/O 文件集合不得扩大（棘轮白名单）", () => {
    const offenders = ioOf(studioFiles).filter((f) => !STUDIO_IO_ALLOWLIST.has(f));
    expect(offenders).toEqual([]);
  });

  it("白名单不得过期（文件已消失就该删条目）", () => {
    const actual = new Set(ioOf(studioFiles));
    expect([...STUDIO_IO_ALLOWLIST].filter((f) => !actual.has(f))).toEqual([]);
  });

  it("契约层（studio/contracts）不得依赖 I/O", () => {
    const offenders = ioOf(studioFiles.filter((f) => f.startsWith("studio/contracts/")));
    expect(offenders).toEqual([]);
  });
});
