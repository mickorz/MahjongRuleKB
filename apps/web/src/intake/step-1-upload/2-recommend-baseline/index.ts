// 1.2 判定基线：从工作区 knowledge/ 算候选 → 模型只能在候选里选 → 给出建议名。
//
// 边界：候选集合与合法性由代码算出，模型不能编一个库名；
// 模型不可用时明确报错，不悄悄退成「随便挑一个」。
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { createChatClient, resolveChatModel, ChatModelUnavailable } from "../../../../../../packages/studio-runtime/src/assistant/llm-client.ts";
import type { ChatMessage } from "../../../../../../packages/studio-runtime/src/assistant/runtime.ts";
import { requireProvidersConfig } from "../../../providers-store.ts";
import { baselineCandidates, scanKnowledge, type KnowledgeLibrary } from "../../../xspec-intake/knowledge.ts";
import { readInboxDoc } from "../../shared/inbox.ts";
import { sanitizeGameSlug, sanitizeWorkspaceName } from "../../shared/name.ts";
import { BASELINE_SKILL_PATH, DIFF_RULES_PATH, KNOWLEDGE_DIR, MAX_DOC_PREVIEW, systemPrompt } from "./prompt.ts";

export const STATUS_KEY = "1.2" as const;

export interface BaselineOption {
  /** 逻辑目录，如 knowledge/杭州麻将 */
  path: string;
  /** 库名（目录名） */
  name: string;
  /** index.md 的 H1 标题 */
  title: string;
  full: boolean;
  /** 差异库声明它叠在哪个库上 */
  basePath?: string;
}

export interface BaselineCandidates {
  options: BaselineOption[];
  problems: string[];
  /** 知识库是否就绪（没拷过来时给界面指路） */
  ready: boolean;
}

/** 从工作区 knowledge/ 算候选：模型只许在这里面选 */
export function baselineOptions(kbRoot: string): BaselineCandidates {
  const root = resolve(kbRoot);
  if (!existsSync(join(root, KNOWLEDGE_DIR))) {
    return { options: [], problems: [`工作区缺少 ${KNOWLEDGE_DIR}/：先用 import-xspec 拷一份知识库进来`], ready: false };
  }
  const scan = scanKnowledge(root);
  const candidates = baselineCandidates(scan);
  const toOption = (lib: KnowledgeLibrary): BaselineOption => ({
    path: lib.path,
    name: lib.name,
    title: lib.title,
    full: lib.full,
    ...(lib.basePath ? { basePath: lib.basePath } : {}),
  });
  // 只把「真的知识库」当候选：knowledge/<目录>/index.md 存在才算。
  // 其他目录（如规则检查、草稿）不是知识库，静默忽略，不报「缺少 index.md」干扰判定。
  const isLibrary = (lib: KnowledgeLibrary): boolean => existsSync(join(root, KNOWLEDGE_DIR, lib.name, "index.md"));
  const usable = (lib: KnowledgeLibrary): boolean => isLibrary(lib) && !lib.problems.includes("缺少 index.md");
  // 全文基线排在前面：默认推荐通常就是它
  const options = [...candidates.full.filter(usable).map(toOption), ...candidates.variants.filter(usable).map(toOption)];
  const known = new Set(options.map((option) => option.name));
  // 只报与真实候选相关的问题；无 index.md 的目录已经在上一步排除了
  const rejectedProblems = candidates.rejected
    .filter((item) => known.has(item.name))
    .map((item) => `${item.name}：${item.reasons.join("；")}`);
  const scanProblems = scan.problems.filter((problem) => !/缺少 index\.md|没有任何知识库/.test(problem));
  return { options, problems: [...scanProblems, ...rejectedProblems], ready: options.length > 0 };
}

export interface BaselineRecommendation {
  /** 推荐库的逻辑目录；模型给出非法值时为空 */
  recommended?: BaselineOption;
  /** 推荐依据（模型写的，已校验） */
  why?: string;
  /** 不选其它库的原因 */
  rejected: Array<{ name: string; why: string }>;
  /** 参与判定的候选 */
  options: BaselineOption[];
  /** 模型建议的工作区名（≤20 字，去掉「需求/初版」等字样） */
  suggestedName?: string;
  /** 模型建议的玩法目录名（小写英文/拼音 kebab-case） */
  suggestedGameSlug?: string;
  /** 原文标题（H1 或去扩展名的文件名），用来预填工作区名 */
  title?: string;
  problems: string[];
  model?: string;
  /** 模型给的原始答复（排查用） */
  raw?: string;
}

/** 模型输出必须是候选里的一个路径（允许给库名/标题，统一归一） */
export function matchOption(raw: string, options: BaselineOption[]): BaselineOption | undefined {
  const value = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!value) return undefined;
  const lower = value.toLowerCase();
  return options.find((option) => {
    const candidates = [option.path, option.name, option.title, `knowledge/${option.name}`].map((s) => s.toLowerCase());
    return candidates.includes(lower) || candidates.some((s) => s.endsWith(`/${lower}`));
  });
}

