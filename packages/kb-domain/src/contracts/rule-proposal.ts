// Batch 0-B：规则提案 / 配置提案契约
//
// 边界（与 K0-1 契约一致）：只定义数据形状、一致性约束与纯函数路径推导；
// 不做磁盘读写、不做审批调度、不做事务执行。
//
// 为什么单独定义而不是复用 DocumentProposal：
// 现有 /api/proposal + /api/apply 只处理“文档 Mutation”（append/replace-text/hide/move-block/edit-outline），
// 目标文件是 document.json / document-outline.yaml / editorial-overrides.yaml，
// 没有任何通道能写 specs/variants/<variant>/ 下的规则卡与配置。见 v1.2 §2.2。
//
// 三个已裁决点：
// 1. 判别联合：add / modify / inherit，inherit 不得携带 content（继承片段逐字复用基座 Segment）。
// 2. 统一 API：/api/proposals 系列按 proposal_type 分发，各自保留独立 Schema / Validator / ApplyHandler。
// 3. ID 前缀：规则与配置提案共用 PR-（现有 proposalIdPattern 已是 /^(DOC-P|PR)-\d{3}$/），靠 proposal_type 区分，零破坏。
import { z } from "zod";
import { variantRuleMetaSchema, type RuleType } from "../../../schema/src/rule.ts";
import { baseConfigSchema, variantConfigSchema } from "../../../schema/src/config.ts";
import { requirementRefPattern, sourceEvidencePattern } from "./references.ts";
import { proposalStatusValues, rulesetIdPattern, semverSchema, sha256Schema, variantPattern } from "./common.ts";

/** 提案类型：三个通道共用一套 HTTP 生命周期，底层各自实现（评审方案 B） */
export const proposalTypeValues = ["document", "rule", "config"] as const;
export type ProposalType = (typeof proposalTypeValues)[number];

/** 规则类型 → specs 目录名（唯一来源；compiler 的 dirFor 引用本表，避免两处漂移） */
export const ruleTypeDirectory: Readonly<Record<RuleType, string>> = {
  judgment: "guize",
  timing: "shixu",
  counter: "zhuangtai",
  record: "zhuangtai",
  formula: "gongshi",
  lookup: "biaoge",
  settlement: "jiesuan",
  "static-ui": "jiemian",
  interaction: "jiemian",
  animation: "jiemian",
};

/** ID 前缀字母 → 规则类型（与 schema/src/rule.ts 的 idPrefixToType 同源，此处按目录需要单列） */
const idSegmentToDirectory: Readonly<Record<string, string>> = {
  R: "guize",
  T: "shixu",
  N: "zhuangtai",
  M: "zhuangtai",
  F: "gongshi",
  K: "biaoge",
  P: "jiesuan",
  V: "jiemian",
  I: "jiemian",
  A: "jiemian",
};

/**
 * 规则卡在变体目录下的相对路径（相对本仓库根）。
 * 形状：packages/rulebook/specs/variants/<variant>/<类型目录>/<id 小写>.md
 * 纯函数：不读盘、不校验文件是否存在。
 */
export function ruleCardPath(targetVariant: string, ruleId: string): string {
  const segment = ruleId.split("-")[1] ?? "";
  const dir = idSegmentToDirectory[segment] ?? "guize";
  return `packages/rulebook/specs/variants/${targetVariant}/${dir}/${ruleId.toLowerCase()}.md`;
}

/** 配置文件在变体目录下的相对路径：固定一个 config.yaml 承载全部配置项 */
export function configFilePath(targetVariant: string): string {
  return `packages/rulebook/specs/variants/${targetVariant}/config.yaml`;
}

/**
 * 提案可写的路径白名单断言：只允许写变体目录，禁止写基座与编译产物。
 * 返回 undefined 表示合法，否则返回拒绝原因。
 */
