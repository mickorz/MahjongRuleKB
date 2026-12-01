// 阶段卡：候选清单、格式校验、diff 预览与二次确认写入
//
// 为什么这一层要自己校验：写入目标是 knowledge/（Git 事实源），写坏一次比读错严重得多。
// 写之前的校验口径与目标工程 scripts/check-cards.js 的 SLOTS 表一致（那份脚本是权威，
// 写完还会再跑一遍）；tests 里有一条用例直接解析 check-cards.js 比对两张表，防止漂移。
//
// 内容不由本文件生成：P2 已定「不接模型」，卡正文由人或 Skill 写进 UI 的编辑器；
// 这里只负责把「要写什么」算清楚、把 diff 摆给用户、确认后原子落盘。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";

/** 卡型 → 槽位（顺序敏感）；与 check-cards.js 的 SLOTS 一一对应 */
export const CARD_SLOTS: Readonly<Record<string, readonly string[]>> = {
  R: ["差异", "基座", "触发", "条件", "否则", "结果", "验收"],
  T: ["差异", "基座", "起点", "步骤", "中断", "结束"],
  N: ["差异", "基座", "键", "初值", "加一", "重置", "读取"],
  M: ["差异", "基座", "键", "写入", "生效", "清除", "小局开始"],
  F: ["差异", "基座", "输入", "公式", "不计入", "例子"],
  K: ["差异", "基座", "取档键", "表", "表里没有的档", "多档同时"],
  P: ["差异", "基座", "入账时点", "分配顺序", "一笔怎么分", "余额用尽", "展示用哪一份数", "例子"],
  V: ["差异", "基座", "挂", "出现条件", "位置", "文案格式", "不出现", "保持到"],
  I: ["差异", "基座", "挂", "触发", "控件", "允许", "禁止", "同次其余操作", "反馈文案"],
  A: ["差异", "基座", "挂", "起播", "位置", "画面", "顺序", "结束", "播完进入"],
};

/** 配置表列顺序（ST-002） */
const CONFIG_COLUMNS = ["项", "差异", "基座取值", "本玩法取值", "作用域", "何时生效"];

export interface CandidateCard {
  id: string;
  name: string;
  stage: string;
  /** 命中的模块稿原子点（脚本未给时为 —） */
  matchedAtoms: string;
  score: string;
}

/** 读 scripts/baseline-candidates.js 产出的候选清单 */
export function parseCandidates(text: string): CandidateCard[] {
  const rows: CandidateCard[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\|\s*`([A-Za-z]+-[A-Za-z0-9-]+)`\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*([\d.]+)\s*\|\s*$/.exec(line);
    if (m) rows.push({ id: m[1]!, name: m[2]!, stage: m[3]!, matchedAtoms: m[4]!, score: m[5]! });
  }
  return rows;
}

export interface CardIssue {
  file: string;
  message: string;
}

export interface CardFile {
  /** 逻辑路径，如 knowledge/新玩法/ST-002-开局前准备.md */
  path: string;
  fileName: string;
  text: string;
}

/**
 * 校验一份阶段卡（严格按 xspec 规则：首行 `# ST-00N 阶段名`，卡头 `#### ID 名称`，
 * 差异卡槽位以「差异」「基座」开头且齐全，`差异` 只能是 修改/新增）。
 */
