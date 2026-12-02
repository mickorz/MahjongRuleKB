// 第 2 步：用模型把原文拆成原子点 + 模块稿 + 待确认问题
//
// 设计取舍（重要）：
// - **模型只输出 JSON，Markdown 由我们渲染**。让模型直接写 xspec 的 Markdown 会天天格式漂移
//   （槽名、编号、模块名），而这些格式还要被目标工程的 baseline-candidates.js / check-cards.js 读。
//   我们渲染就能保证输出一定过 parseAtoms/parseModule，模型只需负责「拆句」这件它擅长的事。
// - **模型不给 ID**：编号由服务端按顺序重排（A001…），避免跨分片重复/跳号。
// - **阶段名由代码给定**：把基线链里的阶段清单塞进提示词，模型只能从里面选，不能自造 ST-099。
// - 拆不出来/信息不足的句子归「超出范围」并生成范围确认问题，不静默丢句（xspec 要求）。
// - **口径来自目标工程，不来自本仓库**：技能正文取 `.opencode/skills/2-diff-atom-skill/SKILL.md`，
//   差异口径取 `references/rules.md`，基座已有卡片取 `knowledge/<基线库>` 的卡片标题。
//   找不到目标工程时降级为内置提示词，并在 warnings 里说明，绝不假装「已按技能执行」。
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { createChatClient, resolveChatModel } from "../../../../packages/studio-runtime/src/assistant/llm-client.ts";
import { PROVIDERS_PATH } from "../../../../packages/studio-runtime/src/generate/providers.ts";
import type { ChatClient, ChatMessage } from "../../../../packages/studio-runtime/src/assistant/runtime.ts";
import { providersPath } from "../providers-store.ts";
import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync as exists } from "node:fs";
import { parseAtoms, parseModule, readAtomWorkspace } from "./atoms.ts";
import {
  buildKnowledgeCardsBrief,
  loadClarifySkill,
  prepareClarifyBasis,
  readClarifyRules,
  type ClarifySkill,
} from "./clarify.ts";
import { readBaseline } from "./baseline.ts";
import { resolveBaselineChain, scanKnowledge } from "./knowledge.ts";
import { parseQuestions } from "./questions.ts";
import { resolveInside, XspecPathError, xspecPaths } from "./paths.ts";
import { readSession } from "./session.ts";
import { readSourceText } from "./upload.ts";

/** 单次请求的原文上限（字符）：太大模型会截断或超时 */
const CHUNK_CHARS = 12_000;
/** 单次请求最多希望产出的原子点数，用于提醒 */
const MAX_ATOMS_PER_CHUNK = 200;

export interface RawAtom {
  stage: string;
  sentence: string;
  lowConfidence?: boolean;
}

export interface RawQuestion {
  category: string;
  location: string;
  ask: string;
  options?: string[];
  suggestion?: string;
}

export interface ModelOutput {
  atoms: RawAtom[];
  questions: RawQuestion[];
}

/** 允许的问题类别（与 xspec 5-diff-ask-skill 一致） */
const QUESTION_CATEGORIES = ["逻辑问题", "漏项", "自动推荐", "范围确认", "待澄清"];
/** 带固定选项的类别：必须至少 2 个选项 */
const OPTION_CATEGORIES = new Set(["漏项", "自动推荐", "范围确认", "待澄清"]);
/** 固定选项池（xspec 规定，只能从这里裁） */
const OPTION_POOL = ["沿用基线", "修改基线", "新增规则", "本玩法不适用", "本期不做", "本期要做"];

interface StageInfo {
  code: string;
  name: string;
}

/**
 * 从「已确认基线的链」收集可用阶段（ST-002 + 阶段名）。
 *
 * 不能按目标玩法解析：目标只是 `knowledge/<玩法>/`，在写卡之前它并不存在，
 * 拿它当库名会让链解析直接失败（真实踩过）。阶段清单要来自 baseline.md 指向的基线库及其上级链。
 */
export function collectStages(root: string, baselineLibName: string): StageInfo[] {
  const scan = scanKnowledge(root);
  const chain = resolveBaselineChain(scan, baselineLibName);
  const stages = new Map<string, string>();
  for (const lib of chain.libraries) {
    for (const file of lib.stages) {
      const code = (file.match(/^(ST-\d+)/) ?? [])[1];
      if (!code) continue;
      const path = resolveInside(root, `knowledge/${lib.name}/${file}`);
      const firstLine = existsSync(path) ? (readFileSync(path, "utf8").split(/\r?\n/)[0] ?? "") : "";
      const name = /^#\s+ST-\d+\s+(.+)$/.exec(firstLine)?.[1]?.trim() ?? file.replace(/^ST-\d+-/, "").replace(/\.md$/, "");
      if (!stages.has(code)) stages.set(code, name);
    }
  }
  return [...stages.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code));
}

