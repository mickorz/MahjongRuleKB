// JSON 解析：校验合法性并给出顶层键；对象数组自动转成表格
import type { DocumentTable, ParsedDocument, Parser } from "../index.ts";

export function parseJson(fileName: string, text: string): ParsedDocument {
  const warnings: string[] = [];
  const tables: DocumentTable[] = [];
  try {
    const value: unknown = JSON.parse(text);
    if (Array.isArray(value) && value.every((row) => row && typeof row === "object" && !Array.isArray(row))) {
      const rows = value as Array<Record<string, unknown>>;
      const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      tables.push({
        headers,
        rows: rows.map((row) => headers.map((key) => (row[key] === undefined ? "" : String(row[key])))),
      });
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      tables.push({
        headers: ["key", "value"],
        rows: Object.entries(value as Record<string, unknown>).map(([key, val]) => [
          key,
          typeof val === "object" ? JSON.stringify(val) : String(val),
        ]),
      });
    }
  } catch (error) {
    warnings.push(`JSON 不合法：${(error as Error).message}`);
  }
  return {
    metadata: { fileName, format: "json", size: 0, encoding: "utf8", fidelity: "structured" },
    content: { text, sections: [], tables },
    warnings,
  };
}

export const JSON_PARSER: Parser = {
  format: "json",
  extensions: [".json", ".jsonl"],
  parse: ({ fileName, text }) => parseJson(fileName, text ?? ""),
};
