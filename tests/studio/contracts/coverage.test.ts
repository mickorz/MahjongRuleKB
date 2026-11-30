// Batch 0-D：覆盖矩阵契约测试（正反向）
import { describe, it, expect } from "vitest";
import {
  baseCoverageSchema,
  buildCoverageSummary,
  coverageEntrySchema,
  coverageGateFailures,
  coverageStaleReason,
  missingBaseRefs,
  unknownBaseRefs,
  type CoverageEntry,
} from "../../../packages/kb-domain/src/contracts/coverage.ts";

const H = "d".repeat(64);
const inventory = { rule: ["HJ-R-A", "HJ-R-B", "HJ-R-C", "HJ-R-D"], config: ["HJ-C-X", "HJ-C-Y"] };

const ruleEntry = (over: Partial<CoverageEntry> = {}): CoverageEntry =>
  ({
    base_ref: "HJ-R-A",
    kind: "rule",
    status: "confirmed_inherited",
    evidence: [],
    ...over,
  }) as CoverageEntry;

describe("覆盖条目", () => {
  it("confirmed_inherited 合法（无需证据）", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry()).success).toBe(true);
  });

  it("base_ref 形状按 kind 校验", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry({ base_ref: "HJ-C-X" })).success).toBe(false);
    expect(coverageEntrySchema.safeParse(ruleEntry({ kind: "config", base_ref: "HJ-C-X" })).success).toBe(true);
    expect(coverageEntrySchema.safeParse(ruleEntry({ kind: "config", base_ref: "HJ-R-A" })).success).toBe(false);
  });

  it("modified 必须有 variant_ref 与证据", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry({ status: "modified" })).success).toBe(false);
    expect(
      coverageEntrySchema.safeParse(ruleEntry({ status: "modified", variant_ref: "XS-R-A", evidence: ["TL-F-001"] })).success,
    ).toBe(true);
  });

  it("not_applicable 必须有理由与证据", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry({ status: "not_applicable" })).success).toBe(false);
    expect(
      coverageEntrySchema.safeParse(ruleEntry({ status: "not_applicable", reason: "本玩法无暗杠", evidence: ["TL-F-002"] })).success,
    ).toBe(true);
  });

  it("unresolved 必须关联未决项 ID 与证据", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry({ status: "unresolved", evidence: ["TL-F-003"] })).success).toBe(false);
    expect(
      coverageEntrySchema.safeParse(ruleEntry({ status: "unresolved", evidence: ["TL-F-003"], unresolved_ref: "XS-U-001" })).success,
    ).toBe(true);
  });

  it("confirmed_inherited 不得携带 variant_ref", () => {
    expect(coverageEntrySchema.safeParse(ruleEntry({ variant_ref: "XS-R-A" })).success).toBe(false);
  });
});

describe("双指标计算", () => {
  it("全覆盖 + 全处置 → 两个指标都是 1", () => {
    const entries: CoverageEntry[] = [
      ruleEntry({ base_ref: "HJ-R-A" }),
      ruleEntry({ base_ref: "HJ-R-B", status: "modified", variant_ref: "XS-R-B", evidence: ["TL-F-001"] }),
      ruleEntry({ base_ref: "HJ-R-C", status: "not_applicable", reason: "无此玩法", evidence: ["TL-F-002"] }),
      ruleEntry({ base_ref: "HJ-R-D" }),
      ruleEntry({ base_ref: "HJ-C-X", kind: "config" }),
      ruleEntry({ base_ref: "HJ-C-Y", kind: "config" }),
    ];
    const { metrics } = buildCoverageSummary(entries, inventory);
    expect(metrics.inventory_coverage).toBe(1);
    expect(metrics.decision_closure).toBe(1);
    expect(metrics.unresolved_count).toBe(0);
  });

  it("有 5 条 unresolved（共 100 条）→ inventory 100% 但 decision 95%（评审举的例子）", () => {
    const bigInventory = {
      rule: Array.from({ length: 100 }, (_, i) => `HJ-R-R${i}`),
      config: [] as string[],
    };
    const entries: CoverageEntry[] = bigInventory.rule.map((ref, i) =>
      ruleEntry({ base_ref: ref, ...(i < 5 ? { status: "unresolved" as const, evidence: ["TL-F-001"], unresolved_ref: "XS-U-001" } : {}) }),
    );
    const { metrics } = buildCoverageSummary(entries, bigInventory);
    expect(metrics.inventory_coverage).toBe(1);
    expect(metrics.decision_closure).toBe(0.95);
    expect(metrics.unresolved_count).toBe(5);
  });

  it("记录少于基座 → inventory < 1", () => {
    const entries: CoverageEntry[] = [ruleEntry({ base_ref: "HJ-R-A" })];
    const { metrics } = buildCoverageSummary(entries, inventory);
    expect(metrics.inventory_coverage).toBeLessThan(1);
    expect(metrics.inventory_coverage).toBeCloseTo(1 / 6, 4);
  });

  it("分类计数按 kind 分开", () => {
    const entries: CoverageEntry[] = [ruleEntry({ base_ref: "HJ-R-A" }), ruleEntry({ base_ref: "HJ-C-X", kind: "config" })];
    const { coverage } = buildCoverageSummary(entries, inventory);
    expect(coverage.rule.total).toBe(1);
    expect(coverage.config.total).toBe(1);
  });
});

