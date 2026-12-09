// Batch 4 契约：intake 按大步骤拆分后的结构约束（评审 §7.2 第 17–20 条）
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd(), "apps/web/src/intake");
const STEPS = ["step-1-upload", "step-2-analyze", "step-3-confirm", "step-4-requirements", "step-5-proposals"];

/** 递归列出目录下所有 .ts（相对路径），用于节点子目录的结构约束 */
function tsFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...tsFiles(dir, rel));
    else if (entry.name.endsWith(".ts")) out.push(rel);
  }
  return out;
}

describe("intake/ 目录结构", () => {
  it("大步骤各一个文件夹，含 page.ts；旧 intake.ts 已删", () => {
    for (const s of STEPS) {
      expect(existsSync(join(ROOT, s, "page.ts")), s).toBe(true);
    }
    expect(existsSync(join(ROOT, "index.ts"))).toBe(true);
    expect(existsSync(join(process.cwd(), "apps/web/src/intake.ts"))).toBe(false);
  });

  it("每个 page.ts 导出 BODY_n 与 JS_n，内容保持模板转义形态（不再二次转义）", () => {
    for (const [i, s] of STEPS.entries()) {
      const n = i + 1;
      const src = readFileSync(join(ROOT, s, "page.ts"), "utf8");
      expect(src).toContain(`export const BODY_${n} = \``);
      expect(src).toContain(`export const JS_${n} = \``);
      // HEAD 源里的正则是 \\d（模板转义），搬过来还应该是 \\d；若被二次转义会变成 \\\\d
      expect(src).not.toContain("\\\\\\\\d");
    }
  });

  it("index.ts 只做壳与拼装：五步 body/JS 都从 page.ts 来", () => {
    const src = readFileSync(join(ROOT, "index.ts"), "utf8");
    for (const n of [1, 2, 3, 4, 5]) {
      expect(src).toContain(`\${BODY_${n}}`);
      expect(src).toContain(`\${JS_${n}}`);
    }
    // 不再有各步的业务代码（以第 2 步的 runAnalyze 为例）
    expect(src).not.toContain("var runAnalyze");
    expect(src.split("\n").length).toBeLessThan(600); // 原 1241 行
  });

  it("step-N 之间不互相 import（跨步数据走 status/ 或 app.ts），节点目录递归检查", () => {
    for (const s of STEPS) {
      for (const rel of tsFiles(join(ROOT, s))) {
        const src = readFileSync(join(ROOT, s, rel), "utf8");
        for (const other of STEPS) {
          if (other === s) continue;
          expect(src, `${s}/${rel} → ${other}`).not.toContain(`../${other}/`);
        }
      }
    }
  });

  it("节点目录：有业务代码的节点各一个 <n>-<kebab>/index.ts", () => {
    const NODES: Record<string, string[]> = {
      "step-1-upload": ["1-upload-doc", "2-recommend-baseline", "3-name-workspace", "4-confirm-baseline"],
      "step-3-confirm": ["1-answer"],
      "step-5-proposals": ["1-plan", "2-generate"],
    };
    for (const [step, nodes] of Object.entries(NODES)) {
      for (const node of nodes) {
        expect(existsSync(join(ROOT, step, node, "index.ts")), `${step}/${node}`).toBe(true);
      }
    }
    // 旧散文件已就地拆进节点目录后删除，不留双份
    for (const dead of ["intake-baseline.ts", "intake-progress.ts", "intake-proposals.ts", "intake-coverage.ts", "intake-tools.ts", "intake-baseline-client.ts"]) {
      expect(existsSync(join(process.cwd(), "apps/web/src", dead)), dead).toBe(false);
    }
  });

  it("节点之间只许引用 shared/、自己目录的附属物、或同一步更靠前的节点", () => {
    for (const s of STEPS) {
      for (const rel of tsFiles(join(ROOT, s))) {
        if (!rel.includes("/")) continue; // 步级 page.ts 不参与
        const node = rel.split("/")[0]!;
        const src = readFileSync(join(ROOT, s, rel), "utf8");
        const specs = [...src.matchAll(/from "(\.\.\/[^"]+)"/g)].map((m) => m[1]!);
        for (const spec of specs) {
          if (spec.includes("/shared/")) continue; // 纯工具层，任何节点可用
          const peer = /^\.\.\/\.\.\/(?!\.\.\/)([^/]+)\//.exec(spec); // ../../<node>/…：同一步的兄弟节点
          if (!peer) continue; // ../../../… 是 apps 层公共模块（providers-store 等）
          const from = Number(node.split("-")[0]);
          const to = Number((peer[1] ?? "").split("-")[0]);
          expect(Number.isFinite(to) && to < from, `${s}/${rel} → ${spec}（只许引用更靠前的节点）`).toBe(true);
        }
      }
    }
  });

  it("intake 路由集中在 intake/routes.ts，app.ts 只留 URL 表与装配", () => {
    const app = readFileSync(join(process.cwd(), "apps/web/src/app.ts"), "utf8");
    expect(existsSync(join(ROOT, "routes.ts"))).toBe(true);
    // 装配点：每条路由一行调用，不再把业务写在 app.ts
    for (const fn of ["intakePage", "intakeStatus", "intakeInboxUpload", "intakeRecommend", "intakeConfirm", "intakeAnswer", "intakeGenerate"]) {
      expect(app, fn).toContain(`${fn}(`);
    }
    // 业务实现不再出现在 app.ts
    for (const gone of ["buildProposalPlan(", "generateProposals(", "recordConfirm(", "saveInboxDoc(", "confirmBaseline(", "writeAnswer(", "syncCoverageFromAnswers("]) {
      expect(app, gone).not.toContain(gone);
    }
  });

  it("旧 intake.json 不再被写：只有 migration 读它", () => {
    const files = [join(ROOT, "registry.ts"), join(ROOT, "routes.ts"), join(process.cwd(), "apps/web/src/app.ts")];
    for (const f of files) {
      expect(readFileSync(f, "utf8"), f).not.toContain("writeProgressFile");
    }
  });

  it("第 2 步三个节点独立：2.1 切块 / 2.2 调模型 / 2.3 装配落盘；旧 extraction-runner 已删", () => {
    const nodes = ["1-chunk-source", "2-extract-chunks", "3-assemble-extraction"];
    for (const n of nodes) expect(existsSync(join(ROOT, "step-2-analyze", n, "index.ts")), n).toBe(true);
    expect(existsSync(join(ROOT, "step-2-analyze", "index.ts")), "编排").toBe(true);
    expect(existsSync(join(ROOT, "step-2-analyze", "events.ts")), "事件契约").toBe(true);
    expect(existsSync(join(process.cwd(), "apps/web/src/extraction-runner.ts"))).toBe(false);

    // 传输不进节点：HTTP/SSE 只在 routes.ts
    for (const n of nodes) {
      const src = readFileSync(join(ROOT, "step-2-analyze", n, "index.ts"), "utf8");
      expect(src, n).not.toContain("node:http");
      expect(src, n).not.toContain("text/event-stream");
      expect(src, n).not.toContain("res.write");
    }
    // 2.1 只管文件与切块，不调模型
    const chunker = readFileSync(join(ROOT, "step-2-analyze", "1-chunk-source", "index.ts"), "utf8");
    expect(chunker).not.toContain("llm-client");
    expect(chunker).not.toContain("buildExtractionPrompt");
  });

  it("SSE 端点在 intake/routes.ts（编排只产事件）", () => {
    const routes = readFileSync(join(ROOT, "routes.ts"), "utf8");
    expect(routes).toContain("text/event-stream");
    expect(routes).toContain("intakeExtractStream");
    const orchestration = readFileSync(join(ROOT, "step-2-analyze", "index.ts"), "utf8");
    expect(orchestration).not.toContain("ServerResponse");
    expect(orchestration).toContain("makeExtractionStatusSink".replace("makeExtractionStatusSink", "assembleAndSave"));
  });

  it("第 5 步节点齐全：5.1 计划 / 5.2 生成 / 5.3 补槽位 / 5.4 批准 / 5.5 应用", () => {
    for (const n of ["1-plan", "2-generate", "3-edit-body", "4-approve", "5-apply"]) {
      expect(existsSync(join(ROOT, "step-5-proposals", n, "index.ts")), n).toBe(true);
    }
    // 提案能力在 proposals/：提案是 Change 的通用产物，不属于 intake（Batch 2 上移）
    for (const m of ["store", "create", "approve", "apply", "edit-body"]) {
      expect(existsSync(join(process.cwd(), "apps/web/src/proposals", `${m}.ts`)), m).toBe(true);
    }
    // 业务动作只有一份实现：批准/应用/补槽位不在 proposals-api 里重复
    const api = readFileSync(join(process.cwd(), "apps/web/src/proposals-api.ts"), "utf8");
    for (const gone of ["function approveProposal", "function applyStoredProposal", "function updateProposalBody"]) {
      expect(api, gone).not.toContain(gone);
    }
    const app = readFileSync(join(process.cwd(), "apps/web/src/app.ts"), "utf8");
    for (const gone of ["updateProposalBody(", "readProposalBody(", "canApprove(", "applyRuleProposal("]) {
      expect(app, gone).not.toContain(gone);
    }
  });

  it("第一阶段：节点不碰 HTTP（ServerResponse / node:http 只允许出现在 routes.ts）", () => {
    const offenders: string[] = [];
    for (const rel of tsFiles(ROOT)) {
      if (rel === "routes.ts") continue;
      const src = readFileSync(join(ROOT, rel), "utf8");
      if (src.includes("ServerResponse") || src.includes('from "node:http"')) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
    // 5.3 / 5.4 / 5.5 的业务函数在 proposals/（节点只做入口，不复制逻辑）
    const proposals = join(process.cwd(), "apps/web/src/proposals");
    expect(readFileSync(join(proposals, "approve.ts"), "utf8")).toContain("export async function approveProposal(");
    expect(readFileSync(join(proposals, "apply.ts"), "utf8")).toContain("export async function applyProposal(");
    for (const [node, mod] of [["4-approve", "approve"], ["5-apply", "apply"], ["3-edit-body", "edit-body"]] as const) {
      const src = readFileSync(join(ROOT, "step-5-proposals", node, "index.ts"), "utf8");
      expect(src, node).toContain(`from "../../../proposals/${mod}.ts"`); // 节点调用 proposals/，不反向
    }
  });

  it("status/ 六个模块齐全：schema / migration / store / projection / navigation / writers", () => {
    for (const m of ["schema", "migration", "store", "projection", "navigation", "writers", "index"]) {
      expect(existsSync(join(ROOT, "status", `${m}.ts`)), m).toBe(true);
    }
  });
});
