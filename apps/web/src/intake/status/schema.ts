// Intake 任务状态 Schema（v2）——纯 Zod，不碰磁盘
//
// 边界（见 dev-docs/design/2026-12-02-任务处理状态记录与回跳需求分析.md §5.3）：
// - 一份文件按任务（taskId）隔离；确认基线前用固定 "draft"
// - subs 键是 12 个状态节点的固定全集（15 行为节点 − 2 只读 − 1 批量并入 3.1）
// - 业务完成态的事实源是产物（extraction / answers / proposals / manifest），
//   这里只存推导不出的：1.2/1.3 的 result、2.2 的进行中进度、activeRun、navigation
import { z } from "zod";

/* ---------------- 节点键 ---------------- */

/** 12 个状态节点，顺序即向导顺序 */
export const SUB_STEP_KEYS = [
  "1.1", "1.2", "1.3", "1.4",
  "2.1", "2.2", "2.3",
  "3.1",
  "5.2", "5.3", "5.4", "5.5",
] as const;
export type SubStepKey = (typeof SUB_STEP_KEYS)[number];
export const subStepKeySchema = z.enum(SUB_STEP_KEYS);

/** 15 个行为节点（含只读与批量），只用于注册表与契约测试 */
export const ALL_NODE_KEYS = [
  "1.1", "1.2", "1.3", "1.4",
  "2.1", "2.2", "2.3",
  "3.1", "3.2",
  "4.1",
  "5.1", "5.2", "5.3", "5.4", "5.5",
] as const;
export type NodeKey = (typeof ALL_NODE_KEYS)[number];

/** 大步骤序号 → 该步包含的状态节点 */
export const STEP_OF_SUB: Record<SubStepKey, 1 | 2 | 3 | 5> = {
  "1.1": 1, "1.2": 1, "1.3": 1, "1.4": 1,
  "2.1": 2, "2.2": 2, "2.3": 2,
  "3.1": 3,
  "5.2": 5, "5.3": 5, "5.4": 5, "5.5": 5,
};

export const STEP_LABELS = {
  1: "上传与判定基线",
  2: "AI 拆解",
  3: "确认问题",
  4: "需求清单",
  5: "规则卡提案",
} as const;
export type StepNo = keyof typeof STEP_LABELS;

/* ---------------- 节点状态 ---------------- */

export const subStatusSchema = z.enum(["pending", "active", "running", "done", "failed", "interrupted"]);
export type SubStatus = z.infer<typeof subStatusSchema>;

export const progressSchema = z
  .object({
    done: z.number().int().min(0),
    total: z.number().int().min(0),
    /** 2.2 专用：三态拆分 */
    succeeded: z.number().int().min(0).optional(),
    failed: z.number().int().int().min(0).optional(),
    partial: z.number().int().min(0).optional(),
    lastError: z.string().optional(),
  })
  .strict();
export type SubProgress = z.infer<typeof progressSchema>;

export const subStepStatusSchema = z
  .object({
    status: subStatusSchema,
    progress: progressSchema.optional(),
    /** 只给无产物的节点（1.2/1.3）；上限 4KB，超长 truncated:true */
    result: z.record(z.unknown()).optional(),
    error: z.object({ code: z.string().optional(), message: z.string() }).strict().optional(),
    /** done 但有部分失败（2.2） */
    partial: z.boolean().optional(),
    updatedAt: z.string().optional(),
  })
  .strict();
export type SubStepStatus = z.infer<typeof subStepStatusSchema>;

export const RESULT_MAX_BYTES = 4096;

/* ---------------- 运行中 ---------------- */

export const activeRunSchema = z
  .object({
    runId: z.string().min(1),
    sub: subStepKeySchema,
    status: z.enum(["running", "interrupted"]),
    pid: z.number().int().positive(),
    startedAt: z.string(),
    heartbeatAt: z.string(),
  })
  .strict();
export type ActiveRun = z.infer<typeof activeRunSchema>;

/* ---------------- 导航 ---------------- */

export const navPointSchema = z
  .object({
    step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    sub: subStepKeySchema.optional(),
    at: z.string().optional(),
  })
  .strict();
export type NavPoint = z.infer<typeof navPointSchema>;

/* ---------------- 任务 ---------------- */

export const DRAFT_TASK_ID = "draft" as const;
const taskIdPattern = /^[a-z][a-z0-9-]{0,63}$/;

export const intakeTaskStatusSchema = z
  .object({
    taskId: z.string().regex(taskIdPattern),
    variant: z.string().regex(taskIdPattern).optional(),
    changeId: z.string().regex(/^CHG-\d{3}$/).optional(),
    /** 1.4 确认后的源文件相对路径；1.1 的判据看它而不是 _inbox */
    sourcePath: z.string().optional(),
    navigation: z
      .object({
        lastVisited: navPointSchema.optional(),
        resume: navPointSchema.optional(),
      })
      .strict(),
    subs: z.record(subStepKeySchema, subStepStatusSchema),
    activeRun: activeRunSchema.nullable(),
    updatedAt: z.string(),
  })
  .strict();
export type IntakeTaskStatus = z.infer<typeof intakeTaskStatusSchema>;

/* ---------------- 文件 ---------------- */

export const TASK_STATUS_VERSION = 2 as const;
export const TASK_STATUS_FILE = ".rule-studio/task-status.json" as const;
export const LEGACY_INTAKE_FILE = ".rule-studio/intake.json" as const;

export const taskStatusFileSchema = z
  .object({
    version: z.literal(TASK_STATUS_VERSION),
    /** 每次 setSub +1；persist 前核对磁盘 revision（CAS） */
    revision: z.number().int().min(0),
    writer: z.object({ pid: z.number().int().positive(), at: z.string() }).strict(),
    tasks: z.record(z.string().regex(taskIdPattern), intakeTaskStatusSchema),
  })
  .strict();
export type TaskStatusFile = z.infer<typeof taskStatusFileSchema>;

/** 空文件：新建工作区时 */
export function emptyStatusFile(pid: number): TaskStatusFile {
  return { version: TASK_STATUS_VERSION, revision: 0, writer: { pid, at: new Date().toISOString() }, tasks: {} };
}

/** 一个新任务的初始状态：12 节点全 pending */
export function freshTask(taskId: string, now = new Date().toISOString()): IntakeTaskStatus {
  const subs: Record<SubStepKey, SubStepStatus> = {} as Record<SubStepKey, SubStepStatus>;
  for (const key of SUB_STEP_KEYS) subs[key] = { status: "pending" };
  return { taskId, navigation: {}, subs, activeRun: null, updatedAt: now };
}

/** 读出来的任务：缺的键补 pending（文件是旧版或手改过时不至于崩） */
export function normalizeTask(raw: IntakeTaskStatus, now = new Date().toISOString()): IntakeTaskStatus {
  const subs: Record<SubStepKey, SubStepStatus> = {} as Record<SubStepKey, SubStepStatus>;
  for (const key of SUB_STEP_KEYS) subs[key] = raw.subs?.[key] ?? { status: "pending" };
  return { ...raw, subs, navigation: raw.navigation ?? {}, activeRun: raw.activeRun ?? null, updatedAt: raw.updatedAt ?? now };
}
