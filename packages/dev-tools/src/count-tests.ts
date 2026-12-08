// 统计各测试文件的用例数，用于测试文档
// 用法（仓库根）：node packages/dev-tools/src/count-tests.ts
// 只读：跑一遍 vitest（JSON reporter）再聚合，不碰任何文件。
import { execSync } from "node:child_process";
import { relative } from "node:path";
import { isMain } from "./main.ts";

const ROOT = process.cwd();

export interface TestCountRow {
  file: string;
  count: number;
}

/** 跑 vitest 并返回每个文件的用例数（按数量降序，同数量按路径） */
export function countTests(): { rows: TestCountRow[]; total: number; files: number } {
  const out = execSync("npx vitest run --reporter=json", { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: ROOT });
  const json = JSON.parse(out.slice(out.indexOf("{"))) as {
    testResults: Array<{ name: string; assertionResults: unknown[] }>;
  };
  const rows: TestCountRow[] = json.testResults
    .map((f) => ({
      // 不再按仓库名硬截：用相对仓库根的路径，worktree 换目录名也不会断
      file: relative(ROOT, f.name).split("\\").join("/"),
      count: f.assertionResults.length,
    }))
    .sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
  const total = rows.reduce((n, r) => n + r.count, 0);
  return { rows, total, files: rows.length };
}

export function formatTestCounts(result: ReturnType<typeof countTests>): string {
  const lines = result.rows.map((r) => `${String(r.count).padStart(3)} ${r.file}`);
  return [...lines, "---", `总计 ${result.total} 条 / ${result.files} 个文件`].join("\n");
}

if (isMain(import.meta.url)) {
  console.log(formatTestCounts(countTests()));
}
