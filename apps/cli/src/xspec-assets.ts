// 把 xc-spec-clarify 的技能与知识库复制进工作区（工作区创建时执行一次）
//
// 为什么在 CLI 层：这是一次性导入动作，要能对账、能重跑、能在没起服务时执行；
// 之后 intake 分析只读工作区里的这份副本，运行期不再碰外部工程。
//
// 复制内容：
//   <源>/.opencode/skills/**   → <工作区>/.opencode/skills/**
//   <源>/knowledge/**          → <工作区>/knowledge/**
//   （.md/.yaml/.json 统一 CRLF → LF，和工作区其它数据口径一致）
// 记录：<工作区>/.rule-studio/xspec-source.json（来源、时间、内容哈希）
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { hashXspecAssets, missingXspecAssets } from "../../../packages/xspec-assets/src/index.ts";

export { hashXspecAssets };

const TEXT_FILE = /\.(md|ya?ml|json)$/i;
const IMPORT_ITEMS = [
  { from: ".opencode/skills", to: ".opencode/skills" },
  { from: "knowledge", to: "knowledge" },
] as const;

export interface ImportOptions {
  /** xc-spec-clarify 根 */
  from: string;
  /** 工作区根 */
  to: string;
  /** 目标已存在同名目录时是否覆盖（默认 false，避免冲掉工作区里改过的知识库） */
  force?: boolean;
}

export interface ImportResult {
  workspace: string;
  source: string;
  copied: string[];
  skipped: string[];
  files: number;
  contentHash: string;
  sourceFile: string;
}

/** 文本文件统一 LF，其余二进制原样复制 */
function copyTree(src: string, dest: string, counter: { files: number }): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const s = join(src, entry.name);
    const d = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTree(s, d, counter);
      continue;
    }
    if (TEXT_FILE.test(entry.name)) {
      writeFileSync(d, readFileSync(s, "utf8").replace(/\r\n/g, "\n"), "utf8");
      counter.files += 1;
      continue;
    }
    cpSync(s, d);
    counter.files += 1;
  }
}

/** 校验源是否具备导入条件（缺什么直接说清楚，不复制半套） */
export function checkXspecSource(source: string): string[] {
  return missingXspecAssets(resolve(source));
}

/** 执行导入：技能与知识库复制进工作区，并写来源记录 */
export function importXspecAssets(options: ImportOptions): ImportResult {
  const source = resolve(options.from);
  const workspace = resolve(options.to);
  const missing = checkXspecSource(source);
  if (missing.length > 0) {
    throw new Error(`口径源缺少：${missing.join("、")}（${source}）`);
  }
  if (!existsSync(workspace)) mkdirSync(workspace, { recursive: true });

  const counter = { files: 0 };
  const copied: string[] = [];
  const skipped: string[] = [];
  for (const item of IMPORT_ITEMS) {
    const dest = join(workspace, item.to);
    if (existsSync(dest) && !options.force) {
      skipped.push(item.to);
      continue;
    }
    if (options.force) cpSync(join(source, item.from), dest, { recursive: true, force: true });
    else copyTree(join(source, item.from), dest, counter);
    if (options.force) counter.files += countFiles(dest);
    copied.push(item.to);
  }

  const { contentHash } = hashXspecAssets(workspace);
  const record = {
    source_root: source,
    imported_at: new Date().toISOString(),
    content_hash: contentHash,
    copied,
    skipped,
  };
  const sourceFile = join(workspace, ".rule-studio", "xspec-source.json");
  mkdirSync(join(workspace, ".rule-studio"), { recursive: true });
  writeFileSync(sourceFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");

  return { workspace, source, copied, skipped, files: counter.files, contentHash, sourceFile };
}

function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    total += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return total;
}