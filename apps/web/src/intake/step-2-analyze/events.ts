// 2.x 的事件与入参契约：编排（step-2-analyze/index.ts）、Sink（status/writers）、HTTP 传输都认这一份
//
// 为什么单独一个文件：事件契约是三个节点与 SSE/状态落盘的公共语言，
// 放在某个节点里会让其它节点反向依赖它。
import type { ExtractionBatch } from "../../../../../packages/kb-domain/src/contracts/requirement.ts";
import type { InterviewQuestionDraft, RawExtractedItem } from "../../../../../packages/studio-runtime/src/pipeline/extraction.ts";
import type { createChatClient } from "../../../../../packages/studio-runtime/src/assistant/llm-client.ts";

export interface ExtractionRunInput {
  kbRoot: string;
  variant: string;
  changeId: string;
  sourceRecordId: string;
  /** 源文件相对路径（rulebook/sources/...） */
  sourcePath: string;
  /** 变体 ID 前缀（如 TL），用于生成 requirement_id */
  idPrefix: string;
  /** 可选：候选基座卡（来自 Intake Tools 的先验匹配） */
  candidateBaseRules?: Array<{ id: string; name: string }>;
  /** 模型（provider/model-id）；省略用 providers.json 的 default */
  model?: string;
  /** 单块字符上限 */
  maxChunkChars?: number;
  /** 最多处理多少块（防止超大文档一次跑爆）；省略不限 */
  maxChunks?: number;
  /** 实时进度回调（SSE 用）；抛错不影响主流程 */
  onProgress?: (event: ExtractionProgressEvent) => void;
  /** 测试注入：给了就不解析 providers.json（需要 model 字段，同 createChatClient 返回） */
  client?: ReturnType<typeof createChatClient>;
}

/** 提取过程中的进度事件 */
export type ExtractionProgressEvent =
  | { type: "start"; model: string; chunks: number; sourcePath: string; bytes: number; warning?: string }
  | {
      type: "chunk_start";
      index: number;
      total: number;
      headingPath: string[];
      chars: number;
      /** 候选基座卡：带名称，日志里要能读懂而不只是一串 ID */
      candidates: Array<{ id: string; name: string }>;
      /** 本段原文前 200 字，便于核对切块是否合理 */
      preview: string;
    }
  | {
      type: "chunk_done";
      index: number;
      total: number;
      requirements: number;
      rawLength: number;
      ms: number;
      /** 本段提取到的条目陈述，日志按列表展示 */
      items: string[];
      /**
       * 三态（v2 §5.7）：succeeded = 解析出 ≥1 条；partial = JSON 合法但 0 条；
       * failed = JSON 不合法。不能只看 chunk_done：以前解析失败也发 done(requirements:0)。
       */
      outcome: "succeeded" | "partial" | "failed";
      error?: string;
    }
  | { type: "chunk_error"; index: number; total: number; message: string; ms: number; outcome: "failed" }
  | { type: "assembling"; totalItems: number }
  | { type: "done"; requirements: number; questions: number; rejected: number; savedTo: string; chunks: { total: number; succeeded: number; partial: number; failed: number } };

export interface ExtractionRunResult {
  batch: ExtractionBatch;
  questions: InterviewQuestionDraft[];
  rejected: Array<{ index: number; reason: string }>;
  suspectedDuplicates: Array<{ left: string; right: string; similarity: number }>;
  chunksProcessed: number;
  chunksTotal: number;
  /** 调用过的模型（审计用） */
  model: string;
  /** 每块模型返回的原始文本长度，便于排查空回复 */
  rawLengths: number[];
  /** 每块喂给模型的候选基座卡（排查错配用） */
  candidateChunks: Array<{ chunk: number; ids: string[] }>;
  savedTo: string;
}

/** 三态计数：done 事件与状态库都用它 */
export interface ChunkTally {
  total: number;
  succeeded: number;
  partial: number;
  failed: number;
}

export type ExtractedItem = RawExtractedItem;
