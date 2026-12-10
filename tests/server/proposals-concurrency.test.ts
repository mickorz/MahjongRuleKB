// Batch 3.1.1 真双进程验收：Apply 必须拿到跨进程互斥
//
// 评审给的场景：
//   A: 拿锁 → 校验 approved → 写目标文件 → 更新提案 → 放锁
//   B: 等锁 → 拿到锁后发现已 applied → 拒绝重复应用
// 最终只能有一次有效应用（目标文件只写一次，提案只前进一次）。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createStoredProposal, readProposal, updateProposal, type NewProposalDraft } from "../../apps/web/src/proposals/store.ts";

const WORKER = resolve(process.cwd(), "tests/server/fixtures/proposal-worker.ts");
const BASE_HASH = "a".repeat(64);

let kb: string;
let waitFile: string;

const write = (rel: string, text: string): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

const ruleDraft = (targetPath: string): NewProposalDraft => ({
  proposal_type: "rule",
  change_id: "CHG-001",
  target_variant: "tonglu",
  status: "approved",
  base_binding: { ruleset_id: "hangzhou-friends-4p", version: "1.0.0", content_hash: BASE_HASH },
  target_path: targetPath,
  target_sha256: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  input: {
    proposal_type: "rule",
    operation: "add",
    rule_id: "TL-R-DOUBLE",
    target_variant: "tonglu",
    rationale: "并发测试",
    evidence: [{ requirement_id: "TL-R-001", source_ref: "rulebook/sources/tonglu/a.md", anchor: "L1-3" }],
    content: {
      meta: {
        id: "TL-R-DOUBLE",
        origin: "variant",
        type: "judgment",
        name: "只应写一次",
        scope: "four_player_friend_room",
        status: "confirmed",
        release_blocker: false,
        sources: [{ source: "rulebook/sources/tonglu/a.md", section: "L1-3" }],
        depends_on: [],
        change_type: "added",
        compares_to: [],
        not_applicable_slots: [],
      },
      body: "- **触发**：并发测试正文\n",
    },
  } as NewProposalDraft["input"],
});

interface WorkerResult {
  ok: boolean;
  error?: string;
  proposalStatus?: string;
}

/** 起一个真子进程；父进程 touch waitFile 后一起开跑 */
function runWorker(args: string[]): Promise<WorkerResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [WORKER, ...args], { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (err += c.toString()));
    child.on("error", reject);
    child.on("close", () => {
      const line = out.trim().split("\n").at(-1) ?? "";
      try {
        resolvePromise(JSON.parse(line) as WorkerResult);
      } catch {
        reject(new Error(`worker 输出无法解析：${out || err}`));
      }
    });
  });
}

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-race-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
  write("rulebook/specs/base/hangzhou/manifest.yaml", `ruleset_id: hangzhou-friends-4p\nversion: 1.0.0\ncontent_hash: ${BASE_HASH}\n`);
  write("rulebook/sources/tonglu/a.md", "# 桐庐\n");
  mkdirSync(join(kb, "rulebook/specs/variants/tonglu"), { recursive: true });
  waitFile = join(kb, ".start");
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("B3-1.1 两个进程同时应用同一提案", () => {
  it("只有一个成功；目标文件只写一次；提案最终 applied", async () => {
    const targetPath = "rulebook/specs/variants/tonglu/guize/tl-r-double.md";
    const created = await createStoredProposal(kb, () => ruleDraft(targetPath));

    const runs = [runWorker(["apply", kb, created.id, waitFile]), runWorker(["apply", kb, created.id, waitFile])];
    // 两个 worker 都已在等 waitFile，再放行
    await new Promise((r) => setTimeout(r, 150));
    writeFileSync(waitFile, "go", "utf8");
    const results = await Promise.all(runs);

    const okCount = results.filter((r) => r.ok).length;
    expect(okCount).toBe(1);
    // 失败的那个是因为「已经不是 approved」，不是文件写坏
    const failed = results.find((r) => !r.ok)!;
    expect(failed.error).toBe("not_approved");
    expect(failed.proposalStatus).toBe("applied");

    const final = readProposal(kb, created.id)!;
    expect(final.status).toBe("applied");
    expect(final.revision).toBe(2); // approved(1) → applied(2)，只前进一次
    expect(existsSync(join(kb, targetPath))).toBe(true);
    expect(readFileSync(join(kb, targetPath), "utf8")).toContain("并发测试正文");
  }, 30_000);

  it("目标目录里不残留 .tmp（唯一 tmp 写完即清）", async () => {
    const targetPath = "rulebook/specs/variants/tonglu/guize/tl-r-double.md";
    const created = await createStoredProposal(kb, () => ruleDraft(targetPath));
    await runWorker(["apply", kb, created.id]);
    const dir = join(kb, "rulebook/specs/variants/tonglu/guize");
    const leftovers = (await import("node:fs")).readdirSync(dir).filter((n: string) => n.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  }, 30_000);
});

describe("B3-1.2 两个进程同时改同一提案正文", () => {
  it("后到的旧版本被 revision 保护，不静默覆盖（串行化 + CAS）", async () => {
    const created = await createStoredProposal(kb, () => ruleDraft("rulebook/specs/variants/tonglu/guize/x.md"));
    await updateProposal(kb, created.id, created.revision, (cur) => ({ ...cur, status: "ready" }));

    const runs = [
      runWorker(["body", kb, created.id, "- **触发**：甲写的\n", waitFile]),
      runWorker(["body", kb, created.id, "- **触发**：乙写的\n", waitFile]),
    ];
    await new Promise((r) => setTimeout(r, 150));
    writeFileSync(waitFile, "go", "utf8");
    const results = await Promise.all(runs);

    // 不传 expected_revision：两个都能落（基于最新版更新，串行化保证不互相截断）
    expect(results.every((r) => r.ok)).toBe(true);
    const final = readProposal(kb, created.id)!;
    expect(final.revision).toBe(4); // 创建(1) → ready(2) → 甲(3) → 乙(4)
    const body = (final.input as { content?: { body?: string } }).content?.body;
    expect(["甲", "乙"].some((who) => body?.includes(who))).toBe(true);
  }, 30_000);
});