export function rejectReasonForTargetPath(path: string, targetVariant: string): string | undefined {
  const allowedRoot = `packages/rulebook/specs/variants/${targetVariant}/`;
  if (!path.startsWith(allowedRoot)) return `目标路径不在本变体目录下：${path}（只允许 ${allowedRoot}）`;
  if (path.includes("..")) return `目标路径含 .. 逃逸：${path}`;
  if (path.startsWith("packages/rulebook/specs/base/")) return "不得写基座目录";
  if (path.startsWith("packages/rulebook/compiled/")) return "不得写编译产物目录";
  return undefined;
}

// ── 一、证据引用（提案必须能回溯到原始文档与原子需求） ──

export const proposalEvidenceSchema = z
  .object({
    /**
     * 原子需求 ID：复用 references.ts 的 requirementRefPattern（形如 HZ-F-001）。
     * 不自造 REQ-NNN —— 同一概念只能有一种形状（契约集成矩阵的硬要求）。
     */
    requirement_id: z.string().regex(requirementRefPattern, "requirement_id 形如 HZ-F-001"),
    /**
     * 原文证据引用：复用 references.ts 的 sourceEvidencePattern（路径 + 可选 #锚点）。
     * 精确到文件 hash / 标题路径 / 行号的信息放在 requirement 的 evidence_anchor 里，不重复存在提案层。
     */
    source_ref: z.string().regex(sourceEvidencePattern, "source_ref 应形如 packages/rulebook/sources/xiaoshan/x.md#1.1"),
    /** 人类可读定位（标题路径 + 行号范围），便于审阅时快速定位 */
    anchor: z.string().min(1),
  })
  .strict();
export type ProposalEvidence = z.infer<typeof proposalEvidenceSchema>;

/** 所有提案共用的头部字段 */
const commonProposalFields = {
  /** 目标变体；服务端用工作区上下文复核，Agent 只声明意图 */
  target_variant: z.string().regex(variantPattern),
  rationale: z.string().min(1),
  evidence: z.array(proposalEvidenceSchema).min(1),
};

// ── 二、规则提案输入（判别联合） ──

/** 规则卡正文：完整变体卡元数据 + 槽位正文 */
export const ruleCardContentSchema = z
  .object({
    meta: variantRuleMetaSchema,
    body: z.string().min(1),
  })
  .strict();
export type RuleCardContent = z.infer<typeof ruleCardContentSchema>;

const addRuleProposalSchema = z
  .object({
    proposal_type: z.literal("rule"),
    operation: z.literal("add"),
    rule_id: z.string(),
    ...commonProposalFields,
    content: ruleCardContentSchema,
  })
  .strict();

const modifyRuleProposalSchema = z
  .object({
    proposal_type: z.literal("rule"),
    operation: z.literal("modify"),
    rule_id: z.string(),
    base_rule_ref: z.string(),
    ...commonProposalFields,
    content: ruleCardContentSchema,
  })
  .strict();

