// Office 容器解析：DOCX / XLSX / PPTX（OPC zip + XML 文本）
//
// 只提取「人能读的文本与表格」，不还原样式、批注、修订历史。
// 解析失败（损坏、加密、结构不认识）一律抛 DocumentParseError('invalid')，不返回半截内容。
import { DocumentParseError, type DocumentSection, type DocumentTable, type ParsedDocument, type Parser } from "../index.ts";
import { listZipEntries, readZipText, ZipError } from "../zip.ts";

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

/** 取某个标签里的文字（不处理嵌套同名标签，Office 文档里够用） */
function textsOf(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => decodeXmlEntities(m[1]!.replace(/<[^>]+>/g, "")));
}

function fail(fileName: string, message: string): never {
  throw new DocumentParseError("invalid", `${fileName}：${message}`);
}

/* ---------------- DOCX ---------------- */

function parseDocx(fileName: string, bytes: Uint8Array): ParsedDocument {
  let xml: string;
  try {
    xml = readZipText(bytes, "word/document.xml");
  } catch (error) {
    if (error instanceof ZipError) {
      fail(fileName, error.code === "missing_entry" ? "不是有效的 DOCX（缺 word/document.xml）" : error.message);
    }
    throw error;
  }

  const warnings: string[] = [];
  // 段落文本：<w:p>…</w:p> 里所有 <w:t>
  const paragraphs = [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)]
    .map((m) => textsOf(m[1]!, "w:t").join(""))
    .filter((text) => text.trim() !== "");
  // 表格：<w:tbl>…</w:tbl> 里的行/单元格
  const tables: DocumentTable[] = [];
  for (const tableMatch of xml.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>/g)) {
    const rows: string[][] = [];
    for (const rowMatch of tableMatch[1]!.matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)) {
      const cells: string[] = [];
      for (const cellMatch of rowMatch[1]!.matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g)) {
        cells.push(textsOf(cellMatch[1]!, "w:t").join(""));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push({ headers: rows[0]!, rows: rows.slice(1) });
  }

  // 章节：按 Heading 样式切（w:pStyle w:val="Heading1" 等）
  const sections: DocumentSection[] = [];
  let current: DocumentSection = { level: 0, title: "", text: "" };
  for (const para of [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)]) {
    const inner = para[1]!;
    const text = textsOf(inner, "w:t").join("").trim();
    if (!text) continue;
    const style = /<w:pStyle\s+w:val="(?:Heading|heading)(\d)"/.exec(inner);
    if (style) {
      if (current.title || current.text) sections.push(current);
      current = { level: Number(style[1]), title: text, text: "" };
    } else {
      current.text += `${text}\n`;
    }
  }
  if (current.title || current.text) sections.push(current);

  const body = paragraphs.join("\n");
  if (body.trim() === "") warnings.push("DOCX 里没有可提取的正文文本（可能只有图片或图表）");
  return {
    metadata: { fileName, format: "docx", size: bytes.length, encoding: "utf8", fidelity: "text-only" },
    content: { text: body, sections, tables },
    warnings,
  };
}

/* ---------------- XLSX ---------------- */

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index - 1;
}

