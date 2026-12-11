// FR-3.2 提取骨架测试（确定性部分）
import { describe, it, expect } from "vitest";

import {
  applyMergeDecisions,
  assembleBatch,
  buildExtractionPrompt,
  buildInterviewQuestions,
  parseModelJson,
  splitSourceIntoChunks,
  toAskUserQuestionArgs,
} from "../../../packages/studio-runtime/src/pipeline/extraction.ts";

const H = "a".repeat(64);

const DOC = [
  "# 桐庐麻将",
  "",
  "## 财神",
  "",
  "本局财神由翻牌确定。",
  "",
  "## 杠",
  "",
  "杠后从牌墙尾部补牌。",
  "杠上花可胡。",
].join("\n");

describe("分块", () => {
  it("按标题切块并带行号", () => {
    const chunks = splitSourceIntoChunks(DOC);
    // 第一块（顶级标题后无正文）内容为空，被跳过
    expect(chunks.length).toBe(2);
    expect(chunks[0]!.headingPath).toEqual(["桐庐麻将", "财神"]);
    expect(chunks[0]!.content).toContain("翻牌确定");
    expect(chunks[0]!.lineRange[0]).toBeLessThan(chunks[0]!.lineRange[1]);
  });

  it("超长块按行再切且保持标题路径", () => {
    const long = "# 大节\n\n" + Array.from({ length: 200 }, (_, i) => `第 ${i} 行内容内容内容内容内容内容内容内容`).join("\n");
    const chunks = splitSourceIntoChunks(long, 500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.headingPath).toEqual(["大节"]);
  });

  it("无标题文档整体成块", () => {
    const chunks = splitSourceIntoChunks("就是一段话\n没有标题");
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.headingPath).toEqual([]);
  });
});

describe("提取 prompt", () => {
  const chunk = { headingPath: ["桐庐麻将", "财神"], lineRange: [3, 5] as [number, number], content: "本局财神由翻牌确定。" };

  it("包含变体、Change、源文件与行号", () => {
    const { user } = buildExtractionPrompt({
      variant: "tonglu",
      changeId: "CHG-001",
      sourceRecordId: "SRC-000001",
      chunk,
    });
    expect(user).toContain("tonglu");
    expect(user).toContain("CHG-001");
    expect(user).toContain("SRC-000001");
    expect(user).toContain("3-5");
  });

  it("有候选时给出清单并限制只能从中选", () => {
    const { user } = buildExtractionPrompt({
      variant: "tonglu",
      changeId: "CHG-001",
      sourceRecordId: "SRC-000001",
      chunk,
      candidateBaseRules: [{ id: "HJ-R-CAISHEN", name: "财神" }],
    });
    expect(user).toContain("HJ-R-CAISHEN");
    expect(user).toContain("只能从这里选");
  });

  it("无候选时明确禁止编造", () => {
    const { user } = buildExtractionPrompt({ variant: "tonglu", changeId: "CHG-001", sourceRecordId: "SRC-000001", chunk });
    expect(user).toContain("必须为空数组");
  });

  it("system 要求只输出 JSON 且 statement 必须逐字原句", () => {
    const { system } = buildExtractionPrompt({ variant: "x", changeId: "CHG-001", sourceRecordId: "SRC-000001", chunk });
    expect(system).toContain("只输出 JSON");
    expect(system).toContain("不得改写");
    expect(system).toContain("quote_line");
  });
});

describe("解析模型输出", () => {
  it("容忍代码块包裹", () => {
    const r = parseModelJson('```json\n[{"statement":"x"}]\n```');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.items).toHaveLength(1);
  });

  it("容忍前后废话", () => {
    const r = parseModelJson('好的，结果如下：[{"statement":"x"}] 以上。');
    expect(r.ok).toBe(true);
  });

  it("单个对象也接受", () => {
    const r = parseModelJson('{"statement":"x"}');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.items).toHaveLength(1);
  });

  it("非法 JSON 返回错误不抛", () => {
    const r = parseModelJson("完全不是 JSON");
    expect(r.ok).toBe(false);
  });
});

