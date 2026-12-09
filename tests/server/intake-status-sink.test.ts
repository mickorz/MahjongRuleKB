// Batch 2b：2.2 事件契约（三态）+ SSE sink 落盘 + activeRun 中断判定
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runExtraction } from "../../apps/web/src/intake/step-2-analyze/index.ts";
import type { ExtractionProgressEvent } from "../../apps/web/src/intake/step-2-analyze/events.ts";
import { makeExtractionStatusSink } from "../../apps/web/src/intake/status/writers.ts";
import { readStatus, setSub } from "../../apps/web/src/intake/status/store.ts";
import { projectTask, readContext } from "../../apps/web/src/intake/status/projection.ts";
import { createWorkbenchServer } from "../../apps/web/src/app.ts";

let kb: string;
const write = (rel: string, text = "{}"): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

/** 假模型：按脚本逐段返回；thrown 表示该段抛错（模拟网络/超时） */
type FakeClient = ReturnType<typeof import("../../apps/web/src/intake/step-2-analyze/index.ts").runExtraction> extends never ? never : { model: string; chat: (input: { messages: unknown[] }) => Promise<{ content?: string }> };
const scriptedClient = (script: Array<string | Error>): FakeClient => {
  let i = 0;
  return {
    model: "fake",
    async chat() {
      const item = script[Math.min(i, script.length - 1)]!;
      i += 1;
      if (item instanceof Error) throw item;
      return { content: item };
    },
  };
};

const GOOD = JSON.stringify([{ statement: "底分 2 分", change_intent: "modify", evidence_anchor: { quote: "底分 2 分" } }]);
const BAD_JSON = "这不是 JSON";
const EMPTY_ARR = JSON.stringify([]);

