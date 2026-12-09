// 工作区入口：由 intake/status 投影决定卡片去哪、显示什么
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { workspaceEntry } from "../../apps/web/src/workspace-entry.ts";
import { setSub } from "../../apps/web/src/intake/status/store.ts";

let kb: string;
const write = (rel: string, text = "{}"): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-entry-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("workspaceEntry：点卡片该去哪", () => {
  it("没有任何任务（新工作区）→ 回第 1 步", () => {
    const entry = workspaceEntry(kb, ["hangzhou"]);
    expect(entry.kind).toBe("intake");
    expect(entry.url).toBe("/intake/upload");
    expect(entry.taskId).toBeUndefined();
    expect(entry.summary).toBe("第 1 步 · 上传与判定基线");
  });

  it("draft 存在（确认前）→ 回第 1 步，不带 ?v=", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    const entry = workspaceEntry(kb, ["hangzhou"], "qujing");
    expect(entry.kind).toBe("intake");
    expect(entry.url).toBe("/intake/upload");
    expect(entry.taskId).toBe("draft");
  });

  it("有玩法但第 1 步没完 → resume 第 1 步；第 1 步完成 → resume 第 2 步（带 ?v=）", async () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    write("rulebook/sources/qujing/a.md", "# x\n");
    await setSub(kb, "qujing", "1.4", { renameTo: "qujing", variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md" });
    let entry = workspaceEntry(kb, ["hangzhou", "qujing"], "qujing");
    expect(entry.url).toBe("/intake/upload?v=qujing"); // 1.2/1.3 没做 → 第 1 步未完
    for (const k of ["1.2", "1.3"] as const) await setSub(kb, "qujing", k, { status: "done" });
    entry = workspaceEntry(kb, ["hangzhou", "qujing"], "qujing");
    expect(entry.url).toBe("/intake/analyze?v=qujing");
    expect(entry.summary).toBe("第 2 步 · AI 拆解");
  });

  it("五步全完成 → /workbench", async () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    write("rulebook/sources/qujing/a.md", "# x\n");
    write(".rule-studio/changes/active/CHG-001/extraction/extraction.json", JSON.stringify({ batch: { target_variant: "qujing", requirements: [] }, questions: [] }));
    write(".rule-studio/proposals/PR-001.json", JSON.stringify({ id: "PR-001", status: "applied", target_variant: "qujing", change_id: "CHG-001", proposal_type: "rule", input: { content: { body: "正文" } } }));
    await setSub(kb, "qujing", "1.4", { renameTo: "qujing", variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md", changeId: "CHG-001" });
    for (const k of ["1.2", "1.3"] as const) await setSub(kb, "qujing", k, { status: "done" });
    const entry = workspaceEntry(kb, ["hangzhou", "qujing"], "qujing");
    expect(entry.kind).toBe("workbench");
    expect(entry.url).toBe("/workbench");
    expect(entry.summary).toBe("已完成");
  });

  it("steps 带五段进度，卡片画条用（1.1 看的是 _inbox 产物，不是记录）", async () => {
    write("rulebook/sources/_inbox/a.md", "# a\n");
    await setSub(kb, "draft", "1.1", { status: "done" });
    const entry = workspaceEntry(kb, ["hangzhou"]);
    expect(entry.steps).toHaveLength(5);
    expect(entry.steps[0]).toMatchObject({ n: 1, status: "pending", done: 1, total: 4 });
    expect(entry.steps[3]).toMatchObject({ n: 4, status: "locked" });
  });
});
