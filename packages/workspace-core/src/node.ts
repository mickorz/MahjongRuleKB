// 工作区文件读写（Node 适配层，唯一碰磁盘的文件）
//
// 边界：
// - 所有入口先过 paths.ts 的规范化与权限判定，再做 realpath 校验（防符号链接逃逸）；
// - 写入用「临时文件 + rename」原子替换，默认不覆盖已有文件；
// - 只做普通文本文件读写，不做 Shell、网络、二进制解析。
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

import {
  createPolicy,
  decideAccess,
  normalizeRelativePath,
  matchesGlob,
  WorkspacePathError,
  type AccessMode,
  type WorkspacePolicy,
} from "./paths.ts";

export type WorkspaceErrorCode =
  | "bad_path"
  | "escaped_root"
  | "symlink_escape"
  | "not_found"
  | "not_a_file"
  | "not_a_directory"
  | "denied"
  | "sensitive"
  | "too_large"
  | "exists"
  | "unsupported";

export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;

  constructor(code: WorkspaceErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "WorkspaceError";
  }
}

export interface WorkspaceOptions {
  /** 工作区根目录（绝对路径） */
  root: string;
  policy?: WorkspacePolicy;
  /** 单文件读取上限，默认 512KB */
  maxReadBytes?: number;
}

export interface ListOptions {
  /** 相对目录，默认工作区根 */
  dir?: string;
  /** 递归深度，默认 1（只看当前层）；0 表示只看目录本身 */
  depth?: number;
  /** 最多返回条目数，默认 200 */
  limit?: number;
}

export interface ListEntry {
  path: string;
  type: "file" | "directory";
  size: number;
}

export interface ReadOptions {
  maxBytes?: number;
  /** 允许的扩展名（含点），不给则不限（仍受敏感文件规则约束） */
  extensions?: readonly string[];
}

function within(root: string, child: string): boolean {
  const r = resolve(root);
  const c = resolve(child);
  if (c === r) return true;
  return c.startsWith(r.endsWith(sep) ? r : r + sep);
}

export interface Workspace {
  readonly root: string;
  readonly policy: WorkspacePolicy;
  listFiles(options?: ListOptions): ListEntry[];
  readFile(path: string, options?: ReadOptions): string;
  /** 读原始字节（PDF / Office 等二进制容器）；同样受权限、路径与大小上限约束 */
  readBytes(path: string, options?: ReadOptions): Uint8Array;
  writeFile(path: string, content: string, options?: { overwrite?: boolean }): { path: string; bytes: number };
  searchFiles(query: string, options?: { dir?: string; extensions?: readonly string[]; limit?: number }): ListEntry[];
  createDirectory(path: string): void;
  verifyFile(path: string): { path: string; bytes: number };
}

