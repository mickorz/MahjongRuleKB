// 提案存储：<kb>/.rule-studio/proposals/*.json 的读、写、编号、基座快照
//
// 提案是 Change 的通用产物（工作台、需求分析第 5 步、将来的 CLI / Agent 都写它），
// 所以归在 proposals/ 而不是 intake/。这里没有 HTTP，也没有业务判定。
//
// 并发安全（Batch 3）：
// - 所有写入共用一把全局写锁（workspace-core/file-lock），编号分配与落盘在同一临界区
// - 唯一 tmp + 原子 rename：任何时刻磁盘上要么完整旧版、要么完整新版
// - revision CAS：`updateProposal` 在锁内重读并比对期望版本，防止旧页面覆盖新内容
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";

import type { BaseBinding, ConfigProposalInput, RuleProposalInput } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { acquireFileLock, releaseFileLock, removeStaleTemps } from "../../../../packages/workspace-core/src/file-lock.ts";

export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** 提案编号上限：`PR-9999`，超出明确报错，绝不静默回绕 */
const MAX_PROPOSAL_NUMBER = 9999;
/** 提案库写锁：一个 kbRoot 一把 */
const LOCK_FILE = ".rule-studio/proposals/.write.lock";
const LOCK_WAIT_MS = 3000;
/** 残留 tmp 的清理门槛 */
const TEMP_TTL_MS = 10 * 60 * 1000;

export interface StoredProposal {
  id: string;
  /**
   * 版本号：每次写入 +1。旧的磁盘文件可能没有这个字段（读时补 0，首次写升级）。
   * CAS 用它判断「调用方改的是不是最新版」。
   */
  revision: number;
  proposal_type: "rule" | "config";
  change_id: string | null;
  target_variant: string;
  status: "draft" | "ready" | "approved" | "applied" | "rejected" | "stale" | "failed";
  base_binding: BaseBinding;
  target_path: string;
  target_sha256: string | null;
  created_at: string;
  updated_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  applied_at?: string | null;
  applied_sha256?: string | null;
  rejection_reason?: string | null;
  input: RuleProposalInput | ConfigProposalInput;
}

/** 磁盘形态：revision 可以缺失（历史文件） */
export type StoredProposalOnDisk = Omit<StoredProposal, "revision"> & { revision?: number };

/** 磁盘 → 运行时：补默认值，业务代码永远拿到确定的 revision */
export function normalizeProposal(raw: StoredProposalOnDisk): StoredProposal {
  return { ...raw, revision: typeof raw.revision === "number" && raw.revision >= 0 ? raw.revision : 0 };
}

export function proposalsDir(kbRoot: string): string {
  return join(kbRoot, ".rule-studio", "proposals");
}

export function proposalPath(kbRoot: string, id: string): string {
  return join(proposalsDir(kbRoot), `${id}.json`);
}

/** 读一条提案（不加锁：原子 rename 保证读到完整版本） */
export function readProposal(kbRoot: string, id: string): StoredProposal | undefined {
  const file = proposalPath(kbRoot, id);
  if (!existsSync(file)) return undefined;
  return normalizeProposal(JSON.parse(readFileSync(file, "utf8")) as StoredProposalOnDisk);
}

/**
 * 原子写：唯一 tmp + 直接 rename。
 *
 * 不复用 workspace-core/writeJsonAtomic：它先把目标转 .bak 再 rename，中间有「正式文件缺失」窗口；
 * 提案库要求任何时刻磁盘上都是完整版本，所以直接覆盖式 rename（Windows 上 EPERM/EBUSY 重试）。
 */
