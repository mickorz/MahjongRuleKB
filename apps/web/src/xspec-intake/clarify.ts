// xc-spec-clarify 的 knowledge 与 .opencode/skills 接入（intake AI 分析用）
//
// 为什么不复用 packages/skill-runtime 的解析器：opencode 的技能名允许以数字开头
// （`1-diff-baseline-skill`），skill-runtime 的名字校验是给「产品内置 Skill」用的更严口径，
// 这里需要宽容读取外部工程既有文件，不能因为名字风格不同就拒收。
//
// 边界：
// - 技能与知识库**住在工作区里**（新建工作区时由 `apps/cli/src/xspec-assets.ts` 从口径源复制一次），
//   分析时直接读工作区，不再每次从外部工程复制；
// - 内容哈希只用于「这次用的是哪一版口径」的可观测性，不做缓存/快照轮换；
// - 技能正文与知识卡片摘要都有长度上限，超限截断并记录；
// - 找不到技能/知识库时给出明确错误或降级说明，不伪造「已按技能执行」。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { hashXspecAssets, missingXspecAssets } from "../../../../packages/xspec-assets/src/index.ts";
import { resolveBaselineChain, scanKnowledge } from "./knowledge.ts";
import { resolveInside, XspecPathError } from "./paths.ts";

/** 目标工程默认位置（可用 XSPEC_PROJECT_ROOT / RULE_STUDIO_CLARIFY_ROOT 覆盖） */
export const DEFAULT_CLARIFY_ROOT = "E:\\WorkProjects\\xc-spec-clarify";

export const CLARIFY_SKILLS_DIR = ".opencode/skills";
/** 工作区里的口径来源记录（导入时写入，只作追溯，不参与读取） */
export const CLARIFY_CONFIG_PATH = ".rule-studio/xspec-source.json";
/** 知识库目录（相对工作区根） */
export const CLARIFY_KNOWLEDGE_DIR = "knowledge";
const SKILL_FILE = "SKILL.md";
const MAX_SKILL_CHARS = 8_000;
const MAX_RULES_CHARS = 6_000;
const MAX_CARDS_PER_STAGE = 40;
const MAX_KNOWLEDGE_CHARS = 6_000;

export interface ClarifySkill {
  name: string;
  description: string;
  /** 相对工程根的路径，便于在界面/日志里指明依据 */
  path: string;
  body: string;
  /** 原始字段缺失或超长截断时的说明 */
  warnings: string[];
}

export interface ClarifyRootResult {
  root: string;
  via: "explicit" | "env" | "default";
}

function looksLikeClarifyRoot(dir: string): boolean {
  return (
    existsSync(join(dir, CLARIFY_SKILLS_DIR, "xspec-structure-diff", SKILL_FILE)) &&
    existsSync(join(dir, "knowledge"))
  );
}

/** 定位 xc-spec-clarify 工程根：显式 > 环境变量 > 默认路径 */
export function resolveClarifyRoot(explicit?: string): ClarifyRootResult {
  const candidates: Array<{ value?: string; via: ClarifyRootResult["via"] }> = [
    { value: explicit?.trim(), via: "explicit" },
    { value: process.env.XSPEC_PROJECT_ROOT?.trim(), via: "env" },
    { value: process.env.RULE_STUDIO_CLARIFY_ROOT?.trim(), via: "env" },
    { value: DEFAULT_CLARIFY_ROOT, via: "default" },
  ];
  for (const item of candidates) {
    if (!item.value) continue;
    const dir = resolve(item.value);
    if (looksLikeClarifyRoot(dir)) return { root: dir, via: item.via };
    if (item.via !== "default") {
      throw new XspecPathError(
        "clarify_root_invalid",
        `${item.via === "explicit" ? "指定" : "环境变量给出"}的 xc-spec-clarify 根不可用（需要 ${CLARIFY_SKILLS_DIR}/xspec-structure-diff/${SKILL_FILE} 与 knowledge/）：${dir}`,
      );
    }
  }
  throw new XspecPathError(
    "clarify_root_not_found",
    `找不到 xc-spec-clarify 工程（默认 ${DEFAULT_CLARIFY_ROOT}）。用 XSPEC_PROJECT_ROOT 指定其根目录。`,
  );
}

