// Batch 0-E：访谈与决策记录契约（TREE / Answers / Decisions / PendingQuestion 四者边界）
//
// 边界：只定义数据形状与纯函数判定；不做画布渲染、不做调度。
//
// 解决的需求（v1.2 §4 / 第 3 轮评审「细节建议 1」）：
// Grillboard DESIGN D11 的教训 —— 它已不再把实时 AskUserQuestion 写入 TREE.json，
// 而是走独立的 question:ask/answer 事件。本仓库同样必须把「正在等答案」与「最终决策」分开：
//
//   PendingQuestion  → 当前正在等（短生命周期，见 pending-question.ts）
//   AnswerRecord     → 历史回答流水（中生命周期，见 pending-question.ts）
//   TREE             → 决策记录树（中生命周期，本文件；可重开节点）
//   unresolved.yaml  → 最终业务结论（长生命周期，入库；唯一事实源）
//
// 单向关系：TREE 是过程记录 → 拷问收敛后经审批写入 unresolved.yaml；不得反向从 unresolved 反推 TREE。
import { z } from "zod";
import { variantPattern } from "./common.ts";
import { requirementRefPattern } from "./references.ts";
import { discussReasonValues } from "./pending-question.ts";

/** 节点类型：与 Grillboard TREE.json 一致的四类 */
export const treeNodeTypeValues = ["decision", "question", "artifact", "info"] as const;
export type TreeNodeType = (typeof treeNodeTypeValues)[number];

/** decision / question 的状态 */
export const treeOpenStatusValues = ["open", "resolved"] as const;
export type TreeOpenStatus = (typeof treeOpenStatusValues)[number];

/** 讨论原因（与 pending-question 的 discuss 共用同一个枚举，不重复定义） */
export { discussReasonValues };

/** 决策来源：区分 AI 推断 vs 人工确认，审计必需 */
export const decisionSourceValues = ["agent_inferred", "human_confirmed", "rule_owner_adjudicated"] as const;
export type DecisionSource = (typeof decisionSourceValues)[number];

const nodeBase = {
  /** 节点 ID：TN-001（tree node） */
  id: z.string().regex(/^TN-\d{3}$/, "节点 ID 形如 TN-001"),
  /** 父节点；根节点为 null */
  parent: z.string().regex(/^TN-\d{3}$/).nullish(),
  title: z.string().min(1).max(200),
};

/** decision：一个收敛到具体结论的分支 */
export const treeDecisionNodeSchema = z
  .object({
    ...nodeBase,
    type: z.literal("decision"),
    /** 提议方向：open 时展示给用户，例如「按翻牌确定财神」 */
    recommendation: z.string().min(1),
    status: z.enum(treeOpenStatusValues),
    /** 结论：resolved 时必填 */
    resolution: z.string().min(1).nullish(),
    /** 结论来源：AI 推断的结论不能当作已裁决 */
    source: z.enum(decisionSourceValues),
    /** 关联的原子需求（能回答「这条决策解决的是哪条需求」） */
    requirement_ids: z.array(z.string().regex(requirementRefPattern)).default([]),
    /** 若最终写入未决清单，记录未决项 ID */
    unresolved_ref: z.string().regex(/^[A-Z]{2}-U-\d{3}$/).nullish(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.status === "resolved" && !node.resolution) {
      ctx.addIssue({ code: "custom", path: ["resolution"], message: "status=resolved 时必须给出结论" });
    }
    if (node.status === "open" && node.resolution) {
      ctx.addIssue({ code: "custom", path: ["resolution"], message: "status=open 时不得携带结论" });
    }
    // 未裁决的结论不得标为人工确认（防止 AI 把自己推断的当成人定的）
    if (node.status === "resolved" && node.source === "agent_inferred" && node.unresolved_ref) {
      ctx.addIssue({
        code: "custom",
        path: ["unresolved_ref"],
        message: "AI 推断的结论不得直接写成未决项，必须经人工确认",
      });
    }
  });
