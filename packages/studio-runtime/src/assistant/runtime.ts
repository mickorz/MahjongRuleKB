// Assistant Runtime：工具调用循环 + 预算 + 审计 + grounding + 预检索降级
//
// 边界（评审 v1.1 §4.3/§4.4）：
// - 预算全局：单次请求工具调用 ≤6；单工具上限见 ToolSpec；Runtime ≤4 轮；单次工具 5s 超时；
// - 工具白名单：只跑注册表里的工具，未知工具回错误消息给模型；
// - 审计：每次调用写一条 JSONL（工具 / 参数 / 结果状态 / 耗时 / 引用）；
// - grounding：模型必须输出 claims JSON，逐条校验 ref 是否来自本次注入；
// - 无 tool_calls 能力时走服务端预检索（preRetrieval），不静默降级成纯聊天。
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { collectIds, groundAnswer, type CheckedClaim } from "./grounding.ts";
import { findTool, toolDefinitionsForModel, type ToolSpec } from "./tools.ts";
import { ASK_USER_QUESTION_TOOL_NAME, validateQuestionnaire } from "./ask-user/core.ts";
import type { AskUserQuestionArgs } from "../../../kb-domain/src/contracts/pending-question.ts";
import type { ToolResult } from "../query/types.ts";
import {
  catalogBlock,
  catalogFor,
  loadedNote,
  parseUseSkillArgs,
  rankSkills,
  READ_SKILL_RESOURCE_TOOL_NAME,
  REPORT_SKILL_PROGRESS_TOOL_NAME,
  searchResult,
  skillBlock,
  SKILL_LIMITS,
  USE_SKILL_DESCRIPTION,
  USE_SKILL_PARAMETERS,
  USE_SKILL_TOOL_NAME,
  type LoadedSkill,
  type LoadedSkillRef,
  type SkillDescriptor,
  type SkillProvider,
} from "../../../skill-runtime/src/index.ts";

export const DEFAULT_MAX_TOOL_CALLS = 8;
export const DEFAULT_MAX_ROUNDS = 5;
export const DEFAULT_TOOL_TIMEOUT_MS = 5000;

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolCall {
  id: string;
  type?: "function";
  function: { name: string; arguments: string };
}

export interface ChatResponse {
  content?: string;
  tool_calls?: ToolCall[];
}

export interface ChatClient {
  chat(input: { messages: ChatMessage[]; tools?: unknown[] }): Promise<ChatResponse>;
  /** 可选：流式回答（正文逐字回调） */
  chatStream?(input: { messages: ChatMessage[]; tools?: unknown[]; onDelta: (text: string) => void }): Promise<ChatResponse>;
}

export interface AuditEntry {
  ts: string;
  tool: string;
  args: unknown;
  ok: boolean;
  code?: string;
  ms: number;
  citations: string[];
}

/** 流式事件：SSE 端点把它们逐条推给界面，界面据此「边跑边出现」 */
export type RuntimeEvent =
  | { type: "round"; round: number }
  | { type: "llm_request_started"; round: number }
  | { type: "llm_request_completed"; round: number; ms: number; toolCalls: number }
  | { type: "tool_start"; name: string; args: unknown }
  | { type: "tool_end"; name: string; ok: boolean; code?: string; ms: number; citations: string[] }
  | { type: "skill_loaded"; name: string; version: string; contentHash: string; source: string }
  | { type: "skill_failed"; target: string; code: string; message: string }
  | { type: "skill_step"; name: string; stepId: string; status: "started" | "completed" | "failed"; title?: string }
  | { type: "skill_resource_read"; name: string; path: string; chars: number }
  | { type: "thinking"; note: string }
  | { type: "text_delta"; text: string }
  | { type: "text_reset" }
  | { type: "final"; text: string };

export interface RuntimeOptions {
  client: ChatClient;
  /** 默认注册表；测试可注入子集 */
  tools?: ReadonlyArray<ToolSpec>;
  maxToolCalls?: number;
  maxRounds?: number;
  toolTimeoutMs?: number;
  /** 审计落点：给 root 就写到 .rule-studio/assistant/<session>/tool-calls.jsonl */
  audit?: { root: string; sessionId: string };
  /** 自定义审计回调（测试用） */
  onAudit?: (entry: AuditEntry) => void;
  /** 进度回调（SSE 流式）；抛错不影响主流程 */
  onEvent?: (event: RuntimeEvent) => void;
  system?: string;
  /** 文档上下文，拼进 system */
  context?: { title?: string; excerpt?: string };
  /** 无 tool_calls 能力的降级：服务端先检索，把结果注入再答 */
  preRetrieval?: (question: string) => Promise<Array<{ tool: string; result: ToolResult<unknown> }>>;
  /** 强制走预检索（不支持 tool_calls 的模型） */
  forcePreRetrieval?: boolean;
  /**
   * 提问回调：模型调用 ask_user_question 时触发，由调用方负责持久化并返回 pending 信息。
   * Runtime 不直接碰 pending 存储（分层：I/O 与会话状态由 apps/web 管理）。
   * 不给回调时，ask 调用被当作不可用工具拒绝（保持旧行为）。
   */
  onAskUserQuestion?: (input: AskQuestionHookInput) => AskQuestionHookResult;
  /**
   * 恢复模式：用给定的完整消息历史继续（含 assistant tool_calls 与对应 tool result）。
   * 用于用户回答提问后恢复执行 —— 不要额外追加 assistant 消息，否则会重复。
   */
  resumeMessages?: ChatMessage[];
  /**
   * Skill 目录/加载器（由 apps/* 注入，磁盘访问不进 Runtime）。
   * 给了才会向模型暴露 use_skill 工具，并每轮把已加载正文注入 system。
   */
  skills?: SkillProvider;
  /**
   * 恢复模式下的 Skill 引用（来自暂停时的快照）。
   * 恢复时按名称重新加载并校验版本/Hash：对不上就抛 SkillResumeError，绝不静默用新版本继续。
   */
  resumeSkills?: LoadedSkillRef[];
}

