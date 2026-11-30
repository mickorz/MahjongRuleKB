// Batch 0-C：原子需求（ExtractedRequirement）契约
//
// 边界：只定义数据形状与纯函数（分段校验、合并、去重）；不做 LLM 调用、不做磁盘读写。
//
// 解决的需求（v1.2 FR-3.2 / 第 2 轮评审「细节建议 3」）：
// v1.2 只列了字段名，没有正式 Schema。本文件把它冻结为可校验契约，
// 并要求证据精确到文件 hash / 标题路径 / 行号范围 / 原文片段，而不只是章节标题。
import { z } from "zod";
import { ruleRefPattern, configRefPattern, requirementRefPattern } from "./references.ts";
import { sha256Schema, variantPattern } from "./common.ts";
import { requirementCategoryValues, requirementIntentValues } from "./requirement-values.ts";

/**
 * 证据锚点：必须能唯一定位到原文的一段文字。
 * 只给章节标题不算证据（同一节可能包含多条互斥规则），必须有行号与原文片段。
 */
export const evidenceAnchorSchema = z
  .object({
    /** 源文件内容指纹：文件被替换后锚点自动失效（配合 SourceRecord.sha256） */
    file_sha256: sha256Schema,
    /** 标题路径：从一级标题到最近标题，例 ["二、功能详情", "2.3 胡牌", "2.3.1 吃碰杠"] */
    heading_path: z.array(z.string().min(1)).min(1),
    /** 行号范围（1 起、闭区间）：[start, end] */
    line_range: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    /** 原文片段：用于人工核对与模型 grounding，限长避免整篇塞入 */
    excerpt: z.string().min(1).max(500),
  })
  .strict()
  .superRefine((anchor, ctx) => {
    if (anchor.line_range[1] < anchor.line_range[0]) {
      ctx.addIssue({ code: "custom", path: ["line_range"], message: "行号范围结束行不得小于起始行" });
    }
  });
export type EvidenceAnchor = z.infer<typeof evidenceAnchorSchema>;

/** 提取状态：反映这条需求在流水线中的位置 */
export const extractionStatusValues = ["extracted", "merged", "deduped", "rejected"] as const;
export type ExtractionStatus = (typeof extractionStatusValues)[number];

export const extractedRequirementSchema = z
  .object({
    /** 复用 references.ts 的 requirementRefPattern（HZ-F-001），不自造 REQ-NNN */
    requirement_id: z.string().regex(requirementRefPattern, "requirement_id 形如 HZ-F-001"),
    /** 原子需求陈述：一句话，一条需求只表达一件事 */
    statement: z.string().min(4).max(500),
    category: z.enum(requirementCategoryValues),
    /** 相对基座的变更意图 */
    change_intent: z.enum(requirementIntentValues),
    /** 指向 intake 登记的源文件（SRC-000001） */
    source_record_id: z.string().regex(/^SRC-\d{6}$/),
    evidence_anchor: evidenceAnchorSchema,
    /** 候选基座卡（可为空：全新玩法分支） */
    base_rule_refs: z.array(z.string().regex(ruleRefPattern)).default([]),
    /** 候选基座配置项 */
    base_config_refs: z.array(z.string().regex(configRefPattern)).default([]),
    /** 涉及的槽位名（按 slot-definitions 的取值，未知槽位由校验层拒） */
    slots_hint: z.array(z.string().min(1)).default([]),
    /** 模型自评置信度；低置信度必须进入拷问，不得静默落卡 */
    confidence: z.number().min(0).max(1),
    extraction_status: z.enum(extractionStatusValues).default("extracted"),
    /** 合并来源：多条原文表达同一需求时记录被合并的 requirement_id */
    merged_from: z.array(z.string().regex(requirementRefPattern)).default([]),
    /** 变体名，便于按变体检索 */
    target_variant: z.string().regex(variantPattern),
  })
  .strict()
  .superRefine((req, ctx) => {
    // merged 状态必须有来源；非 merged 不得带 merged_from（避免状态与字段不一致）
    if (req.extraction_status === "merged" && req.merged_from.length === 0) {
      ctx.addIssue({ code: "custom", path: ["merged_from"], message: "status=merged 时必须记录被合并的需求" });
    }
    if (req.extraction_status !== "merged" && req.merged_from.length > 0) {
      ctx.addIssue({ code: "custom", path: ["merged_from"], message: "只有 status=merged 才允许携带 merged_from" });
    }
    if (req.change_intent === "add" && req.base_rule_refs.length > 0) {
      ctx.addIssue({ code: "custom", path: ["base_rule_refs"], message: "change_intent=add 时不应对应基座卡" });
    }
    // 置信度低于 0.5 的条目必须标为 change_intent=unknown，供拷问环节优先处理
    // （不用 rejected：低置信恰恰最需要问，丢掉就什么也问不了）
    if (req.confidence < 0.5 && req.change_intent !== "unknown") {
      ctx.addIssue({
        code: "custom",
        path: ["change_intent"],
        message: "置信度低于 0.5 的需求必须标为 change_intent=unknown，以便进入拷问",
      });
    }
  });
export type ExtractedRequirement = z.infer<typeof extractedRequirementSchema>;

