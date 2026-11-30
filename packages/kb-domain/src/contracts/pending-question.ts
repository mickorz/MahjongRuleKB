// Batch 0-A：PendingQuestion 契约（交互式提问的持久化与恢复状态机）
//
// 边界（与 K0-1 契约一致）：只定义数据形状与纯函数判定，不做磁盘读写、不做恢复调度。
// 磁盘实现约定：单文件 + temp/rename 原子替换（见 dev-docs/design/2026-11-30-变体导入与交互式拷问工作流-验证后需求文档-v1.2.md §3.4）。
//
// 三个必须靠本契约守住的边界：
// 1. answers.json 是答案唯一历史记录；PendingQuestion 只存 answer_record_id + answer_hash，不存答案本体。
// 2. 恢复租约必须带单调递增 fencing token，状态更新走 CAS，防止双 Worker 重复执行。
// 3. 状态与字段联动（resuming 必须有租约、completed 必须有答案记录等）在 Schema 层强制。
import { z } from "zod";
import { sha256Schema, variantPattern } from "./common.ts";

// ── 一、提问参数（移植自 thinkrail ask-user-question，Apache-2.0，REF-013） ──

/** 选项标签上限；标题上限；推荐理由上限（对齐 core.ts:5-12） */
export const ASK_MAX_LABEL_LENGTH = 60;
export const ASK_MAX_HEADER_LENGTH = 16;
export const ASK_MAX_REASON_LENGTH = 160;
/** 选项数下限为 1：单项问仅用于「确认 AI 的推断」，真正的选择分歧仍应给 2-4 项 */
export const ASK_MIN_OPTIONS = 1;
export const ASK_MAX_OPTIONS = 4;

/** 系统保留标签：模型不得自造（core.ts:13-20） */
export const askReservedLabels = ["Other", "Type something.", "Chat about this", "Discuss this…", "Next →"] as const;

export const askUserQuestionOptionSchema = z
  .object({
    label: z.string().min(1).max(ASK_MAX_LABEL_LENGTH),
    description: z.string().min(1),
    /** 并排比较用的 markdown 预览；单选用 */
    preview: z.string().nullish(),
    /** 仅推荐项填写，一句话理由 */
    recommendedReason: z.string().max(ASK_MAX_REASON_LENGTH).nullish(),
  })
  .strict();
export type AskUserQuestionOption = z.infer<typeof askUserQuestionOptionSchema>;

export const askUserQuestionItemSchema = z
  .object({
    question: z.string().min(1),
    header: z.string().min(1).max(ASK_MAX_HEADER_LENGTH),
    options: z.array(askUserQuestionOptionSchema).min(ASK_MIN_OPTIONS).max(ASK_MAX_OPTIONS),
    multiSelect: z.boolean().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    const reserved = new Set<string>(askReservedLabels);
    const seen = new Set<string>();
    item.options.forEach((option, index) => {
      if (reserved.has(option.label)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "label"],
          message: `选项标签为系统保留值，不得自造：${askReservedLabels.join(" / ")}`,
        });
      }
      if (seen.has(option.label)) {
        ctx.addIssue({ code: "custom", path: ["options", index, "label"], message: `同一问题内选项标签重复：${option.label}` });
      }
      seen.add(option.label);
    });
  });
export type AskUserQuestionItem = z.infer<typeof askUserQuestionItemSchema>;

export const askUserQuestionArgsSchema = z
  .object({
    questions: z.array(askUserQuestionItemSchema).min(1),
  })
  .strict()
  .superRefine((args, ctx) => {
    const seen = new Set<string>();
    args.questions.forEach((item, index) => {
      if (seen.has(item.question)) {
        ctx.addIssue({ code: "custom", path: ["questions", index, "question"], message: "问题文本在同一次调用内必须唯一" });
      }
      seen.add(item.question);
    });
  });
export type AskUserQuestionArgs = z.infer<typeof askUserQuestionArgsSchema>;

// ── 二、用户回答（结果形状，对齐 core.ts:53-66） ──

