// Batch 1c：Projection —— 业务产物是唯一事实源，推导覆盖记录；导航 lastVisited 与 resume 分离
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  aggregateSteps,
  computeResume,
  mergeSubs,
  projectActiveRun,
  projectTask,
  projectWorkspace,
  readContext,
  summarize,
  type StepContext,
} from "../../apps/web/src/intake/status/projection.ts";
import { freshTask, SUB_STEP_KEYS, type IntakeTaskStatus, type SubStepKey } from "../../apps/web/src/intake/status/schema.ts";
import { touch } from "../../apps/web/src/intake/status/navigation.ts";
import { workspaceEntry } from "../../apps/web/src/workspace-entry.ts";
import { readStatus, setSub } from "../../apps/web/src/intake/status/store.ts";

let kb: string;
const write = (rel: string, text = "{}"): string => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
  return file;
};
const writeExtraction = (change: string, variant: string, questions: number): void => {
  write(`.rule-studio/changes/active/${change}/extraction/extraction.json`, JSON.stringify({
    batch: { target_variant: variant, requirements: [] },
    questions: Array.from({ length: questions }, (_, i) => ({ requirement_ids: [`R${i}`], question: `q${i}` })),
  }));
};
const writeAnswers = (change: string, keys: string[]): void => {
  write(`.rule-studio/changes/active/${change}/intake-answers.json`, JSON.stringify(Object.fromEntries(keys.map((k) => [k, { choice: "x", answered_at: "t" }]))));
};
const writeProposal = (id: string, variant: string, status: string, pendingSlots?: number, changeId?: string): void => {
  const body = pendingSlots === undefined ? undefined : Array.from({ length: pendingSlots }, () => "- **槽**：（待补）").join("\n") + "\n正文";
  write(`.rule-studio/proposals/${id}.json`, JSON.stringify({ id, status, target_variant: variant, change_id: changeId ?? null, proposal_type: "rule", ...(body !== undefined ? { input: { content: { body } } } : {}) }));
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-proj-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

/** 手造 ctx（不走磁盘），便于单测推导规则 */
const ctx = (over: Partial<StepContext>): StepContext => ({
  kbRoot: kb,
  inboxHasDoc: false,
  answersSettled: 0,
  proposals: [],
  pidAlive: () => true,
  ...over,
});
const subsOf = (task: IntakeTaskStatus) => Object.fromEntries(SUB_STEP_KEYS.map((k) => [k, task.subs[k]!])) as IntakeTaskStatus["subs"];
const S = (subs: IntakeTaskStatus["subs"], k: SubStepKey) => subs[k]!.status;

describe("推导规则（纯 ctx）", () => {
  it("1.1：draft 看 _inbox；正式任务看 sourcePath 文件，不看 _inbox（确认后不退回）", () => {
    const rec = subsOf(freshTask("draft"));
    expect(S(mergeSubs(ctx({ inboxHasDoc: true }), rec), "1.1")).toBe("done");
    expect(S(mergeSubs(ctx({ inboxHasDoc: false }), rec), "1.1")).toBe("pending");

    write("rulebook/sources/qujing/a.md", "# x");
    const formal = subsOf(freshTask("qujing"));
    expect(S(mergeSubs(ctx({ variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md", inboxHasDoc: false }), formal), "1.1")).toBe("done");
    expect(S(mergeSubs(ctx({ variant: "qujing", sourcePath: "rulebook/sources/qujing/gone.md" }), formal), "1.1")).toBe("pending");
  });

  it("1.2 / 1.3：无产物，只用记录态", () => {
    const rec = subsOf(freshTask("draft"));
    rec["1.2"] = { status: "done", result: { recommended: "x" } };
    const m = mergeSubs(ctx({}), rec);
    expect(S(m, "1.2")).toBe("done");
    expect(m["1.2"]!.result).toEqual({ recommended: "x" });
    expect(S(m, "1.3")).toBe("pending");
  });

  it("1.4：manifest 存在即 done", () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    expect(S(mergeSubs(ctx({ variant: "qujing" }), subsOf(freshTask("qujing"))), "1.4")).toBe("done");
    expect(S(mergeSubs(ctx({ variant: "nope" }), subsOf(freshTask("nope"))), "1.4")).toBe("pending");
  });

  it("2.2：extraction 在 → done；succeeded/failed 决定 partial / failed", () => {
    const base = ctx({ extraction: { target_variant: "q", questions: 0 } });
    const rec = subsOf(freshTask("q"));
    expect(S(mergeSubs(base, rec), "2.2")).toBe("done");
    rec["2.2"] = { status: "done", progress: { done: 7, total: 7, succeeded: 6, failed: 1, partial: 0 } };
    const m = mergeSubs(base, rec);
    expect(m["2.2"]!.status).toBe("done");
    expect(m["2.2"]!.partial).toBe(true);
    rec["2.2"] = { status: "done", progress: { done: 7, total: 7, succeeded: 0, failed: 7 } };
    expect(S(mergeSubs(base, rec), "2.2")).toBe("failed");
  });

  it("2.2 记录态 running：extraction 没落盘就信记录；落盘了就 done", () => {
    const rec = subsOf(freshTask("q"));
    rec["2.2"] = { status: "running", progress: { done: 3, total: 7 } };
    expect(S(mergeSubs(ctx({}), rec), "2.2")).toBe("running");
    expect(S(mergeSubs(ctx({ extraction: { target_variant: "q", questions: 2 } }), rec), "2.2")).toBe("done");
  });

  it("3.1：settled >= total 才 done；没有问题直接 done", () => {
    const base = ctx({ extraction: { target_variant: "q", questions: 5 } });
    const rec = subsOf(freshTask("q"));
    expect(S(mergeSubs({ ...base, answersSettled: 2 }, rec), "3.1")).toBe("active");
    expect(mergeSubs({ ...base, answersSettled: 2 }, rec)["3.1"]!.progress).toEqual({ done: 2, total: 5 });
    expect(S(mergeSubs({ ...base, answersSettled: 5 }, rec), "3.1")).toBe("done");
    expect(S(mergeSubs({ ...base, answersSettled: 9 }, rec), "3.1")).toBe("done"); // 多答不算错
    expect(S(mergeSubs(ctx({ extraction: { target_variant: "q", questions: 0 } }), rec), "3.1")).toBe("done");
  });

  it("手删答案：记录说 done，推导改回 active", () => {
    const base = ctx({ extraction: { target_variant: "q", questions: 5 }, answersSettled: 1 });
    const rec = subsOf(freshTask("q"));
    rec["3.1"] = { status: "done" };
    expect(S(mergeSubs(base, rec), "3.1")).toBe("active");
  });

  it("5.2–5.5：按提案 status；5.3 看正文「（待补）」不看 ready", () => {
    const rec = subsOf(freshTask("q"));
    const p = (proposals: StepContext["proposals"]) => mergeSubs(ctx({ proposals }), rec);
    expect(S(p([]), "5.2")).toBe("pending");
    expect(S(p([{ id: "PR-001", status: "ready", pendingSlots: 2 }]), "5.2")).toBe("done");
    expect(S(p([{ id: "PR-001", status: "ready", pendingSlots: 2 }]), "5.3")).toBe("active");
    expect(S(p([{ id: "PR-001", status: "ready", pendingSlots: 0 }]), "5.3")).toBe("done");
    expect(S(p([{ id: "PR-001", status: "approved", pendingSlots: 0 }]), "5.4")).toBe("done");
    expect(S(p([{ id: "PR-001", status: "ready", pendingSlots: 0 }]), "5.4")).toBe("pending");
    expect(S(p([{ id: "PR-001", status: "applied", pendingSlots: 0 }]), "5.5")).toBe("done");
    expect(S(p([{ id: "PR-001", status: "approved", pendingSlots: 0 }]), "5.5")).toBe("pending");
  });

  it("failed / interrupted 只信记录，推导不能把它洗成 done", () => {
    const rec = subsOf(freshTask("q"));
    rec["2.3"] = { status: "failed", error: { message: "装配异常" } };
    const m = mergeSubs(ctx({ extraction: { target_variant: "q", questions: 1 } }), rec);
    expect(m["2.3"]!.status).toBe("failed");
    expect(m["2.3"]!.error?.message).toBe("装配异常");
  });
});

describe("聚合 / 恢复位置 / 摘要", () => {
  const mk = (over: Partial<IntakeTaskStatus["subs"]>) => ({ ...subsOf(freshTask("q")), ...over });

  it("五步聚合：步内全 done 才 done，否则取最靠前非 done 的状态", () => {
    let steps = aggregateSteps(mk({}));
    expect(steps.map((s) => s.status)).toEqual(["pending", "pending", "pending", "locked", "pending"]);
    steps = aggregateSteps(mk({
      "1.1": { status: "done" }, "1.2": { status: "done" }, "1.3": { status: "done" }, "1.4": { status: "done" },
      "2.1": { status: "done" }, "2.2": { status: "running" },
    }));
    expect(steps[0]).toMatchObject({ status: "done", done: 4, total: 4 });
    expect(steps[1]).toMatchObject({ status: "running", done: 1, total: 3 });
    expect(steps[3]).toMatchObject({ status: "locked" });
    // 第 4 步跟随第 2 步
    steps = aggregateSteps(mk({ "2.3": { status: "done" } }));
    expect(steps[3]).toMatchObject({ status: "done" });
  });

  it("resume = 最靠后未完成步；全 done = 第 5 步", () => {
    expect(computeResume(aggregateSteps(mk({})))).toEqual({ step: 1 });
    expect(computeResume(aggregateSteps(mk({
      "1.1": { status: "done" }, "1.2": { status: "done" }, "1.3": { status: "done" }, "1.4": { status: "done" },
    })))).toEqual({ step: 2 });
  });

  it("摘要：按当前步给人话；2/5、3/7、中断、待确认基线", () => {
    const rec = subsOf(freshTask("q"));
    const st = (over: Partial<IntakeTaskStatus["subs"]>) => aggregateSteps(mk(over));
    expect(summarize("q", st({}), mk({}), null)).toBe("第 1 步 · 上传与判定基线");
    const s12 = mk({ "1.1": { status: "done" }, "1.2": { status: "done" } });
    expect(summarize("q", st(s12), s12, null)).toBe("第 1 步 · 上传与判定基线 · 已推荐基线，待确认");
    expect(summarize("q", st({ "1.1": { status: "done" }, "1.2": { status: "done" }, "1.3": { status: "done" }, "1.4": { status: "done" }, "2.1": { status: "done" } }), { ...rec, "2.2": { status: "running", progress: { done: 3, total: 7 } } }, { runId: "r", sub: "2.2", status: "running", pid: 1, startedAt: "", heartbeatAt: "" })).toBe("第 2 步 · AI 拆解 3/7");
    expect(summarize("q", st({}), rec, { runId: "r", sub: "2.2", status: "interrupted", pid: 1, startedAt: "", heartbeatAt: "" })).toBe("上次分析中断，需重新开始");
    expect(summarize("q", st({
      "1.1": { status: "done" }, "1.2": { status: "done" }, "1.3": { status: "done" }, "1.4": { status: "done" },
      "2.1": { status: "done" }, "2.2": { status: "done" }, "2.3": { status: "done" },
    }), { ...rec, "3.1": { status: "active", progress: { done: 2, total: 5 } } }, null)).toBe("第 3 步 · 确认问题 2/5");
  });

  it("activeRun：pid 死了 → interrupted，不永久 running", () => {
    const run = { runId: "r", sub: "2.2" as const, status: "running" as const, pid: 999_999, startedAt: "", heartbeatAt: "" };
    expect(projectActiveRun(run, () => false)).toMatchObject({ status: "interrupted" });
    expect(projectActiveRun(run, () => true)).toMatchObject({ status: "running" });
    expect(projectActiveRun(null, () => false)).toBeNull();
  });
});

describe("readContext：从磁盘读事实", () => {
  it("extraction 按任务 changeId 取；answers 同 change；proposals 只取本变体", () => {
    writeExtraction("CHG-001", "qujing", 4);
    writeExtraction("CHG-002", "qujing", 6);
    writeAnswers("CHG-002", ["R0", "R1"]);
    writeProposal("PR-001", "qujing", "ready", 1, "CHG-002");
    writeProposal("PR-002", "xiaoshan", "applied", 0, "CHG-002");
    write(`.rule-studio/proposals/PR-003.json.tmp-1`, "{}");

    const task = freshTask("qujing");
    task.variant = "qujing";
    task.changeId = "CHG-002";
    const c = readContext(kb, task);
    expect(c.extraction).toEqual({ target_variant: "qujing", questions: 6, change_id: "CHG-002" });
    expect(c.answersSettled).toBe(2);
    expect(c.proposals.map((p) => p.id)).toEqual(["PR-001"]);
    expect(c.proposals[0]!.pendingSlots).toBe(1);
  });

  it("旧答案键不计入当前问题（重新提取后不虚高，评审 P1-3）", () => {
    writeExtraction("CHG-003", "qujing", 2);
    // 上一轮提取留下的旧键 + 本轮只答了 R0
    writeAnswers("CHG-003", ["OLD-1", "OLD-2", "R0"]);
    const task = freshTask("qujing");
    task.variant = "qujing";
    task.changeId = "CHG-003";
    expect(readContext(kb, task).answersSettled).toBe(1);
  });

  it("源文件 hash 失效 → extraction 不算（与 stepFact 同一判据，评审 P1-3）", () => {
    write(`.rule-studio/changes/active/CHG-004/extraction/extraction.json`, JSON.stringify({
      batch: { target_variant: "qujing", requirements: [{ evidence_anchor: { file_sha256: "a".repeat(64) } }] },
      questions: [{ requirement_ids: ["R0"], question: "q0" }],
    }));
    const task = freshTask("qujing");
    task.variant = "qujing";
    task.changeId = "CHG-004";
    // rulebook/sources/qujing 不存在 → 产物失去证据链
    expect(readContext(kb, task).extraction).toBeUndefined();
  });

  it("提案按 Change 隔离：旧 Change 的提案不算进本任务 5.x（评审 P1-3）", () => {
    const c = ctx({
      changeId: "CHG-002",
      extraction: { target_variant: "q", questions: 0 },
      proposals: [
        { id: "PR-001", status: "applied", changeId: "CHG-001" },
        { id: "PR-002", status: "applied", changeId: "CHG-002" },
      ],
    });
    expect(S(mergeSubs(c, {}), "5.5")).toBe("done");
    const other = ctx({
      changeId: "CHG-003",
      extraction: { target_variant: "q", questions: 0 },
      proposals: [{ id: "PR-002", status: "applied", changeId: "CHG-002" }],
    });
    expect(mergeSubs(other, {})["5.5"]).toBeUndefined();
  });

  it("没指定 changeId 取最新（mtime）；别的变体的 extraction 不算", () => {
    writeExtraction("CHG-001", "qujing", 4);
    const task = freshTask("qujing");
    task.variant = "qujing";
    expect(readContext(kb, task).extraction?.change_id).toBe("CHG-001");
    const other = freshTask("xiaoshan");
    other.variant = "xiaoshan";
    expect(readContext(kb, other).extraction).toBeUndefined();
  });
});

describe("navigate：lastVisited 与 resume 分离", () => {
  it("做完第 3 步回头看第 1 步，再点卡片仍回该做的步", async () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    writeExtraction("CHG-001", "qujing", 2);
    writeAnswers("CHG-001", ["R0", "R1"]);
    write("rulebook/sources/qujing/a.md", "# x\n");
    await setSub(kb, "qujing", "1.4", { renameTo: "qujing", variant: "qujing", changeId: "CHG-001", sourcePath: "rulebook/sources/qujing/a.md" });
    for (const k of ["1.2", "1.3"] as SubStepKey[]) await setSub(kb, "qujing", k, { status: "done" });
    // 用户最后看的是第 1 步
    await touch(kb, "qujing", 1);
    expect(readStatus(kb).tasks.qujing!.navigation.lastVisited?.step).toBe(1);
    const nav = workspaceEntry(kb, [], "qujing");
    // 第 4 步只读，有 extraction 即算完成；下一步该做的是第 5 步
    expect(nav.url).toBe("/intake/proposals?v=qujing");
    expect(nav.summary).toBe("第 5 步 · 规则卡提案");
  });

  it("draft 的 URL 不带 ?v=；全完成去 /workbench", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    expect(workspaceEntry(kb, []).url).toBe("/intake/upload");
    expect(workspaceEntry(kb, [], "draft").taskId).toBe("draft");

    // 真实流程：确认时 draft → qujing（rename），draft 不再存在
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    writeExtraction("CHG-001", "qujing", 0);
    writeProposal("PR-001", "qujing", "applied", 0, "CHG-001");
    write("rulebook/sources/qujing/a.md", "# x\n");
    await setSub(kb, "draft", "1.4", { renameTo: "qujing", variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md", changeId: "CHG-001" });
    for (const k of ["1.2", "1.3"] as SubStepKey[]) await setSub(kb, "qujing", k, { status: "done" });
    const nav = workspaceEntry(kb, [], "qujing");
    expect(nav.kind).toBe("workbench");
    expect(nav.url).toBe("/workbench");
  });
  it("多变体隔离：两个任务各算各的", async () => {
    write("rulebook/specs/variants/a/manifest.yaml", "x");
    write("rulebook/specs/variants/b/manifest.yaml", "x");
    writeExtraction("CHG-001", "a", 3);
    writeAnswers("CHG-001", ["R0"]);
    write("rulebook/sources/a/a.md", "# x");
    await setSub(kb, "a", "1.4", { renameTo: "a", variant: "a", changeId: "CHG-001", sourcePath: "rulebook/sources/a/a.md" });
    for (const k of ["1.2", "1.3"] as SubStepKey[]) await setSub(kb, "a", k, { status: "done" });
    await setSub(kb, "b", "1.4", { renameTo: "b", variant: "b" });
    const all = projectWorkspace(kb, readStatus(kb).tasks);
    expect(all.tasks.a!.summary).toBe("第 3 步 · 确认问题 1/3");
    expect(all.tasks.b!.summary).toBe("第 1 步 · 上传与判定基线");
    expect(all.activeTaskId).toBe("a");
  });
});

describe("projectTask 端到端（真实产物）", () => {
  it("2.2 中途刷新：进度来自记录态，summary 显示 3/7", async () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    await setSub(kb, "qujing", "1.4", { renameTo: "qujing", variant: "qujing" });
    await setSub(kb, "qujing", "2.2", { status: "running", progress: { done: 3, total: 7, succeeded: 3, failed: 0, partial: 0 }, activeRun: { runId: "r", sub: "2.2", status: "running", pid: process.pid, startedAt: "", heartbeatAt: "" } });
    const p = projectTask(readStatus(kb).tasks.qujing!, readContext(kb, readStatus(kb).tasks.qujing!));
    expect(p.subs["2.2"]!.status).toBe("running");
    expect(p.summary).toBe("第 2 步 · AI 拆解 3/7");
  });
});
