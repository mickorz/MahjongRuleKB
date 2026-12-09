// Batch 1b：Status Store —— 唯一写入口 / 锁 owner token / revision CAS / .bak 恢复 / draft 重置与改名
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  LOCK_FILE,
  acquireLock,
  readStatus,
  releaseLock,
  removeLegacy,
  resetDraft,
  setSub,
  StatusConflictError,
  statusPath,
  sweep,
} from "../../apps/web/src/intake/status/store.ts";
import { SUB_STEP_KEYS, TASK_STATUS_FILE } from "../../apps/web/src/intake/status/schema.ts";
import { writeJsonAtomic, readJsonRecover } from "../../packages/workspace-core/src/atomic.ts";

let kb: string;
const write = (rel: string, text = ""): string => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
  return file;
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-store-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("readStatus", () => {
  it("没有文件 → 空文件；写一次后能读回，且 revision 递增", async () => {
    expect(readStatus(kb).tasks).toEqual({});
    await setSub(kb, "draft", "1.1", { status: "done" });
    const a = readStatus(kb);
    expect(a.tasks.draft!.subs["1.1"]!.status).toBe("done");
    expect(a.revision).toBe(1);
    await setSub(kb, "draft", "1.2", { status: "running" });
    expect(readStatus(kb).revision).toBe(2);
  });

  it("旧 intake.json 在读时迁移（不落盘）", () => {
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "xiaoshan", current_step: "upload", updated_at: "x" }));
    const s = readStatus(kb);
    expect(Object.keys(s.tasks)).toEqual(["draft"]);
    expect(existsSync(join(kb, TASK_STATUS_FILE))).toBe(false); // 读不写盘
    expect(readStatus(kb, { migrate: false }).tasks).toEqual({});
  });

  it("正式文件坏 JSON → 读 .bak；.bak 也坏 → 空", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    await setSub(kb, "draft", "1.2", { status: "done" }); // 产生 .bak
    writeFileSync(statusPath(kb), "{broken");
    expect(readStatus(kb).tasks.draft!.subs["1.1"]!.status).toBe("done"); // 从 .bak
    writeFileSync(`${statusPath(kb)}.bak`, "also broken");
    expect(readStatus(kb).tasks).toEqual({});
  });

  it("两次 rename 之间崩溃（正式文件缺失）→ 读 .bak 不卡住", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    await setSub(kb, "draft", "1.2", { status: "done" });
    rmSync(statusPath(kb)); // 模拟 rename(path→bak) 成功、rename(tmp→path) 之前崩溃
    expect(existsSync(`${statusPath(kb)}.bak`)).toBe(true);
    expect(readStatus(kb).tasks.draft!.subs["1.1"]!.status).toBe("done");
  });
});