/** 调模型推荐基线；候选由代码给定，模型只做选择与理由 */
export async function recommendBaseline(
  kbRoot: string,
  input: { fileName: string; modelKey?: string; client?: unknown },
): Promise<BaselineRecommendation> {
  const root = resolve(kbRoot);
  const { options, problems, ready } = baselineOptions(root);
  if (!ready) return { rejected: [], options, problems };

  const doc = readInboxDoc(root, input.fileName);
  const title = (doc.text.match(/^#\s+(.+)$/m)?.[1] ?? doc.name).trim();
  const preview = doc.text.slice(0, MAX_DOC_PREVIEW);

  let client;
  let model = "injected";
  try {
    if (input.client) {
      client = input.client as ReturnType<typeof createChatClient>;
    } else {
      const providers = requireProvidersConfig(root);
      const config = resolveChatModel(input.modelKey, { kbRoot: root, providersFile: providers.file });
      client = createChatClient(config);
      model = config.model;
    }
  } catch (error) {
    if (error instanceof ChatModelUnavailable) {
      return { rejected: [], options, problems: [...problems, `模型不可用：${error.message}`] };
    }
    throw error;
  }

  // 候选清单：库名 + 标题 + 类型 + 声明基线；全文/差异都摆出来，模型负责按规则筛
  const optionLines = options.map((option) =>
    [
      `- 目录：${option.path}/`,
      `  标题：${option.title}`,
      `  类型：${option.full ? "全文基线" : "差异库"}`,
      ...(option.basePath ? [`  声明基线：${option.basePath}/`] : []),
    ].join("\n"),
  );

  const messages: ChatMessage[] = [
    {
      role: "system",
      content: `${systemPrompt(root)}\n\n## 候选知识库（只能从这里选）\n${optionLines.join("\n")}\n\n## 输出\n只输出 JSON：{"baseline":"knowledge/<库名>","short_name":"<该库标题>","workspace_name":"<给这个工作区起的名字：通常是「xxx麻将」（地名或系列名 + 麻将），不要带「差异/需求/文档/玩法/初版」等字样，≤20字>","game_slug":"<玩法目录名：小写英文或拼音，kebab-case，字母开头，≤20字符，如 qujing / huzhou>","why":"依据（说明是否同源、为何不选其它库，≤200字）","rejected":[{"name":"<库名>","why":"≤60字"}]}`,
    },
    {
      role: "user",
      content: `本次上传的差异文档：${doc.name}\n标题：${title}\n\n正文前 ${Math.min(preview.length, MAX_DOC_PREVIEW)} 字：\n${preview}`,
    },
  ];

  const reply = await client.chat({ messages });
  const raw = reply.content ?? "";
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(raw);
  const text = fenced ? fenced[1]! : raw;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return { rejected: [], options, problems: [...problems, "模型没有返回 JSON"], model, raw };
  }
  let parsed: { baseline?: unknown; why?: unknown; rejected?: unknown; workspace_name?: unknown; game_slug?: unknown };
  try {
    parsed = JSON.parse(text.slice(start, end + 1)) as typeof parsed;
  } catch {
    return { rejected: [], options, problems: [...problems, "模型返回的 JSON 解析失败"], model, raw };
  }

  const matched = matchOption(String(parsed.baseline ?? ""), options);
  const suggestedName = sanitizeWorkspaceName(parsed.workspace_name);
  const suggestedGameSlug = sanitizeGameSlug(parsed.game_slug);
  const why = typeof parsed.why === "string" ? parsed.why.trim() : "";
  const rejected = Array.isArray(parsed.rejected)
    ? parsed.rejected
        .map((item) => {
          const record = item as { name?: unknown; why?: unknown };
          return { name: String(record.name ?? "").trim(), why: String(record.why ?? "").trim() };
        })
        .filter((item) => item.name && item.why)
    : [];

  if (!matched) {
    return {
      rejected,
      options,
      problems: [...problems, `模型给的基线不在候选里：${String(parsed.baseline ?? "(空)")}`],
      model,
      raw,
    };
  }
  return {
    recommended: matched,
    why,
    rejected,
    options,
    problems,
    title,
    ...(suggestedName ? { suggestedName } : {}),
    ...(suggestedGameSlug ? { suggestedGameSlug } : {}),
    model,
    raw,
  };
}

/** 界面提示用：知识库/技能是否已就绪 */
export function baselineAssetsReady(kbRoot: string): { knowledge: boolean; skill: boolean; rules: boolean } {
  const root = resolve(kbRoot);
  return {
    knowledge: existsSync(join(root, KNOWLEDGE_DIR)),
    skill: existsSync(join(root, BASELINE_SKILL_PATH)),
    rules: existsSync(join(root, DIFF_RULES_PATH)),
  };
}
