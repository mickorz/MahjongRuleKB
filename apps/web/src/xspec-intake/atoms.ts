// 原子点与模块稿（xspec 第 2 步的产物）
//
// 格式来源：目标工程真实产物，不是自创：
//   atoms.md
//     # 原子点
//     来源：`<原文路径>`
//     共 664 条
//
//     - **A001**｜模块：ST-002 开局前准备
//       - 原句：四人好友房。
//   modules/ST-002-开局前准备.md
//     # ST-002 开局前准备
//
//     - **A001** 四人好友房。
//
// 本文件不生成内容（P2 明确不接模型），只负责：解析、交叉校验、以及用户手工编辑后的保存。
// 校验口径跟 scripts/baseline-candidates.js / check-cards.js 保持一致：
// 原子点编号形如 A001，模块稿按 `- **Axxx** 原句` 一行一条。
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";

export interface Atom {
  id: string;
  /** 归属阶段，如 ST-002 开局前准备；超出范围为「超出范围 / 段落名」 */
  module: string;
  sentence: string;
  /** 〔置信：低〕等标记 */
  lowConfidence: boolean;
}

export interface AtomFile {
  atoms: Atom[];
  /** 头部「来源：`…`」 */
  source?: string;
  /** 头部「共 N 条」 */
  declaredTotal?: number;
  raw: string;
}

export interface ModuleFile {
  /** 阶段码 ST-002；超出范围文件为「超出范围」 */
  stage: string;
  fileName: string;
  atoms: Array<{ id: string; sentence: string }>;
}

const ATOM_ID_RE = /^A\d+$/;
const STAGE_FILE_RE = /^ST-\d+.*\.md$/;

