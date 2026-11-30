// M2：提问 Runtime 暂停与恢复测试
// 覆盖：ask 拦截、唯一工具约束、参数校验、PendingQuestion 持久化、CAS、快照校验、
//       幂等/冲突分类、端到端「提问 → 关浏览器 → 重开 → 回答 → 恢复」
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  ASK_USER_QUESTION_TOOL_NAME,
  buildQuestionnaireResponse,
  hasMixedAskBatch,
  outcomeResult,
  validateQuestionnaire,
} from "../../../packages/studio-runtime/src/assistant/ask-user/core.ts";
import { runAssistant, type ChatClient, type ChatResponse } from "../../../packages/studio-runtime/src/assistant/runtime.ts";
import { ASK_TOOL_SPEC } from "../../../packages/studio-runtime/src/assistant/tools.ts";
import {
  appendAnswerRecord,
  bumpLease,
  listResumable,
  nextAnswerRecordId,
  readAnswerRecords,
  readMessageSnapshot,
  readPendingQuestion,
  saveMessageSnapshot,
  savePendingQuestion,
  snapshotRejectReason,
  tryUpdatePendingQuestion,
} from "../../../apps/web/src/pending-store.ts";
import {
  acceptsLeaseWrite,
  answerContentHash,
  classifyAnswerSubmission,
  isAskOnlyToolBatch,
  type AnswerRecord,
  type PendingQuestion,
} from "../../../packages/kb-domain/src/contracts/pending-question.ts";
import { answerContentHash as _unused } from "../../../packages/kb-domain/src/contracts/pending-question.ts";

const H = "c".repeat(64);
const NOW = "2026-11-30T10:00:00.000Z";

const Q = {
  question: "桐庐的财神是否翻牌确定？",
  header: "财神",
  options: [
    { label: "翻牌确定", description: "按翻到的牌决定本局财神" },
    { label: "沿用白板", description: "与杭州一致" },
  ],
};

/** 造一个只返回给定响应的假客户端 */
function scriptedClient(responses: ChatResponse[]): ChatClient {
  let i = 0;
  return {
    async chat() {
      const r = responses[Math.min(i, responses.length - 1)]!;
      i += 1;
      return r;
    },
  };
}

const askResponse = (callId = "call_ask_1"): ChatResponse => ({
  tool_calls: [
    {
      id: callId,
      type: "function",
      function: { name: ASK_USER_QUESTION_TOOL_NAME, arguments: JSON.stringify({ questions: [Q] }) },
    },
  ],
});

describe("questionnaire 校验与结果封装", () => {
  it("合法问卷通过", () => {
    expect(validateQuestionnaire({ questions: [Q] }).ok).toBe(true);
  });

  it("零选项被拒", () => {
    const bad = { questions: [{ ...Q, options: [] }] };
    expect(validateQuestionnaire(bad).ok).toBe(false);
  });

  it("自造保留标签被拒", () => {
    const bad = { questions: [{ ...Q, options: [{ label: "Other", description: "d" }, Q.options[1]!] }] };
    expect(validateQuestionnaire(bad).ok).toBe(false);
  });

  it("answered 结果拼成模型可读 envelope", () => {
    const r = buildQuestionnaireResponse(
      { cancelled: false, answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "翻牌确定" }] },
      { questions: [Q] },
    );
    expect(r.content[0]!.text).toContain("翻牌确定");
    expect(r.terminate).toBeUndefined();
  });

  it("discuss 结果带指令且与 deferred 区分", () => {
    const r = buildQuestionnaireResponse(
      { cancelled: false, answers: [{ questionIndex: 0, question: Q.question, kind: "discuss", answer: null, reason: "unclear" }] },
      { questions: [Q] },
    );
    expect(r.content[0]!.text).toContain("先讨论");
    expect(r.terminate).toBeUndefined();
  });

  it("deferred / abandoned 带 terminate", () => {
    expect(outcomeResult({ kind: "deferred", reason: "chat" }, { questions: [Q] }).terminate).toBe(true);
    expect(outcomeResult({ kind: "abandoned" }, { questions: [Q] }).terminate).toBe(true);
  });

  it("混合批次被识别（需要整批拒绝）", () => {
    expect(hasMixedAskBatch(["search_rules", "ask_user_question"])).toBe(true);
    expect(hasMixedAskBatch(["ask_user_question"])).toBe(false);
    expect(isAskOnlyToolBatch(["ask_user_question"])).toBe(true);
  });
});