/** discuss 的原因：问题不清楚 / 与主题无关 / 需要更多上下文（core.ts:41） */
export const discussReasonValues = ["unclear", "irrelevant", "context"] as const;
export type DiscussReason = (typeof discussReasonValues)[number];

/**
 * 答案的四种形态：
 * - option：点了某个选项
 * - custom：用「Other」自由输入
 * - multi：多选（可叠加自由输入）
 * - discuss：要求先讨论这一题再重问（与整卷 deferred 不同，不得归并）
 */
export const answerKindValues = ["option", "custom", "multi", "discuss"] as const;

export const askUserQuestionAnswerSchema = z
  .object({
    questionIndex: z.number().int().nonnegative(),
    question: z.string().min(1),
    kind: z.enum(answerKindValues),
    answer: z.string().nullable(),
    selected: z.array(z.string()).nullish(),
    notes: z.string().nullish(),
    preview: z.string().nullish(),
    /** 文件预览与 diff 前态：类型保留以对齐上游，第一阶段禁用（业务层拒绝） */
    previewFile: z.string().nullish(),
    previewBefore: z.string().nullish(),
    reason: z.enum(discussReasonValues).nullish(),
  })
  .strict()
  .superRefine((answer, ctx) => {
    if (answer.kind === "discuss" && !answer.reason) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "kind=discuss 时必须给出 reason" });
    }
    if (answer.kind !== "discuss" && answer.reason) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "reason 仅在 kind=discuss 时允许" });
    }
    if (answer.kind === "option" && !answer.answer) {
      ctx.addIssue({ code: "custom", path: ["answer"], message: "kind=option 时必须给出所选标签" });
    }
    if (answer.kind === "multi" && (answer.selected ?? []).length === 0 && !answer.answer) {
      ctx.addIssue({ code: "custom", path: ["selected"], message: "kind=multi 时至少选中一项或给出自由输入" });
    }
  });
export type AskUserQuestionAnswer = z.infer<typeof askUserQuestionAnswerSchema>;

export const askUserQuestionResultSchema = z
  .object({
    answers: z.array(askUserQuestionAnswerSchema),
    cancelled: z.boolean(),
  })
  .strict();
export type AskUserQuestionResult = z.infer<typeof askUserQuestionResultSchema>;

/**
 * 答案内容指纹：用于幂等判重（同一 question_id 提交相同答案 vs 不同答案）。
 * 规范化规则：按 questionIndex 升序，忽略 notes 之外的空串差异，JSON 键序固定。
 * 纯函数，供调用方在写盘前计算。
 */
export function answerContentHash(result: AskUserQuestionResult): string {
  const normalized = {
    cancelled: result.cancelled,
    answers: [...result.answers]
      .sort((a, b) => a.questionIndex - b.questionIndex)
      .map((a) => ({
        i: a.questionIndex,
        kind: a.kind,
        answer: a.answer ?? "",
        selected: [...(a.selected ?? [])].sort(),
        notes: a.notes ?? "",
        reason: a.reason ?? "",
      })),
  };
  // 契约层不引入 node:crypto：由调用方用本函数产出的规范化字符串计算 sha256
  return JSON.stringify(normalized);
}

// ── 三、答案历史记录（answers.json 的唯一事实源） ──

export const answerRecordIdPattern = /^ANS-\d{6}$/;

export const answerRecordSchema = z
  .object({
    answer_record_id: z.string().regex(answerRecordIdPattern, "answer_record_id 形如 ANS-000001"),
    question_id: z.string().min(1),
    change_id: z.string().regex(/^CHG-\d{3}$/),
    /** 答案本体只在这里出现一次 */
    result: askUserQuestionResultSchema,
    /** 内容指纹：由 answerContentHash 产出后算 sha256 */
    answer_hash: sha256Schema,
    submitted_at: z.string().datetime(),
    /** 提交者标识（本地工作台单人，仍显式记录以便审计） */
    submitted_by: z.string().min(1),
  })
  .strict();
export type AnswerRecord = z.infer<typeof answerRecordSchema>;

