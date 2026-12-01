// 基线推荐与确认（xspec 第 1 步的强制 Gate）
//
// 格式必须与目标工程现有脚本严格对齐，否则 Skill 侧读不到：
//   scripts/baseline-candidates.js: /^-\s*推荐目录：`([^`]+)`/m
//   scripts/check-cards.js          : 沿 index.md 的「- 目录：`…`」向上展平
// 因此 baseline.md 的「- 推荐目录：`knowledge/xxx/`」这一行是硬契约，改格式等于让
// UI 和命令行 Skill 互相看不见。
//
// 分工：候选集合与禁止条件由代码确定（不猜），理由文案先由代码按事实生成；
// 模型参与的推荐理由留到 P2，不能让它改候选集合。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import {
  baselineCandidates,
  resolveBaselineChain,
  type KnowledgeLibrary,
  type KnowledgeScan,
} from "./knowledge.ts";
import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";
import { readSession } from "./session.ts";

export type BaselineStatus = "pending" | "confirmed" | "unknown";

export interface BaselineFile {
  /** 逻辑路径，如 knowledge/杭州麻将/（带尾部斜杠，与 Skill 写法一致） */
  recommendedPath?: string;
  name?: string;
  status: BaselineStatus;
  basis: string[];
  rejected: string[];
  raw: string;
}

const STATUS_TEXT: Record<BaselineStatus, string> = {
  pending: "待确认",
  confirmed: "已确认",
  unknown: "待确认",
};

/** 解析 baseline.md（纯函数）。只认 Skill 已在用的行形状，不做模糊匹配 */
export function parseBaseline(text: string): BaselineFile {
  const recommendedPath = /^-\s*推荐目录：`([^`]+)`/m.exec(text)?.[1]?.trim();
  const name = /^-\s*短名：(.+)$/m.exec(text)?.[1]?.trim();
  const statusText = /^-\s*状态：(.+)$/m.exec(text)?.[1]?.trim() ?? "";
  const status: BaselineStatus = statusText.startsWith("已确认")
    ? "confirmed"
    : statusText.startsWith("待确认")
      ? "pending"
      : "unknown";
  return {
    ...(recommendedPath ? { recommendedPath } : {}),
    ...(name ? { name } : {}),
    status,
    basis: bullets(text, "依据"),
    rejected: bullets(text, "不选其他库的原因"),
    raw: text,
  };
}

/** 取某二级标题下的 `- ` 列表项 */
function bullets(text: string, heading: string): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    const m = /^-\s+(.+)$/.exec(line);
    if (m) out.push(m[1]!.trim());
  }
  return out;
}

export function readBaseline(root: string, game: string): BaselineFile | undefined {
  const file = resolveInside(root, xspecPaths.baseline(game));
  if (!existsSync(file)) return undefined;
  return parseBaseline(readFileSync(file, "utf8"));
}

export interface BaselineChoice {
  /** 候选库逻辑路径（带尾部斜杠） */
  path: string;
  name: string;
  full: boolean;
  /** 从全文基座到该库的完整链，展示用 */
  chain: Array<{ name: string; path: string }>;
}

export interface BaselineView {
  /** 已落盘的 baseline.md（可能待确认） */
  current?: BaselineFile;
  /** 代码建议（只建议，不写盘） */
  suggestion?: BaselineChoice;
  candidates: BaselineChoice[];
  rejected: Array<{ name: string; reasons: string[] }>;
  /** 说明为什么没有候选（会话缺失、知识库问题等） */
  problems: string[];
}

/** 库 → 带尾斜杠的逻辑路径（与 index.md 的写法一致） */
function dirOf(library: KnowledgeLibrary): string {
  return `${library.path}/`;
}

function chainOf(scan: KnowledgeScan, library: KnowledgeLibrary): BaselineChoice {
  const chain = resolveBaselineChain(scan, library.name);
  return {
    path: dirOf(library),
    name: library.title || library.name,
    full: library.full,
    chain: chain.libraries.map((l) => ({ name: l.title || l.name, path: dirOf(l) })),
  };
}

/**
 * 计算候选与建议。
 *
 * 建议规则（确定性，可解释）：原文若来自某个可用差异库，则建议该库
 * （原文通常是对那个玩法的补充）；否则建议全文基线。
 * 原文来自全文基线或目标目录时，建议全文基线。
 */
export function baselineView(scan: KnowledgeScan, targetGame: string): BaselineView {
  const { full, variants, rejected } = baselineCandidates(scan, targetGame);
  const candidates = [...full, ...variants].map((library) => chainOf(scan, library));
  // 还没有目标玩法时（页面首屏）就没有会话可查：此时只给候选与全文基线建议
  const session = targetGame ? readSession(scan.root, targetGame) : undefined;
  const sourceGame = session?.source_path.split("/")[1] ?? "";

  const problems = [...scan.problems];
  if (candidates.length === 0) problems.push("没有可用基线：知识库缺少全文基线，或差异库的基线链有问题");
  if (!session) problems.push("还没有会话：先在第 1 步选择原文与目标玩法");

  // 建议规则：原文来自某个可用差异库 → 建议该库；否则建议全文基线
  const preferred = variants.find((l) => l.name === sourceGame) ?? full[0] ?? variants[0];

  return {
    ...(preferred ? { suggestion: chainOf(scan, preferred) } : {}),
    candidates,
    rejected,
    problems: [...new Set(problems)],
  };
}

/** 生成 baseline.md 文本（依据/不选原因由事实拼出，不含模型发挥） */
export function renderBaseline(choice: BaselineChoice, options: {
  status: BaselineStatus;
  targetGame: string;
  sourcePath?: string;
  rejectedChoices?: Array<{ name: string; reason: string }>;
  basis?: string[];
}): string {
  const chainText = choice.chain.map((c) => c.path.replace(/\/$/, "")).join(" → ");
  const basis = options.basis ?? [
    `原文 ${options.sourcePath ?? "（未记录）"} 按 xspec 差异结构化流程处理，写入目标目录 knowledge/${options.targetGame}/。`,
    `基线取 ${chainText}：沿 index.md 的基线声明逐层展平，链首为全文基座「${choice.chain[0]?.name ?? "?"}」。`,
    `目标目录与被推荐的基线库不是同一目录，差异卡不会覆盖基线。`,
  ];
  const rejected = options.rejectedChoices ?? [];
  return [
    "# 基线推荐",
    "",
    `- 推荐目录：\`${choice.path}\``,
    `- 短名：${choice.name}`,
    `- 状态：${STATUS_TEXT[options.status]}`,
    "",
    "## 依据",
    "",
    ...basis.map((line) => `- ${line}`),
    "",
    "## 不选其他库的原因",
    "",
    ...(rejected.length > 0 ? rejected.map((r) => `- \`${r.name}\`：${r.reason}`) : ["- 无其他可用候选"]),
    "",
  ].join("\n");
}

