// xspec 知识库枚举与基线链解析
//
// 口径来源：目标工程 references/rules.md
// - 全文基线：knowledge/ 下 index.md 的「## 类型」标为「全文」的库
// - 差异库：index.md 写了「## 基线 / - 目录：」的库，叠加在它声明的库之上
// - 基线链：沿 index.md 的目录声明向上，直到没有声明为止（全文基座在链首）
//
// 为什么不用正则一把梭：基线链错一层就会让后续差异卡全部对不上基座，
// 因此解析失败必须能指名哪一级、哪一行错了，而不是返回空链。
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { KNOWLEDGE_DIR, resolveInside, XspecPathError } from "./paths.ts";

export interface KnowledgeLibrary {
  /** 目录名，如「杭州麻将」 */
  name: string;
  /** 逻辑路径，如 knowledge/杭州麻将 */
  path: string;
  /** index.md 的 H1 标题 */
  title: string;
  /** index.md 里声明的基线逻辑路径（差异库才有） */
  basePath?: string;
  /** 是否全文基线 */
  full: boolean;
  /** 扫到的阶段 Markdown（ST-xxx*.md），按名字排序 */
  stages: string[];
  /** 解析该库遇到的问题（有值即不可用于推荐） */
  problems: string[];
}

export interface KnowledgeScan {
  root: string;
  libraries: KnowledgeLibrary[];
  /** 解析期问题（目录级），与单个库的 problems 区分 */
  problems: string[];
}

const STAGE_FILE_RE = /^ST-\d+.*\.md$/;
const MAX_CHAIN = 8;

/** 读 first match 的捕获组；没有则 undefined */
function match(text: string, re: RegExp): string | undefined {
  return re.exec(text)?.[1]?.trim();
}

/** 取某个二级标题下的正文（到下一个二级标题为止）；按行扫描，避免正则跨行边界出错 */
function sectionBody(text: string, heading: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${heading}` || line.trim() === `##${heading}`);
  if (start === -1) return "";
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    body.push(line);
  }
  return body.join("\n");
}

