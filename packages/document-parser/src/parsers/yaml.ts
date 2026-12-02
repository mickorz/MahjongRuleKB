// YAML 解析：校验合法性；顶层是对象数组时转成表格
import { parse as parseYaml } from "yaml";

import type { DocumentTable, ParsedDocument, Parser } from "../index.ts";

export function parseYamlDocument(fileName: string, text: string): ParsedDocument {
  const warnings: string[] = [];
  const tables: DocumentTable[] = [];
  try {
    const value: unknown = parseYaml(text);
    if (Array.isArray(value) && value.every((row) => row && typeof row === "object" && !Array.isArray(row))) {
      const rows = value as Array<Record<string, unknown>>;
      const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      tables.push({
        headers,
        rows: rows.map((row) => headers.map((key) => (row[key] === undefined ? "" : String(row[key])))),
      });
    }
  } catch (error) {
    warnings.push(`YAML 不合法：${(error as Error).message}`);
  }
  return {
    metadata: { fileName, format: "yaml", size: 0, encoding: "utf8", fidelity: "structured" },
    content: { text, sections: [], tables },
    warnings,
  };
}

export const YAML_PARSER: Parser = {
  format: "yaml",
  extensions: [".yaml", ".yml"],
  parse: ({ fileName, text }) => parseYamlDocument(fileName, text ?? ""),
};
