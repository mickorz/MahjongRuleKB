// workspace-core 公开入口（纯函数部分）
//
// 磁盘实现单独在 ./node.ts：需要真实文件系统时才 import，避免纯计算场景被动拖进 node:fs。
export {
  createPolicy,
  decideAccess,
  isSensitivePath,
  matchesGlob,
  normalizeRelativePath,
  WorkspacePathError,
  DEFAULT_DENY_PATTERNS,
  type AccessDecision,
  type AccessMode,
  type WorkspacePolicy,
} from "./paths.ts";

export type {
  ListEntry,
  ListOptions,
  ReadOptions,
  Workspace,
  WorkspaceErrorCode,
  WorkspaceOptions,
} from "./node.ts";

export {
  writeJsonAtomic,
  writeTextAtomic,
  readJsonRecover,
  sweepTempFiles,
  isNonEmptyFile,
  type AtomicRead,
  type AtomicWriteOptions,
} from "./atomic.ts";
