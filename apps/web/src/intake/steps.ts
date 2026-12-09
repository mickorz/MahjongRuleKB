// 五步状态：stepper 与访问裁判要的 StepState，判据只有一处 —— status 投影
//
// 取代原来的 registry#computeSteps：它自己读 _inbox / extraction / 提案算「这一步做完没」，
// 和 status/projection 是两套完成判据（工作区卡片说做完了、进页面又说过期）。
// 现在这里只是把投影结果翻译成 StepState，不再碰磁盘。
import { readStatus } from "./status/store.ts";
import { freshTask } from "./status/schema.ts";
import { projectTask, readContext, type ProjectedTask } from "./status/projection.ts";
import { taskForVariant } from "./status/navigation.ts";
import { STEP_LABELS, type IntakeStep, type StepState, type StepStateKind } from "./registry.ts";

const STEP_ID: Readonly<Record<number, IntakeStep>> = {
  1: "upload",
  2: "analyze",
  3: "confirm",
  4: "requirements",
  5: "proposals",
};

/**
 * 投影 → StepState[]。
 * 前置链：某一步可进 ⇔ 它之前的步骤全部 done（前置未完成时，即使自身数据在也不算完成）。
 */
export function statesFromProjection(projected: ProjectedTask): StepState[] {
  const out: StepState[] = [];
  let blockedBy: { step: IntakeStep; label: string } | undefined;
  let currentAssigned = false;

  for (const s of projected.steps) {
    const step = STEP_ID[s.n]!;
    const label = STEP_LABELS[step];
    const done = s.status === "done" && !blockedBy;
    const visitable = !blockedBy;
    let kind: StepStateKind;
    if (done) kind = "done";
    else if (!visitable) kind = "locked";
    else if (!currentAssigned) {
      kind = "current";
      currentAssigned = true;
    } else kind = "pending";

    out.push({
      step,
      label,
      done,
      visitable,
      kind,
      ...(blockedBy ? { reason: `先完成「${blockedBy.label}」` } : {}),
    });

    if (!done && !blockedBy) blockedBy = { step, label };
  }
  return out;
}

/** 页面入口用：读该变体的任务（没有就按空任务投影）→ StepState[] */
export function stepStates(kbRoot: string, variant?: string): StepState[] {
  const taskId = taskForVariant(kbRoot, variant);
  const file = readStatus(kbRoot);
  const stored = file.tasks[taskId];
  const task = stored ?? { ...freshTask(taskId), ...(taskId === "draft" ? {} : { variant: taskId }) };
  return statesFromProjection(projectTask(task, readContext(kbRoot, task)));
}
