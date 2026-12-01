// xspec 项目根发现与逻辑路径防护
//
// 为什么单独一层：Intake 适配 xspec 后，读写对象从「工作区内的 documents/rulebook」
// 变成「目标工程里的 knowledge/ 与 xtemp/」。一旦根目录或相对路径算错，就会出现
// 「在别的项目里写知识库」这类不可挽回的错误，因此根发现与路径校验必须先于任何业务代码。
//
// 约定：
// - 只接受逻辑路径（相对项目根、正斜杠分隔）；绝对路径、盘符、.. 一律拒绝
// - 所有真实路径都通过 resolveInside() 二次确认落在项目根内
// - knowledge / xtemp / skill 目录自身不得是符号链接（否则等于为逃逸开后门）
import { existsSync, lstatSync } from "node:fs";
import { dirname, isAbsolute, resolve, sep } from "node:path";

/** xspec skill 相对项目根的位置；同时用作根发现标志 */
export const XSPEC_SKILL_DIR = ".opencode/skills/xspec-structure-diff";
export const XSPEC_FLOW_FILE = `${XSPEC_SKILL_DIR}/references/yaml/flow.yaml`;
export const XSPEC_RULES_FILE = `${XSPEC_SKILL_DIR}/references/rules.md`;
export const KNOWLEDGE_DIR = "knowledge";
export const XTEMP_DIR = "xtemp";

export class XspecPathError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** 判断目录是否像 xspec 项目根：三个标志齐全才算 */
export function isXspecProjectRoot(dir: string): boolean {
  if (!dir || !isAbsoluteSafe(dir)) return false;
  return (
    existsSync(resolve(dir, KNOWLEDGE_DIR)) &&
    existsSync(resolve(dir, XSPEC_FLOW_FILE)) &&
    existsSync(resolve(dir, XSPEC_RULES_FILE))
  );
}

/** 绝对路径且看起来合法（不做存在性判断） */
function isAbsoluteSafe(p: string): boolean {
  return typeof p === "string" && p.length > 0 && isAbsolute(p);
}

export interface DiscoverOptions {
  /** 显式指定（CLI --project-root 或 env），优先级最高 */
  explicit?: string | undefined;
  /** 向上发现的起点（exe 所在目录或 cwd） */
  from?: string | undefined;
  /** 最多向上几层；默认到磁盘根，这里给上限防死循环 */
  maxDepth?: number;
}

export interface DiscoverResult {
  root: string;
  /** 来源，便于日志和错误提示 */
  via: "explicit" | "auto";
}

/**
 * 定位项目根。
 *
 * 优先级：explicit > 从 from 向上发现。
 * 规则：
 * - explicit 给了但无效 → 直接报错，不静默降级到自动发现（避免写错项目）
 * - 自动发现命中多个不同层级 → 返回最靠近 from 的那个；命中失败给出候选修法
 */
export function discoverProjectRoot(options: DiscoverOptions = {}): DiscoverResult {
  const explicit = options.explicit?.trim();
  if (explicit) {
    if (!isAbsoluteSafe(explicit)) {
      throw new XspecPathError("root_not_absolute", `项目根必须是绝对路径：${explicit}`);
    }
    const root = resolve(explicit);
    if (!isXspecProjectRoot(root)) {
      throw new XspecPathError(
        "root_not_xspec",
        `不是 xspec 项目根（需要 ${KNOWLEDGE_DIR}/、${XSPEC_FLOW_FILE}、${XSPEC_RULES_FILE} 三项齐全）：${root}`,
      );
    }
    return { root, via: "explicit" };
  }

  const start = resolve(options.from ?? process.cwd());
  const maxDepth = options.maxDepth ?? 64;
  let current = start;
  for (let depth = 0; depth <= maxDepth; depth += 1) {
    if (isXspecProjectRoot(current)) return { root: current, via: "auto" };
    const parent = dirname(current);
    if (parent === current) break; // 到盘符根
    current = parent;
  }

  throw new XspecPathError(
    "root_not_found",
    [
      `从 ${start} 向上找不到 xspec 项目根。`,
      `需要同时存在 ${KNOWLEDGE_DIR}/、${XSPEC_FLOW_FILE}、${XSPEC_RULES_FILE}。`,
      "用 --project-root <绝对路径> 或环境变量 XSPEC_PROJECT_ROOT 指定。",
    ].join("\n"),
  );
}

