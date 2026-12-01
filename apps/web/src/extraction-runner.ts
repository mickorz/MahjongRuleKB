// FR-3.2 提取编排：读源文件 → 分块 → 逐块调模型 → 装配 → 生成拷问问题
//
// 分层：本文件在 apps 层（允许磁盘 I/O 与网络），复用 studio-runtime 的纯函数骨架。
// 真实模型通过现有 createChatClient / resolveChatModel 接入，不新增供应商绑定。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  assembleBatch,
  buildExtractionPrompt,
  buildInterviewQuestions,
  parseModelJson,
  splitSourceIntoChunks,
  type InterviewQuestionDraft,
  type RawExtractedItem,
} from "../../../packages/studio-runtime/src/pipeline/extraction.ts";
import type { ExtractionBatch } from "../../../packages/kb-domain/src/contracts/requirement.ts";
import { createChatClient, resolveChatModel, ChatModelUnavailable } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";
import { configMatchScore, matchScore } from "./intake-tools.ts";
import { buildSnapshot } from "../../../packages/studio-runtime/src/query/rules.ts";

/**
 * 按段落内容挑候选基座卡，塞进 prompt 让模型从清单里选 base_rule_refs。
 *
 * 为什么必须在提取时给：模型不知道杭州有哪些规则卡，事后拿陈述去猜（阈值匹配）
 * 容易错配。先给候选，模型能直接对着清单判断「这条改的是哪张卡」。
 */
function candidatesForChunk(
  kbRoot: string,
  content: string,
  limit = 8,
): Array<{ id: string; name: string }> {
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
 * 配置项数量有限（26 个），命中即全给，不做截断。
 */
function candidatesConfigsForChunk(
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
      /** 候选基座配置（含杭州取值） */
      configs: Array<{ id: string; name: string; value?: unknown }>;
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
    }
  | { type: "chunk_error"; index: number; total: number; message: string; ms: number }
  | { type: "assembling"; totalItems: number }
  | { type: "done"; requirements: number; questions: number; rejected: number; savedTo: string };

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

/**
 * 执行一次提取。
 * 逐块串行调用模型（并发会让 provider 限流且不易定位问题）。
 */
export async function runExtraction(input: ExtractionRunInput): Promise<ExtractionRunResult> {
  const absPath = join(input.kbRoot, input.sourcePath);
  if (!existsSync(absPath)) throw new Error(`源文件不存在：${input.sourcePath}`);
  const text = readFileSync(absPath, "utf8");
  const fileSha256 = createHash("sha256").update(readFileSync(absPath)).digest("hex");

  const chunks = splitSourceIntoChunks(text, input.maxChunkChars ?? 6000);
  const limited = typeof input.maxChunks === "number" ? chunks.slice(0, input.maxChunks) : chunks;

  let client;
  try {
    client = createChatClient(resolveChatModel(input.model, { kbRoot: input.kbRoot }));
  } catch (err) {
    if (err instanceof ChatModelUnavailable) throw new Error(`模型不可用：${err.message}`);
    throw err;
  }

  const items: RawExtractedItem[] = [];
  const rawLengths: number[] = [];
  const usedCandidates: Array<{ chunk: number; ids: string[] }> = [];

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
    chunks: limited.length,
    sourcePath: input.sourcePath,
    bytes: Buffer.byteLength(text, "utf8"),
    ...(resolveWarning ? { warning: resolveWarning } : {}),
  });

  for (const [chunkIndex, chunk] of limited.entries()) {
    // 候选基座卡：显式传入优先，否则按本段内容现匹配
    const candidates = input.candidateBaseRules ?? candidatesForChunk(input.kbRoot, chunk.content);
    const configCandidates = candidatesConfigsForChunk(input.kbRoot, chunk.content);
    usedCandidates.push({ chunk: usedCandidates.length, ids: candidates.map((c) => c.id) });
    emit({
      type: "chunk_start",
      index: chunkIndex,
      total: limited.length,
      headingPath: chunk.headingPath,
      chars: chunk.content.length,
      candidates: candidates.map((c) => ({ id: c.id, name: c.name })),
      configs: configCandidates.map((c) => ({ id: c.id, name: c.name, value: c.value })),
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
      const response = await client.chat({
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      raw = response.content ?? "";
    } catch (err) {
      // 单块失败不整批中止：记错误继续下一块，让人知道是哪一段出的问题
      emit({
        type: "chunk_error",
        index: chunkIndex,
        total: limited.length,
        message: (err as Error).message.slice(0, 200),
        ms: Date.now() - chunkStartedAt,
      });
      rawLengths.push(0);
      continue;
    }
    rawLengths.push(raw.length);
    const parsed = parseModelJson(raw);
    const before = items.length;
    if (parsed.ok) items.push(...parsed.items);
    emit({
      type: "chunk_done",
      index: chunkIndex,
      total: limited.length,
      requirements: items.length - before,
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

  emit({ type: "assembling", totalItems: items.length });

  const { batch, rejected, suspectedDuplicates } = assembleBatch({
    changeId: input.changeId,
    variant: input.variant,
    sourceRecordId: input.sourceRecordId,
    fileSha256,
    items,
    idPrefix: input.idPrefix,
  });

  // 生成问题时就带上建议：需要杭州配置的当前取值才能判断「沿用还是修改」
  const configValues = new Map<string, { name: string; value: unknown }>();
  {
    const snap = buildSnapshot("hangzhou", { root: input.kbRoot });
    if (snap.ok) {
      for (const cfg of snap.data.configs.values()) {
        configValues.set(cfg.id, { name: cfg.name, value: cfg.value });
      }
    }
  }
  const questions = buildInterviewQuestions(batch, { configValues });

  // 落盘到 Change 目录，供后续拷问与覆盖矩阵使用
  const dir = join(input.kbRoot, ".rule-studio", "changes", "active", input.changeId, "extraction");
  mkdirSync(dir, { recursive: true });
  const savedTo = join(dir, "extraction.json");
  const tmp = `${savedTo}.tmp`;
  writeFileSync(
    tmp,
    `${JSON.stringify({ batch, questions, rejected, suspectedDuplicates, rawLengths, candidateChunks: usedCandidates, model: client.model }, null, 2)}\n`,
    "utf8",
  );
  // rename 原子替换
  renameSync(tmp, savedTo);

  emit({
    type: "done",
    requirements: batch.requirements.length,
    questions: questions.length,
    rejected: rejected.length,
    savedTo: `.rule-studio/changes/active/${input.changeId}/extraction/extraction.json`,
  });

  return {
    batch,
    questions,
    rejected,
    suspectedDuplicates,
    chunksProcessed: limited.length,
    chunksTotal: chunks.length,
    model: client.model,
    rawLengths,
    candidateChunks: usedCandidates,
    savedTo: `.rule-studio/changes/active/${input.changeId}/extraction/extraction.json`,
  };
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

/** 读回已产出的提取结果（供拷问环节使用） */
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

  const file = join(activeDir, changeId, "extraction", "extraction.json");
  if (!existsSync(file)) return undefined;
  const data = JSON.parse(readFileSync(file, "utf8")) as { batch: ExtractionBatch; questions: InterviewQuestionDraft[] };
  return { ...data, change_id: changeId };
}