describe("缺失与多余项", () => {
  it("找出未盘点的基座项", () => {
    const entries: CoverageEntry[] = [ruleEntry({ base_ref: "HJ-R-A" })];
    expect(missingBaseRefs(entries, inventory)).toEqual(["HJ-R-B", "HJ-R-C", "HJ-R-D", "HJ-C-X", "HJ-C-Y"]);
  });

  it("找出不在基座清单中的引用（拼写错误）", () => {
    const entries: CoverageEntry[] = [ruleEntry({ base_ref: "HJ-R-A" }), ruleEntry({ base_ref: "HJ-R-TYPO" })];
    expect(unknownBaseRefs(entries, inventory)).toEqual(["HJ-R-TYPO"]);
  });
});

describe("FR-5 准入检查", () => {
  const completeEntries = (): CoverageEntry[] => [
    ruleEntry({ base_ref: "HJ-R-A" }),
    ruleEntry({ base_ref: "HJ-R-B" }),
    ruleEntry({ base_ref: "HJ-R-C" }),
    ruleEntry({ base_ref: "HJ-R-D" }),
    ruleEntry({ base_ref: "HJ-C-X", kind: "config" }),
    ruleEntry({ base_ref: "HJ-C-Y", kind: "config" }),
  ];

  it("全覆盖且无未决 → 通过", () => {
    const entries = completeEntries();
    const { metrics } = buildCoverageSummary(entries, inventory);
    expect(coverageGateFailures({ entries, metrics }, inventory)).toEqual([]);
  });

  it("缺项 → 拦截并指出缺哪些", () => {
    const entries = completeEntries().slice(1);
    const { metrics } = buildCoverageSummary(entries, inventory);
    const failures = coverageGateFailures({ entries, metrics }, inventory);
    expect(failures.join()).toContain("HJ-R-A");
  });

  it("存在 unresolved → 拦截（除非显式允许非阻塞）", () => {
    const entries = completeEntries();
    entries[0] = ruleEntry({ base_ref: "HJ-R-A", status: "unresolved", evidence: ["TL-F-001"], unresolved_ref: "XS-U-001" });
    const { metrics } = buildCoverageSummary(entries, inventory);
    expect(coverageGateFailures({ entries, metrics }, inventory).join()).toContain("未决项");
    expect(coverageGateFailures({ entries, metrics }, inventory, { allowUnresolvedNonBlocking: true }).some((f) => f.includes("未决项"))).toBe(false);
  });

  it("多余引用 → 拦截（防止拼错 base_ref 假装已覆盖）", () => {
    const entries = completeEntries();
    entries[0] = ruleEntry({ base_ref: "HJ-R-TYPO" });
    const { metrics } = buildCoverageSummary([...entries, ruleEntry({ base_ref: "HJ-R-A" })], inventory);
    expect(coverageGateFailures({ entries: [...entries, ruleEntry({ base_ref: "HJ-R-A" })], metrics }, inventory).join()).toContain("不在基座清单");
  });
});

describe("基座快照失效", () => {
  const matrix = { base_ruleset: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: H } };

  it("一致通过", () => {
    expect(coverageStaleReason(matrix, { ...matrix.base_ruleset })).toBeUndefined();
  });

  it("版本升级后矩阵作废", () => {
    expect(coverageStaleReason(matrix, { ...matrix.base_ruleset, version: "1.1.0" })).toContain("需重算");
  });

  it("指纹变化后矩阵作废", () => {
    expect(coverageStaleReason(matrix, { ...matrix.base_ruleset, content_hash: "f".repeat(64) })).toContain("需重算");
  });
});

describe("矩阵整体契约", () => {
  it("base_ref 不得重复", () => {
    const entries = [ruleEntry({ base_ref: "HJ-R-A" }), ruleEntry({ base_ref: "HJ-R-A" })];
    const { coverage, metrics } = buildCoverageSummary(entries, inventory);
    const bad = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      base_ruleset: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: H },
      entries,
      coverage,
      metrics,
      generated_at: "2026-11-30T10:00:00.000Z",
    };
    expect(baseCoverageSchema.safeParse(bad).success).toBe(false);
  });

  it("合法矩阵通过", () => {
    const entries = [ruleEntry({ base_ref: "HJ-R-A" })];
    const { coverage, metrics } = buildCoverageSummary(entries, inventory);
    const ok = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      base_ruleset: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: H },
      entries,
      coverage,
      metrics,
      generated_at: "2026-11-30T10:00:00.000Z",
    };
    const r = baseCoverageSchema.safeParse(ok);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });
});
