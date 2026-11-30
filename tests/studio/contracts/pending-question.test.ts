// Batch 0-A：PendingQuestion 契约测试（正反向）
// 覆盖：提问参数校验、答案形态校验、六态状态机联动、租约 CAS、幂等分类、唯一工具约束
import { describe, it, expect } from "vitest";
import {
  acceptsLeaseWrite,
  answerContentHash,
  askUserQuestionArgsSchema,
  askUserQuestionAnswerSchema,
  classifyAnswerSubmission,
  canTransitionPending,
  isAskOnlyToolBatch,
  isLeaseExpired,
  isTerminalPendingStatus,
  needsResume,
  pendingQuestionSchema,
  type PendingQuestion,
} from "../../../packages/kb-domain/src/contracts/pending-question.ts";

const H = "c".repeat(64);

const validQuestion = {
  question: "萧山的翻财神是否沿用白板财神？",
  header: "财神",
  options: [
    { label: "沿用白板", description: "与杭州一致，白板固定为财神" },
    { label: "翻财神", description: "按翻牌确定本局财神" },
  ],
};

const basePending: PendingQuestion = {
  question_id: "PQ-AS-abc123-1",
  change_id: "CHG-001",
  session_id: "AS-abc123",
  tool_call_id: "call_001",
  questions: [validQuestion],
  status: "pending",
  revision: 1,
  messages_path: "changes/active/CHG-001/pending/PQ-AS-abc123-1.messages.json",
  snapshot_has_assistant_call: true,
  schema_version: 1,
  code_version: "0.1.0",
  created_at: "2026-11-30T10:00:00.000Z",
  target_variant: "xiaoshan",
};

const lease = { lease_owner: "worker-a", lease_token: 2, lease_until: "2026-11-30T10:05:00.000Z" };

describe("提问参数契约", () => {
  it("合法提问通过", () => {
    const r = askUserQuestionArgsSchema.safeParse({ questions: [validQuestion] });
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("单选问（1 个选项）允许，用于确认 AI 推断", () => {
    const single = { ...validQuestion, options: [{ label: "推断正确", description: "AI 判断成立" }] };
    expect(askUserQuestionArgsSchema.safeParse({ questions: [single] }).success).toBe(true);
  });

  it("0 个选项拒绝", () => {
    const bad = { ...validQuestion, options: [] };
    expect(askUserQuestionArgsSchema.safeParse({ questions: [bad] }).success).toBe(false);
  });

  it("5 个选项拒绝（上限 4）", () => {
    const bad = {
      ...validQuestion,
      options: Array.from({ length: 5 }, (_, i) => ({ label: `选项${i}`, description: "d" })),
    };
    expect(askUserQuestionArgsSchema.safeParse({ questions: [bad] }).success).toBe(false);
  });

  it("自造保留标签被拒（Other / Discuss this…）", () => {
    for (const label of ["Other", "Discuss this…", "Chat about this", "Next →", "Type something."]) {
      const bad = { ...validQuestion, options: [{ label, description: "d" }, { label: "正常", description: "d" }] };
      expect(askUserQuestionArgsSchema.safeParse({ questions: [bad] }).success, label).toBe(false);
    }
  });

  it("同题选项标签重复被拒", () => {
    const bad = {
      ...validQuestion,
      options: [{ label: "A", description: "d" }, { label: "A", description: "d" }],
    };
    expect(askUserQuestionArgsSchema.safeParse({ questions: [bad] }).success).toBe(false);
  });

  it("header 超 16 字符被拒", () => {
    expect(askUserQuestionArgsSchema.safeParse({ questions: [{ ...validQuestion, header: "x".repeat(17) }] }).success).toBe(false);
  });
});

describe("答案形态契约", () => {
  const base = { questionIndex: 0, question: "q", answer: null };

  it("discuss 必须带 reason", () => {
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "discuss" }).success).toBe(false);
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "discuss", reason: "unclear" }).success).toBe(true);
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "discuss", reason: "context" }).success).toBe(true);
  });

  it("非 discuss 不得带 reason", () => {
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "option", answer: "A", reason: "unclear" }).success).toBe(false);
  });

  it("option 必须给出所选标签", () => {
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "option" }).success).toBe(false);
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "option", answer: "A" }).success).toBe(true);
  });

  it("multi 至少选中一项或给自由输入", () => {
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "multi", selected: [] }).success).toBe(false);
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "multi", selected: ["A"] }).success).toBe(true);
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "multi", answer: "自定义" }).success).toBe(true);
  });

  it("custom 允许 answer 为文本", () => {
    expect(askUserQuestionAnswerSchema.safeParse({ ...base, kind: "custom", answer: "自己的答案" }).success).toBe(true);
  });
});