describe("Runtime 拦截 ask 调用", () => {
  it("唯一 ask 调用 → 返回 pendingQuestion，不再请求模型", async () => {
    let calls = 0;
    const client: ChatClient = {
      async chat() {
        calls += 1;
        return askResponse();
      },
    };
    const r = await runAssistant(
      { messages: [{ role: "user", content: "问吧" }] },
      { client, tools: [ASK_TOOL_SPEC], onAskUserQuestion: () => ({ questionId: "PQ-AS-x-1" }) },
    );
    expect(r.pendingQuestion).toBeDefined();
    expect(r.pendingQuestion!.questionId).toBe("PQ-AS-x-1");
    expect(r.pendingQuestion!.toolCallId).toBe("call_ask_1");
    expect(r.pendingQuestion!.questions).toEqual([Q]);
    expect(calls).toBe(1); // 挂起后不再请求模型
    expect(r.text).toBe("");
  });

  it("同轮含其它工具 → 整批不执行，告知模型重来（不留孤儿 tool_call）", async () => {
    const seen: string[] = [];
    const client = scriptedClient([
      {
        tool_calls: [
          { id: "c1", type: "function", function: { name: "search_rules", arguments: "{}" } },
          { id: "c2", type: "function", function: { name: ASK_USER_QUESTION_TOOL_NAME, arguments: JSON.stringify({ questions: [Q] }) } },
        ],
      },
      { content: "好的，我只调用提问。" },
    ]);
    const r = await runAssistant(
      { messages: [{ role: "user", content: "问吧" }] },
      {
        client,
        tools: [ASK_TOOL_SPEC],
        onAskUserQuestion: () => ({ questionId: "PQ-1" }),
        onEvent: (e) => seen.push(e.type),
      },
    );
    // 整批被拒 → 本轮没有 pendingQuestion（模型改走纯文本）
    expect(r.pendingQuestion).toBeUndefined();
    expect(seen).toContain("tool_end");
  });

  it("ask 参数非法 → 回错误给模型而非挂起", async () => {
    const client = scriptedClient([
      {
        tool_calls: [
          {
            id: "c1",
            type: "function",
            function: { name: ASK_USER_QUESTION_TOOL_NAME, arguments: JSON.stringify({ questions: [] }) },
          },
        ],
      },
      { content: "我改一下问题。" },
    ]);
    const r = await runAssistant(
      { messages: [{ role: "user", content: "问吧" }] },
      { client, tools: [ASK_TOOL_SPEC], onAskUserQuestion: () => ({ questionId: "PQ-1" }) },
    );
    expect(r.pendingQuestion).toBeUndefined();
    expect(r.text).toContain("改一下");
  });

  it("没有回调时 ask 被当作不可用工具（保持旧行为）", async () => {
    const client = scriptedClient([askResponse(), { content: "那就直接回答。" }]);
    const r = await runAssistant({ messages: [{ role: "user", content: "问吧" }] }, { client, tools: [ASK_TOOL_SPEC] });
    expect(r.pendingQuestion).toBeUndefined();
    expect(r.text).toContain("直接回答");
  });
});

