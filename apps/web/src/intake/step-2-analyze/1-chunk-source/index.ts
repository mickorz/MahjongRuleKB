// 2.1 分块：读源文件 → sha256 → 按标题与长度切块
//
// 纯 I/O + 纯函数，不调模型、不写产物：这一步失败就是「文件不在」或「路径不对」，
// 与模型无关，错误信息要能直接指向文件。
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { splitSourceIntoChunks, type SourceChunk } from "../../../../../../packages/studio-runtime/src/pipeline/extraction.ts";

export interface SourceChunks {
  /** 原文（已按 utf8 解码） */
  text: string;
  bytes: number;
  /** 产物里记原样字节的 hash，用于「源文件是否改过」校验 */
  fileSha256: string;
  /** 全部分块 */
  chunks: SourceChunk[];
  /** 按 maxChunks 截断后实际要跑的块 */
  limited: SourceChunk[];
}

/** 读源文件并切块；文件不存在直接抛（不静默当成空文档） */
export function loadSourceChunks(
  kbRoot: string,
  sourcePath: string,
  options: { maxChunkChars?: number; maxChunks?: number } = {},
): SourceChunks {
  const absPath = join(kbRoot, sourcePath);
  if (!existsSync(absPath)) throw new Error(`源文件不存在：${sourcePath}`);
  const buffer = readFileSync(absPath);
  const text = buffer.toString("utf8");
  const fileSha256 = createHash("sha256").update(buffer).digest("hex");

  const chunks = splitSourceIntoChunks(text, options.maxChunkChars ?? 6000);
  const limited = typeof options.maxChunks === "number" ? chunks.slice(0, options.maxChunks) : chunks;
  return { text, bytes: buffer.length, fileSha256, chunks, limited };
}

export const STATUS_KEY = "2.1" as const;
