// 第 3 步的回答落盘：按稳定键写 <CHG>/intake-answers.json。
//
// 键用关联需求 ID（answerKeyOf），不用数组下标——重新提取后问题会重排，
// 下标键会让已答的答案错位到别的问题上。
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeJsonAtomic } from "../../../../../packages/workspace-core/src/atomic.ts";

// ── 确认问题的回答（第 3 步的落盘） ──

export interface IntakeAnswer {
  /** 决策动作；旧数据没有这个字段，读取时按 choice 兜底推断（见 step-5-proposals/1-plan 的 actionOfAnswer） */
  action?: "inherit" | "modify" | "add" | "not_applicable" | "rewrite" | "pending";
  /** 选中的选项标签；空串表示跳过；只用于界面回显，不参与判定 */
  choice: string;
  /** 补充说明：用户按所选操作填的具体内容（修改了什么 / 新增什么 / 为何不采用） */
  note?: string;
  /** 兼容旧数据：等价于 action=pending */
  skipped?: boolean;
  answered_at: string;
}

export type IntakeAnswers = Record<string, IntakeAnswer>;

function answersPath(kbRoot: string, changeId: string): string {
  return join(kbRoot, ".rule-studio", "changes", "active", changeId, "intake-answers.json");
}

export function readAnswers(kbRoot: string, changeId: string): IntakeAnswers {
  const file = answersPath(kbRoot, changeId);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as IntakeAnswers;
  } catch {
    return {};
  }
}

/**
 * 问题答案的稳定键。
 *
 * 不能用「问题在数组里的下标」当键：重新提取后问题会重排（聚类、增删），
 * 已作答的答案就会错位到别的问题上——看起来像是答错了题。
 * 用关联需求 ID（取第一个）作键，只要需求不变，答案就跟着需求走。
 * 无关联需求的问题（范围确认类）退回到题目文本前缀。
 */
export function answerKeyOf(question: { requirement_ids?: string[]; question?: string }, index: number): string {
  const first = question.requirement_ids?.[0];
  if (first) return first;
  const text = (question.question ?? "").slice(0, 24);
  return text ? `q:${text}` : `idx:${index}`;
}

/** 写入一条回答（按稳定键），原子替换整份文件 */
export function writeAnswer(kbRoot: string, changeId: string, key: string, answer: IntakeAnswer): IntakeAnswers {
  const file = answersPath(kbRoot, changeId);
  const current = readAnswers(kbRoot, changeId);
  const next = { ...current, [key]: answer };
  mkdirSync(join(kbRoot, ".rule-studio", "changes", "active", changeId), { recursive: true });
  writeJsonAtomic(file, next);
  return next;
}