/** 宽容解析 SKILL.md 的 front matter：只取 name / description，其余原样忽略 */
export function parseSkillDoc(text: string): { name?: string; description?: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) return { body: text.trim() };
  const meta: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    meta[kv[1]!] = kv[2]!.trim().replace(/^["']|["']$/g, "");
  }
  return {
    ...(meta.name ? { name: meta.name } : {}),
    ...(meta.description ? { description: meta.description } : {}),
    body: (match[2] ?? "").trim(),
  };
}

function pushSkill(root: string, logicalDir: string, out: ClarifySkill[], warnings: string[]): void {
  const file = join(root, logicalDir, SKILL_FILE);
  if (!existsSync(file)) return;
  const raw = readFileSync(file, "utf8");
  const parsed = parseSkillDoc(raw);
  const name = parsed.name ?? logicalDir.split("/").pop()!;
  const skillWarnings: string[] = [];
  if (raw.length > MAX_SKILL_CHARS) skillWarnings.push(`技能正文超过 ${MAX_SKILL_CHARS} 字，已截断：${name}`);
  out.push({
    name,
    description: parsed.description ?? "",
    path: `${logicalDir}/${SKILL_FILE}`,
    // 正文去掉 front matter：模型不需要再看一遍 name/description
    body: (raw.length > MAX_SKILL_CHARS ? raw.slice(0, MAX_SKILL_CHARS) : parsed.body).replace(/\r\n/g, "\n"),
    warnings: skillWarnings,
  });
  warnings.push(...skillWarnings);
}

/** 列出目标工程里的技能：顶层 + 一层子技能（差异流程的 1~5 步都在子目录里） */
export function listClarifySkills(root: string, limit = 40): ClarifySkill[] {
  const skillsDir = resolveInside(root, CLARIFY_SKILLS_DIR);
  if (!existsSync(skillsDir)) {
    throw new XspecPathError("clarify_skills_missing", `目标工程没有 ${CLARIFY_SKILLS_DIR}/：${root}`);
  }
  const warnings: string[] = [];
  const out: ClarifySkill[] = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const logical = `${CLARIFY_SKILLS_DIR}/${entry.name}`;
    pushSkill(root, logical, out, warnings);
    const subDir = join(skillsDir, entry.name);
    for (const sub of readdirSync(subDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!sub.isDirectory()) continue;
      pushSkill(root, `${logical}/${sub.name}`, out, warnings);
    }
    if (out.length >= limit) break;
  }
  if (out.length === 0) throw new XspecPathError("clarify_skills_empty", `目标工程里没有可用的 SKILL.md：${skillsDir}`);
  return out.slice(0, limit);
}

export function findClarifySkill(root: string, name: string): ClarifySkill | undefined {
  return listClarifySkills(root).find((skill) => skill.name === name);
}

/** intake 步骤 → 目标工程里的技能名（对齐 xspec-structure-diff 的子技能分工） */
export const CLARIFY_STEP_SKILLS = {
  baseline: "1-diff-baseline-skill",
  atoms: "2-diff-atom-skill",
  cards: "3-diff-card-skill",
  check: "4-diff-check-skill",
  ask: "5-diff-ask-skill",
} as const;

export type ClarifyStep = keyof typeof CLARIFY_STEP_SKILLS;

/** 差异规则口径文件（Skill 自己也会读它，这里提前塞进提示词避免模型凭记忆跑偏） */
export const CLARIFY_RULES_PATH = `${CLARIFY_SKILLS_DIR}/xspec-structure-diff/references/rules.md`;

/** 读技能正文；缺少时返回 undefined 并给出说明（调用方决定是否降级） */
export function loadClarifySkill(
  root: string,
  step: ClarifyStep,
): { skill: ClarifySkill; warnings: string[] } | { skill?: undefined; warnings: string[] } {
  const wanted = CLARIFY_STEP_SKILLS[step];
  try {
    const skill = findClarifySkill(root, wanted);
    if (!skill) return { warnings: [`目标工程里没有技能「${wanted}」，按内置提示词执行`] };
    return { skill, warnings: [] };
  } catch (error) {
    return { warnings: [`读取目标工程技能失败（${(error as Error).message}），按内置提示词执行`] };
  }
}

/** 差异口径（rules.md）摘要 */
export function readClarifyRules(root: string): { text?: string; warnings: string[] } {
  const file = resolveInside(root, CLARIFY_RULES_PATH);
  if (!existsSync(file) || !statSync(file).isFile()) {
    return { warnings: [`目标工程缺少 ${CLARIFY_RULES_PATH}，差异口径按内置提示词执行`] };
  }
  const raw = readFileSync(file, "utf8");
  const warnings: string[] = [];
  if (raw.length > MAX_RULES_CHARS) warnings.push(`rules.md 超过 ${MAX_RULES_CHARS} 字，已截断`);
  return { text: raw.slice(0, MAX_RULES_CHARS), warnings };
}