/** 按二级标题切片，单片不超过 CHUNK_CHARS；超大段落再按行硬切 */
export function chunkSource(text: string, limit = CHUNK_CHARS): string[] {
  const lines = text.split(/\r?\n/);
  const sections: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (/^##\s/.test(line) && current.join("\n").length > 0) {
      sections.push(current.join("\n"));
      current = [];
    }
    current.push(line);
  }
  if (current.length > 0) sections.push(current.join("\n"));

  const chunks: string[] = [];
  let buffer = "";
  for (const section of sections) {
    if (section.length > limit) {
      if (buffer) {
        chunks.push(buffer);
        buffer = "";
      }
      // 超长段按行硬切，保证不丢内容
      let part = "";
      for (const line of section.split(/\r?\n/)) {
        if (part.length + line.length + 1 > limit && part) {
          chunks.push(part);
          part = "";
        }
        part += (part ? "\n" : "") + line;
      }
      if (part) chunks.push(part);
      continue;
    }
    if (buffer.length + section.length + 2 > limit) {
      chunks.push(buffer);
      buffer = "";
    }
    buffer += (buffer ? "\n\n" : "") + section;
  }
  if (buffer) chunks.push(buffer);
  return chunks.filter((c) => c.trim().length > 0);
}

export interface PromptBasis {
  /** 目标工程里对应步骤的技能正文（已截断） */
  skill?: ClarifySkill;
  /** 差异口径 rules.md（已截断） */
  rules?: string;
  /** 基线链已有卡片清单 */
  knowledge?: string;
}

/** 组装系统提示词：口径段在前，内置硬性格式在后（格式要求不能被外部文档改掉） */
export function systemPrompt(stages: readonly StageInfo[], basis: PromptBasis = {}): string {
  const external: string[] = [];
  if (basis.skill) {
    external.push(`## 执行技能（来自目标工程 ${basis.skill.path}）`, basis.skill.body.trim());
  }
  if (basis.rules) {
    external.push("## 差异口径（来自目标工程 references/rules.md）", basis.rules.trim());
  }
  if (basis.knowledge) {
    external.push("## 基线已有卡片（用于判断「和基线相同 / 修改基座 / 新增」）", basis.knowledge.trim());
  }
  if (external.length > 0) {
    external.push(
      "",
      "上面三节来自目标工程，是执行口径；与本提示词后面的 JSON 输出格式冲突时，**输出格式以本提示词为准**。",
    );
  }

  return [
    "你是麻将规则需求的结构化助手。任务：把一段「变体玩法差异文档」拆成原子点，并为每个原子点选一个阶段。",
    ...(external.length > 0 ? ["", ...external] : []),
    "",
    "原子点定义：原文的每一句独立意思一个原子点；不合并两句，不改写句子，不漏句。",
    "原文里与打牌流程无关的内容（包厢、重连、托管、战绩等）也要保留，阶段填「超出范围」。",
    "",
    "可用阶段（只能填这些 code，或「超出范围」）：",
    ...stages.map((s) => `- ${s.code} ${s.name}`),
    "",
    "同时找出必须问人的问题，四类：",
    "- 逻辑问题：原文互相矛盾，或条件/顺序说不通（无固定选项，靠自由回答）",
    "- 漏项：有触发没结果、有配置没取值、有付分没写谁出",
    "- 自动推荐：原文没写但你准备按基线补上的做法",
    "- 待澄清：一句话含义不清，需要用哪种方式落地",
    "",
    "只输出 JSON，不要 Markdown 代码块，不要解释。格式：",
    '{"atoms":[{"stage":"ST-002","sentence":"原句","lowConfidence":false}],',
    ' "questions":[{"category":"漏项","location":"A001 或段落名","ask":"一句能直接回答的问话","options":["沿用基线","修改基线"],"suggestion":"推荐选项及理由","}]}',
    "",
    "要求：atoms 至少 1 条；sentence 必须来自原文（可去掉首尾空白）；没有问题时 questions 给空数组。",
  ].join("\n");
}