describe("装配批次", () => {
  const base = {
    changeId: "CHG-001",
    variant: "tonglu",
    sourceRecordId: "SRC-000001",
    fileSha256: H,
    idPrefix: "TL",
  };

  it("生成合法 ID、补齐上下文、通过 Schema", () => {
    const { batch, rejected } = assembleBatch({
      ...base,
      items: [
        {
          statement: "本局财神由翻牌确定",
          category: "rule",
          change_intent: "modify",
          base_rule_refs: ["HJ-R-CAISHEN"],
          slots_hint: ["触发"],
          confidence: 0.9,
          evidence: { heading_path: ["财神"], line_range: [3, 5], excerpt: "本局财神由翻牌确定。" },
        },
      ],
    });
    expect(rejected).toEqual([]);
    expect(batch.requirements).toHaveLength(1);
    expect(batch.requirements[0]!.requirement_id).toBe("TL-F-001");
    expect(batch.requirements[0]!.source_record_id).toBe("SRC-000001");
    expect(batch.requirements[0]!.evidence_anchor.file_sha256).toBe(H);
  });

  it("置信度 <0.5 强制 change_intent=unknown（必须进拷问）", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [{ statement: "某条不确定的规则", category: "rule", change_intent: "modify", confidence: 0.3, evidence: { line_range: [1, 2] } }],
    });
    expect(batch.requirements[0]!.change_intent).toBe("unknown");
  });

  it("非法基座 ID 被过滤掉（防编造）", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [
        {
          statement: "测试需求的内容",
          category: "rule",
          base_rule_refs: ["编造-ID", "HJ-R-CAISHEN", "REQ-001"],
          change_intent: "modify",
          confidence: 0.9,
          evidence: { line_range: [1, 2] },
        },
      ],
    });
    expect(batch.requirements[0]!.base_rule_refs).toEqual(["HJ-R-CAISHEN"]);
  });

  it("非法 category 回退为 rule，非法 intent 回退为 unknown", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [{ statement: "测试需求的内容", category: "乱写", change_intent: "胡写", confidence: 0.9, evidence: { line_range: [1, 2] } }],
    });
    expect(batch.requirements[0]!.category).toBe("rule");
    expect(batch.requirements[0]!.change_intent).toBe("unknown");
  });

  it("Schema 校验失败的条目记入 rejected 而不是静默丢弃", () => {
    const { batch, rejected } = assembleBatch({
      ...base,
      items: [
        { statement: "短", category: "rule", change_intent: "add", confidence: 0.9, evidence: { line_range: [1, 2] } }, // statement <4 字
        { statement: "合法的一条需求", category: "rule", change_intent: "add", confidence: 0.9, evidence: { line_range: [1, 2] } },
      ],
    });
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toContain("statement");
    expect(batch.requirements).toHaveLength(1);
  });

  it("疑似重复被报出但不自动合并", () => {
    const { batch, suspectedDuplicates } = assembleBatch({
      ...base,
      items: [
        { statement: "财神按翻牌确定本局财神", category: "rule", change_intent: "modify", base_rule_refs: ["HJ-R-CAISHEN"], confidence: 0.9, evidence: { line_range: [1, 2] } },
        { statement: "财神按翻牌确定本局财神牌", category: "rule", change_intent: "modify", base_rule_refs: ["HJ-R-CAISHEN"], confidence: 0.9, evidence: { line_range: [3, 4] } },
      ],
    });
    expect(batch.requirements).toHaveLength(2); // 未自动合并
    expect(suspectedDuplicates).toHaveLength(1);
  });
});

describe("合并裁决", () => {
  it("按分组合并并保留来源", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: H,
      idPrefix: "TL",
      items: [
        { statement: "财神按翻牌确定本局财神", category: "rule", change_intent: "modify", base_rule_refs: ["HJ-R-CAISHEN"], confidence: 0.9, evidence: { line_range: [1, 2] } },
        { statement: "财神按翻牌确定本局财神牌", category: "rule", change_intent: "modify", base_rule_refs: ["HJ-R-CAISHEN"], confidence: 0.9, evidence: { line_range: [3, 4] } },
      ],
    });
    const merged = applyMergeDecisions(batch, [[batch.requirements[0]!.requirement_id, batch.requirements[1]!.requirement_id]]);
    expect(merged.requirements).toHaveLength(1);
    expect(merged.requirements[0]!.extraction_status).toBe("merged");
    expect(merged.requirements[0]!.merged_from).toHaveLength(1);
  });

  it("少于两条的分组被忽略", () => {
    const { batch } = assembleBatch({
      changeId: "CHG-001",
      variant: "tonglu",
      sourceRecordId: "SRC-000001",
      fileSha256: H,
      idPrefix: "TL",
      items: [{ statement: "单独一条需求", category: "rule", change_intent: "add", confidence: 0.9, evidence: { line_range: [1, 2] } }],
    });
    const merged = applyMergeDecisions(batch, [[batch.requirements[0]!.requirement_id]]);
    expect(merged.requirements).toHaveLength(1);
    expect(merged.requirements[0]!.extraction_status).toBe("extracted");
  });
});