/** 基线知识库里的卡片清单（ID + 名称），让模型知道「基座已经有什么」 */
export function buildKnowledgeCardsBrief(
  root: string,
  baselineLibName: string,
  options: { maxChars?: number } = {},
): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const maxChars = options.maxChars ?? MAX_KNOWLEDGE_CHARS;
  const chain = resolveBaselineChain(scanKnowledge(root), baselineLibName);
  warnings.push(...chain.problems);
  const lines: string[] = [];
  for (const lib of chain.libraries) {
    const cards: string[] = [];
    for (const file of lib.stages) {
      const path = resolveInside(root, `knowledge/${lib.name}/${file}`);
      if (!existsSync(path)) continue;
      const body = readFileSync(path, "utf8");
      for (const match of body.matchAll(/^####\s+([A-Z]{1,2}-[A-Za-z0-9_-]+)\s+(.+)$/gm)) {
        cards.push(`${match[1]} ${match[2].trim()}`);
        if (cards.length >= MAX_CARDS_PER_STAGE) break;
      }
      if (cards.length >= MAX_CARDS_PER_STAGE) break;
    }
    if (cards.length === 0) continue;
    lines.push(`${lib.name}（${lib.full ? "全文库" : "差异库"}）：`, ...cards.map((card) => `- ${card}`));
  }
  if (lines.length === 0) {
    warnings.push(`基线链里没有解析到卡片（${baselineLibName}），模型只能依据原文判断差异`);
    return { text: "", warnings };
  }
  let text = lines.join("\n");
  if (text.length > maxChars) {
    text = `${text.slice(0, maxChars)}\n…（基线卡片过多，已截断）`;
    warnings.push(`基线卡片清单超过 ${maxChars} 字，已截断`);
  }
  return { text, warnings };
}

/* ---------------- 工作区内的口径资产（技能 + 知识库） ---------------- */

export interface ClarifyConfig {
  /** 导入时的口径来源工程（只作追溯） */
  source_root?: string;
  imported_at?: string;
}

/** 读工作区的口径来源记录；读坏当作没配 */
export function readClarifyConfig(kbRoot: string): ClarifyConfig {
  const file = join(resolve(kbRoot), CLARIFY_CONFIG_PATH);
  if (!existsSync(file)) return {};
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    return {
      ...(typeof value.source_root === "string" ? { source_root: value.source_root } : {}),
      ...(typeof value.imported_at === "string" ? { imported_at: value.imported_at } : {}),
    };
  } catch {
    return {};
  }
}

/** 工作区里是否具备 intake 分析所需的口径（缺什么要能说清楚） */
export function missingClarifyAssets(root: string): string[] {
  return missingXspecAssets(root);
}

export interface ClarifyBasis {
  /** 工作区根：技能、知识库、xtemp 都在它下面 */
  root: string;
  /** 口径内容哈希（技能 + rules.md + 知识库 Markdown） */
  contentHash: string;
  files: number;
  /** 导入时记录的口径来源（只作追溯） */
  sourceRoot?: string;
  importedAt?: string;
}


/**
 * 准备本次分析要读的口径：直接用工作区里的技能与知识库（新建工作区时已导入）。
 * 缺资产时抛出明确错误并指路导入命令，不让分析跑在没有口径的提示词上。
 */
export function prepareClarifyBasis(input: { kbRoot: string }): ClarifyBasis {
  const root = resolve(input.kbRoot);
  const missing = missingXspecAssets(root);
  if (missing.length > 0) {
    throw new XspecPathError(
      "clarify_assets_missing",
      `工作区缺少 intake 口径资产：${missing.join("、")}。用 node apps/cli/src/import-xspec.ts --to <工作区> --from <xc-spec-clarify 根> 导入。`,
    );
  }
  const config = readClarifyConfig(root);
  const { contentHash, files } = hashXspecAssets(root);
  return {
    root,
    contentHash,
    files: files.length,
    ...(config.source_root ? { sourceRoot: config.source_root } : {}),
    ...(config.imported_at ? { importedAt: config.imported_at } : {}),
  };
}
