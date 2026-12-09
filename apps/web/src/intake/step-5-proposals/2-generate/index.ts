// 5.2 生成提案：把计划落成 .rule-studio/proposals/ 下的提案文件。
//
// 只生成「不需要正文」的 inherit 提案；modify/add 因缺正文一律阻塞——正文必须是
// 对规则的准确重述，交给模型自由发挥等于让 AI 补全未决规则（AGENTS.md 约束 5）。
import { createProposalRecord } from "../../../proposals/create.ts";
import { LETTER_TO_TYPE, skeletonBody } from "../../shared/skeleton.ts";
import type { RuleProposalInput } from "../../../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { buildProposalPlan } from "../1-plan/index.ts";

export const STATUS_KEY = "5.2" as const;

export interface GenerateResult {
  created: Array<{ id: string; operation: string; rule_id: string; target_path: string }>;
  failed: Array<{ requirement_id: string; error: string; issues?: string[] }>;
  blocked: Array<{ requirement_id: string; reason: string }>;
}

/**
 * 实际生成提案（写 .rule-studio/proposals/）。
 * 只生成「不需要正文」的 inherit 提案；modify/add 因缺正文一律阻塞。
 */
export async function generateProposals(kbRoot: string, variant: string): Promise<GenerateResult> {
  const plan = buildProposalPlan(kbRoot, variant);
  const result: GenerateResult = { created: [], failed: [], blocked: [] };

  for (const item of plan.items) {
    if (item.blocked) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: item.blocked });
      continue;
    }
    if (!item.proposal_operation || !item.rule_id) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: "缺少生成所需信息" });
      continue;
    }
    // add 不需要基座卡；inherit / modify 必须有
    if (item.proposal_operation !== "add" && !item.base_rule_ref) {
      result.blocked.push({ requirement_id: item.requirement_id, reason: "缺少基座卡，无法沿用或修改" });
      continue;
    }

    const op = item.proposal_operation;
    const common = {
      proposal_type: "rule" as const,
      rule_id: item.rule_id,
      target_variant: variant,
      rationale: `需求分析生成（${item.basis}）；${
        op === "inherit" ? "正文逐字复用基座片段" : "正文为骨架，槽位需人工补齐后再应用"
      }`,
      evidence: [
        {
          requirement_id: item.evidence.requirement_id,
          source_ref: item.evidence.source_ref,
          anchor: item.evidence.anchor,
        },
      ],
    };

    // inherit 只声明沿用（不带正文）；add/modify 用骨架正文
    const letter = (item.rule_id.split("-")[1] ?? "R");
    const ruleType = LETTER_TO_TYPE[letter] ?? "judgment";
    const meta = {
      id: item.rule_id,
      origin: "variant" as const,
      type: ruleType,
      name: item.rule_id,
      scope: "four_player_friend_room" as const,
      status: "unresolved" as const,
      release_blocker: false,
      sources: [{ source: `rulebook/sources/${variant}/`, section: item.evidence.anchor }],
      depends_on: [],
      // modify 卡的 meta 必须带 base_rule_ref（variantRuleMetaSchema 强约束）；added 反之不能带
      ...(op === "modify" && item.base_rule_ref ? { base_rule_ref: item.base_rule_ref } : {}),
      change_type: op === "add" ? ("added" as const) : ("modified" as const),
      compares_to: [],
      not_applicable_slots: [],
    };

    const input: RuleProposalInput =
      op === "inherit"
        ? ({
            ...common,
            operation: "inherit",
            base_rule_ref: item.base_rule_ref,
            not_applicable_slots: [],
          } as unknown as RuleProposalInput)
        : ({
            ...common,
            operation: op,
            // add 的 schema 是 strict 且不含 base_rule_ref：不能带这个键（即使是 undefined）
            ...(item.base_rule_ref ? { base_rule_ref: item.base_rule_ref } : {}),
            content: { meta, body: skeletonBody(item.rule_id, item.statement, op === "add" ? "add" : "modify") },
          } as unknown as RuleProposalInput);

    const created = await createProposalRecord(kbRoot, {
      proposal_type: "rule",
      input,
      ...(plan.change_id ? { change_id: plan.change_id } : {}),
    });
    if (created.ok) {
      result.created.push({
        id: created.proposal.id,
        operation: item.proposal_operation,
        rule_id: item.rule_id,
        target_path: created.proposal.target_path,
      });
    } else {
      result.failed.push({
        requirement_id: item.requirement_id,
        error: created.error,
        ...(created.issues ? { issues: created.issues } : {}),
      });
    }
  }

  return result;
}