/** 从模型回复里抠出 JSON（容忍 ```json 包裹、前后废话） */
export function extractJson(reply: string): unknown {
  const text = reply.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new XspecPathError("model_no_json", "模型没有返回 JSON");
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (e) {
    throw new XspecPathError("model_bad_json", `模型返回的 JSON 解析失败：${(e as Error).message}`);
  }
}

/** 校验并规整模型输出（纯函数，便于单测） */
export function normalizeModelOutput(
  raw: unknown,
  options: { allowedStages: readonly StageInfo[]; sourceText: string },
): { atoms: RawAtom[]; questions: RawQuestion[]; warnings: string[] } {
  const warnings: string[] = [];
  const data = raw as { atoms?: unknown; questions?: unknown };
  if (!Array.isArray(data.atoms)) throw new XspecPathError("model_shape", "模型输出缺少 atoms 数组");

  const stageCodes = new Set(options.allowedStages.map((s) => s.code));
  const flat = options.sourceText.replace(/\s+/g, "");
  const atoms: RawAtom[] = [];

  for (const item of data.atoms) {
    const entry = item as Partial<RawAtom>;
    const sentence = String(entry.sentence ?? "").trim();
    if (!sentence) continue;
    let stage = String(entry.stage ?? "").trim();
    if (!stageCodes.has(stage) && !stage.startsWith("超出范围")) {
      warnings.push(`阶段「${stage}」不在基线阶段清单里，改记「超出范围」：${sentence.slice(0, 20)}…`);
      stage = "超出范围";
    }
    // 原句必须能在原文里找到（去掉空白后包含即可）；找不到仍然保留，但要报告
    if (!flat.includes(sentence.replace(/\s+/g, ""))) {
      warnings.push(`原句未在原文中逐字出现（可能是模型改写了）：${sentence.slice(0, 30)}…`);
    }
    atoms.push({ stage, sentence, ...(entry.lowConfidence ? { lowConfidence: true } : {}) });
  }
  if (atoms.length === 0) throw new XspecPathError("model_empty", "模型没有拆出任何原子点");

  const questions: RawQuestion[] = [];
  if (Array.isArray(data.questions)) {
    for (const item of data.questions) {
      const q = item as Partial<RawQuestion>;
      const ask = String(q.ask ?? "").trim();
      if (!ask) continue;
      let category = String(q.category ?? "").trim();
      if (!QUESTION_CATEGORIES.includes(category)) {
        warnings.push(`问题类别「${category}」不在规定四类里，按「待澄清」处理：${ask.slice(0, 20)}…`);
        category = "待澄清";
      }
      let options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
      if (OPTION_CATEGORIES.has(category)) {
        options = options.filter((o) => OPTION_POOL.includes(o));
        if (options.length < 2) {
          warnings.push(`「${ask.slice(0, 16)}…」选项不足 2 个合法项，已补默认选项`);
          options = category === "范围确认" ? ["本期不做", "本期要做"] : ["沿用基线", "修改基线"];
        }
      } else {
        options = [];
      }
      questions.push({
        category,
        location: String(q.location ?? "全文").trim() || "全文",
        ask,
        ...(options.length > 0 ? { options } : {}),
        ...(q.suggestion ? { suggestion: String(q.suggestion).trim() } : {}),
      });
    }
  }

  return { atoms, questions, warnings };
}

/** 反查原句所在阶段名（用于模块稿标题） */
function stageTitle(stage: string, stages: readonly StageInfo[]): string {
  if (stage.startsWith("超出范围")) return stage;
  const hit = stages.find((s) => s.code === stage);
  return hit ? `${hit.code} ${hit.name}` : stage;
}

