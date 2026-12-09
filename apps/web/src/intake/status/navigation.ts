// 导航：lastVisited（用户最后看的）与 resume（系统建议恢复的）分开
//
// 为什么分：用户做完第 3 步回头看第 1 步，再点卡片应该回第 4 步（哪里没做完），
// 而不是回第 1 步（最后点过哪）。lastVisited 纯记录用户行为；resume 由 projection 算。
import { projectTask, readContext } from "./projection.ts";
import { readStatus, setSub } from "./store.ts";
import { STEP_OF_SUB, SUB_STEP_KEYS, type IntakeTaskStatus, type NavPoint, type StepNo, type SubStepKey } from "./schema.ts";

export interface Navigation {
  /** 系统建议恢复的位置（最靠后的未完成步） */
  resume: NavPoint;
  /** 用户最后访问的位置 */
  lastVisited: NavPoint | undefined;
  /** 该去的 URL */
  url: string;
  /** 全部完成 → 工作台 */
  completed: boolean;
}

/** 进 intake 页面时记一笔（任何一步，含回看） */
export async function touch(kbRoot: string, taskId: string, step: StepNo, sub?: SubStepKey): Promise<void> {
  await setSub(kbRoot, taskId, SUB_STEP_KEYS.find((k) => STEP_OF_SUB[k] === step) ?? "1.1", { lastVisited: { step, sub } });
}

/** 点卡片该去哪 */
export function navigate(kbRoot: string, taskId: string, variant?: string): Navigation {
  const file = readStatus(kbRoot);
  const task = file.tasks[taskId];
  if (!task) return { resume: { step: 1 }, lastVisited: undefined, url: "/intake/upload", completed: false };
  const projected = projectTask(task, readContext(kbRoot, task));
  const v = variant ?? task.variant;
  const query = v ? `?v=${encodeURIComponent(v)}` : "";
  const url = projected.completed ? "/workbench" : `/intake/${STEP_ID[projected.resume.step]}${query}`;
  return { resume: projected.resume, lastVisited: projected.lastVisited, url, completed: projected.completed };
}

const STEP_ID: Record<StepNo, string> = { 1: "upload", 2: "analyze", 3: "confirm", 4: "requirements", 5: "proposals" };

/** 所有任务的导航（给工作区列表用） */
export function navigateAll(kbRoot: string, preferredVariant?: string): Record<string, Navigation> {
  const file = readStatus(kbRoot);
  const out: Record<string, Navigation> = {};
  for (const id of Object.keys(file.tasks)) out[id] = navigate(kbRoot, id, preferredVariant);
  return out;
}

export type { IntakeTaskStatus };
