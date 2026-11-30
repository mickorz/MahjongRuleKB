// thinkrail ask-user-question 纯函数移植（Apache-2.0，REF-013）
// 来源：thirdparties/thinkrail/pi-extensions/ask-user-question/src/core.ts（245 行）
//
// 移植范围与理由：
// - 复制：validateQuestionnaire / buildQuestionnaireResponse / outcomeResult / 类型守卫 / 单批隔离
//   —— 全部无运行时依赖，行为已由上游测试覆盖
// - 不复制：src/tui.ts（588 行，依赖 pi-tui）、src/dialogs.ts（154 行，依赖 ctx.ui）、src/extension.ts
//   —— 本仓库只有 Web UI，且不引入 pi 运行时
// - 改写：类型不在此重复定义，统一引用 kb-domain 的 PendingQuestion 契约（避免两套形状）
//
// 关键语义（不要丢）：
// - deferred / abandoned 返回 terminate 语义：结束本轮、不再请求模型，用户回复作为下一条 user message
// - discuss（单题转讨论）与 deferred（整卷转聊天）不得合并
// - 提问必须是本轮唯一 tool_call，否则整批不执行（避免孤儿 tool_call 破坏 OpenAI 协议）
import type {
  AskUserQuestionAnswer,
  AskUserQuestionArgs,
  AskUserQuestionItem,
  AskUserQuestionResult,
  DiscussReason,
} from "../../../../kb-domain/src/contracts/pending-question.ts";

export const ASK_USER_QUESTION_TOOL_NAME = "ask_user_question";

/** 与契约常量保持一致（contracts/pending-question.ts 已定义，这里只做别名便于调用方使用） */
export { ASK_MAX_HEADER_LENGTH, ASK_MAX_LABEL_LENGTH, ASK_MAX_OPTIONS, ASK_MAX_REASON_LENGTH, ASK_MIN_OPTIONS, askReservedLabels } from "../../../../kb-domain/src/contracts/pending-question.ts";

/** 用户选择「先聊一聊」而不是作答（整卷） */
export const ASK_CHAT_TEXT =
  "用户选择先讨论这些问题，而不是现在就回答。本轮到此结束；用户的回复会作为下一条用户消息到达。在它到达前不要假设任何答案。";
/** 用户要求就某一题先讨论（单题，来自 discuss kind） */
export const DISCUSS_INSTRUCTION =
  "对用户要求先讨论的题目不要猜测答案：先用平实的话解释每一题在决定什么、为什么重要，然后在后续轮次重新提问。";
export const ASK_ACK_TEXT =
  "问题已展示给用户。本轮到此结束；用户的回答（或他们自己的自由回复）会作为下一条用户消息到达。在它到达前不要假设答案。";
export const ASK_STOPPED_ERROR = "问题已取消，因为运行被停止";
export const ASK_UNAVAILABLE_TEXT = "错误：当前环境没有可用的提问界面";
export const DECLINE_MESSAGE = "用户拒绝回答这些问题";

const ENVELOPE_PREFIX = "用户已回答你的问题：";
const ENVELOPE_SUFFIX = "你可以带着这些答案继续。";

const DISCUSS_REASON_TEXT: Record<DiscussReason, string> = {
  unclear: "问题对他不清楚",
  irrelevant: "问题看起来与他无关",
  context: "他需要更多上下文",
};

export interface ValidationResult {
  ok: boolean;
  message: string;
}

