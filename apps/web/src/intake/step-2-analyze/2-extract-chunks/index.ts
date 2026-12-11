// 2.2 逐段调模型：挑候选基座卡 → 拼 prompt → 调模型 → 解析 → 三态事件
//
// 边界：本节点不做装配、不落盘；单块失败不整批中止（记 chunk_error 继续下一块），
// 让人知道是哪一段出的问题，而不是整篇重跑。
import { buildExtractionPrompt, parseModelJson, type SourceChunk } from "../../../../../../packages/studio-runtime/src/pipeline/extraction.ts";
import { buildSnapshot } from "../../../../../../packages/studio-runtime/src/query/rules.ts";
import { createChatClient, resolveChatModel, ChatModelUnavailable } from "../../../../../../packages/studio-runtime/src/assistant/llm-client.ts";
import { requireProvidersConfig } from "../../../providers-store.ts";
import { configMatchScore, matchScore } from "../../shared/match.ts";
import type { ChunkTally, ExtractedItem, ExtractionProgressEvent } from "../events.ts";

export const STATUS_KEY = "2.2" as const;

/**
 * 按段落内容挑候选基座卡，塞进 prompt 让模型从清单里选 base_rule_refs。
 *
 * 为什么必须在提取时给：模型不知道杭州有哪些规则卡，事后拿陈述去猜（阈值匹配）
 * 容易错配。先给候选，模型能直接对着清单判断「这条改的是哪张卡」。
 */
export function candidatesForChunk(kbRoot: string, content: string, limit = 8): Array<{ id: string; name: string }> {
  const snap = buildSnapshot("hangzhou", { root: kbRoot });
  if (!snap.ok) return [];
  return [...snap.data.rules.values()]
    .map((r) => ({ id: r.meta.id, name: r.meta.name, score: matchScore(content, r) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ id, name }) => ({ id, name }));
}

/**
 * 本段的候选基座配置（config.yaml 里的参数项）。
 *
 * 必须单独给模型：只给规则卡时，模型会把「8 局」这种参数塞给名字里
 * 带「局」的规则卡（实际发生过：8 局 → 吃 HJ-R-CHI）。
 * 配置项数量有限，命中即全给，不做截断。
 */
export function candidatesConfigsForChunk(
  kbRoot: string,
  content: string,
): Array<{ id: string; name: string; value?: unknown }> {
  const snap = buildSnapshot("hangzhou", { root: kbRoot });
  if (!snap.ok) return [];
  const all = [...snap.data.configs.values()].map((c) => ({ id: c.id, name: c.name, value: c.value }));
  const hits = all.filter((c) => configMatchScore(content, c.name, c.value) > 0);
  // 一段里没提到任何配置词时也给全量：模型靠「杭州取值」判断沿用还是修改
  return (hits.length > 0 ? hits : all).slice(0, 30);
}

/** 解析模型客户端：与设置页同一顺序找 providers.json，找不到就报「模型不可用」 */
export function resolveExtractionClient(kbRoot: string, model?: string) {
  try {
    const providers = requireProvidersConfig(kbRoot);
    return createChatClient(resolveChatModel(model, { kbRoot, providersFile: providers.file }));
  } catch (err) {
    if (err instanceof ChatModelUnavailable) throw new Error(`模型不可用：${err.message}`);
    throw err;
  }
}

export interface ExtractChunksInput {
  kbRoot: string;
  variant: string;
  changeId: string;
  sourceRecordId: string;
  limited: SourceChunk[];
  client: ReturnType<typeof createChatClient>;
  candidateBaseRules?: Array<{ id: string; name: string }>;
  emit: (event: ExtractionProgressEvent) => void;
}

export interface ChunksResult {
  items: ExtractedItem[];
  rawLengths: number[];
  candidateChunks: Array<{ chunk: number; ids: string[] }>;
  tally: ChunkTally;
}

/**
 * 逐块串行调用模型（并发会让 provider 限流且不易定位问题）。
 * 事件顺序：chunk_start → chunk_done | chunk_error，每块恰好一个终态。
 */
export async function extractChunks(input: ExtractChunksInput): Promise<ChunksResult> {
  const items: ExtractedItem[] = [];
  const rawLengths: number[] = [];
  const usedCandidates: Array<{ chunk: number; ids: string[] }> = [];
  const tally: ChunkTally = { total: input.limited.length, succeeded: 0, partial: 0, failed: 0 };

  for (const [chunkIndex, chunk] of input.limited.entries()) {
    // 候选基座卡：显式传入优先，否则按本段内容现匹配；候选配置同理（两类不得混用）
    const candidates = input.candidateBaseRules ?? candidatesForChunk(input.kbRoot, chunk.content);
    const configCandidates = candidatesConfigsForChunk(input.kbRoot, chunk.content);
    usedCandidates.push({ chunk: usedCandidates.length, ids: candidates.map((c) => c.id) });
    input.emit({
      type: "chunk_start",
      index: chunkIndex,
      total: input.limited.length,
      headingPath: chunk.headingPath,
      chars: chunk.content.length,
      candidates: candidates.map((c) => ({ id: c.id, name: c.name })),
      preview: chunk.content.slice(0, 200).replace(/\s+/g, " ").trim(),
    });

    const chunkStartedAt = Date.now();
    const { system, user } = buildExtractionPrompt({
      variant: input.variant,
      changeId: input.changeId,
      sourceRecordId: input.sourceRecordId,
      chunk,
      ...(candidates.length > 0 ? { candidateBaseRules: candidates } : {}),
      ...(configCandidates.length > 0 ? { candidateConfigs: configCandidates } : {}),
    });

    // 直接走 client.chat：这里不需要工具调用，也不需要流式
    let raw = "";
    try {
      const response = await input.client.chat({
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      raw = response.content ?? "";
    } catch (err) {
      input.emit({
        type: "chunk_error",
        index: chunkIndex,
        total: input.limited.length,
        message: (err as Error).message.slice(0, 200),
        ms: Date.now() - chunkStartedAt,
        outcome: "failed",
      });
      tally.failed += 1;
      rawLengths.push(0);
      continue;
    }

    rawLengths.push(raw.length);
    const parsed = parseModelJson(raw);
    const before = items.length;
    if (parsed.ok) items.push(...parsed.items);
    const added = items.length - before;
    const outcome = !parsed.ok ? "failed" : added > 0 ? "succeeded" : "partial";
    tally[outcome] += 1;
    input.emit({
      type: "chunk_done",
      outcome,
      ...(!parsed.ok ? { error: parsed.message } : {}),
      index: chunkIndex,
      total: input.limited.length,
      requirements: added,
      rawLength: raw.length,
      ms: Date.now() - chunkStartedAt,
      // 本次新增的条目陈述（日志里按列表展开，而不是只说"+54 条"）
      items: items
        .slice(before)
        .map((it) => String(it.statement ?? "").trim())
        .filter((t) => t.length > 0)
        .slice(0, 20),
    });
    // 解析失败不中断：记入 rawLengths，靠最终 batch 为空来暴露
  }

  return { items, rawLengths, candidateChunks: usedCandidates, tally };
}