export type TreeDecisionNode = z.infer<typeof treeDecisionNodeSchema>;

/** question：历史遗留的持久化问题（实时提问走 PendingQuestion，不写这里） */
export const treeQuestionNodeSchema = z
  .object({
    ...nodeBase,
    type: z.literal("question"),
    prompt: z.string().min(1),
    options: z.array(z.object({ label: z.string().min(1), description: z.string().min(1) }).strict()).default([]),
    status: z.enum(treeOpenStatusValues),
    answer: z
      .object({
        selectedLabel: z.string().min(1).optional(),
        customText: z.string().min(1).optional(),
        notes: z.string().min(1).optional(),
      })
      .strict()
      .nullish(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.status === "resolved") {
      if (!node.answer || (!node.answer.selectedLabel && !node.answer.customText)) {
        ctx.addIssue({ code: "custom", path: ["answer"], message: "status=resolved 时必须至少给出 selectedLabel 或 customText" });
      }
    } else if (node.answer) {
      ctx.addIssue({ code: "custom", path: ["answer"], message: "status=open 时不得携带答案" });
    }
  });
export type TreeQuestionNode = z.infer<typeof treeQuestionNodeSchema>;

/** artifact / info：非交互内容，无 open/resolved 概念 */
export const treeArtifactNodeSchema = z
  .object({
    ...nodeBase,
    type: z.literal("artifact"),
    path: z.string().min(1),
    caption: z.string().min(1).nullish(),
  })
  .strict();

export const treeInfoNodeSchema = z
  .object({
    ...nodeBase,
    type: z.literal("info"),
    /** markdown 正文 */
    text: z.string().min(1),
  })
  .strict();

export const treeNodeSchema = z.union([
  treeDecisionNodeSchema,
  treeQuestionNodeSchema,
  treeArtifactNodeSchema,
  treeInfoNodeSchema,
]);
export type TreeNode = z.infer<typeof treeNodeSchema>;

/** 整棵决策树：一个 Change 一棵 */
export const decisionTreeSchema = z
  .object({
    change_id: z.string().regex(/^CHG-\d{3}$/),
    target_variant: z.string().regex(variantPattern),
    topic: z.string().min(1).max(200),
    status: z.enum(["in_progress", "complete"]),
    nodes: z.array(treeNodeSchema),
    created_at: z.string().datetime(),
    updated_at: z.string().datetime(),
  })
  .strict()
  .superRefine((tree, ctx) => {
    const ids = new Set<string>();
    tree.nodes.forEach((node, index) => {
      if (ids.has(node.id)) {
        ctx.addIssue({ code: "custom", path: ["nodes", index, "id"], message: `节点 ID 重复：${node.id}` });
      }
      ids.add(node.id);
    });
    // parent 必须指向存在的节点，且不得自指
    tree.nodes.forEach((node, index) => {
      if (!node.parent) return;
      if (node.parent === node.id) {
        ctx.addIssue({ code: "custom", path: ["nodes", index, "parent"], message: "节点不得以自己为父节点" });
        return;
      }
      if (!ids.has(node.parent)) {
        ctx.addIssue({ code: "custom", path: ["nodes", index, "parent"], message: `父节点 ${node.parent} 不存在` });
      }
    });
    // complete 时不得有 open 的 decision / question
    if (tree.status === "complete") {
      tree.nodes.forEach((node, index) => {
        if ((node.type === "decision" || node.type === "question") && node.status === "open") {
          ctx.addIssue({ code: "custom", path: ["nodes", index, "status"], message: "status=complete 时不得存在未收敛节点" });
        }
      });
    }
  });
export type DecisionTree = z.infer<typeof decisionTreeSchema>;

// ── 纯函数：树操作与收敛判定 ──

