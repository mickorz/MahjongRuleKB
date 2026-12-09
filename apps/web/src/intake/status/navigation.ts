// 导航：lastVisited（用户最后看的）与 resume（系统建议恢复的）分开
//
// 为什么分：用户做完第 3 步回头看第 1 步，再点卡片应该回第 5 步（哪里没做完），
// 而不是回第 1 步（最后点过哪）。lastVisited 纯记录用户行为；resume 由 projection 算。
// URL 组装在 workspace-entry.ts（卡片与页面共用一份）。
import { readStatus, setSub } from "./store.ts";
import { STEP_OF_SUB, SUB_STEP_KEYS, type StepNo, type SubStepKey } from "./schema.ts";

/** 进 intake 页面时记一笔（任何一步，含回看）；只改 navigation，不碰 subs */
export async function touch(kbRoot: string, taskId: string, step: StepNo): Promise<void> {
  // setSub 要求 key 是 12 节点之一；touch 只为写 lastVisited，借该步第一个节点的键
  const key = SUB_STEP_KEYS.find((k) => STEP_OF_SUB[k] === step) ?? "1.1";
  try {
    await setSub(kbRoot, taskId, key, { lastVisited: { step } });
  } catch (error) {
    // 记访问位置失败不影响页面打开
    console.error(`[intake] 记录访问位置失败：${(error as Error).message}`);
  }
}

/** 该去哪一步的 URL（resume 由调用方从投影拿） */
export function stepUrl(step: StepNo, variant?: string): string {
  const stepId = ["", "upload", "analyze", "confirm", "requirements", "proposals"][step]!;
  return `/intake/${stepId}${variant ? `?v=${encodeURIComponent(variant)}` : ""}`;
}

/** 页面打开时：当前 variant 对应哪个任务（draft 或 variant） */
export function taskForVariant(kbRoot: string, variant?: string): string {
  if (!variant) return "draft";
  const file = readStatus(kbRoot);
  return file.tasks[variant] ? variant : "draft";
}