/** 渲染 atoms.md / modules/*.md / questions.md */
export function renderAtomFiles(
  atoms: readonly RawAtom[],
  questions: readonly RawQuestion[],
  options: { sourcePath: string; stages: readonly StageInfo[] },
): { atomsMd: string; modules: Array<{ fileName: string; text: string }>; questionsMd?: string; warnings: string[] } {
  const warnings: string[] = [];
  const atomsLines = ["# 原子点", "", `来源：\`${options.sourcePath}\``, `共 ${atoms.length} 条`, ""];
  const byStage = new Map<string, Array<{ id: string; sentence: string }>>();

  atoms.forEach((atom, index) => {
    const id = `A${String(index + 1).padStart(3, "0")}`;
    const title = stageTitle(atom.stage, options.stages);
    atomsLines.push(`- **${id}**｜模块：${title}`);
    atomsLines.push(`  - 原句：${atom.sentence}`);
    const list = byStage.get(title) ?? [];
    list.push({ id, sentence: atom.sentence });
    byStage.set(title, list);
  });
  atomsLines.push("");

  const modules: Array<{ fileName: string; text: string }> = [];
  for (const [title, list] of byStage) {
    // 阶段名 → 文件名：ST-002 开局前准备 → ST-002-开局前准备.md；超出范围 / 包厢 → 超出范围-包厢.md
    // 只替换第一处空白，保证 check-cards.js 的 `^ST-\d+` 判据仍然命中
    const fileName = /^ST-\d+/.test(title) ? `${title.replace(/\s+/, "-")}.md` : `${title.replace(/\s*\/\s*|\s+/g, "-")}.md`;
    const text = [`# ${title}`, "", ...list.map((a) => `- **${a.id}** ${a.sentence}`), ""].join("\n");
    modules.push({ fileName, text });
  }

  let questionsMd: string | undefined;
  if (questions.length > 0) {
    const lines = ["# 待确认问题", ""];
    questions.forEach((q, index) => {
      const id = `Q-${String(index + 1).padStart(2, "0")}`;
      lines.push(`## ${id} ${q.ask.slice(0, 40)}`, "");
      lines.push(`- 类别：${q.category}`);
      lines.push(`- 位置：${q.location}`);
      lines.push(`- 反问：${q.ask}`);
      if (q.options && q.options.length > 0) lines.push(`- 选项：${q.options.join(" / ")}`);
      lines.push(`- 建议：${q.suggestion ?? "无"}`);
      lines.push("- 状态：待确认");
      lines.push("");
    });
    questionsMd = lines.join("\n");
  }

  return { atomsMd: atomsLines.join("\n"), modules, ...(questionsMd ? { questionsMd } : {}), warnings };
}

/* ---------- 对外主流程 ---------- */

/**
 * 找 providers.json（与工作台同一套优先级，绝不静默落进全局兜底模型）。
 *
 * 顺序：
 * 1. <库根>/.rule-studio/providers.json —— 设置页/工作台实际用的位置，必须先认；
 * 2. 用户级 RULE_STUDIO_USER_DATA/providers.json 或 ~/.rule-studio/providers.json；
 * 3. 都没有 → 返回 undefined，由 requireProvidersFile 明确报错。
 *
 * 踩过的坑：只查用户级落点，库里明明配了 bianfeng，解析却跑成了 ~/.pi/agent/models.json 的
 * glm-5.3-flash 并「成功」返回。所以没找到配置时不允许继续往下走。
 */
export function resolveProvidersFile(root: string): { file: string | undefined; warning?: string } {
  const inKb = join(root, PROVIDERS_PATH);
  if (exists(inKb)) return { file: inKb };
  const userLevel = providersPath(root);
  if (exists(userLevel)) return { file: userLevel };
  const legacy = join(homedir(), ".rule-studio", "providers.json");
  if (exists(legacy) && legacy !== userLevel) {
    return {
      file: legacy,
      warning: `没有找到 ${PROVIDERS_PATH}，已沿用 ${legacy}（如需独立配置，在设置页保存一次即可）`,
    };
  }
  return { file: undefined };
}

/** 没有 providers.json 时直接报错并指路设置页（不允许落进全局兜底模型） */
export function requireProvidersFile(root: string): { file: string; warning?: string } {
  const resolved = resolveProvidersFile(root);
  if (!resolved.file) {
    throw new XspecPathError(
      "providers_missing",
      [
        `没有找到模型 provider 配置（已查 ${join(root, PROVIDERS_PATH)}、${providersPath(root)}）。`,
        "请打开工作台「设置 → 服务商与模型」配置可用的 provider 后重试；",
        "未配置时会退到 ~/.pi/agent/models.json 的全局兜底模型（例如 glm-5.3-flash），结果不可信。",
      ].join("\n"),
    );
  }
  return { file: resolved.file, ...(resolved.warning ? { warning: resolved.warning } : {}) };
}
export interface AnalyzeResult {
  atoms: number;
  modules: number;
  questions: number;
  chunks: number;
  model: string;
  modelKey?: string;
  warnings: string[];
  problems: string[];
  /** 本次分析实际使用的口径来源（便于界面与日志核对） */
  basis: {
    /** 工作区根：技能、知识库、xtemp 都在这里 */
    root: string;
    /** 导入时记录的口径来源（只作追溯） */
    sourceRoot?: string;
    importedAt?: string;
    contentHash: string;
    files: number;
    skill: string;
    skillPath?: string;
    rulesChars: number;
    knowledgeCards: number;
  };
}