export function validateStageFile(file: CardFile, candidateIds?: ReadonlySet<string>): CardIssue[] {
  const issues: CardIssue[] = [];
  const lines = file.text.split(/\r?\n/);
  if (!/^#\s+ST-\d+\s+\S/.test(lines[0] ?? "")) {
    issues.push({ file: file.fileName, message: "首行不是「# ST-00N 阶段名」" });
  }

  let current: { id: string; slots: string[] } | undefined;
  const flush = (): void => {
    if (!current) return;
    const prefix = (current.id.match(/^([A-Z])-/) ?? [])[1] ?? "";
    const expect = CARD_SLOTS[prefix];
    if (!expect) {
      issues.push({ file: file.fileName, message: `${current.id}：ID 前缀不在卡型表内` });
      current = undefined;
      return;
    }
    if (current.slots.length !== expect.length) {
      issues.push({ file: file.fileName, message: `${current.id}：槽数 ${current.slots.length}，应为 ${expect.length}` });
    }
    for (let i = 0; i < Math.max(current.slots.length, expect.length); i += 1) {
      if (current.slots[i] !== expect[i]) {
        issues.push({
          file: file.fileName,
          message: `${current.id}：第 ${i + 1} 槽是「${current.slots[i] ?? "缺"}」，应为「${expect[i]}」`,
        });
        break;
      }
    }
    current = undefined;
  };

  for (const line of lines.slice(1)) {
    if (/^####\s/.test(line)) {
      flush();
      const m = /^####\s+(\S+)\s+(.+)$/.exec(line);
      if (!m) {
        issues.push({ file: file.fileName, message: `卡头格式不是「#### ID 名称」：${line.trim()}` });
        continue;
      }
      current = { id: m[1]!, slots: [] };
      continue;
    }
    if (!current) continue;
    const slot = /^-\s+\*\*([^*]+)\*\*[：:]/.exec(line);
    if (slot) current.slots.push(slot[1]!.trim());
  }
  flush();

  // 差异槽取值 + 修改卡必须在候选清单内
  const cardBlocks = splitCards(file.text);
  for (const block of cardBlocks) {
    const diff = /^-\s+\*\*差异\*\*[：:]\s*(.*)$/m.exec(block.text)?.[1]?.trim();
    if (diff && !["修改", "新增"].includes(diff)) {
      issues.push({ file: file.fileName, message: `${block.id}：差异槽为「${diff}」，只能是 修改/新增` });
    }
    if (diff === "修改" && candidateIds && candidateIds.size > 0 && !candidateIds.has(block.id)) {
      issues.push({ file: file.fileName, message: `${block.id}：标「修改」但不在候选基线卡清单内` });
    }
  }

  // ST-002 配置表列顺序
  if (file.fileName.startsWith("ST-002")) {
    const header = file.text.split(/\r?\n/).find((line) => /^\|/.test(line));
    if (header) {
      const cols = header.split("|").slice(1, -1).map((c) => c.trim());
      const ok = cols.length === CONFIG_COLUMNS.length && cols.every((c, i) => c === CONFIG_COLUMNS[i]);
      if (!ok) {
        issues.push({ file: file.fileName, message: `配置表列不是「${CONFIG_COLUMNS.join("｜")}」` });
      }
    }
  }

  return issues;
}

/** 把阶段文件按 `#### ID 名称` 切块 */
export function splitCards(text: string): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  const lines = text.split(/\r?\n/);
  let current: { id: string; lines: string[] } | undefined;
  for (const line of lines) {
    const m = /^####\s+(\S+)\s+/.exec(line);
    if (m) {
      if (current) out.push({ id: current.id, text: current.lines.join("\n") });
      current = { id: m[1]!, lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) out.push({ id: current.id, text: current.lines.join("\n") });
  return out;
}

export interface DiffHunk {
  kind: "add" | "del" | "ctx";
  text: string;
}

/** 极简行级 diff（够看「要加/要改哪几行」）。不追求 LCS 最优，代价是可能多几段 del+add */
export function lineDiff(before: string, after: string): DiffHunk[] {
  // 空文件按 0 行处理：新建文件应只显示新增，不该冒出一行空的删除
  const split = (text: string): string[] => (text === "" ? [] : text.split(/\r?\n/));
  const a = split(before);
  const b = split(after);
  const hunks: DiffHunk[] = [];
  const setA = new Map<string, number>();
  a.forEach((line, i) => setA.set(`${i}:${line}`, i));

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      hunks.push({ kind: "ctx", text: a[i]! });
      i += 1;
      j += 1;
      continue;
    }
    // 向后找 20 行内能对齐的行，决定是「删」还是「增」
    let resync = -1;
    for (let k = 1; k <= 20 && resync === -1; k += 1) {
      if (j + k < b.length && a[i] === b[j + k]) resync = k;
      else if (i + k < a.length && a[i + k] === b[j]) resync = -k;
    }
    if (resync > 0) {
      for (let k = 0; k < resync; k += 1) hunks.push({ kind: "add", text: b[j + k]! });
      j += resync;
    } else if (resync < 0) {
      for (let k = 0; k < -resync; k += 1) hunks.push({ kind: "del", text: a[i + k]! });
      i += -resync;
    } else {
      hunks.push({ kind: "del", text: a[i]! });
      hunks.push({ kind: "add", text: b[j]! });
      i += 1;
      j += 1;
    }
  }
  while (i < a.length) {
    hunks.push({ kind: "del", text: a[i]! });
    i += 1;
  }
  while (j < b.length) {
    hunks.push({ kind: "add", text: b[j]! });
    j += 1;
  }
  return hunks;
}