describe("M4：提取 → 拷问串联", () => {
  const base = {
    changeId: "CHG-001",
    variant: "tonglu",
    sourceRecordId: "SRC-000001",
    fileSha256: H,
    idPrefix: "TL",
  };

  it("低置信需求生成「待澄清」问题", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [
        {
          statement: "某条不确定的规则表述",
          category: "rule",
          change_intent: "modify",
          confidence: 0.3,
          evidence: { heading_path: ["财神"], line_range: [3, 5], excerpt: "本局财神由翻牌确定。" },
        },
      ],
    });
    const drafts = buildInterviewQuestions(batch);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.header).toBe("规则差异确认");
    expect(drafts[0]!.kind).toBe("clarify");
    expect(drafts[0]!.requirement_ids).toEqual(["TL-F-001"]);
    expect(drafts[0]!.options.length).toBeGreaterThanOrEqual(2);
    // 问题就是需求陈述本身，不再拼整段原文
    expect(drafts[0]!.question).toContain("不确定的规则表述");
  });

  it("未映射需求生成「基座映射」问题", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [
        {
          statement: "本玩法新增一种结算方式",
          category: "settlement",
          change_intent: "modify",
          base_rule_refs: [],
          confidence: 0.9,
          evidence: { line_range: [1, 2] },
        },
      ],
    });
    const drafts = buildInterviewQuestions(batch);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.header).toBe("找不到杭州对应规则");
    expect(drafts[0]!.kind).toBe("unmapped");
  });

  it("未处理段落生成「范围确认」问题", () => {
    const { batch } = assembleBatch({ ...base, items: [] });
    const withUnhandled = {
      ...batch,
      unhandled_sections: [{ heading_path: ["附录 A"], reason: "属后续版本范围" }],
    };
    const drafts = buildInterviewQuestions(withUnhandled);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.header).toBe("是否纳入本次玩法");
    expect(drafts[0]!.kind).toBe("scope");
    expect(drafts[0]!.group?.heading_path).toEqual(["附录 A"]);
  });

  it("已有明确映射且高置信的需求不生成问题", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [
        {
          statement: "财神按翻牌确定",
          category: "rule",
          change_intent: "modify",
          base_rule_refs: ["HJ-R-CAISHEN"],
          confidence: 0.95,
          evidence: { line_range: [1, 2] },
        },
      ],
    });
    expect(buildInterviewQuestions(batch)).toEqual([]);
  });

  it("同一段落的多条需求：每条独立出题，但共用同一个分组", () => {
    const items = Array.from({ length: 4 }, (_, i) => ({
      statement: `同一表格行的第 ${i} 个取值`,
      category: "config" as const,
      change_intent: "unknown" as const,
      confidence: 0.3,
      evidence: { line_range: [5, 5] as [number, number], heading_path: ["配置表"] },
    }));
    const { batch } = assembleBatch({ ...base, items });
    const qs = buildInterviewQuestions(batch);
    // 一条需求一道题：否则「底分沿用、拖底新增」会被强行统一成一个答案
    expect(qs).toHaveLength(4);
    qs.forEach((q) => {
      expect(q.requirement_ids).toHaveLength(1);
      expect(q.group?.title).toBe("配置差异确认");
      expect(q.group?.size).toBe(4);
    });
    // 同组：分组 key 一致，界面据此合成一张卡片
    expect(new Set(qs.map((q) => q.group?.key)).size).toBe(1);
  });

  it("不同段落分到不同分组", () => {
    const items = [5, 9].flatMap((line) =>
      Array.from({ length: 2 }, (_, i) => ({
        statement: `第 ${line} 行的第 ${i} 个取值`,
        category: "config" as const,
        change_intent: "unknown" as const,
        confidence: 0.3,
        evidence: { line_range: [line, line] as [number, number], heading_path: ["表"] },
      })),
    );
    const { batch } = assembleBatch({ ...base, items });
    const qs = buildInterviewQuestions(batch);
    expect(qs).toHaveLength(4);
    expect(new Set(qs.map((q) => q.group?.key)).size).toBe(2);
  });

  it("主选项是评审定稿的四个动作，原文有误不在主选项里", () => {
    const { batch } = assembleBatch({
      ...base,
      items: [{ statement: "某条要确认的规则", category: "rule", change_intent: "unknown", confidence: 0.3, evidence: { line_range: [1, 2] } }],
    });
    const labels = buildInterviewQuestions(batch)[0]!.options.map((o) => o.label);
    expect(labels).toEqual(["沿用杭州现有规则", "修改杭州现有规则", "新增本玩法规则", "本玩法不采用这项规则"]);
    expect(labels.some((l) => l.includes("有误"))).toBe(false);
  });

  it("maxQuestions 限制数量", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      statement: `不确定的需求内容第 ${i} 条`,
      category: "rule" as const,
      change_intent: "modify" as const,
      confidence: 0.2,
      evidence: { line_range: [i, i + 1] as [number, number] },
    }));
    const { batch } = assembleBatch({ ...base, items });
    expect(buildInterviewQuestions(batch, { maxQuestions: 3 })).toHaveLength(3);
  });

  it("转成 ask_user_question 参数时最多 4 题、header 截断到 16 字", () => {
    const drafts = [
      {
        requirement_ids: [],
        question: "q1",
        header: "这是一个超级长的标题超过十六个字符限制了吧",
        options: [
          { label: "A", description: "a" },
          { label: "B", description: "b" },
        ],
      },
      ...Array.from({ length: 5 }, (_, i) => ({
        requirement_ids: [],
        question: `q${i + 2}`,
        header: "短",
        options: [
          { label: "A", description: "a" },
          { label: "B", description: "b" },
        ],
      })),
    ];
    const args = toAskUserQuestionArgs(drafts);
    expect(args.questions).toHaveLength(4);
    expect(args.questions[0]!.header.length).toBeLessThanOrEqual(16);
  });
});

