// 原子 JSON 读写（Node 适配层）：给运行时状态文件用
//
// 为什么要有这个：仓库里 tmp→rename 这 5 行被抄了 4 份（pending-store / shared/answers / coverage /
// extraction-runner），而 skill-events 的 run.json 和 workspaces-store 的 config.json 干脆是裸
// writeFileSync——后者是「当前工作区」指针，写一半崩溃就丢当前库。收敛成一份，顺带补齐：
// - tmp 文件名带 pid：多实例同库不互踩
// - 旧文件先转 .bak：rename 失败时正式文件还在；两次 rename 之间崩溃也能从 .bak 读
// - 读：正式 → .bak → undefined，调用方决定兜底
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface AtomicWriteOptions {
  /** 是否先把旧文件转成 .bak（默认 true） */
  backup?: boolean;
  /** 备份保留几份？目前只保留最近一份 */
  keepBackups?: 1;
}

export interface AtomicRead<T> {
  value: T;
  /** 来自正式文件还是备份 */
  from: "primary" | "backup";
}

/** 原子写 JSON：tmp(pid) → 旧文件转 .bak → rename */
export function writeJsonAtomic(path: string, value: unknown, options: AtomicWriteOptions = {}): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  const backup = `${path}.bak`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");

  if (options.backup !== false && existsSync(path)) {
    // 旧文件转备份；失败不致命（可能被占用/权限），继续尝试替换
    try {
      renameSync(path, backup);
    } catch {
      /* 正式文件还在，下面 rename 成功就覆盖它 */
    }
  }
  try {
    renameSync(tmp, path);
  } catch (error) {
    // 替换失败：tmp 清掉；若已转 .bak 则尝试还原，不留「正式缺失」窗口
    rmSync(tmp, { force: true });
    if (existsSync(backup) && !existsSync(path)) {
      try {
        renameSync(backup, path);
      } catch {
        /* 还原也失败，交给 readJsonRecover 从 .bak 读 */
      }
    }
    throw error;
  }
}

/** 原子写任意文本（非 JSON） */
export function writeTextAtomic(path: string, text: string, options: AtomicWriteOptions = {}): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  const backup = `${path}.bak`;
  writeFileSync(tmp, text, "utf8");
  if (options.backup !== false && existsSync(path)) {
    try {
      renameSync(path, backup);
    } catch {
      /* 同上 */
    }
  }
  try {
    renameSync(tmp, path);
  } catch (error) {
    rmSync(tmp, { force: true });
    if (existsSync(backup) && !existsSync(path)) {
      try {
        renameSync(backup, path);
      } catch {
        /* 交给读取侧 */
      }
    }
    throw error;
  }
}

/**
 * 可恢复读：正式文件缺失/坏 JSON → 读 .bak → undefined。
 * 调用方拿到 undefined 后自行决定「空状态」还是「报错」。
 */
export function readJsonRecover<T>(path: string): AtomicRead<T> | undefined {
  if (existsSync(path)) {
    try {
      return { value: JSON.parse(readFileSync(path, "utf8")) as T, from: "primary" };
    } catch {
      /* 坏 JSON，落到备份 */
    }
  }
  const backup = `${path}.bak`;
  if (existsSync(backup)) {
    try {
      return { value: JSON.parse(readFileSync(backup, "utf8")) as T, from: "backup" };
    } catch {
      /* 备份也坏 */
    }
  }
  return undefined;
}

/** 清掉上次崩溃残留的 tmp（只认 <base>.tmp-<pid> 形态；别的进程还在写的删不掉会跳过） */
export function sweepTempFiles(path: string): number {
  let removed = 0;
  const dir = dirname(path);
  const base = path.split(/[\\/]/).pop() ?? "";
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!name.startsWith(`${base}.tmp-`)) continue;
    try {
      rmSync(join(dir, name), { force: true });
      removed += 1;
    } catch {
      /* 还在被写，跳过 */
    }
  }
  return removed;
}

/** 文件是否存在且非空 */
export function isNonEmptyFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile() && statSync(path).size > 0;
}