/** 参数校验：选项数、保留标签、标签唯一、问题文本唯一（对齐上游 core.ts:120-160） */
export function validateQuestionnaire(args: AskUserQuestionArgs): ValidationResult {
  const questions = args.questions ?? [];
  if (questions.length === 0) return { ok: false, message: "错误：至少需要一个提问" };

  const seenQuestions = new Set<string>();
  const reserved = new Set<string>(["Other", "Type something.", "Chat about this", "Discuss this…", "Next →"]);
  for (const item of questions) {
    if (seenQuestions.has(item.question)) {
      return { ok: false, message: "错误：同一次调用内问题文本必须唯一" };
    }
    seenQuestions.add(item.question);

    if (!item.options || item.options.length === 0) {
      return { ok: false, message: "错误：每个问题至少需要 1 个选项" };
    }
    const seenLabels = new Set<string>();
    for (const option of item.options) {
      if (reserved.has(option.label)) {
        return { ok: false, message: `错误：选项标签是系统保留值（${[...reserved].join(", ")}）` };
      }
      if (seenLabels.has(option.label)) {
        return { ok: false, message: "错误：同一问题内选项标签必须唯一" };
      }
      seenLabels.add(option.label);
    }
  }
  return { ok: true, message: "" };
}

/** 工具结果的统一形状；terminate 由 pi Runtime 消费，本仓库映射为「结束本轮」 */
export interface AskToolResult<D> {
  content: Array<{ type: "text"; text: string }>;
  details: D;
  terminate?: boolean;
}

export function textResult<D>(text: string, details: D): AskToolResult<D> {
  return { content: [{ type: "text", text }], details };
}

function answerSegment(answer: AskUserQuestionAnswer): string {
  if (answer.kind === "discuss") {
    const why = answer.reason ? DISCUSS_REASON_TEXT[answer.reason] : undefined;
    return `"${answer.question}"=用户希望先讨论这一题${why ? `（${why}）` : ""}。`;
  }
  const scalar = answer.kind === "multi" ? (answer.selected ?? []).join(", ") : (answer.answer ?? "(未回答)");
  const parts = [`"${answer.question}"="${scalar}"`];
  if (answer.kind === "multi" && answer.answer) parts.push(`用户自己的回答："${answer.answer}"`);
  if (answer.preview) parts.push(`选中的预览：${answer.preview}`);
  if (answer.notes) parts.push(`用户备注：${answer.notes}`);
  return `${parts.join("。")}。`;
}

/** 把答案拼成模型可读的 envelope（对齐上游 buildQuestionnaireResponse） */
export function buildQuestionnaireResponse(
  result: AskUserQuestionResult,
  args: AskUserQuestionArgs,
): AskToolResult<AskUserQuestionResult> {
  if (result.cancelled) {
    return textResult(DECLINE_MESSAGE, { answers: result.answers, cancelled: true });
  }
  const segments: string[] = [];
  const declined: string[] = [];
  for (let i = 0; i < args.questions.length; i++) {
    const answer = result.answers.find((a) => a.questionIndex === i);
    if (answer) segments.push(answerSegment(answer));
    else declined.push(`"${args.questions[i]?.question}"`);
  }
  if (segments.length === 0) {
    return textResult(DECLINE_MESSAGE, { answers: result.answers, cancelled: true });
  }
  const declinedNote = declined.length > 0 ? ` 用户拒绝回答：${declined.join("，")}。` : "";
  const discussNote = result.answers.some((a) => a.kind === "discuss") ? ` ${DISCUSS_INSTRUCTION}` : "";
  return textResult(`${ENVELOPE_PREFIX} ${segments.join(" ")}${declinedNote}${discussNote} ${ENVELOPE_SUFFIX}`, result);
}

/** 三种结果的统一封装（对齐上游 outcomeResult） */
export type AskOutcome =
  | { kind: "answered"; result: AskUserQuestionResult }
  | { kind: "deferred"; reason?: "chat" }
  | { kind: "abandoned" };

export interface AskUserQuestionAckDetails {
  kind: "ack";
}
export type AskUserQuestionDetails = AskUserQuestionResult | AskUserQuestionAckDetails;

