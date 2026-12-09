// 旧状态迁移：intake.json（v1）→ task-status.json（v2）
//
// v1 只有 { variant, current_step }，且 variant 来自页面 URL 的 ?v=，可能是模板自带的基座玩法
// （真实工作区实测：variants=["hangzhou","xiaoshan"]，intake.json 却写 xiaoshan/upload，
//  而 xiaoshan 的 baseline 从未确认过）。所以迁移时不能信 variant，要用产物判身份：
//   - 有 <variant>.baseline.json 或 rulebook/specs/variants/<variant>/manifest.yaml → 正式任务
//   - 否则 → draft（_inbox 非空时）；两者都没有就不建任务，只带 navigation
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  DRAFT_TASK_ID,
  LEGACY_INTAKE_FILE,
  normalizeTask,
  TASK_STATUS_VERSION,
  freshTask,
  type IntakeTaskStatus,
  type StepNo,
  type SubStepKey,
  type TaskStatusFile,
} from "./schema.ts";

/** v1 文件结构（intake-progress.ts#IntakeProgressFile） */
interface LegacyIntakeFile {
  version: 1;
  variant: string;
  current_step: string;
  updated_at: string;
}

const STEP_IDS: Record<string, StepNo> = { upload: 1, analyze: 2, confirm: 3, requirements: 4, proposals: 5 };

/**
 * 该 variant 在这个工作区里是否真的确认过基线。
 *
 * 只认 `.rule-studio/intake/<variant>.baseline.json` —— 它只由 confirmBaseline 写。
 * 不能拿 `rulebook/specs/variants/<v>/manifest.yaml` 当证据：工作区从模板拷贝时**自带 xiaoshan 的 manifest**
 * （真实工作区 ws-mxepzxe6 实测：有 xiaoshan/manifest.yaml 但从未确认过），那不是用户确认的。
 */
export function isConfirmedVariant(kbRoot: string, variant: string): boolean {
  return existsSync(join(resolve(kbRoot), ".rule-studio", "intake", `${variant}.baseline.json`));
}

/** _inbox 里有没有待判定原文 */
export function inboxHasDoc(kbRoot: string): boolean {
  const dir = join(resolve(kbRoot), "rulebook", "sources", "_inbox");
  if (!existsSync(dir)) return false;
  try {
    return readdirSync(dir).some((n) => /\.(md|txt)$/i.test(n));
  } catch {
    return false;
  }
}

/**
 * 由 v1 文件 + 工作区产物构造 v2。只读不写；写入由 store 负责。
 * 返回 undefined 表示没有可迁移的状态（没有 v1 文件，或结构不对）。
 */
export function migrateFromLegacy(kbRoot: string, pid: number, now = new Date().toISOString()): TaskStatusFile | undefined {
  const root = resolve(kbRoot);
  const legacyPath = join(root, LEGACY_INTAKE_FILE);
  if (!existsSync(legacyPath)) return undefined;

  let legacy: LegacyIntakeFile;
  try {
    const raw = JSON.parse(readFileSync(legacyPath, "utf8")) as Partial<LegacyIntakeFile>;
    if (raw?.version !== 1 || typeof raw.variant !== "string" || typeof raw.current_step !== "string") return undefined;
    legacy = raw as LegacyIntakeFile;
  } catch {
    return undefined;
  }

  const step = STEP_IDS[legacy.current_step];
  if (!step) return undefined;

  const file: TaskStatusFile = { version: TASK_STATUS_VERSION, revision: 0, writer: { pid, at: now }, tasks: {} };
  const visitedAt = legacy.updated_at ?? now;

  // 身份：产物优先。URL 里的 variant 没确认过 → 它只是 draft 的一个访问记录
  const taskId = isConfirmedVariant(root, legacy.variant) ? legacy.variant : DRAFT_TASK_ID;
  const task: IntakeTaskStatus = freshTask(taskId, now);
  if (taskId !== DRAFT_TASK_ID) task.variant = taskId;
  task.navigation = { lastVisited: { step, at: visitedAt } };
  file.tasks[taskId] = task;

  // 迁移时不猜完成态：全部 pending，交给 projection 从产物推导。
  // 唯一例外是 draft 的 1.1：_inbox 非空就 done，否则用户一进来看到「第 1 步·上传」但原文明明在。
  if (taskId === DRAFT_TASK_ID && inboxHasDoc(root)) {
    task.subs["1.1" satisfies SubStepKey] = { status: "done", updatedAt: visitedAt };
  }
  return file;
}

/** 迁移结果补齐缺键，供 store 直接落盘 */
export function normalizedMigration(kbRoot: string, pid: number, now?: string): TaskStatusFile | undefined {
  const migrated = migrateFromLegacy(kbRoot, pid, now);
  if (!migrated) return undefined;
  for (const id of Object.keys(migrated.tasks)) migrated.tasks[id] = normalizeTask(migrated.tasks[id]!, now);
  return migrated;
}
