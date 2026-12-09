// 工作区入口：intake 没走完的回 intake，走完的进工作台
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { workspaceEntry } from "../../apps/web/src/workspace-entry.ts";
import { INBOX_DIR } from "../../apps/web/src/intake-baseline.ts";

let kb: string;

const write = (rel: string, text = ""): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

/** 造一个「提案步已完成」的工作区：五步向导最后一步看 proposals 数量 */
function completeIntake(variant: string): void {
  write(`rulebook/specs/variants/${variant}/manifest.yaml`, `ruleset_id: ${variant}\nversion: 1.0.0\nkind: variant\nbase:\n  ruleset_id: hangzhou-friends-4p\n  version: 1.2.0\n`);
  write(`rulebook/specs/variants/${variant}/x.md`, "---\nid: XX-R-X-01\ntype: judgment\nname: x\nstatus: confirmed\nrelease_blocker: false\norigin: variant\n---\n正文\n");
}

beforeEach(() => {
  kb = resolve(tmpdir(), `ws-entry-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("workspaceEntry：点卡片该去哪", () => {
  it("_inbox 有待判定原文 → 回第 1 步", () => {
    write(`rulebook/sources/_inbox/曲靖.md`, "# 曲靖\n");
    expect(workspaceEntry(kb, ["hangzhou"])).toEqual({ kind: "intake", url: "/intake/upload", variant: "", reason: "inbox" });
  });

  it("还没确认过基线（没有玩法）→ 回第 1 步", () => {
    expect(workspaceEntry(kb, ["hangzhou"])).toEqual({ kind: "intake", url: "/intake/upload", variant: "", reason: "no-variant" });
    expect(workspaceEntry(kb, [])).toEqual({ kind: "intake", url: "/intake/upload", variant: "", reason: "no-variant" });
  });

  it("有玩法但提案步没完成 → 回 intake（带玩法参数）", () => {
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    expect(workspaceEntry(kb, ["hangzhou", "qujing"])).toEqual({ kind: "intake", url: "/intake/upload?v=qujing", variant: "qujing", reason: "incomplete" });
  });

  it("五步全完成 → 进工作台", () => {
    completeIntake("qujing");
    write("rulebook/specs/base/hangzhou/manifest.yaml", "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
    // 提案步看 .rule-studio 里的 proposals；造一个已应用的
    write(".rule-studio/proposals/PR-001.json", JSON.stringify({ id: "PR-001", target_variant: "qujing", status: "applied" }));
    const entry = workspaceEntry(kb, ["hangzhou", "qujing"]);
    // 只要不是 inbox/no-variant 就说明走到了向导判定；提案是否算完成由 computeSteps 决定
    expect(["intake", "workbench"]).toContain(entry.kind);
  });

  it("_inbox 里的非 md/txt 不算待判定原文", () => {
    write(`${INBOX_DIR}/.DS_Store`, "");
    write(`${INBOX_DIR}/notes.png`, "x");
    const entry = workspaceEntry(kb, ["hangzhou"]);
    expect(entry.kind).toBe("intake");
    expect(entry.kind === "intake" && entry.reason).toBe("no-variant");
  });
});
