// Batch 0-E：决策树与访谈契约测试（正反向）
import { describe, it, expect } from "vitest";
import {
  appendNode,
  decisionTreeSchema,
  decisionsNeedingHumanConfirm,
  decisionsReadyForAdjudication,
  emptyDecisionTree,
  reopenNode,
  treeDecisionNodeSchema,
  treeProgress,
  type DecisionTree,
  type TreeDecisionNode,
} from "../../../packages/kb-domain/src/contracts/interview.ts";

const NOW = "2026-11-30T10:00:00.000Z";
const H = "a".repeat(64);

const decision = (over: Partial<TreeDecisionNode> = {}): TreeDecisionNode =>
  ({
    id: "TN-001",
    parent: null,
    title: "桐庐财神是否翻牌",
    type: "decision",
    recommendation: "按翻牌确定财神",
    status: "open",
    source: "agent_inferred",
    requirement_ids: ["TL-F-001"],
    ...over,
  }) as TreeDecisionNode;

const baseTree = (nodes: DecisionTree["nodes"] = []): DecisionTree => ({
  change_id: "CHG-001",
  target_variant: "tonglu",
  topic: "桐庐玩法差异澄清",
  status: "in_progress",
  nodes,
  created_at: NOW,
  updated_at: NOW,
});

describe("decision 节点", () => {
  it("open 合法（无结论）", () => {
    expect(treeDecisionNodeSchema.safeParse(decision()).success).toBe(true);
  });

  it("resolved 必须有结论", () => {
    expect(treeDecisionNodeSchema.safeParse(decision({ status: "resolved" })).success).toBe(false);
    expect(treeDecisionNodeSchema.safeParse(decision({ status: "resolved", resolution: "翻财神" })).success).toBe(true);
  });

  it("open 不得携带结论", () => {
    expect(treeDecisionNodeSchema.safeParse(decision({ resolution: "翻财神" })).success).toBe(false);
  });

  it("AI 推断的结论不得直接写成未决项（必须人工确认）", () => {
    const bad = decision({ status: "resolved", resolution: "x", source: "agent_inferred", unresolved_ref: "XS-U-001" });
    expect(treeDecisionNodeSchema.safeParse(bad).success).toBe(false);
    const ok = decision({ status: "resolved", resolution: "x", source: "human_confirmed", unresolved_ref: "XS-U-001" });
    expect(treeDecisionNodeSchema.safeParse(ok).success).toBe(true);
  });

  it("节点 ID 形状 TN-001", () => {
    expect(treeDecisionNodeSchema.safeParse(decision({ id: "N1" })).success).toBe(false);
  });
});

describe("树整体约束", () => {
  it("节点 ID 不得重复", () => {
    expect(decisionTreeSchema.safeParse(baseTree([decision(), decision()])).success).toBe(false);
  });

  it("parent 必须指向存在的节点", () => {
    expect(decisionTreeSchema.safeParse(baseTree([decision({ parent: "TN-999" })])).success).toBe(false);
  });

  it("节点不得以自己为父", () => {
    expect(decisionTreeSchema.safeParse(baseTree([decision({ parent: "TN-001" })])).success).toBe(false);
  });

  it("status=complete 时不得有 open 节点", () => {
    const openTree = { ...baseTree([decision()]), status: "complete" as const };
    expect(decisionTreeSchema.safeParse(openTree).success).toBe(false);
    const resolvedTree = {
      ...baseTree([decision({ status: "resolved", resolution: "翻财神", source: "human_confirmed" })]),
      status: "complete" as const,
    };
    const r = decisionTreeSchema.safeParse(resolvedTree);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });
});

describe("树操作（纯函数）", () => {
  it("空树初始为 in_progress 且无节点", () => {
    const tree = emptyDecisionTree({ changeId: "CHG-001", targetVariant: "tonglu", topic: "t", nowIso: NOW });
    expect(tree.nodes).toHaveLength(0);
    expect(tree.status).toBe("in_progress");
  });

  it("appendNode 不修改原树", () => {
    const tree = baseTree();
    const next = appendNode(tree, decision(), NOW);
    expect(tree.nodes).toHaveLength(0);
    expect(next.nodes).toHaveLength(1);
  });

  it("重开已决节点：翻回 open 并清空结论", () => {
    const resolved = decision({ status: "resolved", resolution: "翻财神", source: "human_confirmed" });
    const tree = { ...baseTree([resolved]), status: "complete" as const };
    const { tree: next, reopened } = reopenNode(tree, "TN-001", NOW);
    expect(reopened.type).toBe("decision");
    expect(reopened.type === "decision" ? reopened.status : undefined).toBe("open");
    expect((reopened as TreeDecisionNode).resolution).toBeNull();
    expect(next.status).toBe("in_progress");
  });

  it("重开时列出下游节点（需要重新评估的）", () => {
    const parent = decision({ status: "resolved", resolution: "x", source: "human_confirmed" });
    const child = decision({ id: "TN-002", parent: "TN-001", status: "resolved", resolution: "y", source: "human_confirmed" });
    const grandchild = decision({ id: "TN-003", parent: "TN-002", status: "resolved", resolution: "z", source: "human_confirmed" });
    const tree = baseTree([parent, child, grandchild]);
    const { downstream } = reopenNode(tree, "TN-001", NOW);
    expect(downstream).toEqual(["TN-002", "TN-003"]);
  });

  it("不可重开 open 节点或非 interactive 节点", () => {
    expect(() => reopenNode(baseTree([decision()]), "TN-001", NOW)).toThrow();
    const infoNode = { id: "TN-002", parent: null, title: "说明", type: "info" as const, text: "背景" };
    expect(() => reopenNode(baseTree([infoNode]), "TN-002", NOW)).toThrow();
  });

  it("不存在的节点抛错", () => {
    expect(() => reopenNode(baseTree(), "TN-999", NOW)).toThrow();
  });
});

describe("收敛进度", () => {
  it("统计 open / resolved 与可否 complete", () => {
    const tree = baseTree([
      decision(),
      decision({ id: "TN-002", status: "resolved", resolution: "x", source: "human_confirmed" }),
    ]);
    expect(treeProgress(tree)).toEqual({ open: 1, resolved: 1, decidable: false });

    const allResolved = baseTree([decision({ status: "resolved", resolution: "x", source: "human_confirmed" })]);
    expect(treeProgress(allResolved)).toEqual({ open: 0, resolved: 1, decidable: true });
  });
});

describe("决策归属与审批边界", () => {
  it("只有非 AI 推断且带 unresolved_ref 的已决节点可进入裁决", () => {
    const tree = baseTree([
      decision({ id: "TN-001", status: "resolved", resolution: "x", source: "human_confirmed", unresolved_ref: "XS-U-001" }),
      decision({ id: "TN-002", status: "resolved", resolution: "y", source: "agent_inferred", unresolved_ref: null }),
      decision({ id: "TN-003", status: "open" }),
    ]);
    const ready = decisionsReadyForAdjudication(tree);
    expect(ready).toHaveLength(1);
    expect(ready[0]!.nodeId).toBe("TN-001");
    expect(ready[0]!.unresolvedRef).toBe("XS-U-001");
  });

  it("AI 推断的已决节点必须转人工确认", () => {
    const tree = baseTree([
      decision({ id: "TN-001", status: "resolved", resolution: "x", source: "agent_inferred" }),
      decision({ id: "TN-002", status: "resolved", resolution: "y", source: "rule_owner_adjudicated" }),
    ]);
    expect(decisionsNeedingHumanConfirm(tree)).toEqual(["TN-001"]);
  });
});
