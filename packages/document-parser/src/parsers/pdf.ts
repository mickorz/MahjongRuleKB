// PDF 解析：只做「能拿到的文本层」，扫不出字就说需要 OCR
//
// 边界：
// - 加密 PDF 直接报错（不猜密码）；
// - 支持未压缩与 FlateDecode 的内容流，按 Tj / TJ / ' / " 提取字符串；
// - 提取不到文本时返回 warning（多半是扫描件），不假装解析成功。
import { inflateSync } from "node:zlib";

import { DocumentParseError, type DocumentSection, type ParsedDocument, type Parser } from "../index.ts";

export type PdfErrorCode = "encrypted" | "invalid";

/** PDF 字符串转义：\( \) \\ \n \r \t \ddd 与八进制 */
function decodePdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (/[0-7]/.test(next)) {
      const oct = /^[0-7]{1,3}/.exec(raw.slice(i + 1))![0];
      out += String.fromCharCode(Number.parseInt(oct, 8));
      i += oct.length - 1;
    } else if (next === "\n") {
      // 行尾续行
    } else out += next;
    i += 1;
  }
  return out;
}

/**
 * PDF 里的字面字符串没有统一编码：非 ASCII 常见两种落地方式 ——
 * 单字节编码（PDFDocEncoding）与「UTF-8 字节被当 latin1 读」。
 * 这里只在后者明显成立时转一次，避免把正常西文转坏。
 */
function fixEncoding(text: string): string {
  if (!/[-ÿ]/.test(text)) return text;
  const decoded = Buffer.from(text, "latin1").toString("utf8");
  return decoded.includes("�") ? text : decoded;
}

/** 从一段内容流里取文字：BT…ET 块内找 Tj / TJ 操作符 */
function textFromContent(content: string): string {
  const out: string[] = [];
  for (const block of content.matchAll(/BT([\s\S]*?)ET/g)) {
    const body = block[1]!;
    for (const match of body.matchAll(/\((?:[^()\\]|\\.)*\)\s*(?:Tj|')|\[(?:[^\][\\]|\\.)*\]\s*TJ/g)) {
      const token = match[0]!;
      if (token.startsWith("[")) {
        const parts = [...token.matchAll(/\((?:[^()\\]|\\.)*\)/g)].map((m) => decodePdfString(m[0]!.slice(1, -1)));
        out.push(parts.join(""));
      } else {
        const literal = /\((?:[^()\\]|\\.)*\)/.exec(token)![0];
        out.push(fixEncoding(decodePdfString(literal.slice(1, -1))));
      }
    }
    if (out.length > 0) out.push("\n");
  }
  return out.join("");
}

function isEncrypted(text: string): boolean {
  return /\/Encrypt\s+\d+\s+\d+\s+R/.test(text);
}

export function parsePdf(fileName: string, bytes: Uint8Array): ParsedDocument {
  const latin = Buffer.from(bytes).toString("latin1");
  if (!latin.startsWith("%PDF-")) {
    throw new DocumentParseError("invalid", `${fileName}：不是有效的 PDF（缺 %PDF- 头）`);
  }
  if (isEncrypted(latin)) {
    throw new DocumentParseError("invalid", `${fileName}：PDF 已加密，需要先解密后才能解析`);
  }

  const warnings: string[] = [];
  const chunks: string[] = [];

  // 1) 未压缩内容流
  for (const stream of latin.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const body = stream[1]!;
    if (/BT[\s\S]*ET/.test(body)) chunks.push(textFromContent(body));
  }

  // 2) FlateDecode 流（先把整个文件按「字典 + stream」切成对象）
  for (const objectMatch of latin.matchAll(/(<<[\s\S]{0,2000}?\/Filter\s*\/FlateDecode[\s\S]{0,2000}?>>)\s*stream\r?\n/g)) {
    const start = objectMatch.index! + objectMatch[0].length;
    const end = latin.indexOf("endstream", start);
    if (end < 0) continue;
    const raw = Buffer.from(latin.slice(start, end), "latin1");
    try {
      const inflated = inflateSync(raw, { maxOutputLength: 20 * 1024 * 1024 }).toString("latin1");
      if (/BT[\s\S]*ET/.test(inflated)) chunks.push(textFromContent(inflated));
    } catch {
      warnings.push("有一段 FlateDecode 内容流无法解压，已跳过");
    }
  }

  const text = chunks
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const sections: DocumentSection[] = text ? [{ level: 0, title: "", text }] : [];
  if (!text) warnings.push("没有提取到文本层：可能是扫描版 PDF，需要 OCR 后重新导入");

  return {
    metadata: { fileName, format: "pdf", size: bytes.length, encoding: "utf8", fidelity: text ? "text-only" : "partial" },
    content: { text, sections, tables: [] },
    warnings,
  };
}

export const PDF_PARSER: Parser = {
  format: "pdf",
  extensions: [".pdf"],
  binary: true,
  parse: ({ fileName, bytes }) => parsePdf(fileName, bytes ?? new Uint8Array()),
};
