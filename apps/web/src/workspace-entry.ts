// 工作区的「入口」：点卡片该去哪 + 卡片上显示什么
//
// v2 之后由 intake/status 的投影统一决定（不再自己看 _inbox / computeSteps）：
// - 有 draft（确认前）→ 回第 1 步
// - 有 config 指向的变体 → 它的 resume
// - 全完成 → /workbench
// 没有任何任务（新工作区、还没上传）→ 第 1 步
import { readStatus } from "./intake/status/store.ts";
import { projectTask, readContext } from "./intake/status/projection.ts";
import type { ProjectedTask } from "./intake/status/projection.ts";
import { stepUrl } from "./intake/status/navigation.ts";

export interface WorkspaceEntry {
  kind: "intake" | "workbench";
  url: string;
  /** 卡片一行摘要 */
  summary: string;
  /** 五段进度：n / status / done / total */
  steps: ProjectedTask["steps"];
  /** 当前任务 id（draft 或 variant） */
  taskId: string | undefined;
}

export function workspaceEntry(kbRoot: string, variants: readonly string[], preferredVariant?: string): WorkspaceEntry {
  const file = readStatus(kbRoot);
  const ids = Object.keys(file.tasks);
  // 优先级：draft（确认前只有它）> config 指向的变体 > 任意
  const taskId = file.tasks.draft ? "draft" : (preferredVariant && file.tasks[preferredVariant] ? preferredVariant : ids[0]);
  if (!taskId) {
    return { kind: "intake", url: "/intake/upload", summary: "第 1 步 · 上传与判定基线", steps: [], taskId: undefined };
  }
  const task = file.tasks[taskId]!;
  const p = projectTask(task, readContext(kbRoot, task));
  if (p.completed) return { kind: "workbench", url: "/workbench", summary: p.summary, steps: p.steps, taskId };
  return { kind: "intake", url: stepUrl(p.resume.step, task.variant), summary: p.summary, steps: p.steps, taskId };
}