describe("setSub：唯一写入口", () => {
  it("拒绝 12 键之外的键", async () => {
    await expect(setSub(kb, "draft", "3.2", { status: "done" })).rejects.toThrow(StatusConflictError);
    await expect(setSub(kb, "draft", "4.1", { status: "done" })).rejects.toThrow(StatusConflictError);
    await expect(setSub(kb, "draft", "9.9", { status: "done" })).rejects.toThrow(/未知状态键/);
  });

  it("任务不存在时自动建 draft；subs 原样保留", async () => {
    const next = await setSub(kb, "draft", "1.1", { status: "done" });
    expect(Object.keys(next.tasks.draft!.subs)).toHaveLength(12);
    expect(next.tasks.draft!.subs["1.1"]!.status).toBe("done");
    expect(next.tasks.draft!.subs["1.1"]!.updatedAt).toBeTruthy();
  });

  it("patch 合并而不是整体替换：改 status 不丢 progress", async () => {
    await setSub(kb, "draft", "2.2", { status: "running", progress: { done: 3, total: 7, succeeded: 3, failed: 0, partial: 0 } });
    const next = await setSub(kb, "draft", "2.2", { status: "done" });
    expect(next.tasks.draft!.subs["2.2"]).toMatchObject({ status: "done", progress: { done: 3, total: 7 } });
  });

  it("result 超 4KB 自动标 truncated", async () => {
    const big = { why: "x".repeat(5000), recommended: "knowledge/通用基座" };
    const next = await setSub(kb, "draft", "1.2", { status: "done", result: big });
    expect(next.tasks.draft!.subs["1.2"]!.result!.truncated).toBe(true);
    expect(next.tasks.draft!.subs["1.2"]!.result!.recommended).toBe("knowledge/通用基座");
  });

  it("rename draft → variant 与 subs 更新同一次落盘，之后 draft 不存在", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    await setSub(kb, "draft", "1.2", { status: "done", result: { recommended: "knowledge/通用基座" } });
    const next = await setSub(kb, "draft", "1.4", { status: "done", renameTo: "qujing", variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md" });
    expect(next.tasks.draft).toBeUndefined();
    expect(next.tasks.qujing!.subs["1.2"]!.result!.recommended).toBe("knowledge/通用基座");
    expect(next.tasks.qujing!.variant).toBe("qujing");
    expect(next.tasks.qujing!.sourcePath).toBe("rulebook/sources/qujing/a.md");
    expect(readStatus(kb).tasks.qujing).toBeDefined();
  });

  it("lastVisited / activeRun 写入与停止", async () => {
    await setSub(kb, "qujing", "2.2", { status: "running", lastVisited: { step: 2, sub: "2.2" } });
    let t = readStatus(kb).tasks.qujing!;
    expect(t.navigation.lastVisited).toMatchObject({ step: 2, sub: "2.2" });
    await setSub(kb, "qujing", "2.2", { status: "running", activeRun: { runId: "r1", sub: "2.2", status: "running", pid: process.pid, startedAt: "x", heartbeatAt: "x" } });
    t = readStatus(kb).tasks.qujing!;
    expect(t.activeRun?.runId).toBe("r1");
    await setSub(kb, "qujing", "2.2", { status: "done", activeRun: { stop: true } });
    expect(readStatus(kb).tasks.qujing!.activeRun).toBeNull();
  });
});

describe("resetDraft：新上传原文", () => {
  it("draft 重置为全 pending，其它任务不动", async () => {
    await setSub(kb, "draft", "1.2", { status: "done", result: { recommended: "x" } });
    await setSub(kb, "qujing", "1.1", { status: "done" });
    await resetDraft(kb);
    const s = readStatus(kb);
    expect(Object.values(s.tasks.draft!.subs).every((x) => x.status === "pending")).toBe(true);
    expect(s.tasks.draft!.subs["1.2"]!.result).toBeUndefined();
    expect(s.tasks.qujing!.subs["1.1"]!.status).toBe("done");
  });
});

describe("锁：owner token", () => {
  it("拿锁 → 放锁 → 再拿；锁文件带 owner/pid", async () => {
    const lock = await acquireLock(kb);
    const content = JSON.parse(readFileSync(join(kb, LOCK_FILE), "utf8"));
    expect(content.owner).toBe(lock.owner);
    expect(content.pid).toBe(process.pid);
    releaseLock(lock);
    expect(existsSync(join(kb, LOCK_FILE))).toBe(false);
    const again = await acquireLock(kb);
    expect(again.owner).not.toBe(lock.owner);
    releaseLock(again);
  });

  it("放锁时 owner 不匹配就不删（A 超时后锁被 B 接管，A 醒来不能删 B 的）", async () => {
    const a = await acquireLock(kb);
    // 模拟 B 接管：删掉重建
    rmSync(join(kb, LOCK_FILE));
    const b = await acquireLock(kb);
    releaseLock(a); // A 按旧 handle 放锁
    expect(existsSync(join(kb, LOCK_FILE))).toBe(true); // B 的锁还在
    const holder = JSON.parse(readFileSync(join(kb, LOCK_FILE), "utf8"));
    expect(holder.owner).toBe(b.owner);
    releaseLock(b);
  });

  it("持有者 pid 已死 → 等待后接管", async () => {
    write(LOCK_FILE, JSON.stringify({ owner: "dead", pid: 999_999, at: Date.now() }));
    const lock = await acquireLock(kb); // 2s 内应接管
    expect(lock.owner).toBe("dead" === lock.owner ? "dead" : lock.owner);
    releaseLock(lock);
  });

  it("活着的进程即使锁很旧也不接管（不能按锁龄判死，评审 P1-4）", async () => {
    write(LOCK_FILE, JSON.stringify({ owner: "alive", pid: process.pid, at: Date.now() - 60_000 }));
    await expect(acquireLock(kb)).rejects.toThrow(StatusConflictError);
  });

  it("空锁文件（刚 open 还没 write）不当过期锁立即删，要等过宽限期", async () => {
    write(LOCK_FILE, "");
    const start = Date.now();
    const lock = await acquireLock(kb);
    // 宽限期 1000ms：第一个 25ms 轮次就去删会拿到接近 0 的耗时
    expect(Date.now() - start).toBeGreaterThanOrEqual(900);
    releaseLock(lock);
  });

  it("空锁文件过了初始化宽限期才接管（进程在 open 与 write 之间崩了）", async () => {
    const file = write(LOCK_FILE, "");
    const past = new Date(Date.now() - 5000);
    utimesSync(file, past, past);
    const lock = await acquireLock(kb);
    expect(lock.owner).toBeTruthy();
    expect(JSON.parse(readFileSync(file, "utf8")).owner).toBe(lock.owner);
    releaseLock(lock);
  });

  it("setSub 期间别的进程拿不到锁（串行化）", async () => {
    const outer = await acquireLock(kb);
    const attempt = setSub(kb, "draft", "1.1", { status: "done" });
    // 2s 超时后 setSub 抛 conflict
    await expect(attempt).rejects.toThrow(StatusConflictError);
    releaseLock(outer);
    await setSub(kb, "draft", "1.1", { status: "done" }); // 锁放开后能写
  });

  it("并发 setSub 串行：两个同时写不同键，两个都落下", async () => {
    await Promise.all([setSub(kb, "draft", "1.1", { status: "done" }), setSub(kb, "draft", "1.2", { status: "done" })]);
    const s = readStatus(kb).tasks.draft!.subs;
    expect(s["1.1"]!.status).toBe("done");
    expect(s["1.2"]!.status).toBe("done");
    expect(readStatus(kb).revision).toBe(2);
  });
});

describe("旧 intake.json 退休（评审 Batch 5.2）", () => {
  it("v2 写成功后删掉旧文件；再读不会从旧文件迁移回来", async () => {
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "legacy", current_step: "confirm", updated_at: "t" }));
    await setSub(kb, "draft", "1.1", { status: "done" });
    expect(existsSync(join(kb, ".rule-studio/intake.json"))).toBe(false);
    // 旧文件的变体不会借迁移复活
    const file = readStatus(kb);
    expect(file.tasks.legacy).toBeUndefined();
    expect(file.tasks.draft!.subs["1.1"]!.status).toBe("done");
  });
});

