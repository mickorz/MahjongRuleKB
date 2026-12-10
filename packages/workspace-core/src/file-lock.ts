// 跨进程写锁：整个仓库只用这一份实现（Task Status 与 Proposal 共用）
//
// 为什么需要：JSON 文件只能靠「唯一 tmp + 原子 rename」保证单次写完整，
// 但「读-改-写」序列（分配编号、revision CAS）必须有人把门，否则两个进程会互相覆盖。
//
// 设计取舍（见 dev-docs/design/2026-12-02-Batch3-Proposal并发写入安全设计.md §2）：
// 1. **只有明确证明进程不存在（ESRCH）才回收锁**。EPERM / 未知错误一律当「无法确认」，
//    宁可持续超时报错，也不抢活跃进程的锁——抢错就是两个进程同时写坏 JSON。
// 2. **锁文件出现时内容已完整**：先写唯一 tmp，再 hard link 到锁路径（独占、原子）。
//    这样「空文件只有一半可能」消失。回退路径（文件系统不支持 hard link）用 O_EXCL，
//    此时读不出内容的锁按安全失败处理：不自动接管，超时报错并提示人工删。
// 3. **接管要过仲裁**：多个进程同时发现残锁，用 <lock>.takeover 独占创建决出唯一接管者，
//    拿到仲裁后重新核验旧锁身份才删——避免「C 删掉 B 刚建的新锁」。
// 4. 不按锁龄抢活进程：持锁进程可能只是卡在一次写里。
import {
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";

/** 进程是否还存在：只有 ESRCH 才算死 */
export type PidState = "alive" | "dead" | "unknown";

export function pidState(pid: number): PidState {
  if (!Number.isInteger(pid) || pid <= 0) return "unknown";
  try {
    process.kill(pid, 0);
    return "alive";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return "dead";
    // EPERM = 进程存在但无权限发信号；其它（EINVAL 等）= 无法确认
    return code === "EPERM" ? "alive" : "unknown";
  }
}

export interface FileLockContent {
  owner: string;
  pid: number;
  at: number;
}

export interface FileLockHandle {
  file: string;
  owner: string;
}

export interface FileLockOptions {
  /** 等待上限（毫秒），超时抛 FileLockTimeoutError */
  waitMs?: number;
  /** 轮询间隔（毫秒） */
  pollMs?: number;
}

export class FileLockTimeoutError extends Error {
  readonly file: string;
  readonly reason: "busy" | "unreadable";
  constructor(file: string, reason: "busy" | "unreadable") {
    super(
      reason === "unreadable"
        ? `锁文件内容不可读，未自动接管：${file}（确认没有其它进程在写后，手工删除该文件）`
        : `文件被其它进程锁住，等待超时：${file}`,
    );
    this.name = "FileLockTimeoutError";
    this.file = file;
    this.reason = reason;
  }
}

const DEFAULT_WAIT_MS = 3000;
const DEFAULT_POLL_MS = 25;

function readLock(file: string): FileLockContent | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<FileLockContent>;
    if (typeof raw?.owner === "string" && typeof raw?.pid === "number") {
      return { owner: raw.owner, pid: raw.pid, at: typeof raw.at === "number" ? raw.at : 0 };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function mtimeMs(file: string): number | undefined {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

/** 锁内容发布：先写唯一 tmp，再 hard link 到目标（出现即完整） */
function publishLockFile(file: string, content: FileLockContent): "created" | "exists" {
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmp, JSON.stringify(content), "utf8");
  try {
    linkSync(tmp, file);
    return "created";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return "exists";
    // 文件系统不支持 hard link（少数网络盘）→ 回退 O_EXCL；此时内容有短暂空窗，
    // 由「读不出内容不自动接管」兜底（安全失败）
    let fd: number;
    try {
      fd = openSync(file, "wx");
    } catch (openError) {
      if ((openError as NodeJS.ErrnoException).code === "EEXIST") return "exists";
      throw openError;
    }
    try {
      writeFileSync(fd, JSON.stringify(content), "utf8");
    } finally {
      closeSync(fd);
    }
    return "created";
  } finally {
    rmSync(tmp, { force: true });
  }
}

export interface TakeoverClaim {
  file: string;
  owner: string;
}

/**
 * 拿仲裁：唯一接管者才允许删旧锁。
 *
 * 仲裁文件本身也必须安全（评审 P0-1「不要让锁的锁再出现一个不安全的锁」）：
 * - 与锁文件同一套原子发布（tmp + hard link），出现即内容完整
 * - 残留仲裁**只在持有进程明确已死（ESRCH）时**清理，绝不按 mtime 抢活进程
 * - 返回带 owner 的句柄，释放时核对 owner
 */
function claimTakeover(file: string): TakeoverClaim | undefined {
  const claim = `${file}.takeover`;
  const owner = randomUUID();
  if (publishLockFile(claim, { owner, pid: process.pid, at: Date.now() }) === "created") return { file: claim, owner };

  // 已有仲裁：只有 pid 明确已死才清（清完等下一轮重试）
  const stale = readLock(claim);
  if (stale && pidState(stale.pid) === "dead") removeFileIfOwner(claim, stale.owner);
  return undefined;
}

/** 放仲裁：核对 owner 再删（自己的仲裁可能已被判死者清理，不能删新的） */
function releaseClaim(claim: TakeoverClaim): void {
  removeFileIfOwner(claim.file, claim.owner);
}

/**
 * 按 owner 删文件。
 * 残留的「读 → 删」窗口由两件事兜底：删除幂等 + 删旧锁前都重核旧锁身份；
 * 即便误删了别人的仲裁，最终也只有一个人能发布新锁（wx / hard link 的 EEXIST 保证）。
 */
function removeFileIfOwner(file: string, owner: string): void {
  if (readLock(file)?.owner !== owner) return;
  try {
    unlinkSync(file);
  } catch {
    /* 已被别人删掉 */
  }
}

/** 仲裁内：复核旧锁身份仍是那个死掉的 owner，才删 */
function takeoverIfStillDead(file: string, seen: FileLockContent): boolean {
  const again = readLock(file);
  if (!again || again.owner !== seen.owner || again.pid !== seen.pid) return false; // 已被别人接管
  if (pidState(again.pid) !== "dead") return false;
  try {
    unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * 拿文件锁（异步等待）。拿不到抛 FileLockTimeoutError。
 * 只能在短临界区里持锁：不做慢 IO、不嵌套调用另一个需要同一把锁的函数。
 */
export async function acquireFileLock(file: string, options: FileLockOptions = {}): Promise<FileLockHandle> {
  mkdirSync(dirname(file), { recursive: true });
  const waitMs = options.waitMs ?? DEFAULT_WAIT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const deadline = Date.now() + waitMs;
  let sawUnreadable = false;

  for (;;) {
    const owner = randomUUID();
    const result = publishLockFile(file, { owner, pid: process.pid, at: Date.now() });
    if (result === "created") return { file, owner };

    // 已有锁：判持有者
    const holder = readLock(file);
    if (!holder) {
      // 读不出内容 → 安全失败：不接管（可能是回退发布路径的空窗，也可能是坏文件）
      sawUnreadable = true;
    } else if (pidState(holder.pid) === "dead") {
      const claim = claimTakeover(file);
      if (claim) {
        try {
          takeoverIfStillDead(file, holder);
        } finally {
          releaseClaim(claim);
        }
      }
    }

    if (Date.now() > deadline) throw new FileLockTimeoutError(file, sawUnreadable ? "unreadable" : "busy");
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

/** 放锁：核对 owner 再删（超时后被接管时，不能删别人的锁） */
export function releaseFileLock(lock: FileLockHandle): void {
  const holder = readLock(lock.file);
  if (!holder || holder.owner !== lock.owner) return;
  try {
    unlinkSync(lock.file);
  } catch {
    /* 已被接管/已删 */
  }
}

/** 清理残留 tmp（调用方负责持锁；这里只做文件操作） */
export function removeStaleTemps(lockFile: string, pattern: RegExp, olderThanMs: number): number {
  const dir = dirname(lockFile);
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (!pattern.test(name)) continue;
    const path = join(dir, name);
    const ts = mtimeMs(path);
    if (ts === undefined || Date.now() - ts < olderThanMs) continue;
    try {
      unlinkSync(path);
      removed += 1;
    } catch {
      /* 还在被写 */
    }
  }
  return removed;
}