describe("PendingQuestion 状态与字段联动", () => {
  it("pending 不携带租约与答案记录", () => {
    expect(pendingQuestionSchema.safeParse(basePending).success).toBe(true);
    expect(pendingQuestionSchema.safeParse({ ...basePending, lease }).success).toBe(false);
  });

  it("resuming 必须持有租约", () => {
    const resuming = { ...basePending, status: "resuming", revision: 3 };
    expect(pendingQuestionSchema.safeParse(resuming).success).toBe(false);
    expect(
      pendingQuestionSchema.safeParse({
        ...resuming,
        lease,
        answer_record_id: "ANS-000001",
        answer_hash: H,
        answered_at: "2026-11-30T10:01:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("answered 之后必须带答案记录、指纹与时间", () => {
    const answered = { ...basePending, status: "answered", revision: 2 };
    expect(pendingQuestionSchema.safeParse(answered).success).toBe(false);
    expect(
      pendingQuestionSchema.safeParse({ ...answered, answer_record_id: "ANS-000001", answer_hash: H, answered_at: "2026-11-30T10:01:00.000Z" })
        .success,
    ).toBe(true);
  });

  it("completed 必须有 completed_at", () => {
    const completed = {
      ...basePending,
      status: "completed",
      revision: 4,
      answer_record_id: "ANS-000001",
      answer_hash: H,
      answered_at: "2026-11-30T10:01:00.000Z",
    };
    expect(pendingQuestionSchema.safeParse(completed).success).toBe(false);
    expect(pendingQuestionSchema.safeParse({ ...completed, completed_at: "2026-11-30T10:02:00.000Z" }).success).toBe(true);
  });

  it("stale 必须给出原因，且不得带租约", () => {
    const stale = { ...basePending, status: "stale", revision: 2 };
    expect(pendingQuestionSchema.safeParse(stale).success).toBe(false);
    expect(pendingQuestionSchema.safeParse({ ...stale, stale_reason: "schema_version 不兼容" }).success).toBe(true);
    expect(pendingQuestionSchema.safeParse({ ...stale, stale_reason: "x", lease }).success).toBe(false);
  });

  it("snapshot_has_assistant_call 只能是 true（否则恢复会重复追加）", () => {
    expect(pendingQuestionSchema.safeParse({ ...basePending, snapshot_has_assistant_call: false }).success).toBe(false);
  });

  it("question_id / change_id 形状校验", () => {
    expect(pendingQuestionSchema.safeParse({ ...basePending, question_id: "PQ-bad" }).success).toBe(false);
    expect(pendingQuestionSchema.safeParse({ ...basePending, change_id: "CHG-1" }).success).toBe(false);
  });
});

describe("状态机转移", () => {
  it("合法转移", () => {
    expect(canTransitionPending("pending", "answered")).toBe(true);
    expect(canTransitionPending("answered", "resuming")).toBe(true);
    expect(canTransitionPending("resuming", "completed")).toBe(true);
    expect(canTransitionPending("resuming", "answered")).toBe(true); // 租约过期回到待恢复
  });

  it("终态不接受任何转入", () => {
    for (const terminal of ["completed", "cancelled", "stale"] as const) {
      expect(isTerminalPendingStatus(terminal)).toBe(true);
      for (const target of ["pending", "answered", "resuming", "completed"] as const) {
        expect(canTransitionPending(terminal, target), `${terminal}->${target}`).toBe(false);
      }
    }
  });

  it("不得跳步（pending 不能直接 completed）", () => {
    expect(canTransitionPending("pending", "completed")).toBe(false);
    expect(canTransitionPending("pending", "resuming")).toBe(false);
  });
});

describe("租约 fencing（防双 Worker）", () => {
  const resuming: PendingQuestion = {
    ...basePending,
    status: "resuming",
    revision: 3,
    lease,
    answer_record_id: "ANS-000001",
    answer_hash: H,
    answered_at: "2026-11-30T10:01:00.000Z",
  };

  it("更大 token + 更大 revision 接受", () => {
    expect(acceptsLeaseWrite(resuming, { lease_token: 3, revision: 4 })).toBe(true);
  });

  it("旧 Worker 晚完成被拒（token 已被超越）", () => {
    expect(acceptsLeaseWrite(resuming, { lease_token: 2, revision: 4 })).toBe(false);
    expect(acceptsLeaseWrite(resuming, { lease_token: 1, revision: 4 })).toBe(false);
  });

  it("token 更大但 revision 不递增也拒绝", () => {
    expect(acceptsLeaseWrite(resuming, { lease_token: 3, revision: 3 })).toBe(false);
  });

  it("租约过期判定", () => {
    expect(isLeaseExpired(lease, "2026-11-30T10:04:00.000Z")).toBe(false);
    expect(isLeaseExpired(lease, "2026-11-30T10:05:00.000Z")).toBe(true);
    expect(isLeaseExpired(lease, "2026-11-30T10:06:00.000Z")).toBe(true);
    expect(isLeaseExpired(null, "2026-11-30T10:06:00.000Z")).toBe(true);
  });

  it("启动扫描：answered 全部重排，resuming 仅在租约过期时重排", () => {
    const answered = { ...basePending, status: "answered" as const, answer_record_id: "ANS-000001", answer_hash: H, answered_at: "2026-11-30T10:01:00.000Z" };
    expect(needsResume(answered, "2026-11-30T10:02:00.000Z")).toBe(true);
    expect(needsResume(resuming, "2026-11-30T10:04:00.000Z")).toBe(false);
    expect(needsResume(resuming, "2026-11-30T10:06:00.000Z")).toBe(true);
    expect(needsResume(basePending, "2026-11-30T10:06:00.000Z")).toBe(false);
  });
});

describe("重复提交分类（幂等与冲突）", () => {
  const answered: PendingQuestion = {
    ...basePending,
    status: "answered",
    revision: 2,
    answer_record_id: "ANS-000001",
    answer_hash: H,
    answered_at: "2026-11-30T10:01:00.000Z",
  };

  it("首次提交接受", () => {
    expect(classifyAnswerSubmission(basePending, H)).toBe("accepted");
  });

  it("相同答案重复提交 → duplicate_same（不重复续跑）", () => {
    expect(classifyAnswerSubmission(answered, H)).toBe("duplicate_same");
  });

  it("不同答案 → conflict（拒绝，不静默覆盖）", () => {
    expect(classifyAnswerSubmission(answered, "d".repeat(64))).toBe("conflict");
  });

  it("终态一律 terminal", () => {
    for (const status of ["completed", "cancelled", "stale"] as const) {
      const q = pendingQuestionSchema.parse({
        ...basePending,
        status,
        revision: 5,
        ...(status === "completed" ? { answer_record_id: "ANS-000001", answer_hash: H, answered_at: "2026-11-30T10:01:00.000Z", completed_at: "2026-11-30T10:02:00.000Z" } : {}),
        ...(status === "stale" ? { stale_reason: "不兼容" } : {}),
      });
      expect(classifyAnswerSubmission(q, H), status).toBe("terminal");
    }
  });
});

describe("唯一工具调用约束", () => {
  it("只有 ask_user_question 才合法", () => {
    expect(isAskOnlyToolBatch(["ask_user_question"])).toBe(true);
  });

  it("同轮含其它工具一律拒绝（避免孤儿 tool_call）", () => {
    expect(isAskOnlyToolBatch(["search_rules", "ask_user_question"])).toBe(false);
    expect(isAskOnlyToolBatch(["ask_user_question", "get_config"])).toBe(false);
    expect(isAskOnlyToolBatch([])).toBe(false);
  });
});

describe("答案内容指纹", () => {
  it("相同答案不同顺序产出同一规范化串", () => {
    const a = answerContentHash({
      cancelled: false,
      answers: [
        { questionIndex: 1, question: "q1", kind: "option", answer: "B" },
        { questionIndex: 0, question: "q0", kind: "option", answer: "A" },
      ],
    });
    const b = answerContentHash({
      cancelled: false,
      answers: [
        { questionIndex: 0, question: "q0", kind: "option", answer: "A" },
        { questionIndex: 1, question: "q1", kind: "option", answer: "B" },
      ],
    });
    expect(a).toBe(b);
  });

  it("不同答案产出不同串", () => {
    const a = answerContentHash({ cancelled: false, answers: [{ questionIndex: 0, question: "q", kind: "option", answer: "A" }] });
    const b = answerContentHash({ cancelled: false, answers: [{ questionIndex: 0, question: "q", kind: "option", answer: "B" }] });
    expect(a).not.toBe(b);
  });

  it("multi 的 selected 顺序不影响指纹", () => {
    const a = answerContentHash({ cancelled: false, answers: [{ questionIndex: 0, question: "q", kind: "multi", answer: null, selected: ["A", "B"] }] });
    const b = answerContentHash({ cancelled: false, answers: [{ questionIndex: 0, question: "q", kind: "multi", answer: null, selected: ["B", "A"] }] });
    expect(a).toBe(b);
  });
});
