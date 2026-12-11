// 证据校准与行级覆盖（对齐 xc-spec-clarify/tool-web 的 atoms.mjs 口径）
//
// 背景：曲靖工作区实测 917 条需求里 statement 逐字命中只有 37%、145 条行号是 [1,1]、
// heading_path 全是单层 —— 模型给的证据不可信，服务端必须校准。
import { describe, expect, it } from "vitest";

import { assembleBatch } from "../../packages/studio-runtime/src/pipeline/extraction.ts";
import { analyzeCoverage, sourceLines } from "../../apps/web/src/intake/step-2-analyze/coverage.ts";
import { normalizeText } from "../../apps/web/src/intake/shared/normalize.ts";

const SOURCE = [
  "# 曲靖麻将",
  "",
  "|项目|说明|",
  "|---|---|",
  "|行牌|允许碰、杠、自摸、点炮。|",
  "|杠|杠成后需要补牌。|",
  "",
  "## 一、玩法范围",
  "",
  "断线回来可以查看战绩。",
  "开局翻杠牌定财神。",
  "",
].join("\n");

/** 行号 → 标题路径（模拟 1-chunk-source 的映射） */
const headingOf = (lineNo: number): string => (lineNo >= 8 ? "一、玩法范围" : "曲靖麻将");

const raw = (statement: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  requirement_id: "R1",
  statement,
  category: "rule",
  change_intent: "inherit",
  confidence: 0.9,
  evidence: { heading_path: ["一、玩法范围"], line_range: [1, 1], excerpt: "x" },
  ...over,
});

describe("证据校准（assembleBatch + sourceText）", () => {
  it("statement 在原文里 → 行号定位为真实行，标题栈按行重建", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: "0".repeat(64),
      items: [raw("杠成后需要补牌。") as never],
      idPrefix: "TL",
      sourceText: SOURCE,
    });
    const req = batch.requirements[0]!;
    expect(req.evidence_anchor.line_range).toEqual([6, 6]); // 原文第 6 行
    // 栈只有 H1；模型给的叶子「一、玩法范围」不在栈里 → 保留在栈尾（块内小节由模型标注）
    expect(req.evidence_anchor.heading_path).toEqual(["曲靖麻将", "一、玩法范围"]);
  });

  it("quote_line 指错行 → 归一化全文定位到真实行", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: "0".repeat(64),
      // 模型把行号错标成 [1,1]，quote_line=10 指错了行（真实在第 11 行）→ 归一化复核后用 11
      items: [raw("开局翻杠牌定财神。", { quote_line: 10 }) as never],
      idPrefix: "TL",
      sourceText: SOURCE,
    });
    expect(batch.requirements[0]!.evidence_anchor.line_range).toEqual([11, 11]);
    expect(batch.requirements[0]!.evidence_anchor.heading_path).toContain("一、玩法范围");
  });

  it("statement 不在原文（模型改写）→ 保留模型值，交给覆盖检查标改写嫌疑", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: "0".repeat(64),
      items: [raw("允碰杠自摸点炮一炮多响。") as never], // 原文是「允许碰、杠、自摸、点炮。」被改写
      idPrefix: "TL",
      sourceText: SOURCE,
    });
    expect(batch.requirements[0]!.evidence_anchor.line_range).toEqual([1, 1]);
  });

  it("不给 sourceText → 行为与旧版一致（不做校准）", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: "0".repeat(64),
      items: [raw("杠成后需要补牌。") as never],
      idPrefix: "TL",
    });
    expect(batch.requirements[0]!.evidence_anchor.line_range).toEqual([1, 1]);
  });
});

describe("normalizeText", () => {
  it("剥 markdown 转义与全部非中文/字母数字", () => {
    expect(normalizeText("|V1\\.0|2026\\-12\\-3|C\\-创建|")).toBe("v102026123c创建");
    expect(normalizeText("杠成后需要补牌。")).toBe("杠成后需要补牌");
    expect(normalizeText("杠成后需要补牌。")).toBe(normalizeText("杠成后需要补牌")); // 句号差异不影响
  });
});

describe("行级覆盖分析", () => {
  const atoms = [
    { id: "A001", quote: "允许碰、杠、自摸、点炮。", statement: "允许碰、杠、自摸、点炮。", heading: "曲靖麻将", baseRefs: [] },
    { id: "A002", quote: "杠成后需要补牌。", statement: "杠成后需要补牌。", heading: "曲靖麻将", baseRefs: [] },
    { id: "A003", quote: "断线回来可以查看战绩。", statement: "断线回来可以查看战绩。", heading: "一、玩法范围", baseRefs: [] },
    { id: "A004", quote: "开局翻杠牌定财神。", statement: "开局翻杠牌定财神。", heading: "一、玩法范围", baseRefs: [] },
  ];

  it("逐字原句 → 全部内容行覆盖", () => {
    const report = analyzeCoverage(SOURCE, headingOf, atoms);
    expect(report.profile.totalLines).toBe(4); // 两个表格行 + 两句正文（表头/分隔行/标题/空行跳过）
    expect(report.profile.coveredLines).toBe(4);
    expect(report.profile.verbatim).toBe(4);
    expect(report.rewriteSuspects).toEqual([]);
    // 第 5 行被 A001 触及
    const line5 = report.lines.find((l) => l.n === 5)!;
    expect(line5.covered).toBe(true);
    expect(line5.atoms).toContain("A001");
  });

  it("模型改写的原句 → 标改写嫌疑，覆盖下降", () => {
    const rewritten = [{ ...atoms[0]!, quote: "允碰杠自摸点炮。", statement: "允碰杠自摸点炮。" }];
    const report = analyzeCoverage(SOURCE, headingOf, rewritten);
    // 改写句归一化后不是原文子串 → 嫌疑
    expect(report.rewriteSuspects).toHaveLength(1);
    expect(report.profile.verbatim).toBe(0);
    // 第 5 行仍被部分覆盖（3 字滑窗命中），但第 6 行（A002 范围）漏了
    expect(report.profile.coveredLines).toBeLessThan(report.profile.totalLines);
  });

  it("纯指引行（见 2.3.2）不算内容行", () => {
    const src = "# T\n\n牌例见 2.3.2。\n\n## A\n\n杠成后需要补牌。\n";
    const lines = sourceLines(src, () => "T");
    expect(lines.map((l) => l.text)).toEqual(["杠成后需要补牌。"]);
  });
});
