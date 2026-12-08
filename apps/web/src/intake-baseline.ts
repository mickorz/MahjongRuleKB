// Intake 前置步骤「判定基线」：上传文档 → 按 1-diff-baseline-skill 让模型推荐一个基线 → 确认后建玩法
//
// 边界：
// - 候选集合与合法性由代码从工作区 knowledge/ 算出，模型只能在候选里选，不能编一个库名；
// - 模型不可用时明确报错，不悄悄退成「随便挑一个」；
// - 确认后才建玩法骨架并把文档从 _inbox 移进 rulebook/sources/<玩法>/。
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createChatClient, resolveChatModel, ChatModelUnavailable } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";
import type { ChatMessage } from "../../../packages/studio-runtime/src/assistant/runtime.ts";
import { requireProvidersConfig } from "./providers-store.ts";
import { baselineCandidates, scanKnowledge, type KnowledgeLibrary } from "./xspec-intake/knowledge.ts";
import { createVariantSkeleton } from "./variant-create.ts";

/** 未归属玩法的上传区：第 1 步只上传，判定基线后才移进变体目录 */
export const INBOX_DIR = "rulebook/sources/_inbox";
/** 技能与知识库在工作区里的位置（import-xspec 拷进来的） */
export const BASELINE_SKILL_PATH = ".opencode/skills/xspec-structure-diff/1-diff-baseline-skill/SKILL.md";
export const DIFF_RULES_PATH = ".opencode/skills/xspec-structure-diff/references/rules.md";
export const KNOWLEDGE_DIR = "knowledge";

const MAX_INBOX_BYTES = 5 * 1024 * 1024;
const MAX_DOC_PREVIEW = 4000;

export interface InboxFile {
  name: string;
  path: string;
  bytes: number;
}

