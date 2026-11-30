// Batch 0-B：规则提案 / 配置提案契约测试（正反向）
// 覆盖：判别联合、operation 与 change_type 一致性、路径白名单、审批边界、基座快照校验
import { describe, it, expect } from "vitest";
import {
  baseBindingMismatch,
  canApply,
  canApprove,
  configFilePath,
  configProposalInputSchema,
  isTerminalProposalStatus,
  proposalInputSchemaFor,
  rejectReasonForTargetPath,
  ruleCardPath,
  ruleProposalInputSchema,
  ruleProposalRecordSchema,
  ruleTypeDirectory,
} from "../../../packages/kb-domain/src/contracts/rule-proposal.ts";

const H = "e".repeat(64);

const evidence = [
  {
    requirement_id: "HZ-F-001",
    source_ref: "packages/rulebook/sources/xiaoshan/xiaoshan-rules.md#1.1",
    anchor: "2.3.1 暗杠 / 行 12-20",
  },
];

const variantMeta = (over: Record<string, unknown> = {}) => ({
  id: "XS-R-TEST",
  origin: "variant" as const,
  type: "judgment" as const,
  name: "测试规则",
  scope: "four_player_friend_room" as const,
  status: "confirmed" as const,
  release_blocker: false,
  sources: [{ source: "sources/xiaoshan/xiaoshan-rules.md", section: "1.1" }],
  depends_on: [],
  change_type: "added" as const,
  compares_to: [],
  not_applicable_slots: [],
  ...over,
});

const addRule = {
  proposal_type: "rule" as const,
  operation: "add" as const,
  rule_id: "XS-R-TEST",
  target_variant: "xiaoshan",
  rationale: "原文新增玩法",
  evidence,
  content: { meta: variantMeta(), body: "- **触发**：本人出牌阶段。" },
};