// ── 四、恢复租约（fencing token，防双 Worker） ──

export const resumeLeaseSchema = z
  .object({
    /** 当前持有租约的 Worker 标识 */
    lease_owner: z.string().min(1),
    /** 单调递增 fencing token：所有状态更新必须验证它未被后续租约超越 */
    lease_token: z.number().int().positive(),
    lease_until: z.string().datetime(),
  })
  .strict();
export type ResumeLease = z.infer<typeof resumeLeaseSchema>;

// ── 五、PendingQuestion 状态机 ──

export const pendingQuestionStatusValues = [
  "pending", // 等待用户回答
  "answered", // 答案已持久化，待恢复执行
  "resuming", // Runtime 正在恢复（持租约）
  "completed", // 恢复执行成功
  "cancelled", // 用户取消
  "stale", // 版本不兼容或不可恢复
] as const;
export type PendingQuestionStatus = (typeof pendingQuestionStatusValues)[number];

/** 合法状态转移；终态不接受任何转入 */
export const pendingQuestionTransitions: Readonly<Record<PendingQuestionStatus, readonly PendingQuestionStatus[]>> = {
  pending: ["answered", "cancelled", "stale"],
  answered: ["resuming", "cancelled", "stale"],
  // resuming 回到 answered：租约过期但答案仍在，重新排队；回到 stale：快照不兼容
  resuming: ["completed", "answered", "stale"],
  completed: [],
  cancelled: [],
  stale: [],
};

export function canTransitionPending(from: PendingQuestionStatus, to: PendingQuestionStatus): boolean {
  return pendingQuestionTransitions[from].includes(to);
}

/** 终态：不得再次执行 */
export function isTerminalPendingStatus(status: PendingQuestionStatus): boolean {
  return pendingQuestionTransitions[status].length === 0;
}

export const pendingQuestionSchema = z
  .object({
    question_id: z.string().regex(/^PQ-[A-Za-z0-9_-]+-\d+$/, "question_id 形如 PQ-<session>-1"),
    change_id: z.string().regex(/^CHG-\d{3}$/, "change_id 形如 CHG-001"),
    session_id: z.string().min(1).max(40),
    /** 原始 OpenAI tool_call.id，恢复时回填 tool result 用 */
    tool_call_id: z.string().min(1),
    questions: z.array(askUserQuestionItemSchema).min(1),
    status: z.enum(pendingQuestionStatusValues),
    /** 单调递增修订号：每次状态变更 +1，与 lease_token 一起构成 CAS 依据 */
    revision: z.number().int().nonnegative(),
    lease: resumeLeaseSchema.nullish(),
    /** 答案只存引用；本体在 answers.json 的 AnswerRecord 里 */
    answer_record_id: z.string().regex(answerRecordIdPattern).nullish(),
    answer_hash: sha256Schema.nullish(),
    /** 对话快照文件相对路径（相对 .rule-studio）；快照必须已包含 assistant tool_calls */
    messages_path: z.string().min(1),
    /** 恒定 true：防止实现方误把「未包含 assistant 调用」的快照写进来（恢复时会重复追加） */
    snapshot_has_assistant_call: z.literal(true),
    schema_version: z.number().int().positive(),
    code_version: z.string().min(1),
    created_at: z.string().datetime(),
    answered_at: z.string().datetime().nullish(),
    completed_at: z.string().datetime().nullish(),
    stale_reason: z.string().min(1).nullish(),
    /** 变体名：便于按变体检索，不参与恢复逻辑 */
    target_variant: z.string().regex(variantPattern),
  })
  .strict()
  .superRefine((q, ctx) => {
    const need = (field: "lease" | "answer_record_id" | "answer_hash" | "answered_at" | "completed_at" | "stale_reason") => {
      if (q[field] == null) ctx.addIssue({ code: "custom", path: [field], message: `status=${q.status} 时 ${field} 必填` });
    };
    const forbid = (field: "lease" | "stale_reason") => {
      if (q[field] != null) ctx.addIssue({ code: "custom", path: [field], message: `status=${q.status} 时不得携带 ${field}` });
    };

    // 答案是否已确定：answered 之后必须有答案记录（cancelled 例外，用户可能整卷取消）
    const answerSettled = q.status === "answered" || q.status === "resuming" || q.status === "completed";
    if (answerSettled) {
      need("answer_record_id");
      need("answer_hash");
      need("answered_at");
    }

    switch (q.status) {
      case "pending":
        forbid("lease");
        break;
      case "answered":
        forbid("lease");
        break;
      case "resuming":
        need("lease");
        break;
      case "completed":
        forbid("lease");
        need("completed_at");
        break;
      case "cancelled":
        forbid("lease");
        break;
      case "stale":
        forbid("lease");
        need("stale_reason");
        break;
    }
  });
