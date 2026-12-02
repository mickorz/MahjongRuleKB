// PendingQuestion 持久化（单文件 + temp/rename 原子替换）
//
// 分层：本文件属于 studio-runtime，按 layer-guard 棘轮需登记为 I/O 白名单文件。
// 原子性方案（Batch 0-A 定案）：一个 question 一个 JSON 文件，含状态 + 答案引用 + 租约；
// 写入走 temp 文件 + rename，避免半写状态被读到。
//
// 目录布局（Change 级，随 Change 归档）：
//   <kb>/.rule-studio/changes/active/CHG-001/pending/<question_id>.json
//   <kb>/.rule-studio/changes/active/CHG-001/pending/<question_id>.messages.json
//   <kb>/.rule-studio/changes/active/CHG-001/answers.json
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  acceptsLeaseWrite,
  acceptsTerminalWrite,
  answerRecordSchema,
  classifyAnswerSubmission,
  needsResume,
  pendingQuestionSchema,
  type AnswerRecord,
  type AnswerSubmissionOutcome,
  type PendingQuestion,
  type ResumeLease,
} from "../../../packages/kb-domain/src/contracts/pending-question.ts";

const PENDING_SUBDIR = "pending";
const ANSWERS_FILE = "answers.json";

export function changeRuntimeDir(kbRoot: string, changeId: string): string {
  return join(kbRoot, ".rule-studio", "changes", "active", changeId);
}

export function pendingDir(kbRoot: string, changeId: string): string {
  return join(changeRuntimeDir(kbRoot, changeId), PENDING_SUBDIR);
}

function questionFilePath(kbRoot: string, changeId: string, questionId: string): string {
  return join(pendingDir(kbRoot, changeId), `${questionId}.json`);
}

function messagesFilePath(kbRoot: string, changeId: string, questionId: string): string {
  return join(pendingDir(kbRoot, changeId), `${questionId}.messages.json`);
}

/** 原子写：先写 .tmp 再 rename；rename 在同一文件系统内是原子的 */
function writeJsonAtomic(path: string, value: unknown): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  renameSync(tmp, path);
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

// ── PendingQuestion 读写 ──

export function savePendingQuestion(kbRoot: string, question: PendingQuestion): void {
  const dir = pendingDir(kbRoot, question.change_id);
  mkdirSync(dir, { recursive: true });
  writeJsonAtomic(questionFilePath(kbRoot, question.change_id, question.question_id), question);
}

export function readPendingQuestion(kbRoot: string, changeId: string, questionId: string): PendingQuestion | undefined {
  const file = questionFilePath(kbRoot, changeId, questionId);
  if (!existsSync(file)) return undefined;
  return pendingQuestionSchema.parse(readJson(file));
}

/** 列出某个 Change 下的全部 pending（含终态，调用方自行过滤） */
export function listPendingQuestions(kbRoot: string, changeId: string): PendingQuestion[] {
  const dir = pendingDir(kbRoot, changeId);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json") && !name.endsWith(".messages.json") && !name.endsWith(".tmp"))
    .map((name) => pendingQuestionSchema.parse(readJson(join(dir, name))));
}

/**
 * 启动时扫描需要恢复的条目：answered 全部 + 租约过期的 resuming。
 * 是 needsResume 的 I/O 包装。
 */
export function listResumable(kbRoot: string, changeId: string, nowIso: string): PendingQuestion[] {
  return listPendingQuestions(kbRoot, changeId).filter((q) => needsResume(q, nowIso));
}

/**
 * 带 CAS 的状态写入：租约 token 或 revision 不满足则拒绝。
 * 返回 false 表示本次写入被拒（旧 Worker 晚完成的情形）。
 *
 * @param presentedLeaseToken 终态写入时必须出示的 fencing 凭据。
 *   current 持租约时必填（否则旧 Worker 清空租约就把新 Worker 的结果覆盖了）。
 */
export function tryUpdatePendingQuestion(
  kbRoot: string,
  next: PendingQuestion,
  presentedLeaseToken?: number,
): boolean {
  const current = readPendingQuestion(kbRoot, next.change_id, next.question_id);
  if (!current) {
    savePendingQuestion(kbRoot, next);
    return true;
  }
  // revision 必须严格递增（所有状态推进的共同前提）
  if (next.revision <= current.revision) return false;

  if (next.lease) {
    // 持租约的写入（resuming）：走完整 fencing 校验
    if (!acceptsLeaseWrite(current, { lease_token: next.lease.lease_token, revision: next.revision })) return false;
  } else {
    // 无租约的写入（终态或 pending→answered）：若当前有人持约，必须出示 >= 的凭据
    if (!acceptsTerminalWrite(current, presentedLeaseToken)) return false;
  }

  savePendingQuestion(kbRoot, next);
  return true;
}

// ── 对话快照（恢复时原样回放） ──