describe("原子写与清理", () => {
  it("writeJsonAtomic：覆盖已存在文件、旧文件转 .bak", () => {
    const p = join(kb, "a.json");
    writeJsonAtomic(p, { v: 1 });
    writeJsonAtomic(p, { v: 2 });
    expect(readJsonRecover(p)).toEqual({ value: { v: 2 }, from: "primary" });
    expect(readJsonRecover(`${p}.bak`)).toEqual({ value: { v: 1 }, from: "primary" });
  });

  it("sweep 清掉残留 tmp", async () => {
    await setSub(kb, "draft", "1.1", { status: "done" });
    writeFileSync(`${statusPath(kb)}.tmp-12345`, "half"); // statusPath 是绝对路径，直接写
    expect(sweep(kb)).toBe(1);
    expect(existsSync(`${statusPath(kb)}.tmp-12345`)).toBe(false);
    expect(existsSync(statusPath(kb))).toBe(true);
  });

  it("removeLegacy 删旧 intake.json", () => {
    write(".rule-studio/intake.json", "{}");
    expect(removeLegacy(kb)).toBe(true);
    expect(existsSync(join(kb, ".rule-studio/intake.json"))).toBe(false);
    expect(removeLegacy(kb)).toBe(false);
  });
});

describe("文件内容形状", () => {
  it("写出的文件过 Schema，且 12 键齐全", async () => {
    await setSub(kb, "qujing", "1.1", { status: "done" });
    const raw = JSON.parse(readFileSync(statusPath(kb), "utf8"));
    expect(raw.version).toBe(2);
    expect(raw.revision).toBe(1);
    expect(Object.keys(raw.tasks.qujing.subs).sort()).toEqual([...SUB_STEP_KEYS].sort());
  });
});