describe("Batch 3：建议动作与理由", () => {
  const cv = new Map([
    ["HJ-C-JUSHU", { name: "局数", value: 8 }],
    ["HJ-C-FENGDING", { name: "封顶", value: "none" }],
  ]);
  const base = { baseRuleRefs: [] as string[], changeIntent: "unknown" as string };

  it("配置取值与杭州一致 → 建议沿用", async () => {
    const { recommendAction } = await import("../../../packages/studio-runtime/src/pipeline/extraction.ts");
    const rec = recommendAction({
      statement: "配置项包括 8 局。",
      category: "config",
      ...base,
      baseConfigRefs: ["HJ-C-JUSHU"],
      configValues: cv,
    });
    expect(rec?.action).toBe("inherit");
    expect(rec?.reason).toContain("局数");
    expect(rec?.confidence).toBeGreaterThan(0.8);
  });

  it("配置取值与杭州不同 → 建议修改，理由写出两边取值", async () => {
    const { recommendAction } = await import("../../../packages/studio-runtime/src/pipeline/extraction.ts");
    const rec = recommendAction({
      statement: "配置项包括 8 局。",
      category: "config",
      ...base,
      baseConfigRefs: ["HJ-C-FENGDING"],
      configValues: cv,
    });
    expect(rec?.action).toBe("modify");
    expect(rec?.reason).toContain("none");
    expect(rec?.reason).toContain("8");
  });

  it("杭州没有该配置 → 建议新增", async () => {
    const { recommendAction } = await import("../../../packages/studio-runtime/src/pipeline/extraction.ts");
    const rec = recommendAction({
      statement: "配置项包括拖底 200。",
      category: "config",
      ...base,
      baseConfigRefs: [],
      configValues: cv,
    });
    expect(rec?.action).toBe("add");
  });

  it("规则类 intent=unknown → 不给建议（不瞎猜）", async () => {
    const { recommendAction } = await import("../../../packages/studio-runtime/src/pipeline/extraction.ts");
    expect(
      recommendAction({
        statement: "需纳入「掷骰加庄」判定。",
        category: "rule",
        ...base,
        baseConfigRefs: [],
        configValues: cv,
      }),
    ).toBeUndefined();
  });

  it("原文没写清取值 → 建议沿用但把握不大（confidence < 0.5）", async () => {
    const { recommendAction } = await import("../../../packages/studio-runtime/src/pipeline/extraction.ts");
    const rec = recommendAction({
      statement: "配置项包括局数，具体数值原文未给出。",
      category: "config",
      ...base,
      baseConfigRefs: ["HJ-C-JUSHU"],
      configValues: cv,
    });
    expect(rec?.action).toBe("inherit");
    expect(rec!.confidence).toBeLessThan(0.5);
  });
});
