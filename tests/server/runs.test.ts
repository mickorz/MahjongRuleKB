// P0-08 / P1-13 验收：运行事件落盘、/runs 页面与 API、产物预览只读产出目录
import type { Server } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createWorkbenchServer, resolveRoute } from "../../apps/web/src/app.ts";
import {
  createRunRecorder,
  isRunId,
  listRuns,
  newRunId,
  readRun,
} from "../../apps/web/src/skill-events.ts";
import { createRunRecorder as recorderAlias } from "../../apps/web/src/skill-events.ts";

let kb: string;
let server: Server;
let base: string;

beforeEach(async () => {
  kb = join(tmpdir(), `runs-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(kb, "workspace-files", "output"), { recursive: true });
  writeFileSync(join(kb, "workspace-files", "output", "report.md"), "# 报告\n结论\n", "utf8");
  mkdirSync(join(kb, "rulebook", "specs"), { recursive: true });
  writeFileSync(join(kb, "rulebook", "specs", "secret.md"), "不该被读到", "utf8");
  server = createWorkbenchServer({ kbRoot: kb });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  rmSync(kb, { recursive: true, force: true });
});

describe("事件落盘", () => {
  it("记录 Skill 与工具事件，汇总成 run.json", () => {
    const runId = newRunId();
    expect(isRunId(runId)).toBe(true);
    const recorder = createRunRecorder({ kbRoot: kb, runId, sessionId: "AS-1", variant: "xiaoshan", model: "m" });
    recorder.record({ type: "skill_loaded", name: "rule-copilot", version: "1.0.0" });
    recorder.record({ type: "skill_step", name: "rule-copilot", stepId: "locate", status: "started" });
    recorder.record({ type: "tool_start", name: "write_workspace_file", args: { path: "workspace-files/output/report.md" } });
    recorder.record({ type: "tool_end", name: "write_workspace_file", ok: true, ms: 3 });
    recorder.finish("completed");

    const run = readRun(kb, runId)!;
    expect(run.meta.status).toBe("completed");
    expect(run.meta.skills).toEqual(["rule-copilot"]);
    expect(run.meta.artifacts).toEqual(["workspace-files/output/report.md"]);
    expect(run.meta.tools).toBe(1);
    // run_started 自动补在最前，run_completed 自动补在最后
    expect(run.events.map((e) => e.type)).toEqual(["run_started", "skill_loaded", "skill_step", "tool_start", "tool_end", "run_completed"]);
    expect(run.events.map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(run.events[0]!.run_id).toBe(runId);

    const list = listRuns(kb);
    expect(list.map((r) => r.run_id)).toEqual([runId]);
    expect(list[0]!.events).toBe(6);
  });

  it("JSONL 逐条落盘，run.json 汇总允许节流但 finish 必须立即落盘", async () => {
    const runId = newRunId();
    const recorder = createRunRecorder({ kbRoot: kb, runId, sessionId: "AS-1", variant: "xiaoshan" });
    recorder.record({ type: "skill_loaded", name: "rule-copilot", version: "1.0.0" });
    // 事件立即可读，汇总在节流窗口后才需要反映 Skill
    expect(readRun(kb, runId)!.events.map((event) => event.type)).toEqual(["run_started", "skill_loaded"]);
    expect(readRun(kb, runId)!.meta.skills).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(readRun(kb, runId)!.meta.skills).toEqual(["rule-copilot"]);
    recorder.finish("completed");
    expect(readRun(kb, runId)!.meta.status).toBe("completed");
  });

  it("非法 run id 拒绝读写（不能拼路径）", () => {
    expect(() => createRunRecorder({ kbRoot: kb, runId: "../escape", sessionId: "s", variant: "v" })).toThrowError(/非法 run id/);
    expect(isRunId("RUN-a/b")).toBe(false);
    expect(listRuns(kb)).toEqual([]);
  });

  it("参数摘要截断，不落完整内容", () => {
    const runId = newRunId();
    const recorder = createRunRecorder({ kbRoot: kb, runId, sessionId: "s", variant: "v" });
    recorder.record({ type: "tool_start", name: "write_workspace_file", args: { content: "x".repeat(2000) } });
    const event = readRun(kb, runId)!.events.find((e) => e.type === "tool_start")!;
    expect(String((event.args as { content: string }).content).length).toBeLessThanOrEqual(401);
    expect(recorderAlias).toBe(createRunRecorder);
  });
});

describe("路由与 API", () => {
  it("路由解析", () => {
    expect(resolveRoute("/runs").kind).toBe("runs-page");
    expect(resolveRoute("/api/assistant/runs").kind).toBe("assistant-runs");
    expect(resolveRoute("/api/assistant/runs/RUN-abc")).toEqual({ kind: "assistant-run", id: "RUN-abc" });
    expect(resolveRoute("/api/assistant/artifact").kind).toBe("assistant-artifact");
  });

  it("/runs 页面可打开", async () => {
    const res = await fetch(`${base}/runs`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain("AI 运行记录");
    expect(html).toContain("/api/assistant/runs");
  });

  it("列表与详情接口", async () => {
    const runId = newRunId();
    const recorder = createRunRecorder({ kbRoot: kb, runId, sessionId: "AS-1", variant: "xiaoshan" });
    recorder.record({ type: "skill_loaded", name: "rule-copilot", version: "1.0.0" });
    recorder.finish("completed");

    const list = await (await fetch(`${base}/api/assistant/runs`)).json();
    expect(list.runs[0].run_id).toBe(runId);

    const detail = await (await fetch(`${base}/api/assistant/runs/${runId}`)).json();
    expect(detail.ok).toBe(true);
    expect(detail.meta.skills).toEqual(["rule-copilot"]);
    expect(detail.meta.status).toBe("completed");
    expect((detail.events as Array<{ type: string }>).map((e) => e.type)).toEqual(["run_started", "skill_loaded", "run_completed"]);

    expect((await fetch(`${base}/api/assistant/runs/RUN-nope`)).status).toBe(404);
  });

  it("断线续读：按 after 拿增量事件", async () => {
    const runId = newRunId();
    const recorder = createRunRecorder({ kbRoot: kb, runId, sessionId: "AS-1", variant: "xiaoshan" });
    recorder.record({ type: "skill_loaded", name: "rule-copilot", version: "1.0.0" });
    recorder.record({ type: "tool_start", name: "search_rules", args: {} });
    recorder.record({ type: "tool_end", name: "search_rules", ok: true, ms: 1 });

    const first = await (await fetch(`${base}/api/assistant/runs/${runId}/events?after=0`)).json();
    expect(first.events.map((e: { type: string }) => e.type)).toContain("skill_loaded");
    const after = first.events[1].sequence;
    const rest = await (await fetch(`${base}/api/assistant/runs/${runId}/events?after=${after}`)).json();
    expect(rest.events.every((e: { sequence: number }) => e.sequence > after)).toBe(true);
    expect(rest.events.map((e: { type: string }) => e.type)).toContain("tool_end");
  });

  it("产物预览只读 workspace-files/output", async () => {
    const ok = await (await fetch(`${base}/api/assistant/artifact?path=${encodeURIComponent("workspace-files/output/report.md")}`)).json();
    expect(ok.ok).toBe(true);
    expect(ok.text).toContain("结论");

    const denied = await (await fetch(`${base}/api/assistant/artifact?path=${encodeURIComponent("rulebook/specs/secret.md")}`)).json();
    expect(denied.ok).toBe(false);
    expect(denied.message).toMatch(/没有读取权限/);

    const escape = await (await fetch(`${base}/api/assistant/artifact?path=${encodeURIComponent("../outside.md")}`)).json();
    expect(escape.ok).toBe(false);
  });
});