export interface AnalyzeOptions {
  root: string;
  game: string;
  /** 指定模型；缺省按 providers.json 默认 */
  modelKey?: string;
  /** 覆盖已有产物（默认拒绝，避免手改的 atoms.md 被冲掉） */
  overwrite?: boolean;
  /** 工作区根：技能与知识库、xtemp 都在这里；缺省用 root */
  workspaceRoot?: string;
  /** 测试注入：给了就不去解析 providers.json */
  client?: ChatClient;
}

/**
 * 跑一次 AI 拆解。
 *
 * 顺序：读会话/基线 → 读原文 → 分片 → 逐片调用 → 校验 → 渲染 → 原子写。
 * 任何一步失败都不写文件（避免留下半套产物让后续步骤以为已完成）。
 */
export async function analyzeWithModel(options: AnalyzeOptions): Promise<AnalyzeResult> {
  const { root, game } = options;
  const session = readSession(root, game);
  if (!session) throw new XspecPathError("no_session", "还没有会话：先在第 1 步选原文与目标玩法");
  const baseline = readBaseline(root, game);
  if (baseline?.status !== "confirmed") {
    throw new XspecPathError("baseline_not_confirmed", "基线未确认：xspec 第 1 步的 Gate 未通过，不能开始拆解");
  }

  const diffDir = resolveInside(root, xspecPaths.diffDir(game));
  const atomsPath = resolveInside(root, `${xspecPaths.diffDir(game)}/atoms.md`);
  if (existsSync(atomsPath) && !options.overwrite) {
    throw new XspecPathError("atoms_exists", "已有 atoms.md：重新生成会覆盖（含人工修改），需显式确认");
  }

  const sourceText = readSourceText(root, session.source_path);
  // baseline.md 里的推荐目录形如 knowledge/杭州麻将/ → 取库名
  const baselineLibName = (baseline.recommendedPath ?? "").replace(/^knowledge\//, "").replace(/\/+$/, "");
  if (!baselineLibName) throw new XspecPathError("baseline_bad", "baseline.md 缺少可用的推荐目录");
  const stages = collectStages(root, baselineLibName);
  if (stages.length === 0) {
    throw new XspecPathError("no_stages", `基线库「${baselineLibName}」的链里没有 ST-xx 阶段文件，无法确定阶段清单`);
  }

  // 口径来源：每次分析都把 xc-spec-clarify 的技能 / rules.md / 知识库快照到工作区，
  // 之后只读快照（源工程只读、不写）；任何一项取不到都降级为内置提示词并写 warning。
  const clarify = prepareClarifyBasis({ kbRoot: options.workspaceRoot ?? root });
  const loadedSkill = loadClarifySkill(clarify.root, "atoms");
  const rules = readClarifyRules(clarify.root);
  const knowledge = buildKnowledgeCardsBrief(clarify.root, baselineLibName);

  // 先确认有 provider 配置：没有就直接报错，不跑在全局兜底模型上
  const providersFile = requireProvidersFile(root);
  const resolved = options.client
    ? undefined
    : resolveChatModel(options.modelKey, { kbRoot: root, providersFile: providersFile.file });
  const client = options.client ?? createChatClient(resolved!);
  const modelName = resolved?.model ?? "injected";

  const prompt = systemPrompt(stages, {
    ...(loadedSkill.skill ? { skill: loadedSkill.skill } : {}),
    ...(rules.text ? { rules: rules.text } : {}),
    ...(knowledge.text ? { knowledge: knowledge.text } : {}),
  });

  const chunks = chunkSource(sourceText);
  const rawAtoms: RawAtom[] = [];
  const rawQuestions: RawQuestion[] = [];
  const warnings: string[] = [...loadedSkill.warnings, ...rules.warnings, ...knowledge.warnings];

  for (const [index, chunk] of chunks.entries()) {
    const messages: ChatMessage[] = [
      { role: "system", content: prompt },
      {
        role: "user",
        content: [
          `以下是原文第 ${index + 1}/${chunks.length} 段（来源 ${session.source_path}）。请按系统提示输出 JSON。`,
          "",
          chunk,
        ].join("\n"),
      },
    ];
    const reply = await client.chat({ messages });
    const parsed = normalizeModelOutput(extractJson(reply.content ?? ""), { allowedStages: stages, sourceText: chunk });
    rawAtoms.push(...parsed.atoms);
    rawQuestions.push(...parsed.questions);
    warnings.push(...parsed.warnings);
    if (parsed.atoms.length > MAX_ATOMS_PER_CHUNK) {
      warnings.push(`第 ${index + 1} 段拆出 ${parsed.atoms.length} 条原子点（超过 ${MAX_ATOMS_PER_CHUNK}），建议分段后重跑`);
    }
  }

  if (resolved?.warning) warnings.push(resolved.warning);
  if (providersFile.warning) warnings.push(providersFile.warning);

  const rendered = renderAtomFiles(rawAtoms, rawQuestions, { sourcePath: session.source_path, stages });
  warnings.push(...rendered.warnings);

  // 写盘：先全部写 tmp，再统一 rename（和 P3 的提交同一策略）
  mkdirSync(`${diffDir}/modules`, { recursive: true });
  const writes: Array<{ tmp: string; target: string; text: string }> = [];
  const push = (target: string, text: string): void => {
    const tmp = `${target}.tmp`;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(tmp, text, "utf8");
    writes.push({ tmp, target, text });
  };
  push(atomsPath, rendered.atomsMd);
  const modulesDir = resolveInside(root, `${xspecPaths.diffDir(game)}/modules`);
  // 清掉上一轮多出来的模块稿：旧阶段文件留着会让第 3 步按过期内容生成卡片
  const keep = new Set(rendered.modules.map((m) => m.fileName));
  if (existsSync(modulesDir)) {
    for (const name of readdirSync(modulesDir)) {
      if (name.endsWith(".md") && !keep.has(name)) rmSync(`${modulesDir}/${name}`, { force: true });
    }
  }
  for (const mod of rendered.modules) push(`${modulesDir}/${mod.fileName}`, mod.text);
  if (rendered.questionsMd) {
    push(resolveInside(root, `${xspecPaths.diffDir(game)}/questions.md`), rendered.questionsMd);
  }
  for (const { tmp, target } of writes) renameSync(tmp, target);

  // 写后立刻用同一套解析器验证：格式必须能来回读通
  const parsedAtoms = parseAtoms(readFileSync(atomsPath, "utf8"));
  const problems: string[] = [];
  if (parsedAtoms.atoms.length !== rawAtoms.length) {
    problems.push(`atoms.md 解析出 ${parsedAtoms.atoms.length} 条，与生成 ${rawAtoms.length} 条不一致`);
  }
  for (const mod of rendered.modules) {
    const parsed = parseModule(readFileSync(`${modulesDir}/${mod.fileName}`, "utf8"), mod.fileName);
    if (parsed.atoms.length === 0) problems.push(`${mod.fileName} 没有解析到原子点`);
  }
  if (rendered.questionsMd) {
    const q = parseQuestions(rendered.questionsMd);
    if (q.questions.length !== rawQuestions.length) {
      problems.push(`questions.md 解析出 ${q.questions.length} 条，与生成 ${rawQuestions.length} 条不一致`);
    }
  }
  problems.push(...readAtomWorkspace(root, game).problems.filter((p) => !problems.includes(p)));

  return {
    atoms: rawAtoms.length,
    modules: rendered.modules.length,
    questions: rawQuestions.length,
    chunks: chunks.length,
    model: modelName,
    ...(resolved?.modelKey ? { modelKey: resolved.modelKey } : {}),
    warnings,
    problems,
    basis: {
      root: clarify.root,
      ...(clarify.sourceRoot ? { sourceRoot: clarify.sourceRoot } : {}),
      ...(clarify.importedAt ? { importedAt: clarify.importedAt } : {}),
      contentHash: clarify.contentHash,
      files: clarify.files,
      skill: loadedSkill.skill?.name ?? "(内置提示词)",
      ...(loadedSkill.skill ? { skillPath: loadedSkill.skill.path } : {}),
      rulesChars: rules.text?.length ?? 0,
      knowledgeCards: knowledge.text ? knowledge.text.split("\n").filter((line) => line.startsWith("- ")).length : 0,
    },
  };
}