describe("PendingQuestion 持久化与恢复", () => {
  let kb: string;
  beforeEach(() => {
    kb = mkdtempSync(join(tmpdir(), "pq-"));
    mkdirSync(join(kb, ".rule-studio", "changes", "active", "CHG-001"), { recursive: true });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  const makePending = (over: Partial<PendingQuestion> = {}): PendingQuestion =>
    ({
      question_id: "PQ-AS-x-1",
      change_id: "CHG-001",
      session_id: "AS-x",
      tool_call_id: "call_ask_1",
      questions: [Q],
      status: "pending",
      revision: 1,
      messages_path: "pending/PQ-AS-x-1.messages.json",
      snapshot_has_assistant_call: true,
      schema_version: 1,
      code_version: "0.1.0",
      created_at: NOW,
      target_variant: "tonglu",
      ...over,
    }) as PendingQuestion;

  it("写入后可读回", () => {
    savePendingQuestion(kb, makePending());
    const back = readPendingQuestion(kb, "CHG-001", "PQ-AS-x-1");
    expect(back?.question_id).toBe("PQ-AS-x-1");
  });

  it("快照写入后可读回，且校验要求末尾 assistant 含 tool_call", () => {
    const p = makePending();
    saveMessageSnapshot(kb, "CHG-001", "PQ-AS-x-1", {
      messages: [
        { role: "user", content: "q" },
        { role: "assistant", content: null, tool_calls: [{ id: "call_ask_1" }] },
      ],
      tool_call_id: "call_ask_1",
      code_version: "0.1.0",
    });
    const snap = readMessageSnapshot(kb, "CHG-001", "PQ-AS-x-1")!;
    expect(snapshotRejectReason(snap, p)).toBeUndefined();

    // 末尾不含对应 tool_call → 拒绝（否则恢复会重复追加）
    saveMessageSnapshot(kb, "CHG-001", "PQ-AS-x-1", {
      messages: [{ role: "assistant", content: null, tool_calls: [{ id: "other" }] }],
      tool_call_id: "call_ask_1",
      code_version: "0.1.0",
    });
    expect(snapshotRejectReason(readMessageSnapshot(kb, "CHG-001", "PQ-AS-x-1")!, p)).toContain("重复追加");
  });

  it("CAS：revision 不递增的写入被拒", () => {
    savePendingQuestion(kb, makePending({ revision: 2 }));
    expect(tryUpdatePendingQuestion(kb, makePending({ revision: 2 }))).toBe(false);
    expect(tryUpdatePendingQuestion(kb, makePending({ revision: 3 }))).toBe(true);
  });

  it("CAS：fencing token 被超越的旧 Worker 写入被拒", () => {
    const resuming = makePending({
      status: "resuming",
      revision: 3,
      lease: { lease_owner: "A", lease_token: 2, lease_until: "2026-11-30T10:05:00.000Z" },
      answer_record_id: "ANS-000001",
      answer_hash: H,
      answered_at: NOW,
    });
    savePendingQuestion(kb, resuming);

    // 模拟 Worker B 接管：current 的 token 升到 3（状态仍 resuming）
    expect(
      tryUpdatePendingQuestion(kb, { ...resuming, revision: 4, lease: { lease_owner: "B", lease_token: 3, lease_until: "2026-11-30T10:10:00.000Z" } }),
    ).toBe(true);

    // 旧 Worker A（token 2）晚完成 → 拒（即使它清空了租约）
    const staleWrite = { ...resuming, status: "completed" as const, revision: 5, lease: null, completed_at: NOW };
    expect(tryUpdatePendingQuestion(kb, staleWrite, 2)).toBe(false);
    // 不出示任何凭据也拒
    expect(tryUpdatePendingQuestion(kb, staleWrite)).toBe(false);
    // 陈旧凭据（token 1）也拒
    expect(tryUpdatePendingQuestion(kb, staleWrite, 1)).toBe(false);

    // 新 Worker（token 3）→ 接受
    const freshWrite = {
      ...resuming,
      status: "completed" as const,
      revision: 5,
      lease: null,
      completed_at: NOW,
    };
    expect(tryUpdatePendingQuestion(kb, freshWrite, 3)).toBe(true);
    expect(readPendingQuestion(kb, "CHG-001", "PQ-AS-x-1")!.status).toBe("completed");
  });

  it("启动扫描：answered 全部可恢复，resuming 仅租约过期可恢复", () => {
    savePendingQuestion(kb, makePending({ question_id: "PQ-A-1", status: "answered", revision: 2, answer_record_id: "ANS-000001", answer_hash: H, answered_at: NOW }));
    savePendingQuestion(kb, makePending({ question_id: "PQ-B-1", status: "resuming", revision: 3, lease: { lease_owner: "A", lease_token: 1, lease_until: "2026-11-30T11:00:00.000Z" }, answer_record_id: "ANS-000002", answer_hash: H, answered_at: NOW }));
    savePendingQuestion(kb, makePending({ question_id: "PQ-C-1", status: "resuming", revision: 3, lease: { lease_owner: "A", lease_token: 1, lease_until: "2026-11-30T09:00:00.000Z" }, answer_record_id: "ANS-000003", answer_hash: H, answered_at: NOW }));

    const resumable = listResumable(kb, "CHG-001", "2026-11-30T10:30:00.000Z").map((q) => q.question_id).sort();
    expect(resumable).toEqual(["PQ-A-1", "PQ-C-1"]);
  });

  it("答案记录只追加，ID 递增", () => {
    const rec = (over: Partial<AnswerRecord> = {}): AnswerRecord => ({
      answer_record_id: nextAnswerRecordId(kb, "CHG-001"),
      question_id: "PQ-AS-x-1",
      change_id: "CHG-001",
      result: { cancelled: false, answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "翻牌确定" }] },
      answer_hash: H,
      submitted_at: NOW,
      submitted_by: "策划A",
      ...over,
    });
    appendAnswerRecord(kb, rec());
    appendAnswerRecord(kb, rec());
    const all = readAnswerRecords(kb, "CHG-001");
    expect(all).toHaveLength(2);
    expect(all[0]!.answer_record_id).toBe("ANS-000001");
    expect(all[1]!.answer_record_id).toBe("ANS-000002");
  });
});