/** 一批提取结果：同一 source_record 的产物 */
export const extractionBatchSchema = z
  .object({
    change_id: z.string().regex(/^CHG-\d{3}$/),
    target_variant: z.string().regex(variantPattern),
    source_record_ids: z.array(z.string().regex(/^SRC-\d{6}$/)).min(1),
    requirements: z.array(extractedRequirementSchema),
    /** 覆盖检查用：原文中识别到但未能原子化的段落（必须显式记录，不得静默丢弃） */
    unhandled_sections: z.array(z.object({ heading_path: z.array(z.string().min(1)).min(1), reason: z.string().min(1) }).strict()).default([]),
    created_at: z.string().datetime(),
  })
  .strict()
  .superRefine((batch, ctx) => {
    const seen = new Set<string>();
    batch.requirements.forEach((req, index) => {
      if (seen.has(req.requirement_id)) {
        ctx.addIssue({ code: "custom", path: ["requirements", index, "requirement_id"], message: `requirement_id 重复：${req.requirement_id}` });
      }
      seen.add(req.requirement_id);
      if (!batch.source_record_ids.includes(req.source_record_id)) {
        ctx.addIssue({
          code: "custom",
          path: ["requirements", index, "source_record_id"],
          message: `引用的 ${req.source_record_id} 不在本批次的 source_record_ids 中`,
        });
      }
    });
  });
export type ExtractionBatch = z.infer<typeof extractionBatchSchema>;

// ── 纯函数：合并与去重 ──

/** 陈述的规范化串：用于相似度比较（去空白、统一标点、小写） */
export function normalizeStatement(statement: string): string {
  return statement
    .replace(/\s+/g, "")
    .replace(/[，。；：、]/g, "")
    .toLowerCase();
}

/** 字符 3-gram 集合（与 diff-checks 的 R2 名称相似度同一算法口径） */
function trigrams(text: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i++) set.add(text.slice(i, i + 3));
  return set;
}

/** Jaccard 相似度 0-1 */
export function statementSimilarity(a: string, b: string): number {
  const ta = trigrams(normalizeStatement(a));
  const tb = trigrams(normalizeStatement(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) if (tb.has(t)) intersection += 1;
  return intersection / (ta.size + tb.size - intersection);
}

/**
 * 疑似重复判定：相似度超阈值且指向同一基座卡。
 * 只报疑似，不自动合并（与 diff-checks R2 同口径：机器只提示，人做决定）。
 */
export function findSuspectedDuplicates(
  requirements: readonly ExtractedRequirement[],
  threshold = 0.8,
): Array<{ left: string; right: string; similarity: number }> {
  const out: Array<{ left: string; right: string; similarity: number }> = [];
  for (let i = 0; i < requirements.length; i++) {
    for (let j = i + 1; j < requirements.length; j++) {
      const a = requirements[i]!;
      const b = requirements[j]!;
      // 只有指向同一组基座卡时才可能是重复
      const sameTarget =
        a.base_rule_refs.length === b.base_rule_refs.length &&
        a.base_rule_refs.every((ref) => b.base_rule_refs.includes(ref));
      if (!sameTarget) continue;
      const similarity = statementSimilarity(a.statement, b.statement);
      if (similarity >= threshold) out.push({ left: a.requirement_id, right: b.requirement_id, similarity });
    }
  }
  return out;
}

/**
 * 合并：把同一目标的重复需求合成一条，保留全部证据锚点与来源。
 * 纯函数，不修改输入。
 */
export function mergeRequirements(
  group: readonly ExtractedRequirement[],
): ExtractedRequirement {
  if (group.length === 0) throw new Error("mergeRequirements 需要至少一条需求");
  const [first] = group as [ExtractedRequirement];
  const others = group.slice(1);
  return {
    ...first,
    extraction_status: "merged",
    merged_from: others.map((r) => r.requirement_id),
    // 合并后置信度取最小值：任一条不确定，合并结果就不能当确定
    confidence: Math.min(...group.map((r) => r.confidence)),
    slots_hint: [...new Set(group.flatMap((r) => r.slots_hint))],
    base_rule_refs: [...new Set(group.flatMap((r) => r.base_rule_refs))],
    base_config_refs: [...new Set(group.flatMap((r) => r.base_config_refs))],
  };
}

/**
 * 锚点是否仍然有效：源文件内容变了 → 锚点失效，必须重新提取。
 * 返回 undefined 表示有效。
 */
export function anchorInvalidReason(
  anchor: EvidenceAnchor,
  currentSourceSha256: string,
): string | undefined {
  if (anchor.file_sha256 !== currentSourceSha256) {
    return "源文件内容已变化，证据锚点失效，需重新提取该需求";
  }
  return undefined;
}

/**
 * 统计待拷问的需求：置信度不足、无基座映射但意图又不是 add、未处理的段落。
 * 供 FR-4 生成问题清单时使用。
 */
export function pendingInterviewCounts(batch: ExtractionBatch): {
  lowConfidence: number;
  unmapped: number;
  unhandledSections: number;
} {
  return {
    lowConfidence: batch.requirements.filter((r) => r.confidence < 0.8).length,
    unmapped: batch.requirements.filter((r) => r.base_rule_refs.length === 0 && r.change_intent !== "add").length,
    unhandledSections: batch.unhandled_sections.length,
  };
}
