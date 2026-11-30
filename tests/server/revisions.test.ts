// 修订记录 diff 回归：revisionDiff 曾把 blocks[].content 读成 blocks[].segments，
// 导致所有版本点开都是空的（2026-11-30 用户报「修订记录 V13 空」）。
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { listRevisions, revisionDiff } from "../../apps/web/src/revisions.ts";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const docJson = (version: number, text: string) =>
  JSON.stringify({
    ruleset_id: "xiaoshan-friends-4p",
    target_variant: "xiaoshan",
    document_version: version,
    blocks: [{ block_id: "DOC-XI-000001", title: "开局与发牌", content: [{ segment_id: "SEG-000001", text }] }],
  });

describe("revisionDiff：版本与当前的逐段差异", () => {
  let kb: string;
  beforeEach(() => {
    kb = join(tmpdir(), `kb-revdiff-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const docDir = join(kb, "documents/xiaoshan");
    const txDir = join(kb, ".rule-studio/transactions/TX-001");
    mkdirSync(docDir, { recursive: true });
    mkdirSync(join(txDir, "originals"), { recursive: true });
    // 当前 v3：文本已改；备份：事务前的 v2 原文
    const current = docJson(3, "改后文本");
    const backup = docJson(2, "改前文本");
    writeFileSync(join(docDir, "document.json"), current, "utf8");
    // 备份文件名规则：originals/<entries 下标>-<new_sha256>.bak（document.json 在 entries[0]）
    writeFileSync(join(txDir, "originals", `0-${sha256(current)}.bak`), backup, "utf8");
    writeFileSync(
      join(txDir, "manifest.json"),
      JSON.stringify({
        transaction_id: "TX-001",
        state: "committed",
        base_document_version: 2,
        created_at: "2026-11-30T05:00:00.000Z",
        updated_at: "2026-11-30T05:00:00.000Z",
        entries: [{ path: "documents/xiaoshan/document.json", existed_before: true, original_sha256: sha256(backup), new_sha256: sha256(current) }],
      }),
      "utf8",
    );
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  it("列出已提交事务与 current（current 无备份）", () => {
    const revisions = listRevisions(kb, "xiaoshan");
    expect(revisions.map((r) => r.id)).toEqual(["current", "TX-001"]);
    expect(revisions[0].version).toBe(3);
    expect(revisions[1].version).toBe(2);
    expect(revisions[1].note).toContain("可查看");
  });

  it("点开某版本：给出改前/改后 diff 行（曾因字段名写错永远为空）", () => {
    const { version, rows } = revisionDiff(kb, "xiaoshan", "TX-001");
    expect(version).toBe(2);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ segment_id: "SEG-000001", before: "改前文本", after: "改后文本" });
  });

  it("current 版本没有历史备份，diff 为空", () => {
    const { rows } = revisionDiff(kb, "xiaoshan", "current");
    expect(rows).toEqual([]);
  });
});
