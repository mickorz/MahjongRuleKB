// 文档解析核心：统一输出结构 + 解析器注册表（纯函数，不碰磁盘）
//
// 边界：
// - 输入是「文件名 + 文本内容」，读盘由调用方（workspace-core）负责；
// - 不调用 LLM，不写任何文件；
// - 不支持的类型、超大内容、格式损坏都必须明确报错，不能返回伪造的成功结果。
import { CSV_PARSER } from "./parsers/csv.ts";
import { DOCX_PARSER, PPTX_PARSER, XLSX_PARSER } from "./parsers/office.ts";
import { PDF_PARSER } from "./parsers/pdf.ts";
import { JSON_PARSER } from "./parsers/json.ts";
import { MARKDOWN_PARSER } from "./parsers/markdown.ts";
import { TEXT_PARSER } from "./parsers/text.ts";
import { YAML_PARSER } from "./parsers/yaml.ts";

export type DocumentFormat = "markdown" | "text" | "json" | "yaml" | "csv" | "pdf" | "docx" | "xlsx" | "pptx";

export interface DocumentSection {
  level: number;
  title: string;
  text: string;
}

export interface DocumentTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

/**
 * 提取保真度：
 * - structured：输入格式本身保留了可复原的章节/表格结构（Markdown、JSON、YAML、CSV）；
 * - text-only：只提取可见文本层，样式、公式、图表、嵌入对象可能丢失（Office/PDF）；
 * - partial：只能拿到部分文本或结构，模型不得把缺失部分当作不存在。
 */
export type DocumentFidelity = "structured" | "text-only" | "partial";

export interface ParsedDocument {
  metadata: {
    fileName: string;
    format: DocumentFormat;
    size: number;
    encoding: "utf8";
    fidelity: DocumentFidelity;
  };
  content: {
    text: string;
    sections: DocumentSection[];
    tables: DocumentTable[];
  };
  warnings: string[];
}

export interface ParseInput {
  fileName: string;
  /** 文本类文件的原文 */
  text?: string;
  /** 二进制类文件（pdf/docx/xlsx/pptx）的原始字节 */
  bytes?: Uint8Array;
}

export interface Parser {
  format: DocumentFormat;
  extensions: readonly string[];
  /** 二进制容器（需要 bytes 而不是 text） */
  binary?: boolean;
  parse(input: ParseInput): ParsedDocument;
}

export type DocumentParseErrorCode = "unsupported" | "too_large" | "invalid";

export class DocumentParseError extends Error {
  readonly code: DocumentParseErrorCode;

  constructor(code: DocumentParseErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "DocumentParseError";
  }
}

export const PARSERS: readonly Parser[] = [
  MARKDOWN_PARSER,
  TEXT_PARSER,
  JSON_PARSER,
  YAML_PARSER,
  CSV_PARSER,
  PDF_PARSER,
  DOCX_PARSER,
  XLSX_PARSER,
  PPTX_PARSER,
];

export const DEFAULT_MAX_CHARS = 200_000;
/** 二进制容器单文件上限（防压缩炸弹 / 超大附件） */
export const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

function extensionOf(fileName: string): string {
  const base = fileName.replace(/\\/g, "/").split("/").pop() ?? fileName;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

export function findParser(fileName: string): Parser | undefined {
  const ext = extensionOf(fileName);
  if (!ext) return undefined;
  return PARSERS.find((parser) => parser.extensions.includes(ext));
}

/** 需要 bytes 入参的扩展名（供调用方决定读文本还是读字节） */
export function binaryExtensions(): string[] {
  return PARSERS.filter((parser) => parser.binary).flatMap((parser) => [...parser.extensions]).sort();
}

export function isBinaryFile(fileName: string): boolean {
  return findParser(fileName)?.binary === true;
}

export function supportedExtensions(): string[] {
  return PARSERS.flatMap((parser) => [...parser.extensions]).sort();
}

export interface ParseOptions {
  maxChars?: number;
  maxBytes?: number;
}

/** 统一入口：按扩展名选解析器，解析完成后补 metadata */
export function parseDocument(input: ParseInput, options: ParseOptions = {}): ParsedDocument {
  const fileName = String(input?.fileName ?? "");
  const text = String(input?.text ?? "");
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

  const parser = findParser(fileName);
  if (!parser) {
    throw new DocumentParseError(
      "unsupported",
      `不支持的文件类型：${fileName || "(无扩展名)"}（支持 ${supportedExtensions().join(" ")}）`,
    );
  }

  if (parser.binary) {
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    if (!input.bytes || input.bytes.length === 0) {
      throw new DocumentParseError("invalid", `二进制文档需要 bytes 入参：${fileName}`);
    }
    if (input.bytes.length > maxBytes) {
      throw new DocumentParseError("too_large", `文档超过 ${maxBytes} 字节：${fileName}（${input.bytes.length}）`);
    }
    const parsed = parser.parse({ fileName, bytes: input.bytes });
    return { ...parsed, metadata: { ...parsed.metadata, fileName, format: parser.format } };
  }

  if (text.length > maxChars) {
    throw new DocumentParseError("too_large", `文档超过 ${maxChars} 字符：${fileName}（${text.length}）`);
  }

  const parsed = parser.parse({ fileName, text });
  return {
    ...parsed,
    metadata: {
      fileName,
      format: parser.format,
      size: input.text === undefined ? 0 : Buffer.byteLength(text, "utf8"),
      encoding: "utf8",
      fidelity: "structured",
    },
  };
}

export { lines } from "./lines.ts";