/** 建空树 */
export function emptyDecisionTree(input: {
  changeId: string;
  targetVariant: string;
  topic: string;
  nowIso: string;
}): DecisionTree {
  return {
    change_id: input.changeId,
    target_variant: input.targetVariant,
    topic: input.topic,
    status: "in_progress",
    nodes: [],
    created_at: input.nowIso,
    updated_at: input.nowIso,
  };
}

/** 追加节点（纯函数，不修改输入） */
export function appendNode(tree: DecisionTree, node: TreeNode, nowIso: string): DecisionTree {
  return { ...tree, nodes: [...tree.nodes, node], updated_at: nowIso };
}

/**
 * 重开一个已决节点（对应 Grillboard node:reconsider）。
 * 只能重开 decision / question；artifact / info 无 open 概念。
 * 返回新树 + 重开的节点 ID + 需要提示模型重新评估的下游节点。
 */
export function reopenNode(
  tree: DecisionTree,
  nodeId: string,
  nowIso: string,
): { tree: DecisionTree; reopened: TreeNode; downstream: string[] } {
  const target = tree.nodes.find((n) => n.id === nodeId);
  if (!target) throw new Error(`节点不存在：${nodeId}`);
  if (target.type !== "decision" && target.type !== "question") {
    throw new Error(`只有 decision / question 可重开，${nodeId} 是 ${target.type}`);
  }
  if (target.status === "open") throw new Error(`节点 ${nodeId} 已是 open 状态`);

  const reopened: TreeNode =
    target.type === "decision"
      ? { ...target, status: "open", resolution: null }
      : { ...target, status: "open", answer: null };

  // 下游：以该节点为父的全部后代
  const downstream: string[] = [];
  const collect = (parentId: string): void => {
    for (const node of tree.nodes) {
      if (node.parent === parentId) {
        downstream.push(node.id);
        collect(node.id);
      }
    }
  };
  collect(nodeId);

  return {
    tree: { ...tree, nodes: tree.nodes.map((n) => (n.id === nodeId ? reopened : n)), status: "in_progress", updated_at: nowIso },
    reopened,
    downstream,
  };
}

/** 树的收敛情况：open 节点数与是否可标记 complete（无 open 即可） */
export function treeProgress(tree: DecisionTree): { open: number; resolved: number; decidable: boolean } {
  const interactive = tree.nodes.filter((n) => n.type === "decision" || n.type === "question") as Array<
    TreeDecisionNode | TreeQuestionNode
  >;
  const open = interactive.filter((n) => n.status === "open").length;
  return { open, resolved: interactive.length - open, decidable: open === 0 };
}

/**
 * 从树导出未决草稿：resolved 且 source 非 agent_inferred 的 decision，
 * 若标记了 unresolved_ref，则这些结论可进入审批链写入 unresolved.yaml。
 *
 * 注意：本函数只产出「草稿」，不写任何文件。写入必须走 Proposal → Approve → Transaction。
 */
export function decisionsReadyForAdjudication(tree: DecisionTree): Array<{
  nodeId: string;
  resolution: string;
  unresolvedRef: string;
  source: DecisionSource;
}> {
  return tree.nodes
    .filter((n): n is TreeDecisionNode => n.type === "decision")
    .filter((n) => n.status === "resolved" && n.resolution != null && n.unresolved_ref != null)
    .filter((n) => n.source !== "agent_inferred")
    .map((n) => ({
      nodeId: n.id,
      resolution: n.resolution as string,
      unresolvedRef: n.unresolved_ref as string,
      source: n.source,
    }));
}

/**
 * 仍在等待 AI 推断阶段的决策：resolved 但来源是 agent_inferred。
 * 这些不得写入正式未决清单，必须转成 PendingQuestion 让人确认。
 */
export function decisionsNeedingHumanConfirm(tree: DecisionTree): string[] {
  return tree.nodes
    .filter((n): n is TreeDecisionNode => n.type === "decision")
    .filter((n) => n.status === "resolved" && n.source === "agent_inferred")
    .map((n) => n.id);
}
