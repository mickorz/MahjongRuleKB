// M3：覆盖矩阵 runtime 层测试（用真实杭州基座）
import { describe, it, expect } from "vitest";
import { join } from "node:path";

import { readBaseRuleSet } from "../../../packages/studio-runtime/src/pipeline/read-ruleset.ts";
import { devWorkspaceRoot } from "../../helpers/workspace.ts";

const wsRoot = devWorkspaceRoot();

import {
  assembleCoverage,
  buildBaseInventory,
  checkCoverageGate,
  checkCoverageStale,
  draftEntriesFromDecisions,
  undecidedBaseRefs,
} from "../../../packages/studio-runtime/src/pipeline/coverage.ts";
import type { CoverageEntry } from "../../../packages/kb-domain/src/contracts/coverage.ts";

const base = wsRoot ? readBaseRuleSet(join(wsRoot, "rulebook/specs/base/hangzhou")) : (undefined as never);
// 无工作区时描述块整体跳过，这里惰性计算避免模块加载即崩
const inventory = wsRoot ? buildBaseInventory(base) : ({ rule: [], config: [] } as never);

const entry = (baseRef: string, over: Partial<CoverageEntry> = {}): CoverageEntry =>
  ({ base_ref: baseRef, kind: inventory.config.includes(baseRef) ? "config" : "rule", status: "confirmed_inherited", evidence: [], ...over }) as CoverageEntry;

describe.skipIf(!wsRoot)("基座清单", () => {
  it("覆盖杭州全部规则卡与配置项", () => {
    expect(inventory.rule.length).toBeGreaterThan(0);
    expect(inventory.config.length).toBeGreaterThan(0);
    // 清单有序、无重复
    expect([...inventory.rule].sort()).toEqual(inventory.rule);
    expect(new Set(inventory.rule).size).toBe(inventory.rule.length);
  });

  it("全部填 confirmed_inherited → 两个指标都是 1、准入通过", () => {
    const entries = [...inventory.rule, ...inventory.config].map((r) => entry(r));
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    expect(matrix.metrics.inventory_coverage).toBe(1);
    expect(matrix.metrics.decision_closure).toBe(1);
    expect(checkCoverageGate(matrix, base)).toEqual([]);
  });

  it("漏一条 → inventory < 1，准入拦截并指出缺哪条", () => {
    const all = [...inventory.rule, ...inventory.config];
    const missing = all[0]!;
    const entries = all.slice(1).map((r) => entry(r));
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    expect(matrix.metrics.inventory_coverage).toBeLessThan(1);
    const failures = checkCoverageGate(matrix, base);
    expect(failures.join()).toContain(missing);
  });

  it("有未决项 → 准入拦截；显式允许非阻塞时放行该项", () => {
    const all = [...inventory.rule, ...inventory.config];
    const entries = all.map((r, i) =>
      i === 0
        ? entry(r, { status: "unresolved", evidence: ["TL-F-001"], unresolved_ref: "XS-U-001" })
        : entry(r),
    );
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    expect(matrix.metrics.decision_closure).toBeLessThan(1);
    expect(checkCoverageGate(matrix, base).join()).toContain("未决项");
    expect(checkCoverageGate(matrix, base, { allowUnresolvedNonBlocking: true }).some((f) => f.includes("未决项"))).toBe(false);
  });

  it("拼错的 base_ref 被识别为多余引用", () => {
    const all = [...inventory.rule, ...inventory.config];
    const entries = [...all.map((r) => entry(r)), entry("HJ-R-TYPO")];
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    expect(checkCoverageGate(matrix, base).join()).toContain("不在基座清单");
  });
});

describe.skipIf(!wsRoot)("基座快照失效", () => {
  it("同快照通过", () => {
    const entries = [...inventory.rule].map((r) => entry(r));
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    expect(checkCoverageStale(matrix, base)).toBeUndefined();
  });

  it("版本变化后矩阵需重算", () => {
    const entries: CoverageEntry[] = [];
    const matrix = assembleCoverage({ base, changeId: "CHG-001", targetVariant: "tonglu", entries });
    const bumped = { ...base, version: "99.0.0" } as typeof base;
    expect(checkCoverageStale(matrix, bumped)).toContain("需重算");
  });
});

describe.skipIf(!wsRoot)("由决策生成条目草稿", () => {
  it("只保留基座清单内的引用，并按规则/配置分类", () => {
    const ruleRef = inventory.rule[0]!;
    const configRef = inventory.config[0]!;
    const drafts = draftEntriesFromDecisions({
      inventory,
      decisions: [
        { base_ref: ruleRef, status: "modified", variant_ref: "XS-R-X", requirement_ids: ["TL-F-001"] },
        { base_ref: configRef, status: "confirmed_inherited", requirement_ids: [] },
        { base_ref: "HJ-R-NOT-EXIST", status: "modified", requirement_ids: ["TL-F-002"] },
      ],
    });
    expect(drafts).toHaveLength(2);
    expect(drafts[0]!.kind).toBe("rule");
    expect(drafts[1]!.kind).toBe("config");
  });

  it("未覆盖的基座项可被列出（应转成拷问问题）", () => {
    const all = [...inventory.rule, ...inventory.config];
    const entries = all.slice(3).map((r) => entry(r));
    const undecided = undecidedBaseRefs(inventory, entries);
    expect(undecided).toEqual(all.slice(0, 3));
  });
});
