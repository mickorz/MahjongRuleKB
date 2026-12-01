// 问答 Gate（xspec 第 5 步，按需转入）
//
// 兼容目标：scripts/ask-board.js 已有的读写口径——
//   questions.md
//     ## Q-01 标题
//     - 类别：逻辑问题
//     - 位置：A003、A021
//     - 反问：…
//     - 选项：沿用基线 / 修改基线 / 新增规则 / 本玩法不适用   （只有四类固定题才带）
//     - 建议：…
//     - 状态：待确认 | 已确认
//     - 答复：按建议            （已确认后的记录；也可能写在「## 用户答复」节）
//   answers.json
//     { "Q-01": { "answer": "按建议", "at": 1699999999999 } }
//
// 铁律（与 Skill 一致）：页面只写 answers.json；questions.md 的正文与状态只能由模型/Skill 改。
// 因此 UI 的「已答复」判定基于 answers.json，并如实提示「待按答案重算」。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { resolveInside, xspecPaths } from "./paths.ts";

export interface Question {
  id: string;
  title: string;
  category: string;
  location: string;
  question: string;
  /** 固定选项（`- 选项：A / B`）；开放问题为空 */
  options: string[];
  suggestion: string;
  status: string;
  /** questions.md 里已记录的答复（模型/Skill 写入） */
  reply?: string;
}

export interface QuestionFile {
  questions: Question[];
  raw: string;
}

/** 解析 questions.md（纯函数）；口径与 ask-board.js 的 parseQuestions 对齐 */
export function parseQuestions(text: string): QuestionFile {
  const questions: Question[] = [];
  const sectionReplies = new Map<string, string>();
  let current: Question | undefined;
  let inRepliesSection = false;

  for (const line of text.split(/\r?\n/)) {
    const head = /^##\s+(Q-\d+)\s+(.*)$/.exec(line);
    if (head) {
      current = {
        id: head[1]!,
        title: head[2]!.trim(),
        category: "",
        location: "",
        question: "",
        options: [],
        suggestion: "",
        status: "待确认",
      };
      questions.push(current);
      inRepliesSection = false;
      continue;
    }
    if (/^##\s/.test(line)) {
      inRepliesSection = /用户答复/.test(line);
      current = undefined;
      continue;
    }
    if (!current) {
      if (inRepliesSection) {
        const m = /^-\s*(Q-\d+)[:：]\s*(.*)$/.exec(line);
        if (m) sectionReplies.set(m[1]!, m[2]!.trim());
      }
      continue;
    }
    const slot = /^-\s*(类别|位置|反问|选项|建议|状态|答复)[:：]\s*(.*)$/.exec(line);
    if (!slot) continue;
    const [, key, value] = slot;
    switch (key) {
      case "类别":
        current.category = value!.trim();
        break;
      case "位置":
        current.location = value!.trim();
        break;
      case "反问":
        current.question = value!.trim();
        break;
      case "选项":
        current.options = value!
          .split(/\s*\/\s*/)
          .map((x) => x.trim())
          .filter(Boolean);
        break;
      case "建议":
        current.suggestion = value!.trim();
        break;
      case "状态":
        current.status = value!.trim();
        break;
      case "答复":
        current.reply = value!.trim();
        break;
    }
  }

  for (const q of questions) {
    const fromSection = sectionReplies.get(q.id);
    if (fromSection && !q.reply) q.reply = fromSection;
  }
  return { questions, raw: text };
}

export interface AnswerEntry {
  answer: string;
  at: number;
}

export type AnswerMap = Record<string, AnswerEntry>;

export function readAnswers(root: string, game: string): AnswerMap {
  const file = resolveInside(root, `${xspecPaths.diffDir(game)}/answers.json`);
  if (!existsSync(file)) return {};
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as AnswerMap;
    return data && typeof data === "object" ? data : {};
  } catch {
    // 坏文件不猜：当作空答复，但保留原文件供人工排查
    return {};
  }
}

export interface AnswerSubmission {
  /** 固定选项答案 */
  option?: string;
  /** 接受建议 */
  accept?: boolean;
  /** 自定义补充 */
  custom?: string;
}

