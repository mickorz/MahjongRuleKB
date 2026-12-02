// 工作区相对路径规范化与权限判定（纯函数，不碰磁盘）
//
// 边界：
// - 输入一律视为「工作区相对路径」，绝对路径、盘符、反斜杠伪装、`..` 段一律拒绝；
// - 权限用 glob 白名单（`**` 跨目录、`*` 单段、`?` 单字符），读与写分开；
// - 敏感文件名默认拒绝，调用方可以再叠加自己的拒绝清单；
// - 真正的 realpath / 符号链接校验在 node.ts（需要磁盘），这里只做字符串层。

export type PathErrorCode = "empty" | "absolute" | "traversal" | "invalid_chars";

export class WorkspacePathError extends Error {
  readonly code: PathErrorCode;

  constructor(code: PathErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "WorkspacePathError";
  }
}

const WINDOWS_DRIVE = /^[a-zA-Z]:/;

/** 把用户/模型给的路径规范成 `a/b/c`，拒绝逃逸写法 */
export function normalizeRelativePath(input: string): string {
  if (typeof input !== "string") throw new WorkspacePathError("empty", "路径必须是字符串");
  const raw = input.trim();
  if (!raw) throw new WorkspacePathError("empty", "路径不能为空");
  if (raw.includes("\0")) throw new WorkspacePathError("invalid_chars", "路径不能包含空字节");

  const unified = raw.replace(/\\/g, "/");
  if (unified.startsWith("/") || WINDOWS_DRIVE.test(unified)) {
    throw new WorkspacePathError("absolute", `只接受工作区相对路径：${input}`);
  }

  const parts: string[] = [];
  for (const seg of unified.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") throw new WorkspacePathError("traversal", `路径不能包含 ..：${input}`);
    parts.push(seg);
  }
  // 工作区根本身用 "." 表示
  if (parts.length === 0) return ".";
  return parts.join("/");
}

/** 单段通配：`*` 任意字符（不跨 `/`），`?` 单字符 */
function matchSegment(pattern: string, segment: string): boolean {
  if (pattern === "*") return true;
  const re = new RegExp(
    "^" +
      pattern
        .split("")
        .map((ch) => (ch === "*" ? "[^/]*" : ch === "?" ? "[^/]" : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&")))
        .join("") +
      "$",
  );
  return re.test(segment);
}

/** glob 匹配：支持 `**`（跨任意层）、`*`、`?` */
export function matchesGlob(pattern: string, path: string): boolean {
  const p = normalizeRelativePath(pattern);
  const target = normalizeRelativePath(path);
  if (p === "**") return true;
  if (p === target) return true;
  if (target === ".") return false;

  const pat = p.split("/");
  const seg = target.split("/");
  const memo = new Map<string, boolean>();

  const walk = (i: number, j: number): boolean => {
    const key = `${i}:${j}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let result: boolean;
    if (i === pat.length) result = j === seg.length;
    else if (pat[i] === "**") result = walk(i + 1, j) || (j < seg.length && walk(i, j + 1));
    else result = j < seg.length && matchSegment(pat[i]!, seg[j]!) && walk(i + 1, j + 1);
    memo.set(key, result);
    return result;
  };

  return walk(0, 0);
}

export type AccessMode = "read" | "write";

export interface WorkspacePolicy {
  /** 允许读取的相对路径 glob */
  read: readonly string[];
  /** 允许写入的相对路径 glob（目录白名单） */
  write: readonly string[];
}

/** 默认拒绝的敏感文件名（任何目录层级） */
export const DEFAULT_DENY_PATTERNS: readonly string[] = [
  "**/.env",
  "**/.env.*",
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/id_rsa",
  "**/id_rsa.*",
  "**/.git/**",
  "**/.ssh/**",
];

export function isSensitivePath(path: string): boolean {
  const target = normalizeRelativePath(path);
  return DEFAULT_DENY_PATTERNS.some((pattern) => matchesGlob(pattern, target));
}

export interface AccessDecision {
  ok: boolean;
  /** 拒绝原因：权限没命中 / 敏感文件 */
  reason?: "denied" | "sensitive";
}

/** 判断某路径在给定权限下是否可用（读或写） */
export function decideAccess(policy: WorkspacePolicy, mode: AccessMode, path: string): AccessDecision {
  const target = normalizeRelativePath(path);
  // 根目录本身允许列目录（子条目仍逐条过滤）；写入永远不允许直接落到根
  if (target === ".") return mode === "read" ? { ok: true } : { ok: false, reason: "denied" };
  if (isSensitivePath(target)) return { ok: false, reason: "sensitive" };
  const allow = mode === "read" ? policy.read : policy.write;
  return allow.some((pattern) => matchesGlob(pattern, target)) ? { ok: true } : { ok: false, reason: "denied" };
}

const DEFAULT_READ = ["**"];
const DEFAULT_WRITE: readonly string[] = [];

/** 组装权限：默认全工作区可读、不可写；调用方显式给出写白名单 */
export function createPolicy(input: { read?: readonly string[]; write?: readonly string[] } = {}): WorkspacePolicy {
  return {
    read: input.read ?? DEFAULT_READ,
    write: input.write ?? DEFAULT_WRITE,
  };
}
