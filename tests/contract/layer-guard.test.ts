// 分层守卫：领域层（packages/schema · packages/calculator · packages/compiler）必须保持纯函数，
// studio 的 I/O 存量用白名单棘轮控制，新增文件不得偷带 I/O。
//
// 依据 CLAUDE.md：磁盘、argv、网络只允许出现在 apps/（cli、web）与 studio 的适配/编排层。
// node:crypto / node:path / node:url 属于纯计算，不算 I/O。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const RUNTIME_DIRS = ["packages/studio-runtime", "packages/kb-domain"];
const PURE_PACKAGES = ["packages/schema", "packages/calculator", "packages/compiler"];

/** 真 I/O 模块（crypto/path/url 是纯计算，放行） */
const IO_MODULE = /^\s*import[^;]*from\s+["']node:(fs|child_process|worker_threads|net|http|https|os|cluster|dgram|tls|dns|readline|vm|module|perf_hooks)(\/[a-z]+)?["']/m;
const PROCESS_REACH = /\bprocess\.(argv|env|cwd|chdir|exit|stdin|stdout)\b/;

/** studio 里允许 I/O 的存量文件；新增条目等于把 I/O 塞回领域层，需在 PR 说明 */
const STUDIO_IO_ALLOWLIST = new Set([
  "packages/studio-runtime/src/assistant/runtime.ts",
  "packages/studio-runtime/src/audit/log.ts",
  "packages/studio-runtime/src/change/manager.ts",
  "packages/studio-runtime/src/edit/apply-batch.ts",
  "packages/studio-runtime/src/edit/mutation.ts",
  "packages/studio-runtime/src/edit/session.ts",
  "packages/studio-runtime/src/generate/llm-generator.ts",
  "packages/kb-domain/src/paths/fs-guard.ts",
  "packages/kb-domain/src/paths/stage-writer.ts",
  "packages/studio-runtime/src/pipeline/diff-review.ts",
  "packages/studio-runtime/src/pipeline/goldset.ts",
  "packages/studio-runtime/src/pipeline/lock.ts",
  "packages/studio-runtime/src/pipeline/run-log.ts",
  "packages/studio-runtime/src/pipeline/run-p0a.ts",
  "packages/studio-runtime/src/pipeline/run-p0b.ts",
  "packages/studio-runtime/src/pipeline/run-p1.ts",
  "packages/studio-runtime/src/pipeline/run-w1.ts",
  "packages/studio-runtime/src/pipeline/run-w2.ts",
  "packages/studio-runtime/src/query/configs.ts",
  "packages/studio-runtime/src/query/rules.ts",
  "packages/studio-runtime/src/query/compare.ts",
  "packages/studio-runtime/src/query/sources.ts",
  "packages/studio-runtime/src/transaction/apply.ts",
  // 规则/配置提案的原子提交：与 apply.ts 同类事务执行，目标文件是规则卡与 config.yaml
  "packages/studio-runtime/src/transaction/apply-rule.ts",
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
const studioFiles = rel(RUNTIME_DIRS.flatMap((d) => walk(join(ROOT, d))));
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

  it("studio-runtime / kb-domain 的 I/O 文件集合不得扩大（棘轮白名单）", () => {
    const offenders = ioOf(studioFiles).filter((f) => !STUDIO_IO_ALLOWLIST.has(f));
    expect(offenders).toEqual([]);
  });

  it("白名单不得过期（文件已消失就该删条目）", () => {
    const actual = new Set(ioOf(studioFiles));
    expect([...STUDIO_IO_ALLOWLIST].filter((f) => !actual.has(f))).toEqual([]);
  });

  it("契约层（kb-domain/contracts）不得依赖 I/O", () => {
    const offenders = ioOf(studioFiles.filter((f) => f.startsWith("packages/kb-domain/src/contracts/")));
    expect(offenders).toEqual([]);
  });
});

// 类型检查范围：开发期软链的第三方仓库不参与本仓库的类型检查。
//
// 依据 2026-12-02 评审：MahjongRuleKB 不为 pi-agentic-workflow 的依赖（acorn / pi-ai）负责；
// 两个仓库各自跑自己的 typecheck。exclude 只影响文件发现——若以后直接 import 它们的 .ts 源码，
// 这条用例先炸，提醒改成正式 package 依赖。
describe("tsconfig 检查范围", () => {
  const read = (rel: string): string => readFileSync(join(ROOT, rel), "utf8");

  it("exclude 里固定排除开发期软链目录", () => {
    const source = read("tsconfig.json");
    expect(source).toContain('"packages/@pi-agentic-workflow"');
  });

  it("仓库源码不 import 开发期软链里的路径（否则 exclude 挡不住）", () => {
    const dirs = ["apps", "packages", "tests", "scripts"];
    const offenders: string[] = [];
    const walk = (rel: string): void => {
      const abs = join(ROOT, rel);
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        const child = `${rel}/${entry.name}`;
        if (child === "packages/@pi-agentic-workflow") continue; // 软链本身不扫
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) walk(child);
        else if (/\.(ts|tsx|mts|cts)$/.test(entry.name)) {
          const src = readFileSync(join(ROOT, child), "utf8");
          // from / side-effect import / 动态 import() / require 都要挡：只查 from 会漏
          const SOFTLINK_IMPORT = /(?:from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)["'][^"']*@pi-agentic-workflow/;
          if (SOFTLINK_IMPORT.test(src)) offenders.push(child);
        }
      }
    };
    for (const dir of dirs) walk(dir);
    expect(offenders).toEqual([]);
  });
});
