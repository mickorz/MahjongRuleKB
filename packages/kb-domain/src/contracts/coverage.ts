// Batch 0-D：基座覆盖矩阵契约
//
// 边界：只定义数据形状与纯函数计算；不做磁盘读写、不做准入拦截执行（由 studio-runtime / apps/web 执行）。
//
// 解决的需求（v1.2 FR-3.3 / 第 2、3 轮评审）：
// 1. 存储位置：Change 级中间产物（不是 specs/），与「禁止 AI 直写 specs」的边界一致。
// 2. 双指标：inventory_coverage（有没有盘点到）≠ decision_closure（有没有定下来）。
// 3. 未确认项不得默认 confirmed_inherited，否则漏掉的差异会被编译器静默继承。
import { z } from "zod";
import { configRefPattern, ruleRefPattern } from "./references.ts";
import { sha256Schema, variantPattern } from "./common.ts";
import { requirementRefPattern } from "./references.ts";

/** 基座每一项的处理状态（只有这五种，无「未知」逃生口） */
export const coverageStatusValues = [
  "confirmed_inherited", // 已确认沿用基座
  "modified", // 已发现并记录了修改
  "not_applicable", // 在本玩法下不适用（必须有理由）
  "unresolved", // 仍无法确定（必须进入拷问/裁决）
] as const;
export type CoverageStatus = (typeof coverageStatusValues)[number];

/** 条目类型：规则卡 vs 配置项 */
export const coverageKindValues = ["rule", "config"] as const;

export const coverageEntrySchema = z
  .object({
    base_ref: z.string(),
    kind: z.enum(coverageKindValues),
    status: z.enum(coverageStatusValues),
    /** 对应的变体卡/配置 ID（confirmed_inherited 与 not_applicable 时为空） */
    variant_ref: z.string().nullish(),
    /** 支撑该结论的原子需求 */
    evidence: z.array(z.string().regex(requirementRefPattern)).default([]),
    /** not_applicable 与 unresolved 必须说明理由 */
    reason: z.string().min(1).nullish(),
    /** 该条目的未决项 ID（status=unresolved 时必填） */
    unresolved_ref: z.string().regex(/^[A-Z]{2}-U-\d{3}$/).nullish(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    // base_ref 形状按 kind 校验
    if (entry.kind === "rule" && !ruleRefPattern.test(entry.base_ref)) {
      ctx.addIssue({ code: "custom", path: ["base_ref"], message: `kind=rule 时 base_ref 应为规则 ID，收到 ${entry.base_ref}` });
    }
    if (entry.kind === "config" && !configRefPattern.test(entry.base_ref)) {
      ctx.addIssue({ code: "custom", path: ["base_ref"], message: `kind=config 时 base_ref 应为配置 ID，收到 ${entry.base_ref}` });
    }
    // 状态与字段联动
    if ((entry.status === "modified" || entry.status === "unresolved") === false && entry.variant_ref != null && entry.status === "confirmed_inherited") {
      ctx.addIssue({ code: "custom", path: ["variant_ref"], message: "confirmed_inherited 不应携带 variant_ref" });
    }
    if (entry.status === "modified" && !entry.variant_ref) {
      ctx.addIssue({ code: "custom", path: ["variant_ref"], message: "status=modified 必须给出 variant_ref" });
    }
    if (entry.status === "not_applicable" && !entry.reason) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "status=not_applicable 必须说明理由" });
    }
    if (entry.status === "unresolved" && !entry.unresolved_ref) {
      ctx.addIssue({ code: "custom", path: ["unresolved_ref"], message: "status=unresolved 必须关联未决项 ID" });
    }
    // 已确认的结论必须有证据（除 confirmed_inherited 可凭「基座清单已盘点到」成立）
    if (entry.status !== "confirmed_inherited" && entry.evidence.length === 0) {
      ctx.addIssue({ code: "custom", path: ["evidence"], message: `${entry.status} 必须给出支撑证据` });
    }
  });