export type PendingQuestion = z.infer<typeof pendingQuestionSchema>;

// ── 六、CAS 写入判定（纯函数，实现层据此决定是否落盘） ──

export interface LeaseWriteAttempt {
  lease_token: number;
  revision: number;
}

/**
 * 是否接受一次带租约的写入。
 * 规则：fencing token 严格大于当前持有者，且 revision 严格递增；
 * 旧 Worker 晚完成（token 已被超越）→ 拒绝，不覆盖新 Worker 的结果。
 */
export function acceptsLeaseWrite(current: PendingQuestion, attempt: LeaseWriteAttempt): boolean {
  const currentToken = current.lease?.lease_token ?? 0;
  return attempt.lease_token > currentToken && attempt.revision > current.revision;
}

/** 租约是否过期（按调用方给的当前时刻判断，契约为纯函数） */
export function isLeaseExpired(lease: ResumeLease | null | undefined, nowIso: string): boolean {
  if (!lease) return true;
  return Date.parse(lease.lease_until) <= Date.parse(nowIso);
}

/**
 * 终态写入（completed / cancelled / stale）是否被接受。
 *
 * 关键：终态不能带租约（Schema 约束），但清空租约本身不能成为绕开 fencing 的后门。
 * 若当前状态正被某个 Worker 持约（status=resuming 且有 lease），
 * 终态写入必须出示 >= 当前 token 的凭据；否则旧 Worker 晚完成会覆盖新 Worker 的结果。
 *
 * 用 >=（而非 >）：Worker 结束自己的租约是合法的。
 */
export function acceptsTerminalWrite(current: PendingQuestion, presentedToken: number | undefined): boolean {
  if (!current.lease) return true; // 无人持租约，任何状态推进只看 revision
  return presentedToken != null && presentedToken >= current.lease.lease_token;
}

/** 启动时应当自动重新排队的条目：answered 全部 + 租约过期的 resuming */
export function needsResume(question: PendingQuestion, nowIso: string): boolean {
  if (question.status === "answered") return true;
  if (question.status === "resuming") return isLeaseExpired(question.lease, nowIso);
  return false;
}

// ── 七、重复提交分类（幂等与冲突拒绝） ──

export const answerSubmissionOutcomeValues = [
  "accepted", // 首次提交，接受
  "duplicate_same", // 相同答案重复提交，返回当前状态，不重复续跑
  "conflict", // 相同 question_id 提交了不同答案，拒绝（409）
  "terminal", // 已 completed / cancelled / stale，不得再执行
] as const;
export type AnswerSubmissionOutcome = (typeof answerSubmissionOutcomeValues)[number];

export function classifyAnswerSubmission(
  current: PendingQuestion,
  incomingHash: string,
): AnswerSubmissionOutcome {
  if (isTerminalPendingStatus(current.status)) return "terminal";
  if (current.answer_hash == null) return "accepted";
  return current.answer_hash === incomingHash ? "duplicate_same" : "conflict";
}

/** 唯一工具调用约束：提问必须是本轮唯一的 tool_call（否则整轮拒绝，不留孤儿 tool_call） */
export function isAskOnlyToolBatch(toolCallNames: readonly string[], askToolName = "ask_user_question"): boolean {
  return toolCallNames.length === 1 && toolCallNames[0] === askToolName;
}