export function outcomeResult(
  outcome: AskOutcome,
  args: AskUserQuestionArgs,
): AskToolResult<AskUserQuestionDetails> {
  switch (outcome.kind) {
    case "answered":
      return buildQuestionnaireResponse(outcome.result, args);
    case "deferred":
      return {
        ...textResult<AskUserQuestionDetails>(
          outcome.reason === "chat" ? ASK_CHAT_TEXT : ASK_ACK_TEXT,
          { kind: "ack" },
        ),
        terminate: true,
      };
    case "abandoned":
      return {
        ...textResult<AskUserQuestionDetails>(ASK_STOPPED_ERROR, { answers: [], cancelled: true }),
        terminate: true,
      };
  }
}

// ── 类型守卫（供恢复流程校验持久化数据） ──

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export function isAskUserQuestionArgs(value: unknown): value is AskUserQuestionArgs {
  const questions = isRecord(value) ? value.questions : undefined;
  return (
    Array.isArray(questions) &&
    questions.length > 0 &&
    questions.every(
      (q) =>
        isRecord(q) &&
        typeof q.question === "string" &&
        Array.isArray(q.options) &&
        q.options.every((o) => isRecord(o) && typeof o.label === "string"),
    )
  );
}

export function isAskUserQuestionResult(value: unknown): value is AskUserQuestionResult {
  return (
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as AskUserQuestionResult).answers) &&
    typeof (value as AskUserQuestionResult).cancelled === "boolean"
  );
}

export function isAckDetails(details: unknown): details is AskUserQuestionAckDetails {
  return !!details && (details as AskUserQuestionAckDetails).kind === "ack";
}

// ── 单批隔离（一个响应只保留一个 ask 调用） ──

interface ContentBlockView {
  type?: unknown;
  name?: unknown;
  id?: unknown;
}

const NON_EXECUTABLE_STOP_REASONS: ReadonlySet<unknown> = new Set(["error", "aborted", "length"]);

/** 本次 assistant 消息里可执行的 ask 调用 ID（对齐上游 executableAskCallIds） */
export function executableAskCallIds(message: { role: string }): string[] {
  const { content, stopReason } = message as { content?: unknown; stopReason?: unknown };
  if (message.role !== "assistant" || !Array.isArray(content)) return [];
  if (NON_EXECUTABLE_STOP_REASONS.has(stopReason)) return [];
  return (content as ContentBlockView[]).flatMap((block) =>
    block?.type === "toolCall" && block.name === ASK_USER_QUESTION_TOOL_NAME && typeof block.id === "string" ? [block.id] : [],
  );
}

/**
 * 隔离 ask 批次：只保留 ask 调用。
 * 注意：本仓库不采用「丢弃其它 tool_call 但保留 assistant 消息」的做法
 * （会留下没有 tool result 的孤儿调用），而是整批拒绝并让模型重新生成。
 * 本函数只用于判断「是否需要拒绝」，不用于改写消息。
 */
export function isolateAskUserQuestionBatch<M extends { role: string }>(message: M): M | undefined {
  const content = (message as { content?: unknown }).content;
  if (message.role !== "assistant" || !Array.isArray(content)) return undefined;
  const blocks = content as ContentBlockView[];
  const askIndex = blocks.findIndex((block) => block?.type === "toolCall" && block.name === ASK_USER_QUESTION_TOOL_NAME);
  if (askIndex < 0) return undefined;
  const kept = blocks.filter((block, index) => block?.type !== "toolCall" || index === askIndex);
  return kept.length === blocks.length ? undefined : { ...message, content: kept };
}

/** 本轮是否含 ask 调用，且 ask 不是唯一调用（需要整批拒绝） */
export function hasMixedAskBatch(toolCallNames: readonly string[]): boolean {
  return toolCallNames.includes(ASK_USER_QUESTION_TOOL_NAME) && toolCallNames.length > 1;
}

/** 问题文本摘要：用于日志与审计，不落库 */
export function summarizeQuestions(questions: readonly AskUserQuestionItem[]): string {
  return questions.map((q) => q.question).join(" | ").slice(0, 200);
}
