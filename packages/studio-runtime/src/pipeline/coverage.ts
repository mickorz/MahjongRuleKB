// 基座覆盖矩阵的 runtime 层：从基座规则集构建 inventory，算覆盖与准入。
//
// 边界：本文件是纯函数（不读盘）。基座规则集由调用方（apps/cli / apps/web）读好后传入。
// 契约在 packages/kb-domain/src/contracts/coverage.ts，这里只做业务组装。
import {
  buildCoverageSummary,
  coverageGateFailures,
  coverageStaleReason,
  type BaseCoverage,
  type CoverageEntry,
} from "../../../kb-domain/src/contracts/coverage.ts";
import type { RuleSetView } from "./read-ruleset.ts";

/** 基座清单：覆盖矩阵必须逐项回答的基座条目 */
export interface BaseInventory {
  rule: string[];
  config: string[];
}

/** 从已加载的基座规则集提取清单（规则的 depends_on 与正文引用不进清单，只看卡本身） */
export function buildBaseInventory(base: RuleSetView): BaseInventory {
  return {
    rule: base.rules.map((r) => r.id).sort(),
    config: base.configs.map((c) => c.id).sort(),
  };
}

/**
 * 组装完整的覆盖矩阵（coverage 与 metrics 一律由纯函数重算，不接受手填）。
 * 调用方只提供 entries 与基座快照。
 */
export function assembleCoverage(input: {
  base: RuleSetView;
  changeId: string;
  targetVariant: string;
  entries: CoverageEntry[];
  generatedAt?: string;
}): BaseCoverage {
  const inventory = buildBaseInventory(input.base);
  const { coverage, metrics } = buildCoverageSummary(input.entries, inventory);
  return {
    change_id: input.changeId,
    target_variant: input.targetVariant,
    base_ruleset: {
      ruleset_id: input.base.rulesetId,
      version: input.base.version,
      // RuleSetView 不含 content_hash：用全零占位，调用方若需严格校验应传完整 manifest
      content_hash: "0".repeat(64),
    },
    entries: input.entries,
    coverage,
    metrics,
    generated_at: input.generatedAt ?? new Date().toISOString(),
  };
}

/** 准入检查（FR-5 五条）：返回空数组表示可以进入规则提案阶段 */
export function checkCoverageGate(
  matrix: Pick<BaseCoverage, "entries" | "metrics">,
  base: RuleSetView,
  options: { allowUnresolvedNonBlocking?: boolean } = {},
): string[] {
  return coverageGateFailures(matrix, buildBaseInventory(base), options);
}

/** 矩阵是否因基座变更而失效 */
export function checkCoverageStale(matrix: Pick<BaseCoverage, "base_ruleset">, base: RuleSetView): string | undefined {
  return coverageStaleReason(matrix, {
    ruleset_id: base.rulesetId,
    version: base.version,
    content_hash: "0".repeat(64),
  });
}

/**
 * 由拷问结论生成覆盖条目草稿：
 * 把「已决 decision + 对应需求」映射成 modified / not_applicable / confirmed_inherited。
 *
 * 注意：本函数只产草稿，不写盘；写入必须走 Proposal → Approve → Transaction。
 */
export function draftEntriesFromDecisions(input: {
  inventory: BaseInventory;
  decisions: Array<{
    base_ref: string;
    status: CoverageEntry["status"];
    variant_ref?: string;
    requirement_ids: string[];
    reason?: string;
    unresolved_ref?: string;
  }>;
}): CoverageEntry[] {
  const known = new Set([...input.inventory.rule, ...input.inventory.config]);
  return input.decisions
    .filter((d) => known.has(d.base_ref))
    .map((d) => {
      const kind: CoverageEntry["kind"] = input.inventory.config.includes(d.base_ref) ? "config" : "rule";
      return {
        base_ref: d.base_ref,
        kind,
        status: d.status,
        variant_ref: d.variant_ref ?? null,
        evidence: d.requirement_ids,
        reason: d.reason ?? null,
        unresolved_ref: d.unresolved_ref ?? null,
      } as CoverageEntry;
    });
}

/** 尚未被任何决策覆盖的基座项（应转成拷问问题） */
export function undecidedBaseRefs(inventory: BaseInventory, entries: readonly CoverageEntry[]): string[] {
  const covered = new Set(entries.map((e) => e.base_ref));
  return [...inventory.rule, ...inventory.config].filter((ref) => !covered.has(ref));
}
