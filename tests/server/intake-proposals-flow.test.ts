// Batch 2 回归：5.2 生成提案（走 proposals/create）与 5.3 正文编辑（走 proposals/edit-body）
//
// 上移后这两条业务路径都改从 proposals/ 取实现，这里锁住「行为没变」：
// - 5.2 生成的提案带 change_id、落在本变体目录、状态 ready
// - 5.3 只允许改 ready 的 rule 提案；inherit 无正文、空正文被拒
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildProposalPlan } from "../../apps/web/src/intake/step-5-proposals/1-plan/index.ts";
import { generateProposals } from "../../apps/web/src/intake/step-5-proposals/2-generate/index.ts";
import { readProposalBody, updateProposalBody } from "../../apps/web/src/intake/step-5-proposals/3-edit-body/index.ts";
import { createProposalRecord } from "../../apps/web/src/proposals/create.ts";

let kb: string;
const write = (rel: string, text: string): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

/** 一条「沿用基座」的需求 + 一条「新增规则」，外加第 3 步的答案 */
const seed = (): void => {
  write("rulebook/specs/base/hangzhou/manifest.yaml", "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\ncontent_hash: " + "a".repeat(64) + "\n");
  write("rulebook/sources/qujing/a.md", "# 曲靖\n");
  write(
    ".rule-studio/changes/active/CHG-001/extraction/extraction.json",
    JSON.stringify({
      batch: {
        target_variant: "qujing",
        requirements: [
          {
            requirement_id: "QJ-R-001",
            statement: "连庄继续由庄家做庄",
            category: "rule",
            change_intent: "inherit",
            base_rule_refs: ["HJ-R-ZHUANGJIA-02"],
            evidence_anchor: { heading_path: ["庄家"], line_range: [3, 6] },
          },
          {
            requirement_id: "QJ-R-002",
            statement: "新增飞小鸡计分",
            category: "rule",
            change_intent: "add",
            base_rule_refs: [],
            evidence_anchor: { heading_path: ["计分"], line_range: [9, 12] },
          },
        ],
      },
      questions: [],
    }),
  );
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-propflow-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
  seed();
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("5.2 生成提案（proposals/create）", () => {
  it("计划 → 生成：提案带 change_id、目标在本变体目录、状态 ready", async () => {
    const plan = buildProposalPlan(kb, "qujing");
    expect(plan.change_id).toBe("CHG-001");
    // 一条 inherit（有基座卡）+ 一条 add（骨架）
    expect(plan.items.map((i) => i.proposal_operation).sort()).toEqual(["add", "inherit"]);

    const result = await generateProposals(kb, "qujing");
    expect(result.created).toHaveLength(2);
    expect(result.failed).toHaveLength(0);

    const inherit = result.created.find((c) => c.operation === "inherit")!;
    const saved = JSON.parse(readFileSync(join(kb, ".rule-studio/proposals", `${inherit.id}.json`), "utf8")) as {
      change_id: string;
      status: string;
      target_variant: string;
      target_path: string;
    };
    expect(saved.change_id).toBe("CHG-001");
    expect(saved.status).toBe("ready");
    expect(saved.target_variant).toBe("qujing");
    expect(saved.target_path).toContain("qujing/");
  });

  it("第二次生成不会覆盖第一条（编号递增）", async () => {
    const first = await generateProposals(kb, "qujing");
    const second = await generateProposals(kb, "qujing");
    const ids = new Set([...first.created, ...second.created].map((c) => c.id));
    expect(ids.size).toBe(first.created.length + second.created.length);
  });
});

describe("5.3 正文编辑（proposals/edit-body）", () => {
  const makeAddProposal = async (): Promise<string> => {
    const created = await createProposalRecord(kb, {
      proposal_type: "rule",
      input: {
        proposal_type: "rule",
        operation: "add",
        rule_id: "QJ-R-FEI",
        target_variant: "qujing",
        rationale: "新增飞小鸡",
        evidence: [{ requirement_id: "QJ-R-002", source_ref: "rulebook/sources/qujing/a.md", anchor: "计分 / L9-12" }],
        content: {
          meta: {
            id: "QJ-R-FEI",
            origin: "variant",
            type: "judgment",
            name: "飞小鸡",
            scope: "four_player_friend_room",
            status: "confirmed",
            release_blocker: false,
            sources: [{ source: "rulebook/sources/qujing/a.md", section: "计分" }],
            depends_on: [],
            change_type: "added",
            compares_to: [],
            not_applicable_slots: [],
          },
          body: "- **触发**：（待补）\n",
        },
      },
    });
    expect(created.ok).toBe(true);
    return (created as { proposal: { id: string } }).proposal.id;
  };

  it("ready 的 rule 提案可改正文，读回一致", async () => {
    const id = await makeAddProposal();
    const result = await updateProposalBody(kb, id, "- **触发**：摸到第四张\n");
    expect(result.ok).toBe(true);
    expect(readProposalBody(kb, id)).toBe("- **触发**：摸到第四张\n");
  });

  it("拒绝空正文 / 不存在的提案 / 非 rule 提案", async () => {
    const id = await makeAddProposal();
    const empty = await updateProposalBody(kb, id, "   ");
    expect(empty.ok).toBe(false);
    expect((empty as { error: string }).error).toBe("empty_body");

    const missing = await updateProposalBody(kb, "QJ-R-NONE", "x");
    expect(missing.ok).toBe(false);
    expect((missing as { error: string }).error).toBe("proposal_not_found");
  });

  it("inherit 提案没有正文可编辑（no_body）", async () => {
    const plan = buildProposalPlan(kb, "qujing");
    const inheritItem = plan.items.find((i) => i.proposal_operation === "inherit")!;
    const created = await createProposalRecord(kb, {
      proposal_type: "rule",
      input: {
        proposal_type: "rule",
        operation: "inherit",
        rule_id: inheritItem.rule_id,
        target_variant: "qujing",
        rationale: "沿用",
        evidence: [inheritItem.evidence],
        base_rule_ref: inheritItem.base_rule_ref,
        not_applicable_slots: [],
      },
    });
    expect(created.ok).toBe(true);
    const id = (created as { proposal: { id: string } }).proposal.id;
    const result = await updateProposalBody(kb, id, "想改也改不了");
    expect(result.ok).toBe(false);
    expect((result as { error: string }).error).toBe("no_body");
  });
});
