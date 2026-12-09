// Batch 2.5 结构契约：Proposal 与 Intake 的依赖方向必须是单向的
//
// 依据 2026-12-02 评审第四节四条契约：
//   1. proposals/ 不允许 import intake/
//   2. proposals-api.ts 不允许 import intake/
//   3. intake 节点允许 import proposals/（正向依赖，无需禁止）
//   4. proposals/ 业务模块不允许依赖 HTTP ServerResponse
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "apps/web/src");
const PROPOSALS = join(SRC, "proposals");
const INTAKE = join(SRC, "intake");

const read = (p: string): string => readFileSync(p, "utf8");

/**
 * 只看真实模块引用：注释里提到 intake/ 不算依赖。
 * 覆盖 from / side-effect import / 动态 import() / require()，与 layer-guard 的口径一致。
 */
const importSpecs = (src: string): string[] =>
  [...src.matchAll(/(?:from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1]!);

function proposalsFiles(): string[] {
  return readdirSync(PROPOSALS)
    .filter((n) => n.endsWith(".ts"))
    .map((n) => join(PROPOSALS, n));
}

describe("Proposal 模块边界", () => {
  it("proposals/ 不 import intake/（提案不依赖需求分析流程）", () => {
    const offenders = proposalsFiles().filter((f) => importSpecs(read(f)).some((spec) => spec.includes("intake/")));
    expect(offenders).toEqual([]);
  });

  it("proposals-api.ts 不 import intake/（通用 API 不依赖业务节点）", () => {
    const api = read(join(SRC, "proposals-api.ts"));
    expect(importSpecs(api).filter((spec) => spec.includes("intake/"))).toEqual([]);
  });

  it("proposals/ 不碰 HTTP：无 node:http，无 ServerResponse", () => {
    for (const file of proposalsFiles()) {
      const src = read(file);
      expect(src, file).not.toContain('from "node:http"');
      expect(src, file).not.toContain("ServerResponse");
    }
  });

  it("intake 节点调用 proposals/（正向依赖存在，不是各自一份实现）", () => {
    expect(read(join(INTAKE, "step-5-proposals/2-generate/index.ts"))).toContain('from "../../../proposals/create.ts"');
    expect(read(join(INTAKE, "step-5-proposals/4-approve/index.ts"))).toContain('from "../../../proposals/approve.ts"');
    expect(read(join(INTAKE, "step-5-proposals/5-apply/index.ts"))).toContain('from "../../../proposals/apply.ts"');
    expect(read(join(INTAKE, "step-5-proposals/3-edit-body/index.ts"))).toContain('from "../../../proposals/edit-body.ts"');
    expect(read(join(INTAKE, "routes.ts"))).toContain('from "../proposals/edit-body.ts"');
  });

  it("所有提案写入统一经过 store：业务模块不直接写文件（Batch 3）", () => {
    const business = ["create.ts", "approve.ts", "apply.ts", "edit-body.ts"].map((n) => join(PROPOSALS, n));
    for (const file of business) {
      const src = read(file);
      for (const writeCall of ["writeFileSync(", "renameSync(", "unlinkSync(", "writeProposalAtomic("]) {
        expect(src, `${file} → ${writeCall}`).not.toContain(writeCall);
      }
    }
  });

  it("批准/应用/创建/改正文的实现只有一份（不在 intake 里重复定义）", () => {
    const nodes = ["2-generate", "3-edit-body", "4-approve", "5-apply"].map((n) => read(join(INTAKE, "step-5-proposals", n, "index.ts")));
    for (const src of nodes) {
      expect(src).not.toContain("function approveProposal");
      expect(src).not.toContain("function applyProposal");
      expect(src).not.toContain("function createProposalRecord");
      expect(src).not.toContain("function updateProposalBody");
    }
  });
});