/** 解析 atoms.md（纯函数） */
export function parseAtoms(text: string): AtomFile {
  const atoms: Atom[] = [];
  const lines = text.split(/\r?\n/);
  let current: Atom | undefined;

  for (const line of lines) {
    const head = /^-\s+\*\*(A\d+)\*\*\s*(?:｜模块：\s*(.*))?$/.exec(line);
    if (head) {
      current = {
        id: head[1]!,
        module: (head[2] ?? "").trim(),
        sentence: "",
        lowConfidence: false,
      };
      atoms.push(current);
      continue;
    }
    if (!current) continue;
    const body = /^\s+-\s+原句[:：]\s*(.*)$/.exec(line);
    if (body) {
      current.sentence = body[1]!.trim();
      if (current.sentence.includes("置信：低")) current.lowConfidence = true;
      continue;
    }
    // 不在原句槽里的行结束当前原子点（例如下一个小标题）
    if (/^#{1,6}\s/.test(line) || /^-\s+\*\*/.test(line)) current = undefined;
  }

  const source = /^来源[:：]\s*`([^`]+)`/m.exec(text)?.[1]?.trim();
  const totalText = /^共\s*(\d+)\s*条/m.exec(text)?.[1];
  return {
    atoms,
    ...(source ? { source } : {}),
    ...(totalText ? { declaredTotal: Number(totalText) } : {}),
    raw: text,
  };
}

/** 解析一个模块稿（纯函数）：只取 `- **Axxx** 原句` 行，其它（如〔已确认口径…〕注记）忽略 */
export function parseModule(text: string, fileName = ""): ModuleFile {
  const stage = /^#\s+(ST-\d+)/m.exec(text)?.[1] ?? (fileName.match(/^(ST-\d+)/)?.[1] ?? "超出范围");
  const atoms: Array<{ id: string; sentence: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^-\s+\*\*(A\d+)\*\*\s*(.*)$/.exec(line);
    if (m) atoms.push({ id: m[1]!, sentence: m[2]!.trim() });
  }
  return { stage, fileName, atoms };
}

export interface AtomWorkspace {
  atomFile?: AtomFile;
  modules: ModuleFile[];
  /** 交叉校验结论：有内容即不可进入第 3 步 */
  problems: string[];
  /** 提示级（不阻塞）：低置信、超出范围数量等 */
  warnings: string[];
}

/** 读 atoms.md + modules/ 并做交叉校验 */
export function readAtomWorkspace(root: string, game: string): AtomWorkspace {
  const diffDir = resolveInside(root, xspecPaths.diffDir(game));
  const problems: string[] = [];
  const warnings: string[] = [];

  const atomsPath = join(diffDir, "atoms.md");
  const modulesDir = join(diffDir, "modules");
  const atomFile = existsSync(atomsPath) ? parseAtoms(readFileSync(atomsPath, "utf8")) : undefined;
  const modules: ModuleFile[] = [];
  if (existsSync(modulesDir)) {
    for (const name of readdirSync(modulesDir).filter((f) => f.endsWith(".md")).sort()) {
      modules.push(parseModule(readFileSync(join(modulesDir, name), "utf8"), name));
    }
  }

  if (!atomFile) problems.push("缺少 atoms.md（第 2 步产物）");
  if (modules.length === 0) problems.push("缺少 modules/ 阶段模块稿");

  if (atomFile) {
    // 1) 编号重复 / 原句为空
    const seen = new Set<string>();
    for (const atom of atomFile.atoms) {
      if (!ATOM_ID_RE.test(atom.id)) problems.push(`原子点编号不合法：${atom.id}`);
      if (seen.has(atom.id)) problems.push(`原子点编号重复：${atom.id}`);
      seen.add(atom.id);
      if (!atom.sentence) problems.push(`${atom.id} 没有原句`);
    }
    if (atomFile.declaredTotal !== undefined && atomFile.declaredTotal !== atomFile.atoms.length) {
      problems.push(`头部写「共 ${atomFile.declaredTotal} 条」，实际解析到 ${atomFile.atoms.length} 条`);
    }

    // 2) 每个原子点在模块稿里恰好出现一次
    const counts = new Map<string, string[]>();
    for (const mod of modules) {
      for (const entry of mod.atoms) {
        const list = counts.get(entry.id) ?? [];
        list.push(mod.fileName || mod.stage);
        counts.set(entry.id, list);
      }
    }
    for (const atom of atomFile.atoms) {
      const where = counts.get(atom.id) ?? [];
      if (where.length === 0) problems.push(`${atom.id} 没有归入任何模块稿`);
      else if (where.length > 1) problems.push(`${atom.id} 出现在多个模块稿：${where.join("、")}`);
    }
    // 3) 模块稿里引用了 atoms.md 中不存在的编号
    for (const [id] of counts) {
      if (!seen.has(id)) problems.push(`模块稿引用了 atoms.md 里没有的原子点：${id}`);
    }

    if (atomFile.atoms.filter((a) => a.lowConfidence).length > 0) {
      warnings.push(`有 ${atomFile.atoms.filter((a) => a.lowConfidence).length} 条原子点标了「置信：低」，应进问题清单`);
    }
    const outOfScope = atomFile.atoms.filter((a) => a.module.startsWith("超出范围")).length;
    if (outOfScope > 0) warnings.push(`${outOfScope} 条原子点归在「超出范围」，第 3 步不会写卡`);
  }

  // 4) 阶段码一致性
  for (const mod of modules) {
    if (!STAGE_FILE_RE.test(mod.fileName) && mod.fileName !== "超出范围.md") {
      warnings.push(`模块稿文件名不是 ST-xxx 也不是 超出范围.md：${mod.fileName}`);
    }
  }

  return { ...(atomFile ? { atomFile } : {}), modules, problems: unique(problems), warnings: unique(warnings) };
}

function unique(list: string[]): string[] {
  return [...new Set(list)];
}

/**
 * 保存用户编辑后的 atoms.md。
 *
 * 为什么先解析再写：手写 Markdown 很容易把编号或原句槽写坏，
 * 写坏了第 3 步的候选与检查全会歪；这里让错误在保存时就暴露。
 */
export function saveAtoms(root: string, game: string, text: string): AtomFile {
  const parsed = parseAtoms(text);
  if (parsed.atoms.length === 0) {
    throw new XspecPathError("atoms_empty", "内容里没有解析到任何原子点（需要 `- **A001**｜模块：ST-002 …` + 缩进 `- 原句：…`）");
  }
  const ids = new Set<string>();
  for (const atom of parsed.atoms) {
    if (ids.has(atom.id)) throw new XspecPathError("atoms_duplicate", `原子点编号重复：${atom.id}`);
    ids.add(atom.id);
    if (!atom.sentence) throw new XspecPathError("atoms_no_sentence", `${atom.id} 缺少「- 原句：」`);
  }
  writeAtomic(join(resolveInside(root, xspecPaths.diffDir(game)), "atoms.md"), text);
  return parsed;
}

/** 保存单个模块稿 */
export function saveModule(root: string, game: string, fileName: string, text: string): ModuleFile {
  if (!/^(ST-\d+.*|超出范围)\.md$/.test(fileName)) {
    throw new XspecPathError("module_name_invalid", `模块稿文件名应为 ST-xxx*.md 或 超出范围.md：${fileName}`);
  }
  const parsed = parseModule(text, fileName);
  writeAtomic(join(resolveInside(root, xspecPaths.diffDir(game)), "modules", fileName), text);
  return parsed;
}

function writeAtomic(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
}

/** 读某份模块稿原文（供页面编辑） */
export function readModuleText(root: string, game: string, fileName: string): string | undefined {
  const file = resolveInside(root, `${xspecPaths.diffDir(game)}/modules/${fileName}`);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

/** 读 atoms.md 原文（供页面编辑） */
export function readAtomsText(root: string, game: string): string | undefined {
  const file = resolveInside(root, `${xspecPaths.diffDir(game)}/atoms.md`);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}
