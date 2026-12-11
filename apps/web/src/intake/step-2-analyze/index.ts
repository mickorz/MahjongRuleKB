// 第 2 步编排：2.1 切块 → 2.2 逐段调模型 → 2.3 装配落盘
//
// 只做「把三个节点串起来 + 发 start/assembling/done 事件」，不含 HTTP、不写状态文件。
// 状态落盘在 status/writers#makeExtractionStatusSink（订阅 onProgress），HTTP 在 intake/routes.ts。
import { loadSourceChunks } from "./1-chunk-source/index.ts";
import { extractChunks, resolveExtractionClient } from "./2-extract-chunks/index.ts";
import { assembleAndSave } from "./3-assemble-extraction/index.ts";
import type { ExtractionProgressEvent, ExtractionRunInput, ExtractionRunResult } from "./events.ts";

/**
 * 执行一次提取。
 * 逐块串行调用模型（并发会让 provider 限流且不易定位问题）。
 */
export async function runExtraction(input: ExtractionRunInput): Promise<ExtractionRunResult> {
  // 2.1 分块
  const source = loadSourceChunks(input.kbRoot, input.sourcePath, {
    ...(input.maxChunkChars !== undefined ? { maxChunkChars: input.maxChunkChars } : {}),
    ...(input.maxChunks !== undefined ? { maxChunks: input.maxChunks } : {}),
  });

  // 2.2 逐段调模型（测试可注入 client）
  const client = input.client ?? resolveExtractionClient(input.kbRoot, input.model);
  const emit = (event: ExtractionProgressEvent): void => {
    try {
      input.onProgress?.(event);
    } catch {
      // 进度推送失败不能打断提取
    }
  };
  const resolveWarning = (client as { warning?: string }).warning;
  emit({
    type: "start",
    model: client.model,
    chunks: source.limited.length,
    sourcePath: input.sourcePath,
    bytes: source.bytes,
    ...(resolveWarning ? { warning: resolveWarning } : {}),
  });

  const { items, rawLengths, candidateChunks, tally } = await extractChunks({
    kbRoot: input.kbRoot,
    variant: input.variant,
    changeId: input.changeId,
    sourceRecordId: input.sourceRecordId,
    limited: source.limited,
    client,
    ...(input.candidateBaseRules ? { candidateBaseRules: input.candidateBaseRules } : {}),
    emit,
  });

  // 2.3 装配 + 落盘
  emit({ type: "assembling", totalItems: items.length });
  const assembled = assembleAndSave({
    kbRoot: input.kbRoot,
    variant: input.variant,
    changeId: input.changeId,
    sourceRecordId: input.sourceRecordId,
    fileSha256: source.fileSha256,
    items,
    idPrefix: input.idPrefix,
    model: client.model,
    rawLengths,
    candidateChunks,
    sourceText: source.text,
    chunks: source.chunks,
  });

  emit({
    type: "done",
    requirements: assembled.batch.requirements.length,
    questions: assembled.questions.length,
    rejected: assembled.rejected.length,
    savedTo: assembled.savedTo,
    chunks: tally,
  });

  return {
    batch: assembled.batch,
    questions: assembled.questions,
    rejected: assembled.rejected,
    suspectedDuplicates: assembled.suspectedDuplicates,
    chunksProcessed: source.limited.length,
    chunksTotal: source.chunks.length,
    model: client.model,
    rawLengths,
    candidateChunks,
    savedTo: assembled.savedTo,
  };
}

export type { ExtractionProgressEvent, ExtractionRunInput, ExtractionRunResult } from "./events.ts";
export { idPrefixOf } from "./3-assemble-extraction/index.ts";