/** 恢复时 Skill 已变化或消失：调用方应把任务标记为 stale，让用户确认后重跑 */
export class SkillResumeError extends Error {
  readonly name: string;
  readonly expected: LoadedSkillRef;
  readonly actual?: { version: string; contentHash: string };

  constructor(name: string, expected: LoadedSkillRef, actual?: { version: string; contentHash: string }) {
    super(
      actual
        ? `Skill「${name}」在暂停期间发生变化（快照 ${expected.version}/${expected.contentHash.slice(0, 8)}，当前 ${actual.version}/${actual.contentHash.slice(0, 8)}）`
        : `Skill「${name}」在暂停期间已不存在`,
    );
    this.name = "SkillResumeError";
    this.expected = expected;
    this.actual = actual;
  }
}

/** 传给 onAskUserQuestion 的快照：messages 已含 assistant tool_calls 消息 */
export interface AskQuestionHookInput {
  toolCallId: string;
  args: AskUserQuestionArgs;
  /** 完整对话历史（含刚写入的 assistant tool_calls），恢复时原样回放 */
  messages: ChatMessage[];
  /** 暂停瞬间已加载的 Skill 引用：调用方必须一起持久化，恢复时核对版本 */
  loadedSkills: LoadedSkillRef[];
}

/** 回调返回：question_id 用于前端回填答案 */
export interface AskQuestionHookResult {
  questionId: string;
}

export interface RuntimeToolCallLog {
  name: string;
  args: unknown;
  ok: boolean;
  code?: string;
  ms: number;
}

export interface RuntimeResult {
  text: string;
  claims: CheckedClaim[];
  grounded: boolean;
  mode: "tool_calls" | "pre_retrieval";
  rounds: number;
  toolCalls: RuntimeToolCallLog[];
  injectedIds: string[];
  budgetExceeded: boolean;
  /** 模型名（由 client 回填，可选） */
  model?: string;
  /** 本次调用加载过的 Skill（名称/版本/Hash），供暂停恢复时持久化 */
  loadedSkills: LoadedSkillRef[];
  /**
   * 提问挂起：模型要求用户回答，本轮结束。
   * 调用方拿到后通过 SSE 推给前端，等 POST /api/assistant/answer 再恢复。
   */
  pendingQuestion?: {
    questionId: string;
    toolCallId: string;
    questions: AskUserQuestionArgs["questions"];
  };
}

const DEFAULT_SYSTEM = [
  "你是 MahjongRuleKB 的规则策划助手。",
  "回答必须基于工具返回的真实规则/配置/证据；文档里没有的信息明确说「知识库未覆盖」，不要编造数值。",
  "需要查规则时调用工具，不要凭空猜测规则 ID。争议与未决项要如实标注，不得自行裁决。",
  '回答末尾附一个 ```json 代码块：{"claims":[{"text":"结论","refs":["规则或配置ID"],"kind":"rule|config"}]}，每条结论都要给 refs。',
].join("\n");

const UNSUPPORTED_HINT = /tool|function.?call/i;

class ToolTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ToolTimeoutError(`工具执行超过 ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function auditWriter(options: RuntimeOptions): (entry: AuditEntry) => void {
  if (options.onAudit) return options.onAudit;
  if (!options.audit) return () => {};
  const file = join(options.audit.root, ".rule-studio", "assistant", options.audit.sessionId, "tool-calls.jsonl");
  try {
    mkdirSync(dirname(file), { recursive: true });
  } catch {
    return () => {};
  }
  return (entry) => {
    try {
      appendFileSync(file, `${JSON.stringify(entry)}\n`, "utf8");
    } catch {
      // 审计失败不能打断回答
    }
  };
}

function toolResultToMessage(result: ToolResult<unknown>): string {
  if (result.ok) {
    // 只回数据 + 上下文，不回 citations 全文（体积）
    return JSON.stringify({ ok: true, data: result.data, context: result.context });
  }
  return JSON.stringify({ ok: false, error: result.error });
}

/** 从问题里挑检索关键词：去掉疑问词，取最长的中文/英文片段前 8 个字 */
export function keywordOf(question: string): string {
  const cleaned = question
    .replace(/[?？!！。，,；;：:"'「」（）()]/g, " ")
    .replace(/有什么区别|什么区别|是多少|怎么判|怎么算|有哪些|哪些|介绍一下|解释一下|一下|吗|呢|的|和|与/g, " ")
    .trim();
  const first = cleaned.split(/\s+/).find((w) => w.length >= 2) ?? cleaned;
  return first.slice(0, 8);
}

export async function runAssistant(
  input: { messages: Array<{ role: "user" | "assistant"; content: string }> },
  options: RuntimeOptions,
): Promise<RuntimeResult> {
  const tools = options.tools ?? [];
  const maxToolCalls = options.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const timeoutMs = options.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  const audit = auditWriter(options);
  const emit = (event: RuntimeEvent): void => {
    try {
      options.onEvent?.(event);
    } catch {
      // 进度推送失败不能打断回答
    }
  };

  const systemParts = [options.system ?? DEFAULT_SYSTEM];
  if (options.context?.title) systemParts.push(`当前文档：${options.context.title}`);
  if (options.context?.excerpt) systemParts.push(`文档内容节选：\n${options.context.excerpt}`);
  const baseSystem = systemParts.join("\n\n");

  // 恢复模式：直接用传入的完整历史（含 assistant tool_calls 与 tool result），不再重建
  const messages: ChatMessage[] = options.resumeMessages
    ? options.resumeMessages.map((m) => ({ ...m }))
    : [{ role: "system", content: baseSystem }, ...input.messages.map((m) => ({ role: m.role, content: m.content }))];

  // Skill 目录：扫描失败不能把助手整个拖不启，降级成「没有 Skill」并告诉模型
  let skillCatalog: SkillDescriptor[] = [];
  if (options.skills) {
    try {
      skillCatalog = await options.skills.list();
    } catch {
      skillCatalog = [];
    }
  }
  const loadedSkills = new Map<string, LoadedSkill>();
  let skillSearches = 0;
  let skillBodyChars = 0;

  // 恢复：按快照引用的名称重新加载，版本/Hash 对不上就明确失败（不静默换新版本）
  for (const ref of options.resumeSkills ?? []) {
    const skill = options.skills ? await options.skills.load(ref.name) : null;
    if (!skill) {
      emit({ type: "skill_failed", target: ref.name, code: "skill_resume_missing", message: `Skill「${ref.name}」已不存在` });
      throw new SkillResumeError(ref.name, ref);
    }
    if (skill.descriptor.contentHash !== ref.contentHash || skill.descriptor.version !== ref.version) {
      const actual = { version: skill.descriptor.version, contentHash: skill.descriptor.contentHash };
      emit({ type: "skill_failed", target: ref.name, code: "skill_resume_stale", message: `Skill「${ref.name}」与快照不一致` });
      throw new SkillResumeError(ref.name, ref, actual);
    }
    loadedSkills.set(ref.name, skill);
    skillBodyChars += skill.body.length;
  }

  const question = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const catalogText = skillCatalog.length > 0 ? catalogBlock(catalogFor(skillCatalog, question), skillCatalog.length) : "";

  /**
   * 把 Skill 目录与已加载正文拼到 system 上（只作用于本次请求的副本，不污染历史/快照）。
   * 为什么每次重新拼：历史会被压缩或截短，tool result 里的正文会先被丢；
   * 挂在 system 上模型每一步都看得见同一个版本。
   */
  const withSkillContext = (list: ChatMessage[]): ChatMessage[] => {
    const extra = catalogText + skillBlock(loadedSkills);
    if (!extra) return list;
    const index = list.findIndex((m) => m.role === "system");
    if (index < 0) return [{ role: "system", content: extra.trim() }, ...list];
    const copy = list.slice();
    copy[index] = { ...copy[index]!, content: `${copy[index]!.content ?? ""}${extra}` };
    return copy;
  };

  const availableTools = (): Set<string> =>
    new Set([
      ...tools.map((tool) => tool.name),
      USE_SKILL_TOOL_NAME,
      REPORT_SKILL_PROGRESS_TOOL_NAME,
      READ_SKILL_RESOURCE_TOOL_NAME,
    ]);

  /** use_skill：加载或搜索；不写历史 assistant 消息，只回一条 tool result */
  const handleUseSkill = async (raw: unknown): Promise<{ ok: boolean; content: string; code?: string }> => {
    const parsed = parseUseSkillArgs(raw);
    if (!parsed.ok) {
      emit({ type: "skill_failed", target: "", code: parsed.code, message: parsed.message });
      return { ok: false, code: parsed.code, content: JSON.stringify({ ok: false, error: { code: parsed.code, message: parsed.message } }) };
    }

    if (parsed.args.query) {
      if (skillSearches >= SKILL_LIMITS.maxSearches) {
        const message = `本次请求搜索 Skill 已达上限 ${SKILL_LIMITS.maxSearches} 次，请改用准确的 name 加载`;
        emit({ type: "skill_failed", target: parsed.args.query, code: "skill_search_budget", message });
        return { ok: false, code: "skill_search_budget", content: JSON.stringify({ ok: false, error: { code: "skill_search_budget", message } }) };
      }
      skillSearches += 1;
      const candidates = rankSkills(skillCatalog, parsed.args.query, SKILL_LIMITS.maxCatalogCandidates + 1);
      return { ok: true, content: searchResult(candidates.slice(0, SKILL_LIMITS.maxCatalogCandidates), candidates.length > SKILL_LIMITS.maxCatalogCandidates) };
    }

    const name = parsed.args.name!;
    const known = skillCatalog.some((skill) => skill.name === name);
    if (!known) {
      const message = `找不到 Skill「${name}」。可用：${skillCatalog.map((skill) => skill.name).join("、") || "（无）"}`;
      emit({ type: "skill_failed", target: name, code: "skill_not_found", message });
      return { ok: false, code: "skill_not_found", content: JSON.stringify({ ok: false, error: { code: "skill_not_found", message } }) };
    }
    if (loadedSkills.has(name)) {
      return { ok: true, content: `Skill「${name}」已经加载，正文就在系统提示词里，不必重复加载。` };
    }
    let skill: LoadedSkill | null;
    try {
      skill = await options.skills!.load(name);
    } catch (error) {
      const message = (error as Error).message;
      emit({ type: "skill_failed", target: name, code: "skill_load_failed", message });
      return { ok: false, code: "skill_load_failed", content: JSON.stringify({ ok: false, error: { code: "skill_load_failed", message } }) };
    }
    if (!skill) {
      const message = `加载 Skill「${name}」失败：文件不存在或不可读`;
      emit({ type: "skill_failed", target: name, code: "skill_load_failed", message });
      return { ok: false, code: "skill_load_failed", content: JSON.stringify({ ok: false, error: { code: "skill_load_failed", message } }) };
    }

    if (skill.body.length > SKILL_LIMITS.maxBodyChars) {
      const message = `Skill「${name}」正文 ${skill.body.length} 字，超过上限 ${SKILL_LIMITS.maxBodyChars}`;
      emit({ type: "skill_failed", target: name, code: "skill_too_large", message });
      return { ok: false, code: "skill_too_large", content: JSON.stringify({ ok: false, error: { code: "skill_too_large", message } }) };
    }
    if (skillBodyChars + skill.body.length > SKILL_LIMITS.maxTotalBodyChars) {
      const message = `已加载 Skill 正文合计将超过 ${SKILL_LIMITS.maxTotalBodyChars} 字，请先完成任务再加载新 Skill`;
      emit({ type: "skill_failed", target: name, code: "skill_context_budget", message });
      return { ok: false, code: "skill_context_budget", content: JSON.stringify({ ok: false, error: { code: "skill_context_budget", message } }) };
    }

    if (loadedSkills.size >= SKILL_LIMITS.maxLoaded) {
      const message = `最多同时加载 ${SKILL_LIMITS.maxLoaded} 个 Skill，已加载：${[...loadedSkills.keys()].join("、")}`;
      emit({ type: "skill_failed", target: name, code: "skill_load_limit", message });
      return { ok: false, code: "skill_load_limit", content: JSON.stringify({ ok: false, error: { code: "skill_load_limit", message } }) };
    }

    // requires 只做预检：缺工具就不加载，避免模型假装能执行
    const available = availableTools();
    const missing = skill.descriptor.requires.filter((tool) => !available.has(tool));
    if (missing.length > 0) {
      const message = `Skill「${name}」需要当前环境没有的工具：${missing.join("、")}。请改用现有工具完成任务，不要假装执行。`;
      emit({ type: "skill_failed", target: name, code: "skill_requires_missing", message });
      return { ok: false, code: "skill_requires_missing", content: JSON.stringify({ ok: false, error: { code: "skill_requires_missing", message, missing } }) };
    }

    loadedSkills.set(name, skill);
    skillBodyChars += skill.body.length;
    emit({
      type: "skill_loaded",
      name,
      version: skill.descriptor.version,
      contentHash: skill.descriptor.contentHash,
      source: skill.descriptor.source,
    });
    return { ok: true, content: loadedNote(name, skill.body) };
  };

  const loadedSkillRefs = (): LoadedSkillRef[] =>
    [...loadedSkills.values()].map((skill) => ({
      name: skill.descriptor.name,
      version: skill.descriptor.version,
      contentHash: skill.descriptor.contentHash,
    }));

  /**
   * report_skill_progress：模型自报步骤进度。
   * 只用于展示 —— 真正的成功/失败仍以实际工具结果为准，不承认「模型说完成了」。
   */
  const handleSkillProgress = (raw: unknown): { ok: boolean; content: string; code?: string } => {
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const stepId = typeof record.step_id === "string" ? record.step_id.trim() : "";
    const status = record.status;
    const bad = (message: string) => {
      emit({ type: "skill_failed", target: name, code: "invalid_params", message });
      return { ok: false, code: "invalid_params", content: JSON.stringify({ ok: false, error: { code: "invalid_params", message } }) };
    };
    if (!name || !stepId) return bad("必须给 name 与 step_id");
    if (status !== "started" && status !== "completed" && status !== "failed") {
      return bad("status 只能是 started / completed / failed");
    }
    const skill = loadedSkills.get(name);
    if (!skill) return bad(`Skill「${name}」还没加载，先 use_skill 再报进度`);
    const steps = skill.descriptor.steps ?? [];
    if (steps.length === 0) return bad(`Skill「${name}」没有声明 steps，无需报进度`);
    const step = steps.find((item) => item.id === stepId);
    if (!step) return bad(`Skill「${name}」没有步骤 ${stepId}（可用：${steps.map((item) => item.id).join("、")}）`);
    emit({ type: "skill_step", name, stepId, status, title: step.title });
    return { ok: true, content: JSON.stringify({ ok: true, data: { name, step_id: stepId, title: step.title, status } }) };
  };

  /**
   * read_skill_resource：只读「已加载 Skill」自己目录里的文本资源。
   * 权限与路径边界由 SkillProvider 负责；这里只做「必须先加载」与结果预算。
   */
  const handleReadSkillResource = async (raw: unknown): Promise<{ ok: boolean; content: string; code?: string }> => {
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const name = typeof record.skill === "string" ? record.skill.trim() : "";
    const path = typeof record.path === "string" ? record.path.trim() : "";
    const bad = (message: string) => {
      emit({ type: "skill_failed", target: name, code: "invalid_params", message });
      return { ok: false, code: "invalid_params", content: JSON.stringify({ ok: false, error: { code: "invalid_params", message } }) };
    };
    if (!name || !path) return bad("必须给 skill 与 path");
    if (!loadedSkills.has(name)) return bad(`Skill「${name}」还没加载，先 use_skill 再读它的资源`);
    if (typeof options.skills!.readResource !== "function") return bad("当前环境不支持读取 Skill 资源");

    let resource: { path: string; text: string };
    try {
      resource = await options.skills!.readResource(name, path);
    } catch (error) {
      const message = (error as Error).message;
      emit({ type: "skill_failed", target: name, code: "skill_resource_failed", message });
      return { ok: false, code: "skill_resource_failed", content: JSON.stringify({ ok: false, error: { code: "skill_resource_failed", message } }) };
    }
    if (resource.text.length > SKILL_LIMITS.maxResourceChars) {
      const message = `资源超过 ${SKILL_LIMITS.maxResourceChars} 字：${path}`;
      emit({ type: "skill_failed", target: name, code: "skill_resource_too_large", message });
      return { ok: false, code: "skill_resource_too_large", content: JSON.stringify({ ok: false, error: { code: "skill_resource_too_large", message } }) };
    }
    emit({ type: "skill_resource_read", name, path: resource.path, chars: resource.text.length });
    return { ok: true, content: JSON.stringify({ ok: true, data: { skill: name, path: resource.path, text: resource.text } }) };
  };

  const skillToolDefinition = {
    type: "function",
    function: { name: USE_SKILL_TOOL_NAME, description: USE_SKILL_DESCRIPTION, parameters: USE_SKILL_PARAMETERS },
  };

  const resourceToolDefinition = {
    type: "function",
    function: {
      name: READ_SKILL_RESOURCE_TOOL_NAME,
      description:
        "读取已加载 Skill 自己目录内的文本资源（references / templates 等，仅 md/txt/json/yaml/csv，单文件上限 20KB）。跨 Skill、绝对路径与 `..` 一律拒绝。",
      parameters: {
        type: "object",
        properties: {
          skill: { type: "string", description: "Skill 名称（必须已加载）" },
          path: { type: "string", description: "该 Skill 目录内的相对路径" },
        },
        required: ["skill", "path"],
        additionalProperties: false,
      },
    },
  };

  const progressToolDefinition = {
    type: "function",
    function: {
      name: REPORT_SKILL_PROGRESS_TOOL_NAME,
      description:
        "上报当前 Skill 步骤的开始/完成/失败，仅用于界面展示进度（真正的成功以实际工具结果为准）。只有声明了 steps 的 Skill 才能上报。",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Skill 名称（必须已加载）" },
          step_id: { type: "string", description: "Skill steps 里的 id" },
          status: { type: "string", enum: ["started", "completed", "failed"] },
        },
        required: ["name", "step_id", "status"],
        additionalProperties: false,
      },
    },
  };

  const injected = new Set<string>();
  const toolCalls: RuntimeToolCallLog[] = [];
  const perToolCount = new Map<string, number>();
  let budgetExceeded = false;
  let rounds = 0;
  let mode: RuntimeResult["mode"] = "tool_calls";
  let content = "";
  let pendingQuestion: RuntimeResult["pendingQuestion"];

  /** 收口：告知原因后要一轮纯文本回答（不带 tools），空回答再催一次 */
  const requestFinal = async (why: string): Promise<string> => {
    messages.push({
      role: "user",
      content:
        `（系统）${why}。请不要再请求调用工具，直接基于上面已经获得的工具结果作答，` +
        '并按约定在末尾给出 ```json {"claims":[...]}```（每条结论带 refs）；没有依据的结论请明确说明。',
    });
    rounds += 1;
    let closing = await callModel({ messages });
    if (!closing.content || closing.content.trim() === "") {
      messages.push({ role: "user", content: "请直接给出结论文字与 claims JSON，不要再要求调用工具。" });
      closing = await callModel({ messages });
    }
    return closing.content ?? "";
  };

  /** 统一入口：有 chatStream 就走流式，正文逐字推到前端 */
  const callModel = async (payload: { messages: ChatMessage[]; tools?: unknown[] }): Promise<ChatResponse> => {
    const withSkills = withSkillContext(payload.messages);
    const payloadTools =
      payload.tools && skillCatalog.length > 0
        ? [...payload.tools, skillToolDefinition, progressToolDefinition, resourceToolDefinition]
        : payload.tools;
    emit({ type: "llm_request_started", round: rounds });
    const startedAt = Date.now();
    const done = (response: ChatResponse): ChatResponse => {
      emit({
        type: "llm_request_completed",
        round: rounds,
        ms: Date.now() - startedAt,
        toolCalls: response.tool_calls?.length ?? 0,
      });
      return response;
    };

    if (typeof options.client.chatStream !== "function") {
      return done(await options.client.chat({ messages: withSkills, tools: payloadTools }));
    }
    let streamed = 0;
    const response = await options.client.chatStream({
      messages: withSkills,
      tools: payloadTools,
      onDelta: (text) => {
        streamed += text.length;
        emit({ type: "text_delta", text });
      },
    });
    // 流出来的正文如果这一轮其实是要调工具，前端把这段丢掉，避免「话说一半又去查」
    if (streamed > 0 && (response.tool_calls?.length ?? 0) > 0) emit({ type: "text_reset" });
    return done(response);
  };

  const runPreRetrieval = async (): Promise<string> => {
    mode = "pre_retrieval";
    const results = options.preRetrieval ? await options.preRetrieval(question) : [];
    for (const item of results) {
      if (item.result.ok) for (const id of collectIds(item.result.data)) injected.add(id);
    }
    const injectedText = results.length
      ? results
          .map((r) => `### 工具 ${r.tool}\n${JSON.stringify(r.result.ok ? r.result.data : r.result.error).slice(0, 4000)}`)
          .join("\n\n")
      : "（没有检索到结果）";
    const followUp: ChatMessage[] = [
      { role: "system", content: systemParts.join("\n\n") },
      { role: "user", content: `基于下面检索到的知识库内容回答问题。\n\n${injectedText}\n\n问题：${question}` },
    ];
    const response = await callModel({ messages: followUp });
    rounds += 1;
    return response.content ?? "";
  };

  if (options.forcePreRetrieval) {
    content = await runPreRetrieval();
  } else {
    while (rounds < maxRounds) {
      rounds += 1;
      emit({ type: "round", round: rounds });
      let response: ChatResponse;
      try {
        response = await callModel({
          messages,
          tools: tools.length ? toolDefinitionsForModel(tools) : undefined,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // 模型不支持 tool calls：走预检索降级，不静默变纯聊天
        if (options.preRetrieval && UNSUPPORTED_HINT.test(message)) {
          content = await runPreRetrieval();
          break;
        }
        throw error;
      }

      const calls = response.tool_calls ?? [];
      if (calls.length === 0) {
        content = response.content ?? "";
        break;
      }

      // 提问拦截（Batch 0-A 契约）：必须在写入 assistant 消息之前判定，否则会留下孤儿 tool_call
      const askCalls = calls.filter((call) => call.function?.name === ASK_USER_QUESTION_TOOL_NAME);
      if (askCalls.length > 0) {
        if (!options.onAskUserQuestion) {
          // 无回调（或调用方未启用）：当作不可用工具，告知模型改走其它路径
          messages.push({ role: "assistant", content: response.content, tool_calls: calls });
          for (const call of calls) {
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              name: call.function?.name ?? "",
              content: JSON.stringify({ ok: false, error: { code: "tool_unavailable", message: "当前环境不支持提问" } }),
            });
          }
          continue;
        }

        // 唯一工具约束：同轮含其它工具则整批拒绝，不写 assistant 消息（避免孤儿 tool_call）
        if (calls.length > 1) {
          const names = calls.map((call) => call.function?.name ?? "");
          emit({ type: "tool_end", name: ASK_USER_QUESTION_TOOL_NAME, ok: false, code: "ask_must_be_alone", ms: 0, citations: [] });
          messages.push({
            role: "user",
            content:
              `（系统）你在同一轮里同时调用了 ${names.join(", ")}。` +
              "ask_user_question 必须是本轮唯一的工具调用：" +
              "请只调用 ask_user_question，把问题一次问完；其它工具等用户回答后再调用。",
          });
          continue;
        }

        const call = askCalls[0]!;
        let parsedArgs: unknown;
        try {
          parsedArgs = JSON.parse(call.function?.arguments ?? "{}");
        } catch (error) {
          messages.push({ role: "assistant", content: response.content, tool_calls: calls });
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            name: ASK_USER_QUESTION_TOOL_NAME,
            content: JSON.stringify({ ok: false, error: { code: "invalid_params", message: `参数不是合法 JSON：${(error as Error).message}` } }),
          });
          continue;
        }

        const validation = validateQuestionnaire(parsedArgs as AskUserQuestionArgs);
        if (!validation.ok) {
          messages.push({ role: "assistant", content: response.content, tool_calls: calls });
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            name: ASK_USER_QUESTION_TOOL_NAME,
            content: JSON.stringify({ ok: false, error: { code: "invalid_params", message: validation.message } }),
          });
          continue;
        }

        // 正常路径：先写 assistant 消息（快照必须包含它），再交回调用方持久化
        messages.push({ role: "assistant", content: response.content, tool_calls: calls });
        const hookResult = options.onAskUserQuestion({
          toolCallId: call.id,
          args: parsedArgs as AskUserQuestionArgs,
          messages: messages.map((m) => ({ ...m })),
          loadedSkills: loadedSkillRefs(),
        });
        emit({ type: "tool_start", name: ASK_USER_QUESTION_TOOL_NAME, args: parsedArgs });
        emit({ type: "tool_end", name: ASK_USER_QUESTION_TOOL_NAME, ok: true, ms: 0, citations: [] });
        pendingQuestion = {
          questionId: hookResult.questionId,
          toolCallId: call.id,
          questions: (parsedArgs as AskUserQuestionArgs).questions,
        };
        // 本轮结束：不继续其它工具，也不再请求模型
        rounds += 1;
        break;
      }

      // 记录 assistant 的 tool_calls 消息（协议要求成对出现）
      messages.push({ role: "assistant", content: response.content, tool_calls: calls });

      for (const call of calls) {
        const name = call.function?.name ?? "";
        const rawArgs = call.function?.arguments ?? "{}";

        if (toolCalls.length >= maxToolCalls) {
          budgetExceeded = true;
          const payload = {
            ok: false,
            error: {
              code: "tool_budget_exceeded",
              message: `本次请求的工具调用已达上限 ${maxToolCalls} 次，停止继续调用`,
              hint: "请基于已获得的结果作答；下面 collected_ids 是本次已检索到的 ID",
            },
            // 把已收集到的 ID 回给模型，避免它「什么也没拿到」还要再查
            collected_ids: [...injected].slice(0, 30),
          };
          messages.push({ role: "tool", tool_call_id: call.id, name, content: JSON.stringify(payload) });
          toolCalls.push({ name, args: rawArgs, ok: false, code: "tool_budget_exceeded", ms: 0 });
          audit({ ts: new Date().toISOString(), tool: name, args: rawArgs, ok: false, code: "tool_budget_exceeded", ms: 0, citations: [] });
          continue;
        }

        // read_skill_resource：运行时控制工具，只读已加载 Skill 自己的文本资源
        if (name === READ_SKILL_RESOURCE_TOOL_NAME) {
          let parsed: unknown = {};
          let parseFailed: string | undefined;
          try {
            parsed = JSON.parse(rawArgs);
          } catch (error) {
            parseFailed = (error as Error).message;
          }
          emit({ type: "tool_start", name, args: parsed });
          const startedAt = Date.now();
          const outcome = parseFailed
            ? {
                ok: false as const,
                code: "invalid_params",
                content: JSON.stringify({ ok: false, error: { code: "invalid_params", message: `参数不是合法 JSON：${parseFailed}` } }),
              }
            : await handleReadSkillResource(parsed);
          const ms = Date.now() - startedAt;
          toolCalls.push({ name, args: parsed, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms });
          emit({ type: "tool_end", name, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms, citations: [] });
          messages.push({ role: "tool", tool_call_id: call.id, name, content: outcome.content });
          continue;
        }

        // report_skill_progress：运行时控制工具，只驱动进度事件
        if (name === REPORT_SKILL_PROGRESS_TOOL_NAME) {
          let parsed: unknown = {};
          let parseFailed: string | undefined;
          try {
            parsed = JSON.parse(rawArgs);
          } catch (error) {
            parseFailed = (error as Error).message;
          }
          emit({ type: "tool_start", name, args: parsed });
          const outcome = parseFailed
            ? {
                ok: false as const,
                code: "invalid_params",
                content: JSON.stringify({ ok: false, error: { code: "invalid_params", message: `参数不是合法 JSON：${parseFailed}` } }),
              }
            : handleSkillProgress(parsed);
          toolCalls.push({ name, args: parsed, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms: 0 });
          emit({ type: "tool_end", name, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms: 0, citations: [] });
          messages.push({ role: "tool", tool_call_id: call.id, name, content: outcome.content });
          continue;
        }

        // use_skill：Runtime 自己处理的控制工具（加载/搜索），不进业务工具注册表
        if (name === USE_SKILL_TOOL_NAME) {
          let parsed: unknown = {};
          let parseFailed: string | undefined;
          try {
            parsed = JSON.parse(rawArgs);
          } catch (error) {
            parseFailed = (error as Error).message;
          }
          emit({ type: "tool_start", name, args: parsed });
          const startedAt = Date.now();
          const outcome = parseFailed
            ? {
                ok: false as const,
                code: "invalid_params",
                content: JSON.stringify({
                  ok: false,
                  error: { code: "invalid_params", message: `参数不是合法 JSON：${parseFailed}` },
                }),
              }
            : await handleUseSkill(parsed);
          const ms = Date.now() - startedAt;
          toolCalls.push({ name, args: parsed, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms });
          emit({ type: "tool_end", name, ok: outcome.ok, ...(outcome.ok ? {} : { code: outcome.code }), ms, citations: [] });
          audit({
            ts: new Date().toISOString(),
            tool: name,
            args: parsed,
            ok: outcome.ok,
            ...(outcome.ok ? {} : { code: outcome.code }),
            ms,
            citations: [],
          });
          messages.push({ role: "tool", tool_call_id: call.id, name, content: outcome.content });
          continue;
        }

        let args: unknown = {};
        let parseError: string | undefined;
        try {
          args = JSON.parse(rawArgs);
        } catch (error) {
          parseError = (error as Error).message;
        }

        const tool = findTool(name, tools);
        const perTool = (perToolCount.get(name) ?? 0) + 1;
        perToolCount.set(name, perTool);

        emit({ type: "tool_start", name, args });
        const startedAt = Date.now();
        let result: ToolResult<unknown>;
        if (!tool) {
          result = { ok: false, error: { code: "invalid_params", message: `未注册的工具：${name}`, hint: "只能调用白名单工具" } };
        } else if (perTool > tool.maxCallsPerTool) {
          result = {
            ok: false,
            error: {
              code: "tool_budget_exceeded",
              message: `工具 ${name} 单次请求最多调用 ${tool.maxCallsPerTool} 次`,
              hint: "改用其它工具或直接基于已有结果作答",
            },
          };
        } else if (parseError) {
          result = { ok: false, error: { code: "invalid_params", message: `参数不是合法 JSON：${parseError}` } };
        } else {
          try {
            result = await withTimeout(
              Promise.resolve(tool.run(args, options.audit ? { root: options.audit.root } : {})),
              timeoutMs,
            );
          } catch (error) {
            const message =
              error instanceof ToolTimeoutError ? `工具执行超时（>${timeoutMs}ms）` : (error as Error).message;
            result = { ok: false, error: { code: error instanceof ToolTimeoutError ? "tool_timeout" : "io_error", message } };
          }
        }

        const ms = Date.now() - startedAt;
        const citations = result.ok ? [...collectIds(result.data)] : [];
        if (result.ok) for (const id of citations) injected.add(id);

        toolCalls.push({ name, args, ok: result.ok, ...(result.ok ? {} : { code: result.error.code }), ms });
        emit({ type: "tool_end", name, ok: result.ok, ...(result.ok ? {} : { code: result.error.code }), ms, citations });
        audit({
          ts: new Date().toISOString(),
          tool: name,
          args,
          ok: result.ok,
          ...(result.ok ? {} : { code: result.error.code }),
          ms,
          citations,
        });

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name,
          content: toolResultToMessage(result),
        });
      }

      if (budgetExceeded) {
        emit({ type: "thinking", note: "工具预算用尽，改为基于已查到的内容作答" });
        content = await requestFinal("工具调用预算已用尽");
        break;
      }
    }
  }

  // 提问挂起：本轮不产出正文，也不做收口（模型正在等人回答）
  if (pendingQuestion) {
    emit({ type: "final", text: "" });
    return {
      text: "",
      claims: [],
      grounded: true,
      mode,
      rounds,
      toolCalls,
      injectedIds: [...injected].sort(),
      budgetExceeded,
      loadedSkills: loadedSkillRefs(),
      pendingQuestion,
    };
  }

  // 轮数上限也可能导致还没拿到正文：显式收口，避免空回答
  if (content.trim() === "") content = await requestFinal("工具调用轮次已用尽");

  emit({ type: "final", text: content });
  const grounding = groundAnswer(content, injected);
  return {
    text: grounding.text || content,
    claims: grounding.claims,
    grounded: grounding.grounded,
    mode,
    rounds,
    toolCalls,
    injectedIds: [...injected].sort(),
    budgetExceeded,
    loadedSkills: loadedSkillRefs(),
  };
}