/** 校验候选：必须存在于知识库、不是目标自身、基线链无问题 */
function assertChoice(scan: KnowledgeScan, targetGame: string, path: string): BaselineChoice {
  const normalized = path.replace(/\/+$/, "");
  const libName = normalized.startsWith("knowledge/") ? normalized.slice("knowledge/".length) : normalized;
  const library = scan.libraries.find((l) => l.name === libName);
  if (!library) throw new XspecPathError("baseline_not_found", `不是知识库里的目录：${path}`);
  if (library.name === targetGame) {
    throw new XspecPathError("baseline_self", "不能把目标玩法自己作为基线");
  }
  const chain = resolveBaselineChain(scan, library.name);
  if (chain.problems.length > 0) {
    throw new XspecPathError("baseline_chain_invalid", `该库的基线链有问题：${chain.problems.join("；")}`);
  }
  return chainOf(scan, library);
}

export interface WriteBaselineInput {
  scan: KnowledgeScan;
  targetGame: string;
  /** 候选库逻辑路径 */
  path: string;
  /** 直接确认（true）还是只写待确认（false） */
  confirm?: boolean;
}

/** 写 baseline.md：先校验候选，再原子写 */
export function writeBaseline(input: WriteBaselineInput): BaselineFile {
  const choice = assertChoice(input.scan, input.targetGame, input.path);
  const session = readSession(input.scan.root, input.targetGame);
  const view = baselineView(input.scan, input.targetGame);
  const rejectedChoices = [
    ...view.candidates
      .filter((c) => c.path !== choice.path)
      .map((c) => ({ name: c.path, reason: rejectedReason(c, choice) })),
    ...view.rejected.map((r) => ({ name: r.name, reason: r.reasons.join("；") })),
  ];
  const text = renderBaseline(choice, {
    status: input.confirm ? "confirmed" : "pending",
    targetGame: input.targetGame,
    ...(session ? { sourcePath: session.source_path } : {}),
    rejectedChoices,
  });
  const file = resolveInside(input.scan.root, xspecPaths.baseline(input.targetGame));
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
  return parseBaseline(text);
}

/** 否选理由：按「与已有链的关系」给一句可核对的话，不编造内容判断 */
function rejectedReason(choice: BaselineChoice, picked: BaselineChoice): string {
  if (choice.full) return `全文基线，未被选为本次基座（选择的链是 ${picked.chain.map((c) => c.name).join(" → ")}）`;
  const sharesChain = choice.chain.some((c) => picked.chain.some((p) => p.path === c.path));
  return sharesChain
    ? `同一条基线链上的其他差异库，原文未指向该库`
    : `不同基线链的差异库，原文未指向该库`;
}

/** 确认已有 baseline.md：必须有「推荐目录」行且候选仍有效 */
export function confirmBaseline(scan: KnowledgeScan, targetGame: string): BaselineFile {
  const current = readBaseline(scan.root, targetGame);
  if (!current?.recommendedPath) {
    throw new XspecPathError("baseline_missing", "还没有 baseline.md，先选择基线");
  }
  // 重新校验：基线库可能在这期间被改名/删除
  assertChoice(scan, targetGame, current.recommendedPath);
  return writeBaseline({ scan, targetGame, path: current.recommendedPath, confirm: true });
}
