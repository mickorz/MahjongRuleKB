// 提取产物（extraction.json）的只读入口
//
// 为什么放 shared/：2.3 写它、3.1 与 5.x 读它，跨步引用只能走共享层。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import type { InterviewQuestionDraft } from "../../../../../packages/studio-runtime/src/pipeline/extraction.ts";
import type { ExtractionBatch } from "../../../../../packages/kb-domain/src/contracts/requirement.ts";

/** 读回已产出的提取结果（2.3 写、3.1/5.x 读，所以放 shared/ 免得跨步引用） */
export function readExtraction(
  kbRoot: string,
  changeId?: string,
): { batch: ExtractionBatch; questions: InterviewQuestionDraft[]; change_id?: string } | undefined {
  const activeDir = join(kbRoot, ".rule-studio", "changes", "active");

  // 不指定 changeId 时取最新的（按 mtime），避免页面里硬编码 CHG-001 读不到 CHG-002 的产物
  if (!changeId) {
    if (!existsSync(activeDir)) return undefined;
    const candidates = readdirSync(activeDir)
      .filter((name) => /^CHG-\d{3}$/.test(name))
      .map((name: string) => {
        const file = join(activeDir, name, "extraction", "extraction.json");
        if (!existsSync(file)) return undefined;
        return { name, file, mtime: statSync(file).mtimeMs };
      })
      .filter((x): x is { name: string; file: string; mtime: number } => !!x)
      .sort((a, b) => b.mtime - a.mtime);
    if (candidates.length === 0) return undefined;
    const latest = candidates[0]!;
    const data = JSON.parse(readFileSync(latest.file, "utf8")) as {
      batch: ExtractionBatch;
      questions: InterviewQuestionDraft[];
    };
    return { ...data, change_id: latest.name };
  }

  const file = join(kbRoot, ".rule-studio", "changes", "active", changeId, "extraction", "extraction.json");
  if (!existsSync(file)) return undefined;
  const data = JSON.parse(readFileSync(file, "utf8")) as { batch: ExtractionBatch; questions: InterviewQuestionDraft[] };
  return { ...data, change_id: changeId };
}
