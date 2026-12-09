// Proposal 存储：revision 兼容、唯一 tmp、编号上限、CAS、sweep
//
// Batch 3 的存储层验收（设计稿 v1.1 §3/§4）：写入口统一在 store.ts，
// 业务模块（create/approve/apply/edit-body）不再直接碰文件系统。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createStoredProposal,
  listProposals,
  nextProposalId,
  proposalsDir,
  readProposal,
  sweepProposalTemps,
  updateProposal,
  type NewProposalDraft,
  type StoredProposal,
} from "../../apps/web/src/proposals/store.ts";

let kb: string;

const draft = (over: Partial<NewProposalDraft> = {}): NewProposalDraft => ({
  proposal_type: "rule",
  change_id: null,
  target_variant: "tonglu",
  status: "ready",
  base_binding: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: "a".repeat(64) },
  target_path: "rulebook/specs/variants/tonglu/guize/tl-r-caishen.md",
  target_sha256: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  input: { proposal_type: "rule" } as StoredProposal["input"],
  ...over,
});

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-pstore-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("写入口与编号", () => {
  it("createStoredProposal 分配递增编号，落盘带 revision=1", async () => {
    const a = await createStoredProposal(kb, () => draft());
    const b = await createStoredProposal(kb, () => draft());
    expect([a.id, b.id]).toEqual(["PR-001", "PR-002"]);
    expect(a.revision).toBe(1);
    const onDisk = JSON.parse(readFileSync(join(proposalsDir(kb), "PR-001.json"), "utf8")) as StoredProposal;
    expect(onDisk.revision).toBe(1);
  });

  it("编号扫描认多位数字：已有 PR-1000 时不会重复发号", () => {
    mkdirSync(proposalsDir(kb), { recursive: true });
    writeFileSync(join(proposalsDir(kb), "PR-1000.json"), "{}", "utf8");
    expect(nextProposalId(kb)).toBe("PR-001");
    writeFileSync(join(proposalsDir(kb), "PR-001.json"), "{}", "utf8");
    expect(nextProposalId(kb)).toBe("PR-002");
  });

  it("落盘不留临时文件", async () => {
    await createStoredProposal(kb, () => draft());
    const names = readdirSync(proposalsDir(kb));
    expect(names.filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});

describe("revision 兼容与 CAS", () => {
  const seedLegacy = (id = "PR-001"): void => {
    mkdirSync(proposalsDir(kb), { recursive: true });
    const legacy = { ...draft(), id, status: "ready" } as Record<string, unknown>;
    delete legacy.revision; // 历史提案没有这个字段
    writeFileSync(join(proposalsDir(kb), `${id}.json`), JSON.stringify(legacy), "utf8");
  };

  it("旧文件没有 revision → 读作 0；更新后写成 1", async () => {
    seedLegacy();
    expect(readProposal(kb, "PR-001")!.revision).toBe(0);
    const outcome = await updateProposal(kb, "PR-001", undefined, (cur) => ({ ...cur, status: "approved" }));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.proposal.revision).toBe(1);
    expect(readProposal(kb, "PR-001")!.revision).toBe(1);
    // 磁盘上确实写了数字
    const raw = JSON.parse(readFileSync(join(proposalsDir(kb), "PR-001.json"), "utf8")) as { revision: number };
    expect(raw.revision).toBe(1);
  });

  it("expectedRevision 不传 = 老行为（基于最新版更新）", async () => {
    const created = await createStoredProposal(kb, () => draft());
    const outcome = await updateProposal(kb, created.id, undefined, (cur) => ({ ...cur, status: "approved" }));
    expect(outcome.ok).toBe(true);
  });

  it("expectedRevision 不匹配 → revision_conflict，且不落盘", async () => {
    const created = await createStoredProposal(kb, () => draft());
    await updateProposal(kb, created.id, created.revision, (cur) => ({ ...cur, status: "approved" }));
    const stale = await updateProposal(kb, created.id, created.revision, (cur) => ({ ...cur, status: "failed" }));
    expect(stale).toMatchObject({ ok: false, reason: "revision_conflict" });
    if (stale.ok || stale.reason !== "revision_conflict") return;
    expect(stale.current.revision).toBe(2);
    expect(stale.current.status).toBe("approved"); // 后到的旧版本没有覆盖
  });

  it("updater 主动拒绝 → rejected，revision 不变", async () => {
    const created = await createStoredProposal(kb, () => draft());
    const outcome = await updateProposal(kb, created.id, created.revision, () => ({ reject: "not_ready" }));
    expect(outcome).toMatchObject({ ok: false, reason: "rejected" });
    expect(readProposal(kb, created.id)!.revision).toBe(1);
  });

  it("提案不存在 → not_found", async () => {
    expect(await updateProposal(kb, "PR-404", undefined, (cur) => cur)).toMatchObject({ ok: false, reason: "not_found" });
  });

  it("listProposals 带 revision，且不把 tmp 当提案", async () => {
    const created = await createStoredProposal(kb, () => draft());
    writeFileSync(join(proposalsDir(kb), `${created.id}.json.${process.pid}.deadbeef.tmp`), "{}", "utf8");
    const list = listProposals(kb);
    expect(list.map((p) => p.id)).toEqual([created.id]);
    expect(list[0]!.revision).toBe(1);
  });
});

describe("sweepProposalTemps（持锁执行）", () => {
  it("清掉过期 tmp，新鲜的不动", async () => {
    mkdirSync(proposalsDir(kb), { recursive: true });
    const oldTmp = join(proposalsDir(kb), "PR-001.json.1.abc.tmp");
    const freshTmp = join(proposalsDir(kb), "PR-002.json.2.def.tmp");
    writeFileSync(oldTmp, "{}", "utf8");
    writeFileSync(freshTmp, "{}", "utf8");
    const past = new Date(Date.now() - 60 * 60 * 1000);
    utimesSync(oldTmp, past, past);

    expect(await sweepProposalTemps(kb)).toBe(1);
    expect(existsSync(oldTmp)).toBe(false);
    expect(existsSync(freshTmp)).toBe(true);
  });

  it("不影响正式提案", async () => {
    const created = await createStoredProposal(kb, () => draft());
    await sweepProposalTemps(kb);
    expect(readProposal(kb, created.id)!.status).toBe("ready");
  });
});