function parseXlsx(fileName: string, bytes: Uint8Array): ParsedDocument {
  const warnings: string[] = [];
  let shared: string[] = [];
  try {
    const sharedXml = readZipText(bytes, "xl/sharedStrings.xml");
    shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textsOf(m[1]!, "t").join(""));
  } catch (error) {
    if (error instanceof ZipError && error.code !== "missing_entry") fail(fileName, error.message);
    // 没有 sharedStrings 是合法的（全内联字符串）
  }

  let workbook = "";
  try {
    workbook = readZipText(bytes, "xl/workbook.xml");
  } catch (error) {
    if (error instanceof ZipError) fail(fileName, error.code === "missing_entry" ? "不是有效的 XLSX（缺 xl/workbook.xml）" : error.message);
    throw error;
  }
  const sheetNames = [...workbook.matchAll(/<sheet\s[^>]*name="([^"]+)"/g)].map((m) => decodeXmlEntities(m[1]!));

  const tables: DocumentTable[] = [];
  const sections: DocumentSection[] = [];
  for (let i = 1; i <= Math.max(sheetNames.length, 1); i += 1) {
    const path = `xl/worksheets/sheet${i}.xml`;
    let sheetXml: string;
    try {
      sheetXml = readZipText(bytes, path);
    } catch (error) {
      if (error instanceof ZipError && error.code === "missing_entry") continue;
      fail(fileName, (error as Error).message);
    }
    const rows: string[][] = [];
    for (const rowMatch of sheetXml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const cellMatch of rowMatch[1]!.matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = cellMatch[1]!;
        const inner = cellMatch[2]!;
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const type = /t="([^"]+)"/.exec(attrs)?.[1];
        let value = "";
        if (type === "s") {
          const index = Number(textsOf(inner, "v")[0] ?? "-1");
          value = shared[index] ?? "";
        } else if (type === "inlineStr") {
          value = textsOf(inner, "t").join("");
        } else {
          value = textsOf(inner, "v")[0] ?? "";
        }
        const column = ref ? columnIndex(ref) : cells.length;
        while (cells.length < column) cells.push("");
        cells[column] = value;
      }
      if (cells.some((cell) => cell !== "")) rows.push(cells);
    }
    const title = sheetNames[i - 1] ?? `Sheet${i}`;
    if (rows.length > 0) {
      tables.push({ title, headers: rows[0]!, rows: rows.slice(1) });
      sections.push({ level: 1, title, text: rows.map((row) => row.join("\t")).join("\n") });
    }
  }

  const text = sections.map((section) => `## ${section.title}\n${section.text}`).join("\n\n");
  if (text.trim() === "") warnings.push("XLSX 里没有可提取的单元格内容");
  return {
    metadata: { fileName, format: "xlsx", size: bytes.length, encoding: "utf8", fidelity: "partial" },
    content: { text, sections, tables },
    warnings,
  };
}

/* ---------------- PPTX ---------------- */

function parsePptx(fileName: string, bytes: Uint8Array): ParsedDocument {
  const warnings: string[] = [];
  let slides: string[];
  try {
    // 只列 ppt/slides/ 下的 slideN.xml（中央目录顺序不可靠，按编号排序）
    slides = listZipEntries(bytes)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
  } catch (error) {
    if (error instanceof ZipError) fail(fileName, "不是有效的 PPTX（中央目录损坏）");
    throw error;
  }
  if (slides.length === 0) fail(fileName, "不是有效的 PPTX（没有幻灯片）");

  const sections: DocumentSection[] = [];
  const tables: DocumentTable[] = [];
  for (const [index, path] of slides.entries()) {
    const xml = readZipText(bytes, path);
    const texts = textsOf(xml, "a:t").map((text) => text.trim()).filter(Boolean);
    const title = texts[0] ?? `幻灯片 ${index + 1}`;
    sections.push({ level: 1, title, text: texts.slice(1).join("\n") });
    for (const tableMatch of xml.matchAll(/<a:tbl>([\s\S]*?)<\/a:tbl>/g)) {
      const rows = [...tableMatch[1]!.matchAll(/<a:tr(?:\s[^>]*)?>([\s\S]*?)<\/a:tr>/g)].map((row) =>
        [...row[1]!.matchAll(/<a:tc(?:\s[^>]*)?>([\s\S]*?)<\/a:tc>/g)].map((cell) => textsOf(cell[1]!, "a:t").join("")),
      );
      if (rows.length > 0) tables.push({ title, headers: rows[0]!, rows: rows.slice(1) });
    }
  }

  const text = sections.map((section) => `## ${section.title}\n${section.text}`).join("\n\n");
  if (text.trim() === "") warnings.push("PPTX 里没有可提取的文本（可能全是图片）");
  return {
    metadata: { fileName, format: "pptx", size: bytes.length, encoding: "utf8", fidelity: "text-only" },
    content: { text, sections, tables },
    warnings,
  };
}

export const DOCX_PARSER: Parser = {
  format: "docx",
  extensions: [".docx"],
  binary: true,
  parse: ({ fileName, text, bytes }) => parseDocx(fileName, bytes ?? new TextEncoder().encode(text ?? "")),
};

export const XLSX_PARSER: Parser = {
  format: "xlsx",
  extensions: [".xlsx"],
  binary: true,
  parse: ({ fileName, text, bytes }) => parseXlsx(fileName, bytes ?? new TextEncoder().encode(text ?? "")),
};

export const PPTX_PARSER: Parser = {
  format: "pptx",
  extensions: [".pptx"],
  binary: true,
  parse: ({ fileName, text, bytes }) => parsePptx(fileName, bytes ?? new TextEncoder().encode(text ?? "")),
};