function writeProposalFile(kbRoot: string, proposal: StoredProposal): void {
  mkdirSync(proposalsDir(kbRoot), { recursive: true });
  const target = proposalPath(kbRoot, proposal.id);
  const tmp = `${target}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(proposal, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  try {
    renameWithRetry(tmp, target);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
}

function renameWithRetry(from: string, to: string, attempts = 3): void {
  for (let i = 0; ; i += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // Windows：目标被别的句柄占用时 rename 会 EPERM/EBUSY，短重试足够
      if (i + 1 < attempts && (code === "EPERM" || code === "EBUSY")) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        continue;
      }
      throw error;
    }
  }
}

/** 编号分配：只认 PR-<数字>.json；上限 9999 超出报错 */
export function nextProposalId(kbRoot: string): string {
  const dir = proposalsDir(kbRoot);
  const used = new Set<number>();
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      const m = /^PR-(\d+)\.json$/.exec(name);
      if (m) used.add(Number(m[1]));
    }
  }
  let next = 1;
  while (used.has(next)) next += 1;
  if (next > MAX_PROPOSAL_NUMBER) throw new Error(`提案编号已达上限（PR-${MAX_PROPOSAL_NUMBER}），请先归档旧提案`);
  return `PR-${String(next).padStart(3, "0")}`;
}

/** 读当前基座快照（杭州） */
export function readBaseBinding(kbRoot: string): BaseBinding {
  const manifestFile = join(kbRoot, "rulebook", "specs", "base", "hangzhou", "manifest.yaml");
  if (!existsSync(manifestFile)) return { ruleset_id: "unknown", version: "0.0.0", content_hash: "0".repeat(64) };
  const text = readFileSync(manifestFile, "utf8");
  const rulesetId = /ruleset_id:\s*(\S+)/.exec(text)?.[1] ?? "unknown";
  const version = /^version:\s*(\S+)/m.exec(text)?.[1] ?? "0.0.0";
  const contentHash = /content_hash:\s*(\S+)/.exec(text)?.[1] ?? sha256(text);
  return { ruleset_id: rulesetId, version, content_hash: contentHash };
}

/* ---------------- 写：唯一入口（编号 / revision / 原子提交都在锁内） ---------------- */

/** 新提案草稿：id 与 revision 由 store 分配 */
export type NewProposalDraft = Omit<StoredProposal, "id" | "revision">;

async function withLock<T>(kbRoot: string, fn: () => T | Promise<T>): Promise<T> {
  const lock = await acquireFileLock(join(kbRoot, LOCK_FILE), { waitMs: LOCK_WAIT_MS });
  try {
    return await fn();
  } finally {
    releaseFileLock(lock);
  }
}

/** 创建提案：编号分配 + 落盘在同一临界区（两个进程不会拿到同一个号） */
export async function createStoredProposal(kbRoot: string, build: (id: string) => NewProposalDraft): Promise<StoredProposal> {
  return withLock(kbRoot, () => {
    const id = nextProposalId(kbRoot);
    const proposal: StoredProposal = { id, revision: 1, ...build(id) };
    writeProposalFile(kbRoot, proposal);
    return proposal;
  });
}

/**
 * 锁内只读：给「读 → 校验 → 出去做副作用 → 回来 CAS」的场景用。
 * 不拿锁的 readProposal 仍然可用（原子 rename 保证完整），这里只是为了把前置校验串行化。
 */
export async function inspectProposal(kbRoot: string, id: string): Promise<StoredProposal | undefined> {
  return withLock(kbRoot, () => readProposal(kbRoot, id));
}

/** 锁内 IO：给「必须一锁到底」的操作（apply 要写目标文件 + 提交状态）用 */
export interface ProposalWriteIo {
  read(id: string): StoredProposal | undefined;
  /** 写盘并把 revision+1 后返回落盘对象；不做状态校验，调用方负责 */
  commit(next: StoredProposal): StoredProposal;
}

/**
 * 在提案库全局写锁内执行一段操作。
 *
 * 用途：Apply 需要「读 → 校验 → 写目标文件 → 写回状态」全程互斥，
 * 中途不能放锁（放锁就有第二个进程拿着同一个 approved 提案进来重复应用）。
 *
 * 注意：回调里**不能**再调 updateProposal / createStoredProposal（会再次请求同一把锁 → 自锁），
 * 只能用 io.read / io.commit。
 */
export async function withProposalWriteLock<T>(kbRoot: string, fn: (io: ProposalWriteIo) => T | Promise<T>): Promise<T> {
  return withLock(kbRoot, () =>
    fn({
      read: (id) => readProposal(kbRoot, id),
      commit: (next) => {
        const committed: StoredProposal = { ...next, revision: next.revision + 1, updated_at: new Date().toISOString() };
        writeProposalFile(kbRoot, committed);
        return committed;
      },
    }),
  );
}

export type UpdateOutcome =
  | { ok: true; proposal: StoredProposal }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "revision_conflict"; current: StoredProposal }
  | { ok: false; reason: "rejected"; error: string };

/**
 * 更新提案：锁内重读 → CAS → updater → revision+1 → 原子提交。
 *
 * - `expectedRevision === undefined`：以锁内读到的版本为期望值（等价当前语义，老客户端不变）
 * - updater 必须是纯的：只改对象，不做外部副作用（写文件请走 apply 的两道锁内操作）
 */
export async function updateProposal(
  kbRoot: string,
  id: string,
  expectedRevision: number | undefined,
  updater: (current: StoredProposal) => StoredProposal | { reject: string },
): Promise<UpdateOutcome> {
  return withLock(kbRoot, () => {
    const current = readProposal(kbRoot, id);
    if (!current) return { ok: false, reason: "not_found" } as const;
    if (expectedRevision !== undefined && expectedRevision !== current.revision) {
      return { ok: false, reason: "revision_conflict", current } as const;
    }
    const next = updater(current);
    if ("reject" in next) return { ok: false, reason: "rejected", error: next.reject } as const;
    const committed: StoredProposal = { ...next, id: current.id, revision: current.revision + 1, updated_at: new Date().toISOString() };
    writeProposalFile(kbRoot, committed);
    return { ok: true, proposal: committed } as const;
  });
}

/**
 * 清理残留 tmp：**必须持锁**（否则可能删掉别的进程正在写的文件）。
 * 服务启动时调一次即可；返回删除数量。
 */
export async function sweepProposalTemps(kbRoot: string): Promise<number> {
  return withLock(kbRoot, () => removeStaleTemps(join(kbRoot, LOCK_FILE), /\.json\.\d+\.[0-9a-f]+\.tmp$/, TEMP_TTL_MS));
}

export interface ProposalSummary {
  id: string;
  revision: number;
  proposal_type: StoredProposal["proposal_type"];
  target_variant: string;
  status: StoredProposal["status"];
  target_path: string;
  created_at: string;
  approved_by?: string;
}

/** 列表：只给列表页需要的字段（不把正文塞进列表） */
export function listProposals(kbRoot: string): ProposalSummary[] {
  const dir = proposalsDir(kbRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /^PR-\d+\.json$/.test(n))
    .map((n) => normalizeProposal(JSON.parse(readFileSync(join(dir, n), "utf8")) as StoredProposalOnDisk))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      id: p.id,
      revision: p.revision,
      proposal_type: p.proposal_type,
      target_variant: p.target_variant,
      status: p.status,
      target_path: p.target_path,
      created_at: p.created_at,
      ...(p.approved_by ? { approved_by: p.approved_by } : {}),
    }));
}

/** 目录 mtime（诊断用）：给调用方判断「提案目录最近有没有被写」 */
export function proposalsDirMtime(kbRoot: string): number | undefined {
  try {
    return statSync(proposalsDir(kbRoot)).mtimeMs;
  } catch {
    return undefined;
  }
}
