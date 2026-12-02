// document-parser 验收：统一结构 / 分节 / 表格 / 错误显式
import { describe, expect, it } from "vitest";

import {
  DocumentParseError,
  findParser,
  parseDocument,
  supportedExtensions,
} from "../../packages/document-parser/src/index.ts";

describe("解析器注册表", () => {
  it("按扩展名选解析器，大小写不敏感", () => {
    expect(findParser("规则.MD")?.format).toBe("markdown");
    expect(findParser("a/b/c.yaml")?.format).toBe("yaml");
    expect(findParser("无扩展名")).toBeUndefined();
    expect(supportedExtensions()).toEqual(expect.arrayContaining([".md", ".json", ".yaml", ".csv", ".txt"]));
  });

  it("不支持的类型与超限内容显式报错", () => {
    // .doc 不在注册表里（老格式），.docx 走二进制通道另有测试
    expect(() => parseDocument({ fileName: "a.doc", text: "x" })).toThrowError(DocumentParseError);
    try {
      parseDocument({ fileName: "a.doc", text: "x" });
    } catch (error) {
      expect((error as DocumentParseError).code).toBe("unsupported");
    }
    try {
      parseDocument({ fileName: "a.md", text: "x".repeat(20) }, { maxChars: 10 });
    } catch (error) {
      expect((error as DocumentParseError).code).toBe("too_large");
    }
  });
});

describe("Markdown", () => {
  it("按标题分节，代码块内的 # 不算标题，表格被提取", () => {
    const text = [
      "# 总则",
      "第一条 内容。",
      "",
      "## 计分",
      "```",
      "# 这不是标题",
      "```",
      "| 番型 | 倍数 |",
      "| --- | --- |",
      "| 清一色 | 24 |",
      "",
      "### 小计",
      "说明",
    ].join("\n");
    const doc = parseDocument({ fileName: "rules.md", text });
    expect(doc.metadata.format).toBe("markdown");
    expect(doc.metadata.fidelity).toBe("structured");
    expect(doc.metadata.size).toBe(Buffer.byteLength(text, "utf8"));
    expect(doc.content.sections.map((s) => s.title)).toEqual(["总则", "计分", "小计"]);
    expect(doc.content.tables).toHaveLength(1);
    expect(doc.content.tables[0]!.headers).toEqual(["番型", "倍数"]);
    expect(doc.content.tables[0]!.rows).toEqual([["清一色", "24"]]);
    expect(doc.content.sections[1]!.text).toContain("# 这不是标题");
  });
});

describe("结构化格式", () => {
  it("JSON 对象数组转表格，坏 JSON 只告警不抛", () => {
    const ok = parseDocument({ fileName: "req.json", text: '[{"id":"R1","v":1},{"id":"R2","v":2}]' });
    expect(ok.content.tables[0]!.headers).toEqual(["id", "v"]);
    expect(ok.content.tables[0]!.rows).toEqual([["R1", "1"], ["R2", "2"]]);

    const bad = parseDocument({ fileName: "req.json", text: "{oops" });
    expect(bad.warnings[0]).toMatch(/JSON 不合法/);
  });

  it("YAML 校验与表格化", () => {
    const doc = parseDocument({ fileName: "config.yaml", text: "items:\n  - id: A\n    v: 1\n" });
    expect(doc.metadata.format).toBe("yaml");
    expect(doc.warnings).toEqual([]);
    const bad = parseDocument({ fileName: "config.yaml", text: "a: [1,2\n" });
    expect(bad.warnings[0]).toMatch(/YAML 不合法/);
  });

  it("CSV 支持引号内逗号与换行", () => {
    const doc = parseDocument({ fileName: "t.csv", text: 'name,note\n"a,b","第一行\n第二行"\n"引""号",x\n' });
    expect(doc.content.tables[0]!.headers).toEqual(["name", "note"]);
    expect(doc.content.tables[0]!.rows).toEqual([
      ["a,b", "第一行\n第二行"],
      ['引"号', "x"],
    ]);
  });

  it("TXT 原样返回", () => {
    const doc = parseDocument({ fileName: "a.txt", text: "纯文本" });
    expect(doc.content.text).toBe("纯文本");
    expect(doc.content.sections[0]!.text).toBe("纯文本");
  });
});