describe("规则提案判别联合", () => {
  it("add 合法", () => {
    const r = ruleProposalInputSchema.safeParse(addRule);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("modify 必须有 base_rule_ref 且与 meta 一致", () => {
    const meta = variantMeta({ change_type: "modified", base_rule_ref: "HJ-R-ANGANG" });
    const ok = { ...addRule, operation: "modify" as const, base_rule_ref: "HJ-R-ANGANG", content: { meta, body: "正文" } };
    expect(ruleProposalInputSchema.safeParse(ok).success).toBe(true);

    const mismatch = { ...ok, base_rule_ref: "HJ-R-OTHER" };
    expect(ruleProposalInputSchema.safeParse(mismatch).success).toBe(false);
  });

  it("inherit 禁止携带 content（从 Schema 层堵住重写继承内容）", () => {
    const inherit = {
      proposal_type: "rule" as const,
      operation: "inherit" as const,
      rule_id: "XS-R-TEST",
      base_rule_ref: "HJ-R-ANGANG",
      target_variant: "xiaoshan",
      rationale: "沿用",
      evidence,
    };
    expect(ruleProposalInputSchema.safeParse(inherit).success).toBe(true);
    // 带上 content 必须被拒
    expect(ruleProposalInputSchema.safeParse({ ...inherit, content: { meta: variantMeta(), body: "x" } }).success).toBe(false);
  });

  it("inherit 允许声明 not_applicable_slots（元数据而非正文）", () => {
    const inherit = {
      proposal_type: "rule" as const,
      operation: "inherit" as const,
      rule_id: "XS-R-TEST",
      base_rule_ref: "HJ-R-ANGANG",
      target_variant: "xiaoshan",
      rationale: "沿用但某槽不适用",
      evidence,
      not_applicable_slots: [{ slot: "条件", reason: "本玩法无该分支" }],
    };
    expect(ruleProposalInputSchema.safeParse(inherit).success).toBe(true);
  });

  it("operation 与 meta.change_type 不一致被拒", () => {
    const bad = { ...addRule, operation: "modify" as const, base_rule_ref: "HJ-R-X", content: { meta: variantMeta({ change_type: "added" }), body: "x" } };
    expect(ruleProposalInputSchema.safeParse(bad).success).toBe(false);
  });

  it("meta.id 与 rule_id 不一致被拒", () => {
    const bad = { ...addRule, content: { meta: variantMeta({ id: "XS-R-OTHER" }), body: "x" } };
    expect(ruleProposalInputSchema.safeParse(bad).success).toBe(false);
  });

  it("evidence 不得为空（提案必须能回溯）", () => {
    expect(ruleProposalInputSchema.safeParse({ ...addRule, evidence: [] }).success).toBe(false);
  });

  it("evidence 形状：requirement_id / source_ref / anchor 必填", () => {
    expect(
      ruleProposalInputSchema.safeParse({
        ...addRule,
        evidence: [{ requirement_id: "REQ-001", source_ref: "packages/rulebook/sources/x/x.md", anchor: "a" }],
      }).success,
    ).toBe(false);
  });
});

describe("配置提案", () => {
  const baseItem = {
    id: "XS-C-TEST",
    origin: "variant" as const,
    name: "测试配置",
    scope: "four_player_friend_room" as const,
    status: "confirmed" as const,
    release_blocker: false,
    change_type: "added" as const,
    value: 3,
  };
  const addConfig = {
    proposal_type: "config" as const,
    operation: "add" as const,
    config_id: "XS-C-TEST",
    target_variant: "xiaoshan",
    rationale: "新增配置",
    evidence,
    item: baseItem,
  };

  it("add 合法", () => {
    const r = configProposalInputSchema.safeParse(addConfig);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("inherit 不携带 item", () => {
    const inherit = {
      proposal_type: "config" as const,
      operation: "inherit" as const,
      config_id: "XS-C-TEST",
      base_rule_ref: "HJ-C-DIFEN",
      target_variant: "xiaoshan",
      rationale: "沿用",
      evidence,
    };
    expect(configProposalInputSchema.safeParse(inherit).success).toBe(true);
    expect(configProposalInputSchema.safeParse({ ...inherit, item: baseItem }).success).toBe(false);
  });

  it("config_id 必须以 XS- 开头", () => {
    expect(configProposalInputSchema.safeParse({ ...addConfig, config_id: "HJ-C-TEST", item: { ...baseItem, id: "HJ-C-TEST" } }).success).toBe(false);
  });
});

describe("统一分发入口", () => {
  it("按 proposal_type 取对应 Schema", () => {
    expect(proposalInputSchemaFor("rule")).toBe(ruleProposalInputSchema);
    expect(proposalInputSchemaFor("config")).toBe(configProposalInputSchema);
    expect(proposalInputSchemaFor("document")).toBeNull();
  });
});

describe("路径推导与白名单", () => {
  it("规则卡路径按类型目录", () => {
    expect(ruleCardPath("xiaoshan", "XS-R-ANGANG")).toBe("packages/rulebook/specs/variants/xiaoshan/guize/xs-r-angang.md");
    expect(ruleCardPath("xiaoshan", "XS-K-SHIFENG")).toBe("packages/rulebook/specs/variants/xiaoshan/biaoge/xs-k-shifeng.md");
    expect(ruleCardPath("xiaoshan", "XS-V-DAJIESUAN")).toBe("packages/rulebook/specs/variants/xiaoshan/jiemian/xs-v-dajiesuan.md");
  });

  it("配置固定落一个 config.yaml", () => {
    expect(configFilePath("xiaoshan")).toBe("packages/rulebook/specs/variants/xiaoshan/config.yaml");
  });

  it("目录映射覆盖全部 10 种规则类型", () => {
    expect(Object.keys(ruleTypeDirectory)).toHaveLength(10);
    expect(new Set(Object.values(ruleTypeDirectory)).size).toBe(7); // guize/shixu/zhuangtai/gongshi/biaoge/jiesuan/jiemian
  });

  it("允许写本变体目录", () => {
    expect(rejectReasonForTargetPath("packages/rulebook/specs/variants/xiaoshan/guize/x.md", "xiaoshan")).toBeUndefined();
  });

  it("禁止写基座、编译产物、其它变体", () => {
    expect(rejectReasonForTargetPath("packages/rulebook/specs/base/hangzhou/guize/x.md", "xiaoshan")).toBeTruthy();
    expect(rejectReasonForTargetPath("packages/rulebook/compiled/xiaoshan/x.md", "xiaoshan")).toBeTruthy();
    expect(rejectReasonForTargetPath("packages/rulebook/specs/variants/tonglu/x.md", "xiaoshan")).toBeTruthy();
  });

  it("禁止路径逃逸", () => {
    expect(rejectReasonForTargetPath("packages/rulebook/specs/variants/xiaoshan/../../base/x.md", "xiaoshan")).toBeTruthy();
  });
});

describe("审批边界", () => {
  it("只有 ready 可批准，只有 approved 可应用", () => {
    expect(canApprove("ready")).toBe(true);
    expect(canApprove("draft")).toBe(false);
    expect(canApprove("approved")).toBe(false);
    expect(canApply("approved")).toBe(true);
    expect(canApply("ready")).toBe(false);
    expect(canApply("applied")).toBe(false);
  });

  it("终态集合", () => {
    for (const s of ["applied", "rejected", "stale", "failed"] as const) expect(isTerminalProposalStatus(s), s).toBe(true);
    for (const s of ["draft", "ready", "approved"] as const) expect(isTerminalProposalStatus(s), s).toBe(false);
  });

  it("approved / applied 记录必须有批准人与时间", () => {
    const base = {
      id: "PR-001",
      proposal_type: "rule" as const,
      change_id: "CHG-001",
      target_variant: "xiaoshan",
      base_binding: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: H },
      target_path: "packages/rulebook/specs/variants/xiaoshan/guize/xs-r-test.md",
      created_at: "2026-11-30T10:00:00.000Z",
      updated_at: "2026-11-30T10:00:00.000Z",
      input: addRule,
    };
    expect(ruleProposalRecordSchema.safeParse({ ...base, status: "ready" }).success).toBe(true);
    expect(ruleProposalRecordSchema.safeParse({ ...base, status: "approved" }).success).toBe(false);
    expect(
      ruleProposalRecordSchema.safeParse({ ...base, status: "approved", approved_by: "张三", approved_at: "2026-11-30T10:01:00.000Z" }).success,
    ).toBe(true);
  });
});

describe("基座快照校验", () => {
  const binding = { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: H };

  it("一致通过", () => {
    expect(baseBindingMismatch(binding, { ...binding })).toBeUndefined();
  });

  it("版本升级被拦（拷问期间基座变更）", () => {
    expect(baseBindingMismatch(binding, { ...binding, version: "1.1.0" })).toContain("版本已升级");
  });

  it("内容指纹变化被拦", () => {
    expect(baseBindingMismatch(binding, { ...binding, content_hash: "f".repeat(64) })).toContain("指纹不一致");
  });

  it("ruleset 变更被拦", () => {
    expect(baseBindingMismatch(binding, { ...binding, ruleset_id: "other-friends-4p" })).toContain("ruleset 已变更");
  });
});