/**
 * 把逻辑路径解析成项目根内的真实路径。
 *
 * 拒绝：绝对路径、盘符、反斜杠混用、空段、`.`、`..`、以分隔符开头或结尾。
 * 返回的真实路径必然以 `${root}${sep}` 开头。
 */
export function resolveInside(root: string, logicalPath: string): string {
  const clean = normalizeLogical(logicalPath);
  const base = resolve(root);
  const target = resolve(base, ...clean.split("/"));
  if (target !== base && !target.startsWith(base + sep)) {
    throw new XspecPathError("path_escape", `路径逃出项目根：${logicalPath}`);
  }
  return target;
}

/** 逻辑路径规范化与校验（不接触文件系统） */
export function normalizeLogical(logicalPath: string): string {
  if (typeof logicalPath !== "string" || logicalPath.trim() === "") {
    throw new XspecPathError("path_empty", "路径不能为空");
  }
  if (isAbsolute(logicalPath) || /^[A-Za-z]:[\\/]/.test(logicalPath)) {
    throw new XspecPathError("path_absolute", `只接受相对项目根的路径：${logicalPath}`);
  }
  if (logicalPath.includes("\\")) {
    throw new XspecPathError("path_backslash", `逻辑路径用正斜杠分隔：${logicalPath}`);
  }
  const segments = logicalPath.split("/");
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") {
      throw new XspecPathError("path_invalid_segment", `路径含非法段「${segment}」：${logicalPath}`);
    }
  }
  return segments.join("/");
}

/**
 * 校验「这类数据目录」不是符号链接。
 *
 * 只查已存在的最外层；更深的具体文件交给 normalizeLogical + resolveInside，
 * 因为用户可能在 knowledge 内正常使用普通文件。
 */
export function assertNoSymlink(root: string, logicalPath: string): void {
  const target = resolveInside(root, logicalPath);
  if (!existsSync(target)) return;
  if (lstatSync(target).isSymbolicLink()) {
    throw new XspecPathError("symlink_denied", `不允许符号链接：${logicalPath}`);
  }
}

/** 目标玩法目录名：允许中文，但必须是单个路径段且不是控制目录 */
export function assertGameName(game: string): string {
  const name = game?.trim() ?? "";
  if (!name) throw new XspecPathError("game_empty", "玩法名不能为空");
  if (name === "." || name === "..") throw new XspecPathError("game_invalid", `玩法名非法：${name}`);
  if (/[\\/]/.test(name)) throw new XspecPathError("game_invalid", `玩法名不能含路径分隔符：${name}`);
  // Windows 保留字符：避免出现无法删除的目录
  if (/[<>:"|?*\u0000-\u001f]/.test(name)) throw new XspecPathError("game_invalid", `玩法名含非法字符：${name}`);
  return name;
}

/** 目标工程内的各类逻辑路径（唯一定义处，避免各处手拼字符串） */
export const xspecPaths = {
  knowledge: (game: string) => `${KNOWLEDGE_DIR}/${assertGameName(game)}`,
  knowledgeIndex: (game: string) => `${KNOWLEDGE_DIR}/${assertGameName(game)}/index.md`,
  diffDir: (game: string) => `${XTEMP_DIR}/${assertGameName(game)}/diff`,
  /** 上传的变体差异文档：放 xtemp（过程稿区），不进 knowledge 事实源 */
  sourceDir: (game: string) => `${XTEMP_DIR}/${assertGameName(game)}/source`,
  session: (game: string) => `${XTEMP_DIR}/${assertGameName(game)}/diff/session.json`,
  baseline: (game: string) => `${XTEMP_DIR}/${assertGameName(game)}/diff/baseline.md`,
} as const;
