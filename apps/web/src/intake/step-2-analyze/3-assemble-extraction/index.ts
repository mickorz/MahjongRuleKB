// 2.3 装配与落盘：条目 → batch（去重/合并）→ 拷问问题 → 原子写 extraction.json
//
// 产物是唯一事实源：状态库里的 2.2 done / 3.1 进度都由它推出来。
// 写盘走 tmp → rename，避免半截文件被下游读到。
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  assembleBatch,
  buildInterviewQuestions,
  type InterviewQuestionDraft,
  type RawExtractedItem,
} from "../../../../../../packages/studio-runtime/src/pipeline/extraction.ts";
import type { ExtractionBatch } from "../../../../../../packages/kb-domain/src/contracts/requirement.ts";
import { buildSnapshot } from "../../../../../../packages/studio-runtime/src/query/rules.ts";

export const STATUS_KEY = "2.3" as const;

export interface AssembleInput {
  kbRoot: string;
  variant: string;
  changeId: string;
  sourceRecordId: string;
  fileSha256: string;
  items: RawExtractedItem[];
  idPrefix: string;
  model: string;
  rawLengths: number[];
  candidateChunks: Array<{ chunk: number; ids: string[] }>;
  /** 原文全文：服务端证据校准（行号定位、标题路径补全）与行级覆盖分析都要它 */
  sourceText: string;
  /** 切块结果（行号 → 标题路径映射用）；1-chunk-source 传进来 */
  chunks?: Array<{ lineRange: [number, number]; headingPath: string[] }>;
}

export interface AssembleResult {
  batch: ExtractionBatch;
  questions: InterviewQuestionDraft[];
  rejected: Array<{ index: number; reason: string }>;
  suspectedDuplicates: Array<{ left: string; right: string; similarity: number }>;
  /** 相对工作区的路径（给 UI/日志看，不暴露绝对路径） */
  savedTo: string;
}

function extractionDir(kbRoot: string, changeId: string): string {
  return join(kbRoot, ".rule-studio", "changes", "active", changeId, "extraction");
}

/** 装配 + 原子落盘 */
export function assembleAndSave(input: AssembleInput): AssembleResult {
  const { batch, rejected, suspectedDuplicates } = assembleBatch({
    changeId: input.changeId,
    variant: input.variant,
    sourceRecordId: input.sourceRecordId,
    fileSha256: input.fileSha256,
    items: input.items,
    idPrefix: input.idPrefix,
    sourceText: input.sourceText,
  });
  const configValues = new Map<string, { name: string; value: unknown }>();
  {
    // 问题带杭州配置当前取值：AI 建议（recommendation）判断「沿用还是修改」要用它
    const snap = buildSnapshot("hangzhou", { root: input.kbRoot });
    if (snap.ok) {
      for (const cfg of snap.data.configs.values()) {
        configValues.set(cfg.id, { name: cfg.name, value: cfg.value });
      }
    }
  }
  const questions = buildInterviewQuestions(batch, { configValues });

  const dir = extractionDir(input.kbRoot, input.changeId);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "extraction.json");
  const tmp = `${file}.tmp`;
  writeFileSync(
    tmp,
    `${JSON.stringify(
      {
        batch,
        questions,
        rejected,
        suspectedDuplicates,
        rawLengths: input.rawLengths,
        candidateChunks: input.candidateChunks,
        model: input.model,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  renameSync(tmp, file); // 原子替换

  return { batch, questions, rejected, suspectedDuplicates, savedTo: `.rule-studio/changes/active/${input.changeId}/extraction/extraction.json` };
}

/** 从变体名推导 ID 前缀（tonglu → TL，chunan → CA）；无映射时取前两字母大写 */
export function idPrefixOf(variant: string): string {
  const known: Record<string, string> = {
    xiaoshan: "XS",
    tonglu: "TL",
    chunan: "CA",
    shaoxing: "SX",
  };
  if (known[variant]) return known[variant]!;
  return variant.slice(0, 2).toUpperCase();
}