export interface MessageSnapshot {
  /** 快照已包含 assistant tool_calls 消息：恢复时只追加 tool result */
  messages: unknown[];
  /** 记录本快照针对哪个 tool_call，便于恢复前校验 */
  tool_call_id: string;
  /** 生成快照时的代码版本，用于 stale 判定 */
  code_version: string;
  /** 暂停瞬间已加载的 Skill 引用（只存名称/版本/Hash，不存正文） */
  loaded_skills?: Array<{ name: string; version: string; contentHash: string }>;
}

export function saveMessageSnapshot(
  kbRoot: string,
  changeId: string,
  questionId: string,
  snapshot: MessageSnapshot,
): string {
  const dir = pendingDir(kbRoot, changeId);
  mkdirSync(dir, { recursive: true });
  const file = messagesFilePath(kbRoot, changeId, questionId);
  writeJsonAtomic(file, snapshot);
  return file;
}

export function readMessageSnapshot(
  kbRoot: string,
  changeId: string,
  questionId: string,
): MessageSnapshot | undefined {
  const file = messagesFilePath(kbRoot, changeId, questionId);
  if (!existsSync(file)) return undefined;
  return readJson<MessageSnapshot>(file);
}

/**
 * 恢复前校验快照是否可安全回放：
 * - 末尾必须已经是 assistant(tool_calls 含当前 tool_call_id)，否则恢复会重复追加
 * 返回 undefined 表示可用。
 */
export function snapshotRejectReason(snapshot: MessageSnapshot, question: PendingQuestion): string | undefined {
  if (snapshot.tool_call_id !== question.tool_call_id) {
    return `快照的 tool_call_id (${snapshot.tool_call_id}) 与待恢复问题 (${question.tool_call_id}) 不一致`;
  }
  const last = snapshot.messages.at(-1) as { role?: string; tool_calls?: Array<{ id?: string }> } | undefined;
  if (!last || last.role !== "assistant") {
    return "快照末尾不是 assistant 消息，无法确定 tool_calls 是否已写入";
  }
  const ids = (last.tool_calls ?? []).map((call) => call.id);
  if (!ids.includes(question.tool_call_id)) {
    return `快照末尾的 assistant 消息不含 tool_call ${question.tool_call_id}，恢复会重复追加`;
  }
  if (snapshot.code_version !== question.code_version) {
    return `快照代码版本 ${snapshot.code_version} 与问题记录 ${question.code_version} 不一致，标记 stale 更安全`;
  }
  return undefined;
}

// ── 答案历史（唯一事实源） ──

export function readAnswerRecords(kbRoot: string, changeId: string): AnswerRecord[] {
  const file = join(changeRuntimeDir(kbRoot, changeId), ANSWERS_FILE);
  if (!existsSync(file)) return [];
  const raw = readJson<unknown>(file);
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => answerRecordSchema.parse(item));
}

/** 追加一条答案记录（只追加不修改），返回写入后的记录数 */
export function appendAnswerRecord(kbRoot: string, record: AnswerRecord): number {
  const dir = changeRuntimeDir(kbRoot, record.change_id);
  mkdirSync(dir, { recursive: true });
  const existing = readAnswerRecords(kbRoot, record.change_id);
  const next = [...existing, record];
  writeJsonAtomic(join(dir, ANSWERS_FILE), next);
  return next.length;
}

/** 下一个答案记录 ID：ANS-000001 起，按现有条数递增 */
export function nextAnswerRecordId(kbRoot: string, changeId: string): string {
  const count = readAnswerRecords(kbRoot, changeId).length + 1;
  return `ANS-${String(count).padStart(6, "0")}`;
}

/**
 * 提交答案的完整判定（幂等 + 冲突拒绝），返回结论供路由层映射 HTTP 状态。
 */
export function evaluateSubmission(
  kbRoot: string,
  question: PendingQuestion,
  incomingHash: string,
): AnswerSubmissionOutcome {
  return classifyAnswerSubmission(question, incomingHash);
}

/** 清理某 question 的临时文件（原子写失败时的兜底） */
export function cleanupTempFiles(kbRoot: string, changeId: string, questionId: string): void {
  for (const file of [questionFilePath(kbRoot, changeId, questionId), messagesFilePath(kbRoot, changeId, questionId)]) {
    const tmp = `${file}.tmp`;
    if (existsSync(tmp)) rmSync(tmp, { force: true });
  }
}

/** 创建租约：token 单调递增（取当前 token+1） */
export function nextLease(owner: string, nowMs: number, ttlMs = 5 * 60 * 1000): ResumeLease {
  return {
    lease_owner: owner,
    lease_token: 1,
    lease_until: new Date(nowMs + ttlMs).toISOString(),
  };
}

/** 在已有租约基础上续一个更大的 token（Worker 接管时用） */
export function bumpLease(current: ResumeLease | null | undefined, owner: string, nowMs: number, ttlMs = 5 * 60 * 1000): ResumeLease {
  return {
    lease_owner: owner,
    lease_token: (current?.lease_token ?? 0) + 1,
    lease_until: new Date(nowMs + ttlMs).toISOString(),
  };
}