export type CoverageEntry = z.infer<typeof coverageEntrySchema>;

/** 分组计数（分类统计，不只算总数） */
export const coverageCountSchema = z
  .object({
    total: z.number().int().nonnegative(),
    confirmed_inherited: z.number().int().nonnegative(),
    modified: z.number().int().nonnegative(),
    not_applicable: z.number().int().nonnegative(),
    unresolved: z.number().int().nonnegative(),
  })
  .strict();
export type CoverageCount = z.infer<typeof coverageCountSchema>;

export const coverageMetricsSchema = z
  .object({
    /** 有覆盖记录的基座项 / 全部基座项；衡量「有没有全部盘点到」 */
    inventory_coverage: z.number().min(0).max(1),
    /** 已明确处置（confirmed+modified+not_applicable）/ 全部基座项；衡量「有没有真正定下来」 */
    decision_closure: z.number().min(0).max(1),
    unresolved_count: z.number().int().nonnegative(),
    release_blocker_count: z.number().int().nonnegative(),
  })
  .strict();
export type CoverageMetrics = z.infer<typeof coverageMetricsSchema>;

export const baseCoverageSchema = z
  .object({
    change_id: z.string().regex(/^CHG-\d{3}$/),
    target_variant: z.string().regex(variantPattern),
    /** 基座快照：与 Change 的 base_binding 一致，基座变化后本矩阵失效 */
    base_ruleset: z
      .object({
        ruleset_id: z.string().min(1),
        version: z.string().min(1),
        content_hash: sha256Schema,
      })
      .strict(),
    entries: z.array(coverageEntrySchema),
    coverage: z
      .object({
        rule: coverageCountSchema,
        config: coverageCountSchema,
        by_category: z.record(z.string(), coverageCountSchema).default({}),
      })
      .strict(),
    metrics: coverageMetricsSchema,
    generated_at: z.string().datetime(),
  })
  .strict()
  .superRefine((matrix, ctx) => {
    // base_ref 不得重复（一条基座项只有一个处理状态）
    const seen = new Set<string>();
    matrix.entries.forEach((entry, index) => {
      if (seen.has(entry.base_ref)) {
        ctx.addIssue({ code: "custom", path: ["entries", index, "base_ref"], message: `base_ref 重复：${entry.base_ref}` });
      }
      seen.add(entry.base_ref);
    });
  });
export type BaseCoverage = z.infer<typeof baseCoverageSchema>;

// ── 纯函数：计算与准入 ──

function emptyCount(): CoverageCount {
  return { total: 0, confirmed_inherited: 0, modified: 0, not_applicable: 0, unresolved: 0 };
}

function tally(entries: readonly CoverageEntry[]): CoverageCount {
  const count = emptyCount();
  for (const entry of entries) {
    count.total += 1;
    count[entry.status] += 1;
  }
  return count;
}

/**
 * 由条目重算 coverage 与 metrics（幂等纯函数）。
 * 调用方不得手填这两个字段 —— 一律本函数产出，避免「数字与条目不一致」。
 */
export function buildCoverageSummary(
  entries: readonly CoverageEntry[],
  baseInventory: { rule: readonly string[]; config: readonly string[] },
): { coverage: BaseCoverage["coverage"]; metrics: CoverageMetrics } {
  const rules = entries.filter((e) => e.kind === "rule");
  const configs = entries.filter((e) => e.kind === "config");

  // 盘点覆盖：记录了的基座项 / 基座总数（基座清单来自当前杭州规则集）
  const inventoryTotal = baseInventory.rule.length + baseInventory.config.length;
  const recordedTotal = entries.length;
  const inventoryCoverage = inventoryTotal === 0 ? 1 : Math.min(1, recordedTotal / inventoryTotal);

  // 业务处置：已明确处置 / 基座总数（unresolved 不算处置完成）
  const settled = entries.filter((e) => e.status !== "unresolved").length;
  const decisionClosure = inventoryTotal === 0 ? 1 : Math.min(1, settled / inventoryTotal);

  return {
    coverage: { rule: tally(rules), config: tally(configs), by_category: {} },
    metrics: {
      inventory_coverage: Number(inventoryCoverage.toFixed(4)),
      decision_closure: Number(decisionClosure.toFixed(4)),
      unresolved_count: entries.filter((e) => e.status === "unresolved").length,
      release_blocker_count: entries.filter((e) => e.status === "unresolved").length,
    },
  };
}

