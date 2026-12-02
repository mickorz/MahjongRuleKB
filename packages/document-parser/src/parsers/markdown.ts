// Markdown 解析：正文 + 标题层级分节 + 管道表格
import { lines } from "../lines.ts";
import type { DocumentSection, DocumentTable, ParsedDocument, Parser } from "../index.ts";

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const FENCE = /^\s*(```|~~~)/;
const TABLE_ROW = /^\s*\|(.+)\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?[\s:|-]+\|[\s:|-]*$/;

function splitRow(row: string): string[] {
  return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

export function parseMarkdown(fileName: string, text: string): ParsedDocument {
  const all = lines(text);
  const sections: DocumentSection[] = [];
  const tables: DocumentTable[] = [];
  const warnings: string[] = [];

  let current: DocumentSection | null = null;
  let inFence = false;
  let pendingTable: { title?: string; headers: string[]; rows: string[][] } | null = null;

  const flushTable = (): void => {
    if (pendingTable) {
      tables.push(pendingTable);
      pendingTable = null;
    }
  };

  for (let i = 0; i < all.length; i += 1) {
    const line = all[i]!;

    if (FENCE.test(line)) {
      inFence = !inFence;
      if (!current) {
        current = { level: 0, title: "", text: "" };
        sections.push(current);
      }
      current.text += `${line}\n`;
      continue;
    }

    if (!inFence) {
      const heading = HEADING.exec(line);
      if (heading) {
        flushTable();
        current = { level: heading[1]!.length, title: heading[2]!.trim(), text: "" };
        sections.push(current);
        continue;
      }

      const row = TABLE_ROW.exec(line);
      if (row) {
        const next = all[i + 1];
        if (!pendingTable && next && TABLE_DIVIDER.test(next)) {
          pendingTable = { headers: splitRow(line), rows: [] };
          i += 1; // 跳过分隔行
          continue;
        }
        if (pendingTable) {
          pendingTable.rows.push(splitRow(line));
          continue;
        }
      } else if (pendingTable) {
        flushTable();
      }
    }

    if (current) current.text += `${line}\n`;
  }

  flushTable();
  if (tables.some((table) => table.rows.length === 0)) warnings.push("存在只有表头没有数据行的表格");
  if (sections.length === 0) sections.push({ level: 0, title: "", text: text.trim() });

  return {
    metadata: { fileName, format: "markdown", size: 0, encoding: "utf8", fidelity: "structured" },
    content: { text, sections: sections.filter((s) => s.title || s.text.trim()), tables },
    warnings,
  };
}

export const MARKDOWN_PARSER: Parser = {
  format: "markdown",
  extensions: [".md", ".markdown", ".mdx"],
  parse: ({ fileName, text }) => parseMarkdown(fileName, text ?? ""),
};