/** 文件名消毒：只留 basename，禁止路径与非法字符 */
export function safeDocName(raw: string): string {
  const base = String(raw ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim();
  if (!cleaned) throw new Error("文件名是空的");
  if (!/\.(md|txt)$/i.test(cleaned)) throw new Error(`只支持 .md / .txt 需求文档，收到：${cleaned}`);
  return cleaned;
}

export function listInbox(kbRoot: string): InboxFile[] {
  const dir = join(resolve(kbRoot), INBOX_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /\.(md|txt)$/i.test(name))
    .map((name) => ({
      name,
      path: `${INBOX_DIR}/${name}`,
      bytes: statSync(join(dir, name)).size,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 第 1 步上传：只落到 _inbox，不绑定玩法 */
export function saveInboxDoc(kbRoot: string, input: { fileName: string; bytes: Buffer }): InboxFile {
  const name = safeDocName(input.fileName);
  if (input.bytes.length === 0) throw new Error("文档是空的");
  if (input.bytes.length > MAX_INBOX_BYTES) throw new Error(`文档超过 ${Math.round(MAX_INBOX_BYTES / 1024 / 1024)}MB，请先拆分`);
  const dir = join(resolve(kbRoot), INBOX_DIR);
  mkdirSync(dir, { recursive: true });
  const text = input.bytes.toString("utf8").replace(/\r\n/g, "\n");
  writeFileSync(join(dir, name), text, "utf8");
  return { name, path: `${INBOX_DIR}/${name}`, bytes: Buffer.byteLength(text, "utf8") };
}

export function readInboxDoc(kbRoot: string, fileName: string): { name: string; text: string } {
  const name = safeDocName(fileName);
  const file = join(resolve(kbRoot), INBOX_DIR, name);
  if (!existsSync(file)) throw new Error(`_inbox 里没有这个文档：${name}`);
  return { name, text: readFileSync(file, "utf8") };
}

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

function readOptional(root: string, logical: string, maxChars: number): string {
  const file = join(root, logical);
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n…（已截断）` : text;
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

/** 技能与口径：读到就用原文，缺了就降级为内置要点（不阻断推荐） */
function readOptionalSafe(root: string, kind: "skill" | "rules"): string {
  const logical = kind === "skill" ? BASELINE_SKILL_PATH : DIFF_RULES_PATH;
  const text = readOptional(root, logical, 6000);
  if (text) return text;
  return kind === "skill"
    ? "只推荐一个基线：能明确继承某份已有差异库时推荐它（并沿 index.md 逐层向上到全文基线）；否则推荐全文基线。不得仅凭玩法名/文件名相同就认为同源。不猜、不写产物。"
    : "只写一小局打牌范围；包厢/框架不写；与基线结果相同的不写。";
}

function systemPrompt(root: string): string {
  return [
    "你在给一份「麻将玩法差异文档」推荐基线知识库。严格按下面的技能规则执行，不要自由发挥。",
    "",
    "## 技能规则（1-diff-baseline-skill 正文）",
    readOptionalSafe(root, "skill"),
    "",
    "## 差异口径（references/rules.md）",
    readOptionalSafe(root, "rules"),
  ]
    .join("\n")
    .trim();
}

/**
 * 工作区名清洗：去掉「需求/初版/文档/开发」这类文档味后缀，限长 20 字。
 * 模型可能给「曲靖飞小鸡麻将好友房玩法开发需求（初版）」这种，直接当名字太长也不像名字。
 */
export function sanitizeWorkspaceName(raw: unknown): string | undefined {
  let name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) return undefined;
  // 去掉括号补充（「（初版）」「(V2)」这类不是名字的一部分）
  name = name.replace(/（[^）]*）/g, "").replace(/\([^)]*\)/g, "").trim();
  // 玩法名基本都长成「xxx麻将」：以「麻将」为界截断，后面的「差异/好友房玩法/规则」一律不要
  const mahjongAt = name.indexOf("麻将");
  if (mahjongAt >= 0) name = name.slice(0, mahjongAt + 2);
  // 没有「麻将」结尾的，再把文档味尾词去掉
  name = name
    .replace(/(开发)?需求文档?|需求|差异|改动|规则说明|规则|玩法说明|玩法|初版|终版|v\d+(\.\d+)*$/gi, "")
    .trim()
    .replace(/[\s\-_/]+$/g, "");
  if (!name) return undefined;
  return Array.from(name).slice(0, 20).join("").trim() || undefined;
}
/**
 * 玩法目录名清洗：玩具目录必须是 [a-z][a-z0-9-]*（服务端 createVariantSkeleton 的硬要求）。
 * 模型可能给「曲靖飞小鸡」这种中文——那就清洗成空，让界面回落到文件名推导或让人手填。
 */
export function sanitizeGameSlug(raw: unknown): string | undefined {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!value || !/^[a-z][a-z0-9-]*$/.test(value)) return undefined;
  return value.slice(0, 20).replace(/-+$/, "") || undefined;
}
/** 模型输出必须是候选里的一个路径（允许给库名/标题，统一归一） */
function matchOption(raw: string, options: BaselineOption[]): BaselineOption | undefined {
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

export interface ConfirmBaselineResult {
  variant: string;
  dir: string;
  baseline: BaselineOption;
  sourcePath: string;
  baseVersion: string;
  created: boolean;
}

/**
 * 确认基线 → 建玩法骨架 → 文档从 _inbox 移进 rulebook/sources/<玩法>/。
 * 玩法骨架当前固定继承杭州基座（Rule Studio 的变体模型只有 hangzhou 一个基座），
 * baseline 记录用于后续口径核对；两者不一致时在返回里带上 baseline，由界面提示。
 */
export function confirmBaseline(
  kbRoot: string,
  input: { fileName: string; game: string; baseline: string; displayName?: string },
): ConfirmBaselineResult {
  const root = resolve(kbRoot);
  const { options } = baselineOptions(root);
  const matched = matchOption(input.baseline, options);
  if (!matched) throw new Error(`基线不在候选里：${input.baseline}`);

  const doc = readInboxDoc(root, input.fileName);
  const created = createVariantSkeleton(root, input.game);
  const targetDir = join(root, "rulebook", "sources", created.variant);
  mkdirSync(targetDir, { recursive: true });
  const target = join(targetDir, doc.name);
  if (existsSync(target)) throw new Error(`目标已存在同名资料：rulebook/sources/${created.variant}/${doc.name}`);
  renameSync(join(root, INBOX_DIR, doc.name), target);

  // 记录本次基线判定，供后续拆解/核对引用（不写正式规则资产）
  const recordDir = join(root, ".rule-studio", "intake");
  mkdirSync(recordDir, { recursive: true });
  writeFileSync(
    join(recordDir, `${created.variant}.baseline.json`),
    `${JSON.stringify(
      {
        variant: created.variant,
        baseline: matched.path,
        baseline_title: matched.title,
        source: `rulebook/sources/${created.variant}/${doc.name}`,
        decided_at: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    variant: created.variant,
    dir: created.dir,
    baseline: matched,
    sourcePath: `rulebook/sources/${created.variant}/${doc.name}`,
    baseVersion: created.base.version,
    created: created.created,
  };
}

/** 清掉 _inbox 里的一篇（界面“重新上传”用） */
export function removeInboxDoc(kbRoot: string, fileName: string): void {
  const name = safeDocName(fileName);
  rmSync(join(resolve(kbRoot), INBOX_DIR, name), { force: true });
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