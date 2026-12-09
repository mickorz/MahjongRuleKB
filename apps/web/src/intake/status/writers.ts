// Batch 2a：第 1 步四个节点的状态接线
//
// 原则（v2 §5.4）：写盘失败不能打断业务，但也不能静默——
// - 1.2 / 1.3 的保存失败要在响应里带 statusWarning，让页面 toast
// - 1.4 的 draft→variant 改名是事务的一部分，失败要报错（否则下次进来还是 draft）
import {
  readStatus,
  setSub,
  resetDraft,
  type SetSubPatch,
} from "./store.ts";
import type { ExtractionProgressEvent } from "../../extraction-runner.ts";

export interface StatusWriteOutcome {
  ok: boolean;
  warning?: string;
}

/** 1.2：判定结果落盘（刷新不重调模型） */
export async function recordRecommend(
  kbRoot: string,
  result: { recommended?: { path: string; title: string }; why?: string; rejected?: unknown[]; suggestedName?: string; suggestedGameSlug?: string; title?: string; problems?: string[] },
  patch: SetSubPatch,
): Promise<StatusWriteOutcome> {
  return writeStatus(kbRoot, "draft", "1.2", {
    ...patch,
    ...(result.recommended
      ? {
          result: {
            recommended: result.recommended.path,
            recommendedTitle: result.recommended.title,
            why: result.why ?? "",
            suggestedName: result.suggestedName,
            suggestedGameSlug: result.suggestedGameSlug,
            title: result.title,
          },
        }
      : {}),
  });
}

/** 1.3：名称/目录名自动保存（防抖由调用方做）。taskId 缺省 draft（确认前只有它） */
export async function recordNames(kbRoot: string, workspaceName: string, gameSlug: string, taskId = "draft"): Promise<StatusWriteOutcome> {
  if (!workspaceName && !gameSlug) return { ok: true };
  return writeStatus(kbRoot, taskId, "1.3", {
    status: workspaceName && gameSlug ? "done" : "active",
    result: { workspaceName, gameSlug },
  });
}

/** 1.4：确认建玩法 → draft 改名为 variant，同一次落盘带 sourcePath */
export async function recordConfirm(
  kbRoot: string,
  input: { variant: string; changeId?: string; sourcePath: string; baseline: string; workspaceName?: string; gameSlug?: string },
): Promise<StatusWriteOutcome> {
  try {
    await setSub(kbRoot, "draft", "1.4", {
      status: "done",
      renameTo: input.variant,
      variant: input.variant,
      sourcePath: input.sourcePath,
      result: { baseline: input.baseline, workspaceName: input.workspaceName, gameSlug: input.gameSlug },
    });
    return { ok: true };
  } catch (error) {
    // 幂等（评审 P1-1）：上一次已经改名成功（draft 不在了、variant 已带同一 sourcePath）→ 视为成功。
    // 页面双击确认、或状态写成功但响应丢了的重试都会走到这里，不该报错。
    const file = readStatus(kbRoot);
    const existing = file.tasks[input.variant];
    if (!file.tasks.draft && existing?.sourcePath === input.sourcePath) return { ok: true };
    // 其余改名失败是硬错：draft 还在，下次进来会再判一次基线，不能吞
    throw new Error(`任务状态改名失败：${(error as Error).message}`);
  }
}

/** 上传新原文：draft 重置（旧 1.2/1.3 结果判的是上一篇） */
export async function recordUpload(kbRoot: string): Promise<StatusWriteOutcome> {
  try {
    await resetDraft(kbRoot);
    await setSub(kbRoot, "draft", "1.1", { status: "done" });
    return { ok: true };
  } catch (error) {
    return { ok: false, warning: `状态未保存：${(error as Error).message}` };
  }
}

async function writeStatus(kbRoot: string, taskId: string, key: Parameters<typeof setSub>[2], patch: SetSubPatch): Promise<StatusWriteOutcome> {
  let warning: string | undefined;
  try {
    await setSub(kbRoot, taskId, key, patch, {
      onPersistError: (error) => {
        warning = `状态未保存：${error.message}`;
      },
    });
    return { ok: !warning, ...(warning ? { warning } : {}) };
  } catch (error) {
    return { ok: false, warning: `状态未保存：${(error as Error).message}` };
  }
}

/* ---------------- 2.2 SSE sink：事件 → 状态 ---------------- */


/**
 * 把 extraction-runner 的进度事件写成 2.2.progress。
 * 串行化：前一个 setSub 完成后才处理下一个（锁 + CAS 本来就串行，这里只是不堆积 Promise）。
 */
export function makeExtractionStatusSink(kbRoot: string, taskId: string, runId: string) {
  let chain: Promise<unknown> = Promise.resolve();
  let progress = { done: 0, total: 0, succeeded: 0, partial: 0, failed: 0, lastError: undefined as string | undefined };
  let started = false;

  const enqueue = (fn: () => Promise<unknown>): void => {
    chain = chain.then(fn).catch((error: Error) => {
      console.error(`[intake] 2.2 状态写盘失败（不影响分析）：${error.message}`);
    });
  };

  // app.ts 的流端点在 runExtraction 抛错时自己发 { type: "error" }，runner 的联合类型里没有，这里补上
  return (event: ExtractionProgressEvent | { type: "error"; message: string }): Promise<unknown> => {
    if (event.type === "chunk_start" && !started) {
      started = true;
      progress.total = Number(event.total ?? 0);
      enqueue(() =>
        setSub(kbRoot, taskId, "2.2", {
          status: "running",
          progress: { ...progress },
          activeRun: { runId, sub: "2.2", status: "running", pid: process.pid, startedAt: new Date().toISOString(), heartbeatAt: new Date().toISOString() },
        }),
      );
    } else if (event.type === "chunk_done" || event.type === "chunk_error") {
      const e = event;
      progress.done += 1;
      progress.total = e.total;
      if (e.outcome === "succeeded") progress.succeeded += 1;
      else if (e.outcome === "partial") progress.partial += 1;
      else progress.failed += 1;
      if (e.outcome === "failed") progress.lastError = (e.type === "chunk_error" ? e.message : e.error ?? "").slice(0, 200);
      enqueue(() => setSub(kbRoot, taskId, "2.2", { status: "running", progress: { ...progress } }));
    } else if (event.type === "done") {
      const d = event;
      progress = { ...progress, ...d.chunks, done: d.chunks.total };
      const finalStatus = d.chunks.succeeded === 0 ? "failed" : "done";
      enqueue(() =>
        setSub(kbRoot, taskId, "2.2", {
          status: finalStatus,
          progress: { ...progress },
          partial: d.chunks.failed + d.chunks.partial > 0,
          ...(finalStatus === "failed" ? { error: { code: "all_chunks_failed", message: progress.lastError ?? "所有分块都失败" } } : {}),
          activeRun: { stop: true },
        }),
      );
      enqueue(() => setSub(kbRoot, taskId, "2.3", { status: "done", changeId: undefined }));
    } else if (event.type === "error") {
      enqueue(() =>
        setSub(kbRoot, taskId, "2.2", {
          status: "failed",
          progress: { ...progress },
          error: { code: "extraction_failed", message: String(event.message ?? "").slice(0, 200) },
          activeRun: { stop: true },
        }),
      );
    }
    return chain;
  };
}
