// M2：提问端点测试（GET /api/assistant/pending、POST /api/assistant/answer）
// 覆盖：404、幂等、冲突、终态拒绝、快照缺失、状态推进
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { createWorkbenchServer } from "../../apps/web/src/app.ts";
import { saveMessageSnapshot, savePendingQuestion, readPendingQuestion } from "../../apps/web/src/pending-store.ts";
import type { PendingQuestion } from "../../packages/kb-domain/src/contracts/pending-question.ts";

const CSRF_HEADERS = { "content-type": "application/json", "x-rule-studio": "1" } as const;
const H = "c".repeat(64);
const CHANGE = "CHG-001";

const Q = {
  question: "桐庐财神是否翻牌确定？",
  header: "财神",
  options: [
    { label: "翻牌确定", description: "按翻到的牌决定" },
    { label: "沿用白板", description: "与杭州一致" },
  ],
};

describe("提问端点", () => {
  let kb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    kb = join(tmpdir(), `kb-ask-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "documents/xiaoshan"), { recursive: true });
    mkdirSync(join(kb, ".rule-studio", "changes", "active", CHANGE), { recursive: true });
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    base = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(kb, { recursive: true, force: true });
  });

  const makePending = (over: Partial<PendingQuestion> = {}): PendingQuestion =>
    ({
      question_id: "PQ-AS-t-1",
      change_id: CHANGE,
      session_id: "AS-t",
      tool_call_id: "call_ask_1",
      questions: [Q],
      status: "pending",
      revision: 1,
      lease: null,
      answer_record_id: null,
      answer_hash: null,
      messages_path: `pending/PQ-AS-t-1.messages.json`,
      snapshot_has_absent_check: undefined,
      snapshot_has_assistant_call: true,
      schema_version: 1,
      code_version: "0.1.0",
      created_at: new Date().toISOString(),
      answered_at: null,
      completed_at: null,
      stale_reason: null,
      target_variant: "xiaoshan",
      ...over,
    }) as unknown as PendingQuestion;

  it("GET /api/assistant/pending 列出待处理项", async () => {
    savePendingQuestion(kb, makePending());
    const res = await fetch(`${base}/api/assistant/pending`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { pending: Array<{ question_id: string; status: string }> };
    expect(data.pending).toHaveLength(1);
    expect(data.pending[0]!.question_id).toBe("PQ-AS-t-1");
    expect(data.pending[0]!.status).toBe("pending");
  });

  it("POST /api/assistant/answer 缺 question_id → 400", async () => {
    const res = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({ variant: "xiaoshan" }),
    });
    expect(res.status).toBe(400);
  });

  it("不存在的 question → 404", async () => {
    const res = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({ variant: "xiaoshan", question_id: "PQ-nope-1", answers: [] }),
    });
    expect(res.status).toBe(404);
  });

  it("缺快照 → 500 并提示重新提问", async () => {
    savePendingQuestion(kb, makePending());
    const res = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        variant: "xiaoshan",
        question_id: "PQ-AS-t-1",
        answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "翻牌确定" }],
      }),
    });
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: string }).error).toBe("snapshot_missing");
  });

  it("相同答案重复提交 → 200 duplicate（不重复续跑）", async () => {
    savePendingQuestion(kb, makePending());
    saveMessageSnapshot(kb, CHANGE, "PQ-AS-t-1", {
      messages: [
        { role: "user", content: "q" },
        { role: "assistant", content: null, tool_calls: [{ id: "call_ask_1" }] },
      ],
      tool_call_id: "call_ask_1",
      code_version: "0.1.0",
    });

    const payload = {
      variant: "xiaoshan",
      question_id: "PQ-AS-t-1",
      answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "翻牌确定" }],
    };
    // 第一次：答案落盘；恢复是否成功取决于本机是否配了可用模型
    // （200 完成 / 502 模型报错 / 503 模型不可用，三者都不该是 409）
    const first = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify(payload),
    });
    expect(first.status).not.toBe(409);
    expect(readPendingQuestion(kb, CHANGE, "PQ-AS-t-1")!.answer_hash).toBeTruthy();

    // 第二次相同答案 → duplicate
    const second = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify(payload),
    });
    expect(second.status).toBe(200);
    expect(((await second.json()) as { duplicate?: boolean }).duplicate).toBe(true);
  });

  it("不同答案 → 409 conflict", async () => {
    savePendingQuestion(kb, makePending({ status: "answered", revision: 2, answer_record_id: "ANS-000001", answer_hash: H, answered_at: new Date().toISOString() }));
    saveMessageSnapshot(kb, CHANGE, "PQ-AS-t-1", {
      messages: [{ role: "assistant", content: null, tool_calls: [{ id: "call_ask_1" }] }],
      tool_call_id: "call_ask_1",
      code_version: "0.1.0",
    });
    const res = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        variant: "xiaoshan",
        question_id: "PQ-AS-t-1",
        answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "沿用白板" }],
      }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("answer_conflict");
  });

  it("终态问题 → 409 question_closed", async () => {
    savePendingQuestion(
      kb,
      makePending({
        status: "completed",
        revision: 5,
        answer_record_id: "ANS-000001",
        answer_hash: H,
        answered_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      }),
    );
    const res = await fetch(`${base}/api/assistant/answer`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        variant: "xiaoshan",
        question_id: "PQ-AS-t-1",
        answers: [{ questionIndex: 0, question: Q.question, kind: "option", answer: "翻牌确定" }],
      }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("question_closed");
  });
});