/** 打开一个工作区：根目录必须已存在，解析一次 realpath 后固定 */
export function openWorkspace(options: WorkspaceOptions): Workspace {
  const root = realpathSync(resolve(options.root));
  if (!statSync(root).isDirectory()) throw new WorkspaceError("not_a_directory", `工作区根不是目录：${root}`);
  const policy = options.policy ?? createPolicy();
  const maxReadBytes = options.maxReadBytes ?? 512 * 1024;

  const rel = (input: string): string => {
    try {
      return normalizeRelativePath(input);
    } catch (error) {
      throw new WorkspaceError("bad_path", (error as WorkspacePathError).message);
    }
  };

  /** 规范化 + 权限 + 真实路径校验，返回绝对路径 */
  const resolveInside = (input: string, mode: AccessMode, mustExist: boolean): string => {
    const relative = rel(input);
    const decision = decideAccess(policy, mode, relative);
    if (!decision.ok) {
      throw decision.reason === "sensitive"
        ? new WorkspaceError("sensitive", `敏感文件不允许${mode === "read" ? "读取" : "写入"}：${relative}`)
        : new WorkspaceError("denied", `没有${mode === "read" ? "读取" : "写入"}权限：${relative}`);
    }
    const abs = resolve(root, relative);
    if (!within(root, abs)) throw new WorkspaceError("escaped_root", `路径越出工作区：${relative}`);
    if (!existsSync(abs)) {
      if (mustExist) throw new WorkspaceError("not_found", `路径不存在：${relative}`);
      // 新建路径：向上找到最近一个已存在的祖先，确认它真实位于工作区内（防符号链接父目录逃逸）
      let ancestor = dirname(abs);
      while (!existsSync(ancestor)) {
        const next = dirname(ancestor);
        if (next === ancestor || !within(root, next)) throw new WorkspaceError("escaped_root", `路径越出工作区：${relative}`);
        ancestor = next;
      }
      if (!within(root, ancestor)) throw new WorkspaceError("escaped_root", `路径越出工作区：${relative}`);
      if (!within(root, realpathSync(ancestor))) throw new WorkspaceError("symlink_escape", `符号链接逃逸：${relative}`);
      return abs;
    }
    const real = realpathSync(abs);
    if (!within(root, real)) throw new WorkspaceError("symlink_escape", `符号链接逃逸：${relative}`);
    return real;
  };

  const listFiles = (listOptions: ListOptions = {}): ListEntry[] => {
    const dir = rel(listOptions.dir ?? ".");
    const base = resolveInside(dir, "read", true);
    if (!statSync(base).isDirectory()) throw new WorkspaceError("not_a_directory", `不是目录：${dir}`);
    const depth = Math.max(0, listOptions.depth ?? 1);
    const limit = Math.max(1, listOptions.limit ?? 200);
    const prefix = dir === "." ? "" : dir;
    const out: ListEntry[] = [];

    const walk = (currentAbs: string, currentRel: string, level: number): void => {
      if (out.length >= limit) return;
      for (const entry of readdirSync(currentAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (out.length >= limit) return;
        const abs = join(currentAbs, entry.name);
        const relative = currentRel ? `${currentRel}/${entry.name}` : entry.name;
        if (!decideAccess(policy, "read", relative).ok) continue;
        if (entry.isDirectory()) {
          out.push({ path: relative, type: "directory", size: 0 });
          if (level < depth) walk(abs, relative, level + 1);
        } else if (entry.isFile()) {
          out.push({ path: relative, type: "file", size: statSync(abs).size });
        }
      }
    };

    walk(base, prefix, 0);
    return out;
  };

  const readFile = (path: string, readOptions: ReadOptions = {}): string => {
    const relative = rel(path);
    const abs = resolveInside(relative, "read", true);
    if (!statSync(abs).isFile()) throw new WorkspaceError("not_a_file", `不是文件：${relative}`);
    if (readOptions.extensions && !readOptions.extensions.some((ext) => relative.toLowerCase().endsWith(ext.toLowerCase()))) {
      throw new WorkspaceError("unsupported", `不支持的文件类型：${relative}`);
    }
    const size = statSync(abs).size;
    const limit = readOptions.maxBytes ?? maxReadBytes;
    if (size > limit) throw new WorkspaceError("too_large", `文件超过 ${limit} 字节：${relative}（${size}）`);
    return readFileSync(abs, "utf8");
  };

  const readBytes = (path: string, readOptions: ReadOptions = {}): Uint8Array => {
    const relative = rel(path);
    const abs = resolveInside(relative, "read", true);
    if (!statSync(abs).isFile()) throw new WorkspaceError("not_a_file", `不是文件：${relative}`);
    if (readOptions.extensions && !readOptions.extensions.some((ext) => relative.toLowerCase().endsWith(ext.toLowerCase()))) {
      throw new WorkspaceError("unsupported", `不支持的文件类型：${relative}`);
    }
    const size = statSync(abs).size;
    const limit = readOptions.maxBytes ?? maxReadBytes;
    if (size > limit) throw new WorkspaceError("too_large", `文件超过 ${limit} 字节：${relative}（${size}）`);
    return new Uint8Array(readFileSync(abs));
  };

  const writeFile = (path: string, content: string, writeOptions: { overwrite?: boolean } = {}): { path: string; bytes: number } => {
    const relative = rel(path);
    const abs = resolveInside(relative, "write", false);
    if (!within(root, dirname(abs))) throw new WorkspaceError("escaped_root", `路径越出工作区：${relative}`);
    const exists = existsSync(abs);
    if (exists && !writeOptions.overwrite) throw new WorkspaceError("exists", `文件已存在（不允许静默覆盖）：${relative}`);
    if (exists) {
      if (!statSync(abs).isFile()) throw new WorkspaceError("not_a_file", `不是文件：${relative}`);
    } else {
      mkdirSync(dirname(abs), { recursive: true });
    }
    const tmp = `${abs}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    writeFileSync(tmp, content, "utf8");
    try {
      renameSync(tmp, abs);
    } catch (error) {
      rmSync(tmp, { force: true });
      throw error;
    }
    return { path: relative, bytes: Buffer.byteLength(content, "utf8") };
  };

  const searchFiles = (
    query: string,
    searchOptions: { dir?: string; extensions?: readonly string[]; limit?: number } = {},
  ): ListEntry[] => {
    const needle = query.toLowerCase();
    if (!needle) return [];
    const limit = Math.max(1, searchOptions.limit ?? 50);
    const candidates = listFiles({ dir: searchOptions.dir ?? ".", depth: 4, limit: limit * 10 });
    const out: ListEntry[] = [];
    for (const entry of candidates) {
      if (out.length >= limit) break;
      if (entry.type !== "file") continue;
      if (searchOptions.extensions && !searchOptions.extensions.some((ext) => entry.path.toLowerCase().endsWith(ext.toLowerCase()))) continue;
      const nameHit = entry.path.toLowerCase().includes(needle);
      if (nameHit) {
        out.push(entry);
        continue;
      }
      try {
        const text = readFile(entry.path, { maxBytes: 128 * 1024 });
        if (text.toLowerCase().includes(needle)) out.push(entry);
      } catch {
        // 读不了（超限/编码/敏感）的文件跳过，不让一次搜索整体失败
      }
    }
    return out;
  };

  const createDirectory = (path: string): void => {
    const abs = resolveInside(rel(path), "write", false);
    mkdirSync(abs, { recursive: true });
  };

  const verifyFile = (path: string): { path: string; bytes: number } => {
    const relative = rel(path);
    const abs = resolveInside(relative, "read", true);
    if (!statSync(abs).isFile()) throw new WorkspaceError("not_a_file", `不是文件：${relative}`);
    return { path: relative, bytes: statSync(abs).size };
  };

  return { root, policy, listFiles, readFile, readBytes, writeFile, searchFiles, createDirectory, verifyFile };
}

/** 给测试与调用方用：判断某个相对路径是否命中写权限 */
export function canWrite(policy: WorkspacePolicy, path: string): boolean {
  return policy.write.some((pattern) => matchesGlob(pattern, path));
}
