// 第 5 步计划：沿用与配置类不该生成提案
//
// 之前 inherit 也进 items，导致「可生成」里全是无需生成的条目；
// 配置类还会被当成规则卡生成 XS-C-JUSHU.md 这种不存在的卡。
import { describe, it, expect } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { buildProposalPlan } from "../../apps/web/src/intake-proposals.ts";
import { devWorkspaceRoot } from "../helpers/workspace.ts";

const wsRoot = devWorkspaceRoot();

/** 造一份最小提取产物：需求 + 问题 + 答案 */
function seed(dir: string, variant: string, reqs: Array<Record<string, unknown>>, answers: Record<string, unknown>) {
  const chg = join(dir, ".rule-studio", "changes", "active", "CHG-001");
  mkdirSync(join(chg, "extraction"), { recursive: true });
  writeFileSync(
    join(chg, "extraction", "extraction.json"),
    JSON.stringify({
      batch: { change_id: "CHG-001", target_variant: variant, source_record_ids: ["SRC-000001"], requirements: reqs },
      questions: reqs.map((r) => ({
        requirement_ids: [r.requirement_id],
        question: String(r.statement),
        header: "规则差异确认",
        options: [],
      })),
      rejected: [],
      suspectedDuplicates: [],
    }),
  );
  writeFileSync(join(chg, "intake-answers.json"), JSON.stringify(answers));
}

const req = (id: string, category: string, statement: string, extra: Record<string, unknown> = {}) => ({
  requirement_id: id,
  statement,
  category,
  change_intent: "unknown",
  confidence: 0.3,
  base_rule_refs: [],
  base_config_refs: [],
  evidence_anchor: { heading_path: ["测试"], line_range: [1, 1], excerpt: statement, file_sha256: "x" },
  ...extra,
});

describe.skipIf(!wsRoot)("第 5 步计划：沿用与配置类不生成提案", () => {
  it("沿用杭州 → 不生成提案，计数为 0", () => {
    const dir = join(tmpdir(), `plan-inherit-${Date.now()}`);
    try {
      mkdirSync(join(dir, "rulebook", "sources", "tonglu"), { recursive: true });
      writeFileSync(join(dir, "workspace.json"), "{}");
      seed(
        dir,
        "tonglu",
        [req("TL-F-001", "rule", "财神按翻牌确定", { base_rule_refs: ["HJ-R-CAISHEN"] })],
        { "TL-F-001": { action: "inherit", choice: "沿用杭州现有规则", answered_at: "2026-01-01T00:00:00.000Z" } },
      );
      const plan = buildProposalPlan(dir, "tonglu");
      expect(plan.items).toHaveLength(0);
      expect(plan.generatable).toBe(0);
      expect(plan.skipped[0]?.blocked).toContain("无需生成提案");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("配置类不落规则卡提案通道", () => {
    const dir = join(tmpdir(), `plan-config-${Date.now()}`);
    try {
      mkdirSync(join(dir, "rulebook", "sources", "tonglu"), { recursive: true });
      writeFileSync(join(dir, "workspace.json"), "{}");
      seed(
        dir,
        "tonglu",
        [req("TL-F-001", "config", "配置项包括底分 1。")],
        { "TL-F-001": { action: "modify", choice: "修改杭州现有规则", note: "底分改为 2", answered_at: "2026-01-01T00:00:00.000Z" } },
      );
      const plan = buildProposalPlan(dir, "tonglu");
      expect(plan.items).toHaveLength(0);
      expect(plan.skipped[0]?.blocked).toContain("config.yaml");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("规则类新增仍能生成骨架提案", () => {
    const dir = join(tmpdir(), `plan-add-${Date.now()}`);
    try {
      mkdirSync(join(dir, "rulebook", "sources", "tonglu"), { recursive: true });
      writeFileSync(join(dir, "workspace.json"), "{}");
      seed(
        dir,
        "tonglu",
        [req("TL-F-001", "rule", "本玩法新增连庄三局封顶机制")],
        { "TL-F-001": { action: "add", choice: "新增本玩法规则", answered_at: "2026-01-01T00:00:00.000Z" } },
      );
      const plan = buildProposalPlan(dir, "tonglu");
      expect(plan.generatable).toBe(1);
      expect(plan.items[0]?.proposal_operation).toBe("add");
      expect(plan.items[0]?.skeleton).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