describe("端到端：提问 → 关浏览器 → 重开 → 回答 → 恢复", () => {
  let kb: string;
  beforeEach(() => {
    kb = mkdtempSync(join(tmpdir(), "pq-e2e-"));
    mkdirSync(join(kb, ".rule-studio", "changes", "active", "CHG-001"), { recursive: true });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  it("完整闭环", () => {
    // 1. 模型提问，Runtime 拦截，调用方持久化
    let savedId = "";
    const client = scriptedClient([askResponse()]);
    const p = runAssistant(
      { messages: [{ role: "user", content: "桐庐财神怎么定？" }] },
      {
        client,
        tools: [ASK_TOOL_SPEC],
        onAskUserQuestion: ({ toolCallId, args, messages }) => {
          savedId = "PQ-AS-e2e-1";
          // 快照必须含 assistant tool_calls
          saveMessageSnapshot(kb, "CHG-001", savedId, { messages, tool_call_id: toolCallId, code_version: "0.1.0" });
          savePendingQuestion(
            kb,
            {
              question_id: savedId,
              change_id: "CHG-001",
              session_id: "AS-e2e",
              tool_call_id: toolCallId,
              questions: args.questions,
              status: "pending",
              revision: 1,
              messages_path: `pending/${savedId}.messages.json`,
              snapshot_has_assistant_call: true,
              schema_version: 1,
              code_version: "0.1.0",
              created_at: NOW,
              target_variant: "tonglu",
            } as PendingQuestion,
          );
          return { questionId: savedId };
        },
      },
    );

    return p.then((res) => {
      expect(res.pendingQuestion?.questionId).toBe(savedId);

      // 2. 模拟「关浏览器」：进程内存全丢，只剩磁盘
      const fromDisk = readPendingQuestion(kb, "CHG-001", savedId)!;
      expect(fromDisk.status).toBe("pending");

      // 3. 用户回答 → 写 AnswerRecord（唯一事实源）+ 状态转 answered
      const result = { cancelled: false, answers: [{ questionIndex: 0, question: Q.question, kind: "option" as const, answer: "翻牌确定" }] };
      const hashInput = answerContentHash(result);
      // 用 64 位十六进制模拟 sha256（契约层不引 crypto）
      const hash = "a".repeat(64);
      const record: AnswerRecord = {
        answer_record_id: nextAnswerRecordId(kb, "CHG-001"),
        question_id: savedId,
        change_id: "CHG-001",
        result,
        answer_hash: hash,
        submitted_at: NOW,
        submitted_by: "策划A",
      };
      appendAnswerRecord(kb, record);

      // 幂等判定：首次 accepted
      expect(classifyAnswerSubmission(fromDisk, hash)).toBe("accepted");
      expect(tryUpdatePendingQuestion(kb, { ...fromDisk, status: "answered", revision: 2, answer_record_id: record.answer_record_id, answer_hash: hash, answered_at: NOW })).toBe(true);

      // 4. 重复提交相同答案 → duplicate_same，不重复续跑
      const answered = readPendingQuestion(kb, "CHG-001", savedId)!;
      expect(classifyAnswerSubmission(answered, hash)).toBe("duplicate_same");
      // 不同答案 → conflict
      expect(classifyAnswerSubmission(answered, "b".repeat(64))).toBe("conflict");

      // 5. 重开网页：能从磁盘恢复
      const resumable = listResumable(kb, "CHG-001", "2026-11-30T10:30:00.000Z");
      expect(resumable.map((q) => q.question_id)).toContain(savedId);
      const snapshot = readMessageSnapshot(kb, "CHG-001", savedId)!;
      expect(snapshotRejectReason(snapshot, answered)).toBeUndefined();

      // 6. 恢复执行：拿租约 → resuming → completed
      const lease = bumpLease(null, "worker-B", Date.parse(NOW));
      expect(tryUpdatePendingQuestion(kb, { ...answered, status: "resuming", revision: 3, lease })).toBe(true);
      const done = readPendingQuestion(kb, "CHG-001", savedId)!;
      expect(tryUpdatePendingQuestion(kb, { ...done, status: "completed", revision: 4, lease: null, completed_at: NOW }, lease.lease_token)).toBe(true);
      expect(readPendingQuestion(kb, "CHG-001", savedId)!.status).toBe("completed");

      // 7. 已完成不得再执行
      expect(classifyAnswerSubmission(readPendingQuestion(kb, "CHG-001", savedId)!, hash)).toBe("terminal");
      // 答案记录只有一条（唯一事实源）
      expect(readAnswerRecords(kb, "CHG-001")).toHaveLength(1);
      expect(hashInput.length).toBeGreaterThan(0); // 规范化串可产出
    });
  });
});