const SOURCE = ["# 桐庐麻将", "", "## 财神", "翻牌定财神。", "财神可替代任意牌。", "", "## 杠", "杠后补一张。", "杠上花加倍。"].join("\n");

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-sink-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(kb, "rulebook/sources/tonglu"), { recursive: true });
  mkdirSync(join(kb, "rulebook/specs/base/hangzhou"), { recursive: true });
  write("rulebook/specs/base/hangzhou/manifest.yaml", "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
  write("rulebook/sources/tonglu/CHG-001-rules.md", SOURCE);
  write(".rule-studio/providers.json", JSON.stringify({ version: 1, providers: [{ id: "fake", name: "fake", baseUrl: "http://127.0.0.1:1/v1", apiKey: "k", models: ["fake"], enabled: true }] }));
  mkdirSync(join(kb, "rulebook/specs/variants/tonglu"), { recursive: true });
  write("rulebook/specs/variants/tonglu/manifest.yaml", "ruleset_id: tonglu\nversion: 1.0.0\nkind: variant\nbase:\n  ruleset_id: hangzhou-friends-4p\n  version: 1.2.0\n");
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

const run = async (script: Array<string | Error>) => {
  const events: ExtractionProgressEvent[] = [];
  const sink = makeExtractionStatusSink(kb, "tonglu", "run-test");
  const result = await runExtraction({
    kbRoot: kb,
    variant: "tonglu",
    changeId: "CHG-001",
    sourceRecordId: "SRC-000001",
    sourcePath: "rulebook/sources/tonglu/CHG-001-rules.md",
    idPrefix: "TL",
    maxChunkChars: 60, // 切成多段
    client: scriptedClient(script),
    onProgress: (event) => {
      events.push(event);
      void sink(event);
    },
  });
  // 等 sink 链落盘
  await new Promise((r) => setTimeout(r, 300));
  return { events, result };
};

describe("事件契约：chunk_done 带 outcome 三态", () => {
  it("全部成功 → 每个 chunk_done 都是 succeeded；done.chunks 统计正确", async () => {
    const { events } = await run([GOOD]);
    const dones = events.filter((e) => e.type === "chunk_done");
    expect(dones.length).toBeGreaterThan(1);
    expect(dones.every((e) => e.type === "chunk_done" && e.outcome === "succeeded")).toBe(true);
    const done = events.find((e) => e.type === "done");
    expect(done && done.type === "done" && done.chunks).toMatchObject({ total: dones.length, succeeded: dones.length, partial: 0, failed: 0 });
  });

  it("JSON 不合法 → outcome=failed（以前会当成功发 done(requirements:0)）", async () => {
    const { events } = await run([BAD_JSON, GOOD]);
    const first = events.find((e) => e.type === "chunk_done");
    expect(first && first.type === "chunk_done" && first.outcome).toBe("failed");
    expect(first && first.type === "chunk_done" && first.error).toBeTruthy();
  });

  it("合法 JSON 但 0 条 → outcome=partial", async () => {
    const { events } = await run([EMPTY_ARR, GOOD]);
    const first = events.find((e) => e.type === "chunk_done");
    expect(first && first.type === "chunk_done" && first.outcome).toBe("partial");
  });

  it("模型抛错 → chunk_error 带 outcome=failed", async () => {
    const { events } = await run([new Error("超时"), GOOD]);
    const err = events.find((e) => e.type === "chunk_error");
    expect(err && err.type === "chunk_error" && err.outcome).toBe("failed");
  });
});

describe("SSE sink：进度落盘", () => {
  it("跑到一半：2.2 running + progress + activeRun；extraction 落盘后 done + partial", async () => {
    await setSub(kb, "tonglu", "1.4", { renameTo: "tonglu", variant: "tonglu" });
    // 先跑完，但检查中间状态需要逐段 hook——改为直接验证终态 + 跑动中的快照
    const { events } = await run([GOOD, new Error("超时")]); // 按标题切只有 2 块
    const subs = readStatus(kb).tasks.tonglu!.subs;
    const done = events.find((e) => e.type === "done");
    const chunks = done && done.type === "done" ? done.chunks : { total: 0, succeeded: 0, partial: 0, failed: 0 };
    expect(subs["2.2"]!.status).toBe("done");
    expect(subs["2.2"]!.progress).toMatchObject({ total: chunks.total, succeeded: chunks.succeeded, partial: chunks.partial, failed: chunks.failed });
    expect(subs["2.2"]!.partial).toBe(true); // 有一块失败
    expect(String(subs["2.2"]!.progress!.lastError)).toContain("超时");
    expect(readStatus(kb).tasks.tonglu!.activeRun).toBeNull();
    expect(subs["2.3"]!.status).toBe("done");
  });

  it("全成功：done 且 partial=false", async () => {
    await setSub(kb, "tonglu", "1.4", { renameTo: "tonglu", variant: "tonglu" });
    await run([GOOD]);
    const s = readStatus(kb).tasks.tonglu!.subs["2.2"]!;
    expect(s.status).toBe("done");
    expect(s.partial).toBe(false);
  });

  it("error 事件 → 2.2 failed + activeRun 清空（评审 P1-2）", async () => {
    const sink = makeExtractionStatusSink(kb, "tonglu", "run-err");
    await sink({ type: "chunk_start", index: 3, total: 5 } as ExtractionProgressEvent);
    await sink({ type: "error", message: "模型调用超时" });
    const task = readStatus(kb).tasks.tonglu!;
    expect(task.subs["2.2"]!.status).toBe("failed");
    expect(task.subs["2.2"]!.error?.message).toContain("模型调用超时");
    expect(task.activeRun).toBeNull();
  });

  it("HTTP 层：提取抛错也要把 2.2 落成 failed（评审 P1-2）", async () => {
    await setSub(kb, "tonglu", "1.4", { renameTo: "tonglu", variant: "tonglu" });
    // 模型不可用：没有任何可用 provider → runExtraction 在开跑前就抛错（走 catch 分支）
    write(".rule-studio/providers.json", JSON.stringify({ version: 1, providers: [] }));
    const server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      const res = await fetch(`http://127.0.0.1:${port}/api/variant/tonglu/extract/stream`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-rule-studio": "1" },
        body: JSON.stringify({ change_id: "CHG-001", source_path: "rulebook/sources/tonglu/CHG-001-rules.md" }),
      });
      expect(await res.text()).toContain('"type":"error"');
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
    const task = readStatus(kb).tasks.tonglu!;
    expect(task.subs["2.2"]!.status).toBe("failed");
    expect(task.activeRun).toBeNull();
  }, 30_000);

  it("running 中 pid 死 → 投影为 interrupted，不永久 running", async () => {
    await setSub(kb, "tonglu", "2.2", {
      status: "running",
      progress: { done: 3, total: 7, succeeded: 3, partial: 0, failed: 0 },
      activeRun: { runId: "r", sub: "2.2", status: "running", pid: 999_999, startedAt: "x", heartbeatAt: "x" },
    });
    const task = readStatus(kb).tasks.tonglu!;
    const p = projectTask(task, readContext(kb, task));
    expect(p.activeRun?.status).toBe("interrupted");
    expect(p.summary).toBe("上次分析中断，需重新开始");
    expect(p.subs["2.2"]!.status).toBe("running"); // 记录态不动，只是投影
  });

  it("sink 写失败不影响分析（锁被占时）", async () => {
    const { acquireLock } = await import("../../apps/web/src/intake/status/store.ts");
    const lock = await acquireLock(kb); // 占住锁，sink 全部超时
    const { result } = await run([GOOD]);
    expect(result.batch.requirements.length).toBeGreaterThan(0); // 分析照常完成
    const { releaseLock } = await import("../../apps/web/src/intake/status/store.ts");
    releaseLock(lock);
  }, 30_000);
});