/**
 * 把一次提交合并成 answers.json 里的答案文本。
 *
 * 与 ask-board.js 完全一致：option / 「按建议」/ custom 用「；补充：」连接，
 * 这样两个界面互相写出的答案，读起来是同一种形状。
 */
export function mergeAnswerText(submission: AnswerSubmission): string | undefined {
  const parts: string[] = [];
  if (submission.option?.trim()) parts.push(submission.option.trim());
  if (submission.accept) parts.push("按建议");
  if (submission.custom?.trim()) parts.push(submission.custom.trim());
  return parts.length > 0 ? parts.join("；补充：") : undefined;
}

/**
 * 写入答复：只允许提交 questions.md 里存在的编号，避免答案文件长出孤儿键。
 * 返回更新后的完整答案表。
 */
export function saveAnswers(
  root: string,
  game: string,
  questionFile: QuestionFile,
  submissions: Record<string, AnswerSubmission>,
): AnswerMap {
  const known = new Set(questionFile.questions.map((q) => q.id));
  const existing = readAnswers(root, game);
  const next: AnswerMap = { ...existing };
  const now = Date.now();

  for (const [id, submission] of Object.entries(submissions)) {
    if (!known.has(id)) continue;
    const text = mergeAnswerText(submission);
    if (!text) continue;
    next[id] = { answer: text, at: now };
  }

  const file = resolveInside(root, `${xspecPaths.diffDir(game)}/answers.json`);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return next;
}

/** 单题状态：谁答的（questions.md 记录 / answers.json 提交 / 未答） */
export type QuestionState = "answered" | "submitted" | "pending";

export interface QuestionView extends Question {
  /** questions.md 里记的答复 */
  reply?: string;
  /** answers.json 里提交的答复 */
  submitted?: string;
  state: QuestionState;
}

export interface QuestionBoard {
  questions: QuestionView[];
  /** 还差多少（含仅提交未重算的） */
  pendingCount: number;
  /** 已被 Skill/模型确认的条数 */
  answeredCount: number;
  /** 只在 answers.json 里提交、questions.md 状态仍是待确认的条数 */
  submittedCount: number;
  /** 是否可进入第 3 步：没有未答复的题 */
  ready: boolean;
  /** 给用户看的说明（含「按答案重算」提示） */
  notes: string[];
}

/** 汇总问答状态（纯函数，便于单测） */
export function buildQuestionBoard(questionFile: QuestionFile, answers: AnswerMap): QuestionBoard {
  const views: QuestionView[] = questionFile.questions.map((q) => {
    const submitted = answers[q.id]?.answer;
    const confirmed = q.status.startsWith("已确认") || Boolean(q.reply);
    const state: QuestionState = confirmed ? "answered" : submitted ? "submitted" : "pending";
    return {
      ...q,
      ...(q.reply ? { reply: q.reply } : {}),
      ...(submitted ? { submitted } : {}),
      state,
    };
  });

  const answeredCount = views.filter((v) => v.state === "answered").length;
  const submittedCount = views.filter((v) => v.state === "submitted").length;
  const pendingCount = views.filter((v) => v.state === "pending").length;

  const notes: string[] = [];
  if (questionFile.questions.length === 0) notes.push("没有待确认问题：第 2 步可以直接进入卡片预览。");
  if (submittedCount > 0) {
    notes.push(
      `有 ${submittedCount} 条已在 answers.json 提交但 questions.md 仍为「待确认」：需要按答复重算模块稿/卡片（本工作台只写 answers.json）。`,
    );
  }
  if (pendingCount > 0) notes.push(`还有 ${pendingCount} 条未答复，第 3 步会保持锁定。`);

  return {
    questions: views,
    pendingCount,
    answeredCount,
    submittedCount,
    // 提交即视为可继续：无 AI 模式下 questions.md 的状态翻转要靠人/Skill，
    // 若把「submitted」当成阻塞条件，流程会永久卡死（见执行报告 §决策）。
    ready: pendingCount === 0,
    notes,
  };
}
