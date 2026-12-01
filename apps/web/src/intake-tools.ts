// FR-3.1 Intake Tools：原始文档阶段的只读工具
//
// 为什么需要独立一套（第 2 轮评审 P1-1）：
// 现有 6 个 Rule Copilot 工具全部读「已结构化的规则集」，`compare_rules` 靠 base_rule_ref 配对。
// 新变体刚上传文档时 specs/variants/<v>/ 还不存在，没有变体快照可用。
// 因此原始文档阶段必须换一套工具：读已登记原文 + 读基座清单 + 记录匹配候选。
//
// 分层：本文件在 apps 层（允许磁盘 I/O），通过 RuntimeOptions.tools 注入，
// 不改 studio-runtime 的静态工具表（避免扩大其 I/O 白名单）。
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { buildSnapshot, type RuleRecord } from "../../../packages/studio-runtime/src/query/rules.ts";
import { invalidParams, type ToolResult } from "../../../packages/studio-runtime/src/query/types.ts";
import type { ToolSpec } from "../../../packages/studio-runtime/src/assistant/tools.ts";
import { z } from "zod";

const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const str = (description: string): Record<string, unknown> => ({ type: "string", description });
const num = (description: string): Record<string, unknown> => ({ type: "number", description });

/** 读取某变体已登记的源文件清单（.rule-studio/changes/active/<CHG>/sources.json 或目录扫描） */
export function listSourceFiles(kbRoot: string, variant: string): Array<{ name: string; path: string; bytes: number }> {
  const dir = join(kbRoot, "rulebook", "sources", variant);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => {
      const full = join(dir, name);
      const text = readFileSync(full, "utf8");
      return { name, path: `rulebook/sources/${variant}/${name}`, bytes: Buffer.byteLength(text, "utf8") };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 把 Markdown 按标题切块并带行号：为提取与证据锚点提供定位 */
export function splitByHeading(
  text: string,
): Array<{ headingPath: string[]; lineRange: [number, number]; content: string }> {
  const lines = text.split(/\r?\n/);
  const out: Array<{ headingPath: string[]; lineRange: [number, number]; content: string }> = [];
  const stack: Array<{ level: number; title: string }> = [];
  // 初始块：文档可能完全没有标题，此时整体作为一块（headingPath 为空）
  let current: { headingPath: string[]; start: number; lines: string[] } | null = { headingPath: [], start: 1, lines: [] };

  const flush = (endLine: number): void => {
    if (!current) return;
    const content = current.lines.join("\n").trim();
    if (content) {
      out.push({ headingPath: current.headingPath, lineRange: [current.start, endLine], content });
    }
    current = null;
  };

  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) {
      flush(index); // 上一块到标题前一行结束
      const level = match[1]!.length;
      while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
      stack.push({ level, title: match[2]!.trim() });
      current = { headingPath: stack.map((s) => s.title), start: index + 1, lines: [] };
      return;
    }
    if (current) current.lines.push(line);
  });
  flush(lines.length);
  return out;
}

const readSourceInput = z
  .object({
    variant: z.string().regex(/^[a-z][a-z0-9-]*$/),
    /** 文件名或完整相对路径；省略时列清单 */
    file: z.string().min(1).max(200).optional(),
    /** 只读某一段（按标题路径过滤，模糊包含） */
    heading: z.string().min(1).max(120).optional(),
    max_chars: z.number().int().min(200).max(20000).default(6000),
  })
  .strict();

const listInventoryInput = z
  .object({
    kind: z.enum(["all", "rule", "config"]).default("all"),
    /** 只看某类型（judgment / formula 等） */
    type: z.string().min(1).max(32).optional(),
  })
  .strict();

const getBaseRuleInput = z.object({ rule_id: z.string().min(1).max(64) }).strict();