export interface PlannedFile {
  /** 逻辑路径（给人看） */
  path: string;
  /** 绝对目标路径（写入时用；不交给浏览器） */
  target: string;
  fileName: string;
  before: string;
  after: string;
  changed: boolean;
  /** 是否新建 */
  isNew: boolean;
  diff: DiffHunk[];
}

export interface CommitPlan {
  game: string;
  files: PlannedFile[];
  /** 需要写入的文件数 */
  changedCount: number;
  /** 校验问题（有值则不允许写入） */
  problems: CardIssue[];
  /** 预览指纹：commit 时重新计算并比对，防止中途数据变化 */
  previewId: string;
}

/** 目标玩法目录里已有的阶段文件名（用于提示「旧卡不会被删除」） */
export function existingStageFiles(root: string, game: string): string[] {
  const dir = resolveInside(root, xspecPaths.knowledge(game));
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^ST-\d+.*\.md$/.test(f))
    .sort((a, b) => a.localeCompare(b));
}

export interface PlanInput {
  root: string;
  game: string;
  /** 待写入的阶段文件（文件名 → 正文）；只允许 ST-xxx.md 与 index.md */
  drafts: Array<{ fileName: string; text: string }>;
  /** 修改卡允许的候选 ID（来自候选清单）；缺省为不做该项校验 */
  candidateIdsByStage?: Record<string, ReadonlySet<string>>;
}

/**
 * 生成提交计划：读当前文件、校验草稿、算 diff、算指纹。**不写任何文件**。
 */
export function planCommit(input: PlanInput): CommitPlan {
  const { root, game, drafts } = input;
  const problems: CardIssue[] = [];
  const files: PlannedFile[] = [];

  for (const draft of drafts) {
    const fileName = draft.fileName;
    if (!/^(ST-\d+.*|index)\.md$/.test(fileName)) {
      problems.push({ file: fileName, message: "只允许写 ST-xxx*.md 与 index.md" });
      continue;
    }
    const logical = `${xspecPaths.knowledge(game)}/${fileName}`;
    const target = resolveInside(root, logical);
    const before = existsSync(target) ? readFileSync(target, "utf8") : "";
    const after = draft.text;

    if (fileName !== "index.md") {
      const stage = (fileName.match(/^(ST-\d+)/) ?? [])[1] ?? "";
      problems.push(...validateStageFile({ path: logical, fileName, text: after }, input.candidateIdsByStage?.[stage]));
    }

    files.push({
      path: logical,
      target,
      fileName,
      before,
      after,
      changed: before !== after,
      isNew: before === "",
      diff: before === after ? [] : lineDiff(before, after),
    });
  }

  // 旧卡保护：目标目录里存在、但本次草稿没包含的阶段文件 → 阻断（不静默保留也不删）
  const drafted = new Set(files.map((f) => f.fileName));
  const unmanaged = existingStageFiles(root, game).filter((f) => !drafted.has(f));
  for (const name of unmanaged) {
    problems.push({
      file: name,
      message: "目标目录已有这张阶段卡但本次没有提交它：请一并提交或先人工确认，避免索引与实际卡不一致",
    });
  }

  const changed = files.filter((f) => f.changed);
  const previewId = createHash("sha256")
    .update(JSON.stringify(changed.map((f) => ({ path: f.path, before: hash(f.before), after: hash(f.after) }))))
    .digest("hex");

  return { game, files, changedCount: changed.length, problems, previewId };
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * 执行写入：必须带 previewId + 显式确认。
 *
 * 中途任何输入变化（别人的 Skill 改了文件、草稿被改）都会让重算的 previewId 不一致 → 拒绝，
 * 迫使重新看 diff。这就是「二次确认」在服务端的落实，不是靠前端弹窗。
 */
export function commitCards(plan: CommitPlan, previewId: string): { written: string[] } {
  if (plan.problems.length > 0) {
    throw new XspecPathError("plan_invalid", `还有 ${plan.problems.length} 项问题未解决，不能写入`);
  }
  if (plan.previewId !== previewId) {
    throw new XspecPathError("preview_stale", "预览已过期（文件或草稿发生变化），请重新预览再确认");
  }
  const written: string[] = [];
  const temps: Array<{ tmp: string; target: string }> = [];
  for (const file of plan.files) {
    if (!file.changed) continue;
    mkdirSync(dirname(file.target), { recursive: true });
    const tmp = `${file.target}.tmp`;
    writeFileSync(tmp, file.after, "utf8");
    temps.push({ tmp, target: file.target });
    written.push(file.path);
  }
  // 全部临时文件写完再统一 rename：避免一半新一半旧
  for (const { tmp, target } of temps) renameSync(tmp, target);
  return { written };
}