const inheritRuleProposalSchema = z
  .object({
    proposal_type: z.literal("rule"),
    operation: z.literal("inherit"),
    rule_id: z.string(),
    base_rule_ref: z.string(),
    ...commonProposalFields,
    /**
     * 继承不重新生成正文：正文字面复用基座 Segment 并保留 segment_id。
     * 这里禁止 content，从 Schema 层堵住 AI 重写继承内容（会产生漂移）。
     */
    content: z.never().optional(),
    /** 继承卡仍可声明「某槽位在本玩法不适用」，这是元数据而非正文 */
    not_applicable_slots: z
      .array(
        z
          .object({
            slot: z.string().min(1),
            reason: z.string().min(1),
            source: z.string().min(1).optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

/**
 * 规则提案输入（不可信）：由 Agent 提交，只含业务意图与内容。
 * 不含路径、版本基线、Hash —— 这些一律由服务端产生（与 DocumentProposal 同一安全口径）。
 */
export const ruleProposalInputSchema = z
  .union([addRuleProposalSchema, modifyRuleProposalSchema, inheritRuleProposalSchema])
  .superRefine((input, ctx) => {
    // operation 与 meta.change_type 必须一致（meta 内已有 change_type，两处不能打架）
    if (input.operation === "inherit") {
      // 变体卡不得用基座前缀（HJ）
      if (input.rule_id.startsWith("HJ-")) {
        ctx.addIssue({ code: "custom", path: ["rule_id"], message: "变体卡 ID 不得使用基座前缀 HJ-" });
      }
      return;
    }
    const expected = input.operation === "add" ? "added" : "modified";
    if (input.content.meta.change_type !== expected) {
      ctx.addIssue({
        code: "custom",
        path: ["content", "meta", "change_type"],
        message: `operation=${input.operation} 时 meta.change_type 必须为 ${expected}`,
      });
    }
    if (input.content.meta.id !== input.rule_id) {
      ctx.addIssue({ code: "custom", path: ["content", "meta", "id"], message: "content.meta.id 必须与 rule_id 一致" });
    }
    if (input.operation === "modify" && input.content.meta.base_rule_ref !== input.base_rule_ref) {
      ctx.addIssue({
        code: "custom",
        path: ["content", "meta", "base_rule_ref"],
        message: "content.meta.base_rule_ref 必须与外层 base_rule_ref 一致",
      });
    }
  });
export type RuleProposalInput = z.infer<typeof ruleProposalInputSchema>;

// ── 三、配置提案输入 ──

/**
 * 配置提案：add / modify / inherit 三态，与 variantConfigSchema 的 change_type 对齐。
 * 配置项集中在一个 config.yaml 里，因此不涉及「逐文件」路径，只有文件内条目。
 */
const addConfigProposalSchema = z
  .object({
    proposal_type: z.literal("config"),
    operation: z.literal("add"),
    config_id: z.string(),
    ...commonProposalFields,
    item: variantConfigSchema,
  })
  .strict();

const modifyConfigProposalSchema = z
  .object({
    proposal_type: z.literal("config"),
    operation: z.literal("modify"),
    config_id: z.string(),
    base_rule_ref: z.string(),
    ...commonProposalFields,
    item: variantConfigSchema,
  })
  .strict();

const inheritConfigProposalSchema = z
  .object({
    proposal_type: z.literal("config"),
    operation: z.literal("inherit"),
    config_id: z.string(),
    base_rule_ref: z.string(),
    ...commonProposalFields,
    /** inherited 不填 value，编译时取基础值 */
    item: z.never().optional(),
  })
  .strict();

export const configProposalInputSchema = z
  .union([addConfigProposalSchema, modifyConfigProposalSchema, inheritConfigProposalSchema])
  .superRefine((input, ctx) => {
    if (input.operation !== "inherit") {
      const expected = input.operation === "add" ? "added" : "modified";
      if (input.item.change_type !== expected) {
        ctx.addIssue({
          code: "custom",
          path: ["item", "change_type"],
          message: `operation=${input.operation} 时 item.change_type 必须为 ${expected}`,
        });
      }
      if (input.item.id !== input.config_id) {
        ctx.addIssue({ code: "custom", path: ["item", "id"], message: "item.id 必须与 config_id 一致" });
      }
      if (input.operation === "modify" && input.item.base_rule_ref !== input.base_rule_ref) {
        ctx.addIssue({ code: "custom", path: ["item", "base_rule_ref"], message: "item.base_rule_ref 必须与外层一致" });
      }
    }
    if (input.config_id.startsWith("HJ-")) {
      ctx.addIssue({ code: "custom", path: ["config_id"], message: "变体配置 ID 不得使用基座前缀 HJ-" });
    }
  });
export type ConfigProposalInput = z.infer<typeof configProposalInputSchema>;

/** 统一分发：按 proposal_type 取对应输入 Schema（路由层用同一入口，实现各自独立） */
export function proposalInputSchemaFor(type: ProposalType) {
  if (type === "rule") return ruleProposalInputSchema;
  if (type === "config") return configProposalInputSchema;
  return null; // document 通道沿用既有 documentProposalInputSchema，不在此重复定义
}

// ── 四、服务端可信基线（与 base_binding 对齐） ──

/** 基座快照绑定：Change 创建时记录，三处校验（需求分析开始 / 提案 Apply 前 / 编译前） */
export const baseBindingSchema = z
  .object({
    ruleset_id: z.string().regex(rulesetIdPattern),
    version: semverSchema,
    content_hash: sha256Schema,
  })
  .strict();
export type BaseBinding = z.infer<typeof baseBindingSchema>;

// ── 五、提案持久化记录（服务端生成，可信） ──

export const proposalIdPatternShared = /^(DOC-P|PR)-\d{3}$/;

const commonRecordFields = {
  id: z.string().regex(proposalIdPatternShared, "提案 ID 形如 PR-001 或 DOC-P-001"),
  change_id: z.string().regex(/^CHG-\d{3}$/).nullish(),
  target_variant: z.string().regex(variantPattern),
  status: z.enum(proposalStatusValues),
  base_binding: baseBindingSchema,
  /** 由服务端按 operation 与 rule_id 推导，不接受 Agent 指定 */
  target_path: z.string().min(1),
  /** 目标文件当前 sha256；文件不存在时为 null */
  target_sha256: sha256Schema.nullish(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  approved_by: z.string().min(1).nullish(),
  approved_at: z.string().datetime().nullish(),
  applied_at: z.string().datetime().nullish(),
  /** 应用后目标文件的 sha256，用于回滚与审计 */
  applied_sha256: sha256Schema.nullish(),
  rejection_reason: z.string().min(1).nullish(),
};

export const ruleProposalRecordSchema = z
  .object({
    ...commonRecordFields,
    proposal_type: z.literal("rule"),
    input: ruleProposalInputSchema,
  })
  .strict()
  .superRefine((record, ctx) => {
    if (record.status === "approved" || record.status === "applied") {
      if (!record.approved_by || !record.approved_at) {
        ctx.addIssue({ code: "custom", path: ["approved_by"], message: "approved/applied 状态必须有批准人与时间" });
      }
    }
    if (record.status === "applied" && !record.applied_at) {
      ctx.addIssue({ code: "custom", path: ["applied_at"], message: "applied 状态必须有应用时间" });
    }
  });
export type RuleProposalRecord = z.infer<typeof ruleProposalRecordSchema>;

export const configProposalRecordSchema = z
  .object({
    ...commonRecordFields,
    proposal_type: z.literal("config"),
    input: configProposalInputSchema,
  })
  .strict()
  .superRefine((record, ctx) => {
    if (record.status === "approved" || record.status === "applied") {
      if (!record.approved_by || !record.approved_at) {
        ctx.addIssue({ code: "custom", path: ["approved_by"], message: "approved/applied 状态必须有批准人与时间" });
      }
    }
    if (record.status === "applied" && !record.applied_at) {
      ctx.addIssue({ code: "custom", path: ["applied_at"], message: "applied 状态必须有应用时间" });
    }
  });
export type ConfigProposalRecord = z.infer<typeof configProposalRecordSchema>;

// ── 六、纯函数：状态与审批边界判定 ──

/** 终态：不可再审批或应用 */
export function isTerminalProposalStatus(status: (typeof proposalStatusValues)[number]): boolean {
  return status === "applied" || status === "rejected" || status === "stale" || status === "failed";
}

/** 只有 ready 可批准；只有 approved 可应用（避免跳过人工审批） */
export function canApprove(status: (typeof proposalStatusValues)[number]): boolean {
  return status === "ready";
}
export function canApply(status: (typeof proposalStatusValues)[number]): boolean {
  return status === "approved";
}

/**
 * 基座快照一致性：Apply 前必须校验，防止「拷问期间杭州基座升级」导致结论失效。
 * 返回 undefined 表示通过。
 */
export function baseBindingMismatch(
  recorded: BaseBinding,
  current: BaseBinding,
): string | undefined {
  if (recorded.ruleset_id !== current.ruleset_id) return `基座 ruleset 已变更：${recorded.ruleset_id} → ${current.ruleset_id}`;
  if (recorded.version !== current.version) return `基座版本已升级：${recorded.version} → ${current.version}，需重新验收`;
  if (recorded.content_hash !== current.content_hash) return "基座内容指纹不一致，需重新确认";
  return undefined;
}
