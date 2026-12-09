// Intake 任务状态 Store —— 唯一写入口
//
// 边界（v2 §5.4）：
// - 节点只能经 io.setSub 写，拿不到文件路径；键由 setSub 校验（必须是 12 个之一）
// - 每次 setSub：拿锁 → 读 → 改一个键 → revision+1 → 原子写 → 核对磁盘 revision（CAS）→ 放锁
// - 锁是 O_EXCL 文件，带随机 owner token；释放时核对 owner 再删，不按 pid 删
//   （进程 A 超时后锁被判死、B 接管；A 醒来按 pid 删会把 B 的锁删掉）
// - 读：正式 → .bak → 空；.bak 是两次 rename 之间崩溃的兜底
// - 写失败抛错，由调用方决定要不要打断业务（1.2/1.3 要告知用户，2.2 的 sink 只打日志）
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

import {
  normalizeTask,
  RESULT_MAX_BYTES,
  SUB_STEP_KEYS,
  TASK_STATUS_FILE,
  LEGACY_INTAKE_FILE,
  taskStatusFileSchema,
  emptyStatusFile,
  freshTask,
  type IntakeTaskStatus,
  type SubStepKey,
  type SubStepStatus,
  type TaskStatusFile,
} from "./schema.ts";
import { normalizedMigration } from "./migration.ts";
import { acquireFileLock, FileLockTimeoutError, releaseFileLock, type FileLockHandle } from "../../../../../packages/workspace-core/src/file-lock.ts";
import { readJsonRecover, sweepTempFiles, writeJsonAtomic } from "../../../../../packages/workspace-core/src/atomic.ts";

const LOCK_FILE = ".rule-studio/task-status.lock";
const LOCK_WAIT_MS = 2000;

export class StatusConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatusConflictError";
  }
}

/** 锁句柄：实现来自 workspace-core/file-lock（Task Status 与 Proposal 共用一套） */
export type LockHandle = FileLockHandle;

function statusPath(kbRoot: string): string {
  return join(resolve(kbRoot), TASK_STATUS_FILE);
}

/* ---------------- 锁 ---------------- */

interface LockContent {
  owner: string;
  pid: number;
  at: number;
}

/**
 * 拿锁：委托 workspace-core/file-lock。
 * 语义见设计稿：只有 pid 明确已死（ESRCH）才接管；空锁不自动接管（安全失败）；
 * 接管过仲裁。这里只把超时翻成本模块的错误类型。
 */
export async function acquireLock(kbRoot: string): Promise<LockHandle> {
  try {
    return await acquireFileLock(join(resolve(kbRoot), LOCK_FILE), { waitMs: LOCK_WAIT_MS });
  } catch (error) {
    if (error instanceof FileLockTimeoutError) {
      throw new StatusConflictError(`状态文件被其它进程锁住（${error.reason === "unreadable" ? "锁内容不可读，需人工确认" : "等待超时"}）`);
    }
    throw error;
  }
}

/** 放锁：核对 owner 再删，不是只看 pid */
export function releaseLock(lock: LockHandle): void {
  releaseFileLock(lock);
}

/* ---------------- 读 ---------------- */

export interface ReadOptions {
  /** 读不到正式文件时是否从旧 intake.json 迁移（默认 true） */
  migrate?: boolean;
}

/**
 * 读状态：正式 → .bak → 迁移旧文件 → 空。
 * 不写盘（迁移结果由调用方决定要不要 persist）。
 */
export function readStatus(kbRoot: string, options: ReadOptions = {}): TaskStatusFile {
  const path = statusPath(kbRoot);
  const recovered = readJsonRecover<unknown>(path);
  if (recovered) {
    const parsed = taskStatusFileSchema.safeParse(recovered.value);
    if (parsed.success) {
      // 补齐缺键（手改过/旧版）
      const file = parsed.data;
      for (const id of Object.keys(file.tasks)) file.tasks[id] = normalizeTask(file.tasks[id]!);
      return file;
    }
  }
  if (options.migrate === false) return emptyStatusFile(process.pid);
  return normalizedMigration(kbRoot, process.pid) ?? emptyStatusFile(process.pid);
}

/** 磁盘上的 revision（CAS 用）；文件不存在返回 -1 */
function diskRevision(path: string): number {
  if (!existsSync(path)) return -1;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as { revision?: unknown };
    return typeof raw.revision === "number" ? raw.revision : -1;
  } catch {
    return -1;
  }
}

/* ---------------- 写 ---------------- */

export interface SetSubPatch {
  status?: SubStepStatus["status"];
  progress?: SubStepStatus["progress"];
  result?: SubStepStatus["result"];
  error?: SubStepStatus["error"];
  partial?: boolean;
}

export interface SetSubOptions {
  /** 把任务从 draft 改名为 <variant>（1.4 确认时用），同一事务内完成 */
  renameTo?: string;
  variant?: string;
  changeId?: string;
  sourcePath?: string;
  /** 记录用户访问位置 */
  lastVisited?: { step: 1 | 2 | 3 | 4 | 5; sub?: SubStepKey };
  /** activeRun 操作 */
  activeRun?: IntakeTaskStatus["activeRun"] | { stop: true };
}

const assertKey = (key: string): SubStepKey => {
  if (!(SUB_STEP_KEYS as readonly string[]).includes(key)) throw new StatusConflictError(`未知状态键：${key}`);
  return key as SubStepKey;
};

function sizeOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

/**
 * 唯一写入口：拿锁 → 读 → 改一个键 → 原子写（revision+1）→ 核对磁盘 revision → 放锁。
 * 并发冲突（锁超时 / CAS 失败）抛 StatusConflictError；磁盘错误原样抛。
 */
export async function setSub(
  kbRoot: string,
  taskId: string,
  key: string,
  patch: SetSubPatch | SetSubOptions,
  io?: { onPersistError?: (error: Error, key: string) => void },
): Promise<TaskStatusFile> {
  const subKey = assertKey(key);
  const lock = await acquireLock(kbRoot);
  try {
    const current = readStatus(kbRoot);
    const expected = current.revision;
    const path = statusPath(kbRoot);
    // 没有文件 == revision 0（readStatus 的空文件）；否则首次写入永远 CAS 失败
    const onDisk = diskRevision(path);
    if (onDisk !== -1 && onDisk !== expected) throw new StatusConflictError("状态已被其它进程修改，请重试");

    // 事务：rename draft → variant 必须和 subs 更新同一次落盘
    const targetId = "renameTo" in patch && patch.renameTo ? patch.renameTo : taskId;
    // 改名的源任务必须存在：否则会静默造一个 draft 再改名，等于凭空建任务（评审警告的串扰）
    if (targetId !== taskId && !current.tasks[taskId]) {
      throw new StatusConflictError(`任务「${taskId}」不存在，无法改名为「${targetId}」（原文可能已被确认或上传记录已丢失）`);
    }
    const task = current.tasks[taskId] ?? freshTask(taskId);
    const next: TaskStatusFile = { ...current, revision: current.revision + 1, writer: { pid: process.pid, at: new Date().toISOString() }, tasks: { ...current.tasks } };
    const nextTask: IntakeTaskStatus = { ...task, taskId: targetId, subs: { ...task.subs }, navigation: { ...task.navigation }, updatedAt: new Date().toISOString() };
    if (targetId !== taskId) delete next.tasks[taskId];

    if ("renameTo" in patch && patch.renameTo) {
      nextTask.variant = patch.renameTo;
    }
    if ("variant" in patch && patch.variant) nextTask.variant = patch.variant;
    if ("changeId" in patch && patch.changeId) nextTask.changeId = patch.changeId;
    if ("sourcePath" in patch && patch.sourcePath) nextTask.sourcePath = patch.sourcePath;
    if ("lastVisited" in patch && patch.lastVisited) {
      nextTask.navigation.lastVisited = { ...patch.lastVisited, at: nextTask.updatedAt };
    }
    if ("activeRun" in patch) {
      nextTask.activeRun = "stop" in (patch.activeRun as object) && (patch.activeRun as { stop?: boolean }).stop ? null : (patch.activeRun as IntakeTaskStatus["activeRun"]);
    }

    const subPatch = patch as SetSubPatch;
    const prev: SubStepStatus = nextTask.subs[subKey] ?? { status: "pending" };
    const merged: SubStepStatus = {
      ...prev,
      ...(subPatch.status ? { status: subPatch.status } : {}),
      ...(subPatch.progress ? { progress: subPatch.progress } : {}),
      ...(subPatch.partial !== undefined ? { partial: subPatch.partial } : {}),
      ...(subPatch.error ? { error: subPatch.error } : {}),
      ...(subPatch.result
        ? { result: sizeOf(subPatch.result) > RESULT_MAX_BYTES ? { ...subPatch.result, truncated: true } : subPatch.result }
        : {}),
      updatedAt: nextTask.updatedAt,
    };
    nextTask.subs[subKey] = merged;
    next.tasks[targetId] = nextTask;

    try {
      writeJsonAtomic(path, next);
    } catch (error) {
      io?.onPersistError?.(error as Error, subKey);
      throw error;
    }
    if (diskRevision(path) !== next.revision) throw new StatusConflictError("写入后 revision 不一致（被并发覆盖）");
    // v2 已落盘 → 旧 intake.json 退休（只负责迁移；留着会让两套状态各自漂移）
    removeLegacy(kbRoot);
    return next;
  } finally {
    releaseLock(lock);
  }
}

/** 新上传原文：draft 重置为全 pending（旧 1.2/1.3 结果判的是上一篇，作废） */
export async function resetDraft(kbRoot: string): Promise<TaskStatusFile> {
  const lock = await acquireLock(kbRoot);
  try {
    const current = readStatus(kbRoot);
    const next: TaskStatusFile = {
      ...current,
      revision: current.revision + 1,
      writer: { pid: process.pid, at: new Date().toISOString() },
      tasks: { ...current.tasks, draft: freshTask("draft") },
    };
    writeJsonAtomic(statusPath(kbRoot), next);
    removeLegacy(kbRoot);
    return next;
  } finally {
    releaseLock(lock);
  }
}

/** 清理上次崩溃残留的 .tmp（启动时调一次） */
export function sweep(kbRoot: string): number {
  return sweepTempFiles(statusPath(kbRoot));
}

/** 旧 intake.json 已迁移就删（迁移成功写入 v2 之后调） */
export function removeLegacy(kbRoot: string): boolean {
  const file = join(resolve(kbRoot), LEGACY_INTAKE_FILE);
  if (!existsSync(file)) return false;
  try {
    unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

export { statusPath, LOCK_FILE };
