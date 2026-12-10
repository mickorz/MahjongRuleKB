// 公共文件锁：pidState 语义、原子发布、接管仲裁
//
// 这三条是 Batch 3 设计稿 v1.1 的锁协议（评审补充）：
// 1. 只有 ESRCH 才算死（EPERM/未知一律不接管）
// 2. 锁文件出现即内容完整（tmp + hard link）；读不出内容不自动接管
// 3. 接管过仲裁，单一路径删除，删除前重核身份
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  acquireFileLock,
  FileLockTimeoutError,
  pidState,
  releaseFileLock,
  removeStaleTemps,
} from "../../packages/workspace-core/src/file-lock.ts";

let dir: string;
let lock: string;

beforeEach(() => {
  dir = resolve(tmpdir(), `kb-lock-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(dir, { recursive: true });
  lock = join(dir, "x.lock");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const writeLock = (content: unknown): void => writeFileSync(lock, JSON.stringify(content), "utf8");
const readLock = (file: string = lock): { owner: string; pid: number; at: number } => JSON.parse(readFileSync(file, "utf8"));

describe("pidState", () => {
  it("自己活着 → alive；不存在的 pid → dead", () => {
    expect(pidState(process.pid)).toBe("alive");
    expect(pidState(999_999)).toBe("dead");
  });

  it("非法 pid → unknown（不能当死）", () => {
    expect(pidState(0)).toBe("unknown");
    expect(pidState(-1)).toBe("unknown");
    expect(pidState(1.5)).toBe("unknown");
  });
});

describe("acquireFileLock", () => {
  it("拿锁 → 锁文件带完整内容；放锁后能再拿", async () => {
    const a = await acquireFileLock(lock);
    const content = readLock();
    expect(content.owner).toBe(a.owner);
    expect(content.pid).toBe(process.pid);
    releaseFileLock(a);
    const b = await acquireFileLock(lock);
    expect(b.owner).not.toBe(a.owner);
    releaseFileLock(b);
  });

  it("放锁核对 owner：被接管后 A 不能删 B 的锁", async () => {
    const a = await acquireFileLock(lock);
    rmSync(lock); // 模拟 B 接管
    const b = await acquireFileLock(lock);
    releaseFileLock(a);
    expect(readLock().owner).toBe(b.owner);
    releaseFileLock(b);
  });

  it("持有者 pid 已死 → 接管（很快，不必等满）", async () => {
    writeLock({ owner: "dead-owner", pid: 999_999, at: Date.now() });
    const lockHandle = await acquireFileLock(lock, { waitMs: 1000 });
    expect(readLock().owner).toBe(lockHandle.owner);
    releaseFileLock(lockHandle);
  });

  it("活进程的锁即使很旧也不接管（不按锁龄抢）", async () => {
    writeLock({ owner: "alive", pid: process.pid, at: Date.now() - 600_000 });
    const task = acquireFileLock(lock, { waitMs: 120, pollMs: 15 });
    await expect(task).rejects.toThrow(FileLockTimeoutError);
    // 锁还在，且还是原持有者
    expect(readLock().owner).toBe("alive");
  });

  it("读不出内容（空锁）不自动接管，超时报明确的 unreadable", async () => {
    writeFileSync(lock, "", "utf8");
    const past = new Date(Date.now() - 60_000);
    utimesSync(lock, past, past); // 就算放很久，也不猜
    let error: unknown;
    try {
      await acquireFileLock(lock, { waitMs: 120, pollMs: 15 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(FileLockTimeoutError);
    expect((error as FileLockTimeoutError).reason).toBe("unreadable");
  });

  it("仲裁持有者已死（ESRCH）→ 清仲裁后接管", async () => {
    writeLock({ owner: "dead-owner", pid: 999_999, at: Date.now() });
    writeFileSync(`${lock}.takeover`, JSON.stringify({ owner: "dead-claim", pid: 999_999, at: Date.now() }), "utf8");
    const lockHandle = await acquireFileLock(lock, { waitMs: 1000 });
    expect(readLock().owner).toBe(lockHandle.owner);
    releaseFileLock(lockHandle);
  });

  it("仲裁被活进程持有 → 不按 mtime 抢（评审 P0-1），超时 busy", async () => {
    writeLock({ owner: "dead-owner", pid: 999_999, at: Date.now() });
    const claim = `${lock}.takeover`;
    writeFileSync(claim, JSON.stringify({ owner: "alive-claim", pid: process.pid, at: Date.now() - 600_000 }), "utf8");
    const past = new Date(Date.now() - 600_000);
    utimesSync(claim, past, past); // 文件很旧，但持有进程活着 → 不抢

    let error: unknown;
    try {
      await acquireFileLock(lock, { waitMs: 150, pollMs: 15 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(FileLockTimeoutError);
    expect(readLock(claim).owner).toBe("alive-claim"); // 仲裁没被误删
    expect(readLock().owner).toBe("dead-owner"); // 旧锁也没被抢走
  });
});

describe("removeStaleTemps", () => {
  it("只删过期的、匹配的 tmp；新鲜的不动", () => {
    writeFileSync(join(dir, "PR-001.json.1.abc.tmp"), "x", "utf8");
    const old = new Date(Date.now() - 60 * 60 * 1000);
    utimesSync(join(dir, "PR-001.json.1.abc.tmp"), old, old);
    writeFileSync(join(dir, "PR-001.json.2.def.tmp"), "y", "utf8");
    expect(removeStaleTemps(lock, /\.tmp$/, 10 * 60 * 1000)).toBe(1);
    expect(() => readFileSync(join(dir, "PR-001.json.2.def.tmp"), "utf8")).not.toThrow();
  });
});
