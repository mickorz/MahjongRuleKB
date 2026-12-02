// P2-15 验收：PDF / DOCX / XLSX / PPTX 解析（真实样本 + 损坏样本）
import { describe, expect, it } from "vitest";

import {
  DocumentParseError,
  binaryExtensions,
  isBinaryFile,
  parseDocument,
} from "../../packages/document-parser/src/index.ts";
import { listZipEntries } from "../../packages/document-parser/src/zip.ts";
import { makeDocx, makePdf, makePptx, makeXlsx, makeZip } from "../helpers/office-fixtures.ts";

const codeOf = (fn: () => unknown): string => {
  try {
    fn();
    return "ok";
  } catch (error) {
    return (error as DocumentParseError).code;
  }
};

describe("注册表与入参", () => {
  it("Office 扩展名登记为二进制格式", () => {
    expect(binaryExtensions()).toEqual(expect.arrayContaining([".pdf", ".docx", ".xlsx", ".pptx"]));
    expect(isBinaryFile("a.DOCX")).toBe(true);
    expect(isBinaryFile("a.md")).toBe(false);
  });

  it("二进制格式不给 bytes 或超限时明确报错", () => {
    expect(codeOf(() => parseDocument({ fileName: "a.docx", text: "x" }))).toBe("invalid");
    expect(codeOf(() => parseDocument({ fileName: "a.pdf", bytes: makePdf(["x"]) }, { maxBytes: 10 }))).toBe("too_large");
  });
});

describe("DOCX", () => {
  it("提取正文、标题分节与表格", () => {
    const bytes = makeDocx([
      { text: "杭州麻将规则", heading: 1 },
      { text: "第一条 定庄。" },
      { text: "计分", heading: 2 },
      { text: "底分 1 分。" },
    ]);
    const doc = parseDocument({ fileName: "rules.docx", bytes });
    expect(doc.metadata.format).toBe("docx");
    expect(doc.metadata.fidelity).toBe("text-only");
    expect(doc.content.text).toContain("第一条 定庄。");
    expect(doc.content.sections.map((s) => s.title)).toEqual(["杭州麻将规则", "计分"]);
    expect(doc.content.sections[1]!.text).toContain("底分 1 分。");
  });

  it("不是 ZIP / 缺 document.xml 明确失败", () => {
    expect(codeOf(() => parseDocument({ fileName: "bad.docx", bytes: new TextEncoder().encode("not a zip") }))).toBe("invalid");
    const empty = makeZip({ "[Content_Types].xml": "<Types/>" });
    expect(codeOf(() => parseDocument({ fileName: "empty.docx", bytes: empty }))).toBe("invalid");
  });
});

describe("XLSX", () => {
  it("解析共享字符串、表头与数据行（deflate 压缩也会解）", () => {
    const bytes = makeXlsx([
      ["番型", "倍数"],
      ["清一色", "24"],
      ["七对", "4"],
    ]);
    const doc = parseDocument({ fileName: "fan.xlsx", bytes });
    expect(listZipEntries(bytes)).toContain("xl/worksheets/sheet1.xml");
    expect(doc.metadata.fidelity).toBe("partial");
    expect(doc.content.tables[0]).toMatchObject({ title: "规则", headers: ["番型", "倍数"] });
    expect(doc.content.tables[0]!.rows).toEqual([
      ["清一色", "24"],
      ["七对", "4"],
    ]);
    expect(doc.warnings).toEqual([]);
  });

  it("缺 workbook.xml 明确失败", () => {
    const broken = makeZip({ "[Content_Types].xml": "<Types/>" });
    expect(codeOf(() => parseDocument({ fileName: "broken.xlsx", bytes: broken }))).toBe("invalid");
  });
});

describe("PPTX", () => {
  it("按幻灯片顺序提取标题与正文", () => {
    const bytes = makePptx([
      ["封面", "萧山麻将规则培训"],
      ["计分", "底分 1 分", "封顶 100 分"],
    ]);
    const doc = parseDocument({ fileName: "deck.pptx", bytes });
    expect(doc.metadata.fidelity).toBe("text-only");
    expect(doc.content.sections.map((s) => s.title)).toEqual(["封面", "计分"]);
    expect(doc.content.sections[1]!.text).toContain("封顶 100 分");
  });

  it("没有幻灯片明确失败", () => {
    const empty = makeZip({ "[Content_Types].xml": "<Types/>" });
    expect(codeOf(() => parseDocument({ fileName: "empty.pptx", bytes: empty }))).toBe("invalid");
  });
});

describe("PDF", () => {
  it("未压缩文本层可提取", () => {
    const doc = parseDocument({ fileName: "rules.pdf", bytes: makePdf(["萧山麻将规则", "拖底：-200"]) });
    expect(doc.metadata.format).toBe("pdf");
    expect(doc.metadata.fidelity).toBe("text-only");
    expect(doc.content.text).toContain("萧山麻将规则");
    expect(doc.content.text).toContain("拖底：-200");
    expect(doc.warnings).toEqual([]);
  });

  it("扫描版没有文本层：给出 OCR 提示而不是空成功", () => {
    const doc = parseDocument({ fileName: "scan.pdf", bytes: makePdf([], { scanned: true }) });
    expect(doc.content.text).toBe("");
    expect(doc.metadata.fidelity).toBe("partial");
    expect(doc.warnings.join()).toMatch(/OCR/);
  });

  it("加密 PDF 与非 PDF 明确失败", () => {
    expect(codeOf(() => parseDocument({ fileName: "enc.pdf", bytes: makePdf(["x"], { encrypted: true }) }))).toBe("invalid");
    expect(codeOf(() => parseDocument({ fileName: "not.pdf", bytes: new TextEncoder().encode("<html>") }))).toBe("invalid");
  });
});
