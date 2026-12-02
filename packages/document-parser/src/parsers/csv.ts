// CSV 解析：支持双引号转义与内嵌逗号/换行；首行为表头
import type { DocumentTable, ParsedDocument, Parser } from "../index.ts";

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

export function parseCsv(fileName: string, text: string): ParsedDocument {
  const warnings: string[] = [];
  const rows = parseRows(text);
  const tables: DocumentTable[] = [];
  if (rows.length === 0) {
    warnings.push("CSV 没有任何数据行");
  } else {
    const headers = rows[0]!;
    const body = rows.slice(1);
    if (body.some((r) => r.length !== headers.length)) warnings.push("存在列数与表头不一致的行");
    tables.push({ headers, rows: body });
  }
  return {
    metadata: { fileName, format: "csv", size: 0, encoding: "utf8", fidelity: "structured" },
    content: { text, sections: [], tables },
    warnings,
  };
}

export const CSV_PARSER: Parser = {
  format: "csv",
  extensions: [".csv"],
  parse: ({ fileName, text }) => parseCsv(fileName, text ?? ""),
};
