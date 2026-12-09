// Batch 2a：第 1 步四个节点的状态接线
//
// 原则（v2 §5.4）：写盘失败不能打断业务，但也不能静默——
// - 1.2 / 1.3 的保存失败要在响应里带 statusWarning，让页面 toast
// - 1.4 的 draft→variant 改名是事务的一部分，失败要报错（否则下次进来还是 draft）
import {
  setSub,
  resetDraft,
  type SetSubPatch,
} from "./store.ts";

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
    // 改名失败是硬错：draft 还在，下次进来会再判一次基线，不能吞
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