/** 解析 index.md 的元数据（纯函数，便于单测） */
export function parseIndexMeta(text: string): { title: string; basePath?: string; full: boolean } {
  const title = match(text, /^#\s+(.+)$/m) ?? "";
  const basePath = match(text, /^-\s*目录：`([^`]+)`/m);
  // 「## 类型」节里出现「全文」即视为全文基线
  const full = /全文/.test(sectionBody(text, "类型"));
  return { title, ...(basePath ? { basePath } : {}), full };
}

/**
 * 扫描 knowledge/ 下所有库。
 *
 * 不做任何「猜」：缺 index.md 的目录记为不可用并给出原因；
 * 基线目录不存在、指向自身、成环，记在该库 problems 上。
 */
export function scanKnowledge(root: string): KnowledgeScan {
  const problems: string[] = [];
  const knowledgeDir = resolveInside(root, KNOWLEDGE_DIR);
  if (!existsSync(knowledgeDir)) {
    return { root, libraries: [], problems: [`缺少 ${KNOWLEDGE_DIR}/ 目录`] };
  }
  if (lstatSync(knowledgeDir).isSymbolicLink()) {
    return { root, libraries: [], problems: [`${KNOWLEDGE_DIR}/ 是符号链接，不安全`] };
  }

  const byName = new Map<string, KnowledgeLibrary>();
  const names = readdirSync(knowledgeDir).sort((a, b) => a.localeCompare(b, "zh"));
  for (const name of names) {
    const dir = join(knowledgeDir, name);
    let stat;
    try {
      stat = lstatSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) continue;

    const indexPath = join(dir, "index.md");
    const library: KnowledgeLibrary = {
      name,
      path: `${KNOWLEDGE_DIR}/${name}`,
      title: name,
      full: false,
      stages: readdirSync(dir)
        .filter((f) => STAGE_FILE_RE.test(f))
        .sort((a, b) => a.localeCompare(b)),
      problems: [],
    };

    if (!existsSync(indexPath)) {
      library.problems.push("缺少 index.md");
      byName.set(name, library);
      continue;
    }
    const meta = parseIndexMeta(readFileSync(indexPath, "utf8"));
    if (meta.title) library.title = meta.title;
    library.full = meta.full;
    if (meta.basePath) library.basePath = meta.basePath;
    if (!meta.title) library.problems.push("index.md 缺少 H1 标题");
    if (!meta.full && !meta.basePath) library.problems.push("index.md 既没标「类型：全文」也没写基线目录");
    byName.set(name, library);
  }

  // 基线目录存在性与自引用检查
  for (const library of byName.values()) {
    if (!library.basePath) continue;
    const declared = library.basePath.replace(/\/+$/, "");
    if (declared === library.path) {
      library.problems.push("基线写成自己");
      continue;
    }
    const target = declared.startsWith(`${KNOWLEDGE_DIR}/`) ? declared.slice(KNOWLEDGE_DIR.length + 1) : declared;
    const targetLibrary = byName.get(target);
    if (!targetLibrary) {
      library.problems.push(`基线库不存在：${declared}`);
    }
  }

  if (byName.size === 0) problems.push(`${KNOWLEDGE_DIR}/ 下没有任何知识库`);

  return {
    root,
    libraries: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "zh")),
    problems,
  };
}

export interface BaselineChain {
  /** 链首是全文基座，链尾是当前库 */
  libraries: KnowledgeLibrary[];
  /** 链路问题；有值即不可作为基线使用 */
  problems: string[];
}

/**
 * 解析某库的完整基线链（含自身）。
 *
 * 全文基线自身只有一节；差异库向上展开，最多 MAX_CHAIN 层，检测成环。
 */
export function resolveBaselineChain(scan: KnowledgeScan, gameName: string): BaselineChain {
  const byName = new Map(scan.libraries.map((l) => [l.name, l]));
  const chain: KnowledgeLibrary[] = [];
  const seen = new Set<string>();
  const problems: string[] = [];

  let current = byName.get(gameName);
  if (!current) return { libraries: [], problems: [`知识库里没有「${gameName}」`] };

  for (let depth = 0; depth < MAX_CHAIN; depth += 1) {
    if (seen.has(current.name)) {
      problems.push(`基线成环：${[...seen, current.name].join(" → ")}`);
      break;
    }
    seen.add(current.name);
    chain.unshift(current);
    if (current.problems.length > 0) {
      problems.push(`${current.name}：${current.problems.join("；")}`);
    }
    if (!current.basePath) break;
    const declared = current.basePath.replace(/\/+$/, "");
    const baseName = declared.startsWith(`${KNOWLEDGE_DIR}/`) ? declared.slice(KNOWLEDGE_DIR.length + 1) : declared;
    const parent = byName.get(baseName);
    if (!parent) {
      problems.push(`${current.name} 的基线库不存在：${declared}`);
      break;
    }
    current = parent;
    if (depth === MAX_CHAIN - 1) problems.push(`基线链超过 ${MAX_CHAIN} 层，疑似配置错误`);
  }

  // 链尾必须是全文基线，否则这条链没有可比的基座
  const head = chain[0];
  if (head && !head.full) problems.push(`基线链首「${head.name}」不是全文基线`);

  return { libraries: chain, problems };
}

/** 可作为候选基线的库：全文基线或差异库，且自身与链无问题、不是当前目标 */
export function baselineCandidates(scan: KnowledgeScan, targetGame?: string): {
  full: KnowledgeLibrary[];
  variants: KnowledgeLibrary[];
  rejected: Array<{ name: string; reasons: string[] }>;
} {
  const full: KnowledgeLibrary[] = [];
  const variants: KnowledgeLibrary[] = [];
  const rejected: Array<{ name: string; reasons: string[] }> = [];

  for (const library of scan.libraries) {
    if (library.name === targetGame) {
      rejected.push({ name: library.name, reasons: ["不能把目标玩法自己作为基线"] });
      continue;
    }
    const chain = resolveBaselineChain(scan, library.name);
    if (chain.problems.length > 0) {
      rejected.push({ name: library.name, reasons: chain.problems });
      continue;
    }
    if (library.full) full.push(library);
    else variants.push(library);
  }

  return { full, variants, rejected };
}

/** 某库的阶段 Markdown（供第 1 步选原文 / 展示） */
export function listStageFiles(root: string, gameName: string): Array<{ name: string; path: string; bytes: number }> {
  const libraryDir = resolveInside(root, `${KNOWLEDGE_DIR}/${gameName}`);
  if (!existsSync(libraryDir) || !statSync(libraryDir).isDirectory()) return [];
  return readdirSync(libraryDir)
    .filter((f) => f.endsWith(".md"))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      const full = join(libraryDir, name);
      return { name, path: `${KNOWLEDGE_DIR}/${gameName}/${name}`, bytes: statSync(full).size };
    });
}

/** 读知识库内 Markdown（逻辑路径必须落在 knowledge/ 下） */
export function readKnowledgeFile(root: string, logicalPath: string): { path: string; text: string } {
  if (!logicalPath.startsWith(`${KNOWLEDGE_DIR}/`)) {
    throw new XspecPathError("not_knowledge_path", `只能读 ${KNOWLEDGE_DIR}/ 下的文件：${logicalPath}`);
  }
  const full = resolveInside(root, logicalPath);
  if (!existsSync(full)) throw new XspecPathError("file_not_found", `文件不存在：${logicalPath}`);
  return { path: logicalPath, text: readFileSync(full, "utf8") };
}
