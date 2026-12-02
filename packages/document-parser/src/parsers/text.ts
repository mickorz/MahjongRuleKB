// 纯文本解析：正文原样返回，不猜结构
import type { ParsedDocument, Parser } from "../index.ts";

export function parseText(fileName: string, text: string): ParsedDocument {
  return {
    metadata: { fileName, format: "text", size: 0, encoding: "utf8", fidelity: "structured" },
    content: { text, sections: [{ level: 0, title: "", text: text.trim() }], tables: [] },
    warnings: [],
  };
}

export const TEXT_PARSER: Parser = {
  format: "text",
  extensions: [".txt", ".log", ".text"],
  parse: ({ fileName, text }) => parseText(fileName, text ?? ""),
};