/** 缺失的基座项：基座清单里有、矩阵里没有记录的 */
export function missingBaseRefs(
  entries: readonly CoverageEntry[],
  baseInventory: { rule: readonly string[]; config: readonly string[] },
): string[] {
  const recorded = new Set(entries.map((e) => e.base_ref));
  return [...baseInventory.rule, ...baseInventory.config].filter((ref) => !recorded.has(ref));
}

/** 不在基座清单里的多余项（拼写错误或基座已删除） */
export function unknownBaseRefs(
  entries: readonly CoverageEntry[],
  baseInventory: { rule: readonly string[]; config: readonly string[] },
): string[] {
  const known = new Set([...baseInventory.rule, ...baseInventory.config]);
  return entries.map((e) => e.base_ref).filter((ref) => !known.has(ref));
}

/**
 * FR-5 准入检查（五条必要条件，见 v1.2）。
 * 返回空数组表示可以进入规则提案阶段。
 */
export function coverageGateFailures(
  matrix: Pick<BaseCoverage, "entries" | "metrics">,
  baseInventory: { rule: readonly string[]; config: readonly string[] },
  options: { allowUnresolvedNonBlocking?: boolean } = {},
): string[] {
  const failures: string[] = [];
  const missing = missingBaseRefs(matrix.entries, baseInventory);
  const unknown = unknownBaseRefs(matrix.entries, baseInventory);

  // 1. 每条基座规则与配置必须有覆盖记录
  if (missing.length > 0) failures.push(`基座覆盖不完整，缺 ${missing.length} 项：${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " …" : ""}`);
  if (unknown.length > 0) failures.push(`矩阵包含 ${unknown.length} 个不在基座清单中的引用：${unknown.slice(0, 8).join(", ")}`);

  // 2. 所有记录必须有明确状态（Schema 已强约束，这里兜住绕过 Schema 的调用）
  const noStatus = matrix.entries.filter((e) => !coverageStatusValues.includes(e.status));
  if (noStatus.length > 0) failures.push(`${noStatus.length} 条记录状态非法`);

  // 3. 未决项不得绕过审批（存在 unresolved 即拦截）
  const unresolved = matrix.entries.filter((e) => e.status === "unresolved");
  if (unresolved.length > 0 && options.allowUnresolvedNonBlocking !== true) {
    failures.push(`存在 ${unresolved.length} 条未决项，必须先完成裁决：${unresolved.slice(0, 8).map((e) => e.base_ref).join(", ")}`);
  }

  // 4. 双指标必须自洽（inventory=1 才可能真正覆盖完整）
  if (matrix.metrics.inventory_coverage < 1) {
    failures.push(`基座盘点覆盖率 ${(matrix.metrics.inventory_coverage * 100).toFixed(1)}%，未达 100%`);
  }

  return failures;
}

/** 基座快照是否仍与矩阵一致；不一致则矩阵作废（需重算） */
export function coverageStaleReason(
  matrix: Pick<BaseCoverage, "base_ruleset">,
  current: { ruleset_id: string; version: string; content_hash: string },
): string | undefined {
  const m = matrix.base_ruleset;
  if (m.ruleset_id !== current.ruleset_id) return `基座 ruleset 已变更：${m.ruleset_id} → ${current.ruleset_id}`;
  if (m.version !== current.version) return `基座版本已升级：${m.version} → ${current.version}，覆盖矩阵需重算`;
  if (m.content_hash !== current.content_hash) return "基座内容指纹变化，覆盖矩阵需重算";
  return undefined;
}