const matchInput = z
  .object({
    statement: z.string().min(4).max(500),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();

/** 五个 Intake 工具：全部只读 */
export interface IntakeToolOptions {
  /** 源文件所在根（默认与 kbRoot 相同） */
  sourceRoot?: string;
  /** 基座规则集所在根（默认与 kbRoot 相同）；测试时可与 sourceRoot 分离 */
  repoRoot?: string;
}

export function createIntakeTools(kbRoot: string, variant: string, options: IntakeToolOptions = {}): ToolSpec[] {
  const sourceRoot = options.sourceRoot ?? kbRoot;
  const repoRoot = options.repoRoot ?? kbRoot;
  return [
    {
      name: "read_uploaded_source",
      description:
        "读取已登记的变体原始文档。省略 file 时列出该变体下所有源文件；给 heading 可只读命中的段落。返回内容带行号，便于引用证据。",
      parameters: obj(
        {
          variant: str("变体名，如 tonglu"),
          file: str("文件名或相对路径；省略则列清单"),
          heading: str("按标题路径模糊过滤，如「财神」"),
          max_chars: num("返回内容上限（默认 6000）"),
        },
        ["variant"],
      ),
      maxCallsPerTool: 4,
      run: (input): ToolResult<unknown> => {
        const parsed = readSourceInput.safeParse(input);
        if (!parsed.success) return invalidParams(parsed.error);
        const { file, heading, max_chars } = parsed.data;
        const files = listSourceFiles(sourceRoot, variant);
        if (files.length === 0) {
          return {
            ok: false,
            error: { code: "not_found", message: `变体 ${variant} 下没有已登记的源文件`, hint: "先通过上传接口导入资料" },
          };
        }
        if (!file) {
          return {
            ok: true,
            data: { variant, files },
            context: { variant, kind: "variant", ruleset_id: variant, version: "0.0.0" } as never,
            citations: [],
          };
        }
        const target = files.find((f) => f.name === file || f.path === file);
        if (!target) {
          return {
            ok: false,
            error: {
              code: "not_found",
              message: `找不到源文件：${file}`,
              hint: `可用：${files.map((f) => f.name).join(" / ")}`,
            },
          };
        }
        const text = readFileSync(join(sourceRoot, target.path), "utf8");
        const blocks = splitByHeading(text);
        const picked = heading ? blocks.filter((b) => b.headingPath.join("/").includes(heading)) : blocks;
        let budget = max_chars;
        const parts: string[] = [];
        for (const block of picked) {
          if (budget <= 0) break;
          const header = `\n## ${block.headingPath.join(" > ")} (L${block.lineRange[0]}-${block.lineRange[1]})\n`;
          const body = block.content.slice(0, budget);
          parts.push(header + body);
          budget -= header.length + body.length;
        }
        return {
          ok: true,
          data: {
            variant,
            file: target.path,
            bytes: target.bytes,
            sections_matched: picked.length,
            text: parts.join("\n").slice(0, max_chars),
            truncated: budget <= 0,
          },
          context: { variant, kind: "variant", ruleset_id: variant, version: "0.0.0" } as never,
          citations: [],
        };
      },
    },

    {
      name: "list_base_inventory",
      description:
        "列出杭州基座的全部规则卡与配置项（只读清单，不含变体）。用于逐项确认「本玩法是沿用、修改、还是不适用」。",
      parameters: obj({ kind: str("all / rule / config"), type: str("只看某类型，如 judgment") }, []),
      maxCallsPerTool: 2,
      run: (input): ToolResult<unknown> => {
        const parsed = listInventoryInput.safeParse(input);
        if (!parsed.success) return invalidParams(parsed.error);
        const snap = buildSnapshot("hangzhou", { root: repoRoot });
        if (!snap.ok) return snap;
        const rules = [...snap.data.rules.values()]
          .filter((r) => (parsed.data.type ? r.meta.type === parsed.data.type : true))
          .map((r) => ({
            id: r.meta.id,
            type: r.meta.type,
            name: r.meta.name,
            status: r.meta.status,
            release_blocker: r.meta.release_blocker,
          }))
          .sort((a, b) => a.id.localeCompare(b.id));
        const configs = [...snap.data.configs.values()]
          .map((c) => ({ id: c.id, name: c.name, value: c.value }))
          .sort((a, b) => a.id.localeCompare(b.id));
        return {
          ok: true,
          data: {
            rules: parsed.data.kind === "config" ? [] : rules,
            configs: parsed.data.kind === "rule" ? [] : configs,
            rule_total: rules.length,
            config_total: configs.length,
          },
          context: snap.data.context,
          citations: [],
        };
      },
    },

    {
      name: "get_base_rule",
      description: "按 ID 取一条杭州基座规则卡的完整正文与槽位，用于判断变体是否修改了它。",
      parameters: obj({ rule_id: str("基座卡 ID，如 HJ-R-CAISHEN") }, ["rule_id"]),
      maxCallsPerTool: 4,
      run: (input): ToolResult<unknown> => {
        const parsed = getBaseRuleInput.safeParse(input);
        if (!parsed.success) return invalidParams(parsed.error);
        const snap = buildSnapshot("hangzhou", { root: repoRoot });
        if (!snap.ok) return snap;
        const record = snap.data.rules.get(parsed.data.rule_id.toUpperCase());
        if (!record) {
          return {
            ok: false,
            error: { code: "not_found", message: `基座没有这张卡：${parsed.data.rule_id}`, hint: "用 list_base_inventory 查可用 ID" },
          };
        }
        return {
          ok: true,
          data: {
            id: record.meta.id,
            type: record.meta.type,
            name: record.meta.name,
            status: record.meta.status,
            release_blocker: record.meta.release_blocker,
            depends_on: record.meta.depends_on,
            body: record.body,
          },
          context: snap.data.context,
          citations: [],
        };
      },
    },

    {
      name: "match_requirements",
      description:
        "把一条原子需求匹配到候选基座卡（只给候选与理由，不做判定）。用于建立「这条差异改的是哪张基座卡」的映射。",
      parameters: obj({ statement: str("原子需求陈述"), limit: num("返回候选数，默认 5") }, ["statement"]),
      maxCallsPerTool: 6,
      run: (input): ToolResult<unknown> => {
        const parsed = matchInput.safeParse(input);
        if (!parsed.success) return invalidParams(parsed.error);
        const snap = buildSnapshot("hangzhou", { root: repoRoot });
        if (!snap.ok) return snap;
        const needle = parsed.data.statement;
        const scored = [...snap.data.rules.values()]
          .map((r: RuleRecord) => ({ record: r, score: matchScore(needle, r) }))
          .filter((s) => s.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, parsed.data.limit)
          .map(({ record, score }) => ({
            id: record.meta.id,
            name: record.meta.name,
            type: record.meta.type,
            score: Number(score.toFixed(3)),
            reason: matchReason(needle, record),
          }));
        return {
          ok: true,
          data: { statement: needle, candidates: scored, candidate_total: scored.length },
          context: snap.data.context,
          citations: [],
        };
      },
    },

    {
      name: "check_coverage",
      description:
        "查看当前变体的基座覆盖进度：哪些基座项还没有明确处置。用于决定下一轮该问什么。",
      parameters: obj({}, []),
      maxCallsPerTool: 3,
      run: (): ToolResult<unknown> => {
        const snap = buildSnapshot("hangzhou", { root: repoRoot });
        if (!snap.ok) return snap;
        const specsDir = join(repoRoot, "rulebook", "specs", "variants", variant);
        const haveCards = existsSync(specsDir);
        const coveredRules = new Set<string>();
        if (haveCards) {
          for (const name of readdirSync(specsDir, { withFileTypes: true })) {
            if (!name.isDirectory()) continue;
            for (const file of readdirSync(join(specsDir, name.name))) {
              if (!file.endsWith(".md")) continue;
              const text = readFileSync(join(specsDir, name.name, file), "utf8");
              const match = /base_rule_ref:\s*([A-Z]{2}-[CRFKNMTPVIA]-[A-Z0-9-]+)/.exec(text);
              if (match) coveredRules.add(match[1]!);
            }
          }
        }
        const allRules = [...snap.data.rules.keys()];
        const undecided = allRules.filter((id) => !coveredRules.has(id));
        return {
          ok: true,
          data: {
            variant,
            base_rule_total: allRules.length,
            covered_by_variant: coveredRules.size,
            undecided_count: undecided.length,
            undecided_sample: undecided.slice(0, 20),
            note: haveCards
              ? "已按变体卡正文的 base_rule_ref 统计；完整处置状态需覆盖矩阵（Change 级）"
              : "变体目录尚不存在：所有基座项都未处置",
          },
          context: snap.data.context,
          citations: [],
        };
      },
    },
  ];
}

/** 需求陈述与基座卡的匹配打分：名称命中权重最高，其次是正文关键词 */
export function matchScore(statement: string, record: RuleRecord): number {
  const needle = statement.replace(/\s+/g, "");
  const name = record.meta.name;
  let score = 0;
  if (needle.includes(name)) score += 0.6;
  // 名称的二元组在陈述中出现
  const bigrams = new Set<string>();
  for (let i = 0; i + 2 <= name.length; i++) bigrams.add(name.slice(i, i + 2));
  let hit = 0;
  for (const bg of bigrams) if (needle.includes(bg)) hit += 1;
  if (bigrams.size > 0) score += (hit / bigrams.size) * 0.3;
  // 正文关键词（取长度 >= 2 的中文片段）
  const bodyTokens = new Set(record.body.match(/[\u4e00-\u9fa5]{2,6}/g) ?? []);
  let bodyHit = 0;
  for (const token of bodyTokens) if (needle.includes(token)) bodyHit += 1;
  if (bodyTokens.size > 0) score += Math.min(0.1, (bodyHit / bodyTokens.size) * 0.2);
  return score;
}

/**
 * 配置项与原文的匹配分。配置名通常很短（局数、底分），
 * 因此按「名称逐字命中 + 取值出现」打分，不做二元组：
 * 「配置项包括 8 局」对「局数」= 局(0.35) + 8(0.4) = 0.75。
 */
export function configMatchScore(content: string, name: string, value: unknown): number {
  const needle = content.replace(/\s+/g, "");
  let score = 0;
  for (const ch of new Set(name)) {
    if (needle.includes(ch)) score += 0.35;
  }
  const v = value === undefined || value === null ? "" : String(value);
  if (v) {
    // 数字值要求两侧不是数字：否则「拖底 200」会把「流局留底张数=20」算命中
    // （"200" 里含 "20"），进而把拖底错配成留底张数。
    if (/^[0-9]+$/.test(v)) {
      // 逐个位置检查数字边界，不用正则：模板字符串里的 \d 会被吃成 d
      for (let i = needle.indexOf(v); i >= 0; i = needle.indexOf(v, i + 1)) {
        const before = i === 0 ? "" : needle[i - 1]!;
        const after = needle[i + v.length] ?? "";
        if (!/[0-9]/.test(before) && !/[0-9]/.test(after)) {
          score += 0.4;
          break;
        }
      }
    } else if (needle.includes(v)) {
      score += 0.4;
    }
  }
  return score;
}

function matchReason(statement: string, record: RuleRecord): string {
  if (statement.includes(record.meta.name)) return `需求陈述中直接出现基座卡名「${record.meta.name}」`;
  return `与基座卡「${record.meta.name}」正文有词汇重合`;
}
