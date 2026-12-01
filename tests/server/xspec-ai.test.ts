// AI 拆解：分片、JSON 提取、输出规整、Markdown 渲染（全部纯函数，不发请求）
import { describe, it, expect } from "vitest";

import {
  chunkSource,
  collectStages,
  extractJson,
  normalizeModelOutput,
  renderAtomFiles,
} from "../../apps/web/src/xspec-intake/ai.ts";
import { parseAtoms, parseModule } from "../../apps/web/src/xspec-intake/atoms.ts";
import { parseQuestions } from "../../apps/web/src/xspec-intake/questions.ts";
import { XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

const STAGES = [
  { code: "ST-002", name: "开局前准备" },
  { code: "ST-007", name: "吃碰杠胡" },
];

describe("chunkSource", () => {
  it("按二级标题切片，不超上限", () => {
    const text = ["# 文档", "## 一", "aaa", "## 二", "bbb"].join("\n");
    const chunks = chunkSource(text, 40);
    expect(chunks.join("\n")).toContain("aaa");
    expect(chunks.join("\n")).toContain("bbb");
    expect(chunks.every((c) => c.length <= 40)).toBe(true);
  });

  it("超长段落按行硬切且不丢内容", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `第 ${i} 行内容`).join("\n");
    const chunks = chunkSource(`## 长段\n${lines}`, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (let i = 0; i < 40; i += 1) {
      expect(chunks.join("\n")).toContain(`第 ${i} 行内容`);
    }
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
  });

  it("空文本返回空数组", () => {
    expect(chunkSource("   \n\n")).toEqual([]);
  });
});

describe("extractJson", () => {
  it("纯 JSON", () => {
    expect(extractJson('{"atoms":[]}')).toEqual({ atoms: [] });
  });

  it("被 ```json 包裹也能抠出来", () => {
    expect(extractJson('好的，结果如下：\n```json\n{"atoms":[{"a":1}]}\n```\n希望有帮助')).toEqual({ atoms: [{ a: 1 }] });
  });

  it("没有 JSON 报错", () => {
    expect(() => extractJson("我无法完成")).toThrow(XspecPathError);
  });

  it("坏 JSON 报错并说明", () => {
    expect(() => extractJson('{"atoms":[,]}')).toThrow(/JSON 解析失败/);
  });
});

describe("normalizeModelOutput", () => {
  it("阶段不在基线清单里 → 归「超出范围」并告警", () => {
    const out = normalizeModelOutput(
      { atoms: [{ stage: "ST-099", sentence: "支持换座。" }] },
      { allowedStages: STAGES, sourceText: "支持换座。" },
    );
    expect(out.atoms[0]!.stage).toBe("超出范围");
    expect(out.warnings.join()).toContain("ST-099");
  });

  it("原句被改写时保留但告警", () => {
    const out = normalizeModelOutput(
      { atoms: [{ stage: "ST-002", sentence: "四人好友房固定开打。" }] },
      { allowedStages: STAGES, sourceText: "四人好友房。" },
    );
    expect(out.atoms).toHaveLength(1);
    expect(out.warnings.join()).toContain("未在原文中逐字出现");
  });

  it("空句被丢弃；全空报错", () => {
    expect(() =>
      normalizeModelOutput({ atoms: [{ stage: "ST-002", sentence: "  " }] }, { allowedStages: STAGES, sourceText: "x" }),
    ).toThrow(/没有拆出任何原子点/);
  });

  it("缺 atoms 数组报错", () => {
    expect(() => normalizeModelOutput({}, { allowedStages: STAGES, sourceText: "x" })).toThrow(/缺少 atoms/);
  });

  it("问题类别不在四类里 → 改「待澄清」并告警", () => {
    const out = normalizeModelOutput(
      { atoms: [{ stage: "ST-002", sentence: "a" }], questions: [{ category: "随便", ask: "要不要?", options: ["是", "否"] }] },
      { allowedStages: STAGES, sourceText: "a" },
    );
    expect(out.questions[0]!.category).toBe("待澄清");
    expect(out.warnings.join()).toContain("不在规定四类");
  });

  it("选项只保留 xspec 选项池，不足 2 个按类别补默认", () => {
    const out = normalizeModelOutput(
      {
        atoms: [{ stage: "ST-002", sentence: "a" }],
        questions: [
          { category: "范围确认", ask: "本期做吗?", options: ["做", "不做"] },
          { category: "待澄清", ask: "怎么算?", options: ["沿用基线"] },
          { category: "逻辑问题", ask: "矛盾吗?" },
        ],
      },
      { allowedStages: STAGES, sourceText: "a" },
    );
    expect(out.questions[0]!.options).toEqual(["本期不做", "本期要做"]);
    expect(out.questions[1]!.options).toEqual(["沿用基线", "修改基线"]);
    expect(out.questions[2]!.options).toBeUndefined();
  });
});

describe("renderAtomFiles", () => {
  const atoms = [
    { stage: "ST-002", sentence: "四人好友房。" },
    { stage: "ST-007", sentence: "第 3 次吃牌起禁手。", lowConfidence: true },
    { stage: "超出范围", sentence: "支持换座。" },
  ];

  it("渲染出的 atoms.md 能被 parseAtoms 读回，编号连续", () => {
    const rendered = renderAtomFiles(atoms, [], { sourcePath: "xtemp/x/source/a.md", stages: STAGES });
    const parsed = parseAtoms(rendered.atomsMd);
    expect(parsed.atoms.map((a) => a.id)).toEqual(["A001", "A002", "A003"]);
    expect(parsed.atoms[0]!.module).toBe("ST-002 开局前准备");
    expect(parsed.atoms[2]!.module).toBe("超出范围");
    expect(parsed.source).toBe("xtemp/x/source/a.md");
    expect(parsed.declaredTotal).toBe(3);
  });

  it("模块稿文件名是 ST-xxx-名字.md，内容能被 parseModule 读回", () => {
    const rendered = renderAtomFiles(atoms, [], { sourcePath: "s.md", stages: STAGES });
    const stageFile = rendered.modules.find((m) => m.fileName.startsWith("ST-002"))!;
    expect(stageFile.fileName).toBe("ST-002-开局前准备.md");
    expect(parseModule(stageFile.text, stageFile.fileName).atoms.map((a) => a.id)).toEqual(["A001"]);
    expect(rendered.modules.some((m) => m.fileName.startsWith("超出范围"))).toBe(true);
  });

  it("有问题时渲染 questions.md 且能被 parseQuestions 读回", () => {
    const rendered = renderAtomFiles(
      atoms,
      [
        { category: "范围确认", location: "超出范围", ask: "本期是否做换座?", options: ["本期不做", "本期要做"], suggestion: "本期不做" },
        { category: "逻辑问题", location: "A002", ask: "禁手与财神冲突时按哪个?" },
      ],
      { sourcePath: "s.md", stages: STAGES },
    );
    expect(rendered.questionsMd).toBeTruthy();
    const parsed = parseQuestions(rendered.questionsMd!);
    expect(parsed.questions).toHaveLength(2);
    expect(parsed.questions[0]!.status).toBe("待确认");
    expect(parsed.questions[0]!.options).toEqual(["本期不做", "本期要做"]);
  });

  it("没有问题就不生成 questionsMd", () => {
    expect(renderAtomFiles(atoms, [], { sourcePath: "s.md", stages: STAGES }).questionsMd).toBeUndefined();
  });
});
