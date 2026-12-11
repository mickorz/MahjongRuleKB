// FR-3.2 原子需求提取的确定性骨架
//
// 边界：本文件是纯函数（不读盘、不调模型）：
// - splitSourceIntoChunks：把源文档按标题切块（供逐块提取，避免一次塞满上下文）
// - buildExtractionPrompt：构造提取指令（可测、可评审）
// - assembleBatch：把模型返回的条目合并、去重、校验成 ExtractionBatch
//
// 真实 LLM 调用由调用方注入（extractWith），本仓库不在此处绑定供应商。
import {
  extractionBatchSchema,
  extractedRequirementSchema,
  findSuspectedDuplicates,
  mergeRequirements,
  type ExtractedRequirement,
  type ExtractionBatch,
} from "../../../kb-domain/src/contracts/requirement.ts";
import { requirementCategoryValues, requirementIntentValues } from "../../../kb-domain/src/contracts/requirement-values.ts";

/** 分块上限：单块字符数，超过则按行再切（避免单块过长） */
export const MAX_CHUNK_CHARS = 6000;

export interface SourceChunk {
  headingPath: string[];
  lineRange: [number, number];
  content: string;
}

/**
 * 按标题切块并带行号。
 * 与 apps/web/src/intake/shared/source.ts 的 splitByHeading 同算法，但本文件在 studio-runtime（纯函数层），
 * 单独实现以避免跨层依赖；两者行为由各自测试锁定。
 */
export function splitSourceIntoChunks(text: string, maxChars = MAX_CHUNK_CHARS): SourceChunk[] {
  const lines = text.split(/\r?\n/);
  const raw: SourceChunk[] = [];
  const stack: Array<{ level: number; title: string }> = [];
  let current: { headingPath: string[]; start: number; lines: string[] } | null = { headingPath: [], start: 1, lines: [] };

  const flush = (endLine: number): void => {
    if (!current) return;
    const content = current.lines.join("\n").trim();
    if (content) raw.push({ headingPath: current.headingPath, lineRange: [current.start, endLine], content });
    current = null;
  };

  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) {
      flush(index);
      const level = match[1]!.length;
      while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
      stack.push({ level, title: match[2]!.trim() });
      current = { headingPath: stack.map((s) => s.title), start: index + 1, lines: [] };
      return;
    }
    if (current) current.lines.push(line);
  });
  flush(lines.length);

  // 超长块按行再切，保持 headingPath 不变并顺延行号
  const out: SourceChunk[] = [];
  for (const chunk of raw) {
    if (chunk.content.length <= maxChars) {
      out.push(chunk);
      continue;
    }
    const chunkLines = chunk.content.split("\n");
    let buffer: string[] = [];
    let bufferStart = chunk.lineRange[0];
    let cursor = chunk.lineRange[0];
    const push = (endLine: number): void => {
      if (buffer.length === 0) return;
      out.push({ headingPath: chunk.headingPath, lineRange: [bufferStart, endLine], content: buffer.join("\n").trim() });
      buffer = [];
    };
    for (const line of chunkLines) {
      buffer.push(line);
      if (buffer.join("\n").length >= maxChars) {
        push(cursor);
        bufferStart = cursor + 1;
      }
      cursor += 1;
    }
    push(cursor - 1);
  }
  return out.filter((c) => c.content.length > 0);
}

/** 提取指令：明确要求只输出 JSON、必须带证据锚点、不得编造基座 ID */
export function buildExtractionPrompt(input: {
  variant: string;
  changeId: string;
  sourceRecordId: string;
  chunk: SourceChunk;
  /** 候选基座卡（来自 Intake Tools 的先验匹配，可为空） */
  candidateBaseRules?: Array<{ id: string; name: string }>;
  /** 候选基座配置（config.yaml 里的参数项，与规则卡严格分开） */
  candidateConfigs?: Array<{ id: string; name: string; value?: unknown }>;
}): { system: string; user: string } {
  const { variant, changeId, sourceRecordId, chunk, candidateBaseRules = [], candidateConfigs = [] } = input;
  const system = [
    "你是麻将玩法规则的结构化提取器。",
    "任务：把给定原文段落拆成「原子需求」——一条需求只表达一件事。",
    "硬性要求：",
    "1. 只输出 JSON 数组，不要任何解释文字；每条字段见下。",
    "2. statement 必须逐字引用原文的一句（一行表格 cell 或一句完整的话），不得改写、概括、合并、补充；标点与用词保持原文。",
    "3. quote_line 给出该句在「原文」里出现的行号（原文首行 = 1）。同一句重复出现时取第一次。",
    "4. 每条必须带 excerpt（≤200 字原文片段，含该句所在的表格行或上下文）。",
    "5. base_rule_refs 只能从候选规则卡里选；base_config_refs 只能从候选配置里选。两类不得混用，没有候选就留空数组，禁止编造 ID。",
    "6. 原文没写的不要补；不确定的 change_intent 填 unknown，confidence 如实给低分。",
    "7. category 取值：rule / config / formula / settlement / timing / ui。",
    "7a. category=config 表示这是参数取值（底分、局数、封顶、是否开启某机制等），" +
      "必须填 base_config_refs 而不是 base_rule_refs；判不清是否参数时按 rule 处理。",
    "8. change_intent 取值：inherit / modify / add / not_applicable / unknown。",
    "9. confidence < 0.5 的条目必须把 change_intent 标为 unknown（后续会转成拷问问题）。",
    "10. 禁止以待办句式开头（需纳入 / 需定义 / 需计数 / 需记录 / 应实现 / 待补充）——",
    "   那种句子没有信息量，人也无法据此判断该沿用还是该改。",
    "11. 原文只列出规则名、没给出规则内容时（如目录表、要点清单），",
    "   statement 写成「<规则名>：原文仅列出名称，未给出规则内容」，confidence ≤ 0.3，change_intent 填 unknown。",
    "   不要替原文编造条件或数值。（这是对第 2 条逐字引用的唯一例外）",
    "12. 整段只是名称清单时（如一行列出 5 个规则名），不要逐项拆成多条需求——",
    "   合成一条即可：「<小节名>：原文列出 N 项（A、B、C），未给出具体内容」。",
    "   逐项拆出来的需求既无法判断差异，也会让人反复回答同一件事。",
    "",
    "字段：requirement_id（自定义唯一串）、statement（原文原句）、quote_line（原句行号）、category、change_intent、base_rule_refs、base_config_refs、slots_hint、confidence、evidence。",

  ].join("\n");

  const ruleLines = candidateBaseRules.length > 0
    ? `\n候选规则卡（只能从这里选 base_rule_refs）：\n${candidateBaseRules.map((r) => `- ${r.id} ${r.name}`).join("\n")}\n`
    : "\n没有候选规则卡：base_rule_refs 必须为空数组。\n";

  // 配置必须单独给：只给规则卡时，模型会把「8 局」这种参数硬塞给名字里带「局」的规则卡
  const configLines = candidateConfigs.length > 0
    ? `\n候选配置项（只能从这里选 base_config_refs；「杭州取值」供判断是沿用还是修改）：\n${candidateConfigs
        .map((c) => `- ${c.id} ${c.name} = ${c.value === undefined ? "（未定义）" : JSON.stringify(c.value)}`)
        .join("\n")}\n`
    : "\n没有候选配置项：base_config_refs 必须为空数组。\n";

  const candidates = ruleLines + configLines;

  const user = [
    `变体：${variant}`,
    `Change：${changeId}`,
    `源文件记录：${sourceRecordId}`,
    `标题路径：${chunk.headingPath.join(" > ") || "（无标题）"}`,
    `行号范围：${chunk.lineRange[0]}-${chunk.lineRange[1]}`,
    candidates,
    "原文：",
    "```markdown",
    chunk.content,
    "```",
    "",
    "输出 JSON 数组（不要包在代码块里）：",
    '[{"requirement_id":"R1","statement":"...","category":"rule","change_intent":"modify","base_rule_refs":["HJ-R-XXX"],"slots_hint":["触发"],"confidence":0.9}]',
  ].join("\n");

  return { system, user };
}

/** 模型返回的裸条目（未补 source_record_id / target_variant 等上下文） */
export interface RawExtractedItem {
  requirement_id?: string;
  statement?: string;
  category?: string;
  change_intent?: string;
  base_rule_refs?: string[];
  base_config_refs?: string[];
  slots_hint?: string[];
  confidence?: number;
  /** 原句在原文中的行号（模型给的，服务端会用归一化匹配复核） */
  quote_line?: number;
  evidence?: { heading_path?: string[]; line_range?: [number, number]; excerpt?: string };
}

/** 解析模型输出：容忍代码块包裹、前后废话；解析失败返回错误而不是抛 */
export function parseModelJson(raw: string): { ok: true; items: RawExtractedItem[] } | { ok: false; message: string } {
  const stripped = raw
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
  // 取第一个 [...] 或 {...}
  const start = stripped.search(/[[{]/);
  if (start < 0) return { ok: false, message: "模型输出里找不到 JSON 结构" };
  const open = stripped[start];
  const close = open === "[" ? "]" : "}";
  const end = stripped.lastIndexOf(close);
  if (end <= start) return { ok: false, message: "JSON 结构不完整" };
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1));
    const items = Array.isArray(parsed) ? parsed : [parsed];
    return { ok: true, items: items as RawExtractedItem[] };
  } catch (error) {
    return { ok: false, message: `JSON 解析失败：${(error as Error).message}` };
  }
}

/**
 * 把一批原始条目装配成可校验的 ExtractionBatch：
 * 1. 补齐上下文（source_record_id / target_variant / file_sha256）
 * 2. 逐条 Schema 校验，失败条目记为 rejected 而不是丢掉（可审计）
 * 3. 疑似重复只报出，不自动合并（人工/模型决定）
 */
export function assembleBatch(input: {
  changeId: string;
  variant: string;
  sourceRecordId: string;
  fileSha256: string;
  items: RawExtractedItem[];
  /** requirement_id 前缀��如 TL → TL-F-001） */
  idPrefix: string;
  /** 源文本（原文）。给了就做两件事：quote_line 复核定位真实行号、heading_path 拼成完整路径 */
  sourceText?: string;
  nowIso?: string;
}): {
  batch: ExtractionBatch;
  rejected: Array<{ index: number; statement: string; reason: string }>;
  suspectedDuplicates: Array<{ left: string; right: string; similarity: number }>;
} {
  const { changeId, variant, sourceRecordId, fileSha256, items, idPrefix } = input;
  const rejected: Array<{ index: number; statement: string; reason: string }> = [];
  const accepted: ExtractedRequirement[] = [];

  items.forEach((item, index) => {
    // 模型输出不可信：逐字段容错（非数组包成数组、非字符串转字符串）
    const asArray = <T,>(value: unknown): T[] => {
      if (Array.isArray(value)) return value as T[];
      if (value == null || value === "") return [];
      return [value as T];
    };
    const category = requirementCategoryValues.includes(item.category as never) ? item.category : "rule";
    const intent = requirementIntentValues.includes(item.change_intent as never) ? item.change_intent : "unknown";
    const confidence = typeof item.confidence === "number" ? Math.max(0, Math.min(1, item.confidence)) : 0.5;
    const lineRange = item.evidence?.line_range;
    const headingPath = asArray<unknown>(item.evidence?.heading_path)
      .filter((h): h is string => typeof h === "string" && h.length > 0);
    const candidate = {
      // 用序号生成合法 ID，避免模型自造的 ID 形状不合契约
      requirement_id: `${idPrefix}-F-${String(index + 1).padStart(3, "0")}`,
      statement: String(item.statement ?? "").slice(0, 500),
      category,
      // 置信度不足时强制 unknown，迫使进入拷问
      change_intent: confidence < 0.5 ? "unknown" : intent,
      source_record_id: sourceRecordId,
      evidence_anchor: {
        file_sha256: fileSha256,
        heading_path: headingPath.length > 0 ? headingPath : ["（未标注）"],
        line_range:
          Array.isArray(lineRange) && lineRange.length === 2 && lineRange.every((n) => typeof n === "number")
            ? (lineRange as [number, number])
            : ([1, 1] as [number, number]),
        excerpt: (typeof item.evidence?.excerpt === "string" ? item.evidence.excerpt : "").slice(0, 500) || "（未提供原文片段）",
      },
      base_rule_refs: asArray<unknown>(item.base_rule_refs).filter((id): id is string => typeof id === "string" && /^[A-Z]{2}-[CRTFKNMPVIA]-/.test(id)),
      base_config_refs: asArray<unknown>(item.base_config_refs).filter((id): id is string => typeof id === "string" && /^[A-Z]{2}-C-/.test(id)),
      slots_hint: asArray<unknown>(item.slots_hint).filter((s): s is string => typeof s === "string"),
      confidence,
      extraction_status: "extracted" as const,
      merged_from: [] as string[],
      target_variant: variant,
    };

    // 服务端证据校准：模型给的行号/标题路径不可信（实测 145/917 行号是 [1,1]、路径只有单层）。
    // 用「statement 归一化后在源文本中定位」复核；定位到就用真实值，否则保留模型值。
    if (input.sourceText) calibrateEvidence(candidate, input.sourceText, item.quote_line);

    const parsed = extractedRequirementSchema.safeParse(candidate);
    if (!parsed.success) {
      rejected.push({
        index,
        // 带上原文片段：只给 index 的话界面看不出是哪一条
        statement: (item.statement ?? "").slice(0, 120) || "（模型未给出陈述）",
        reason: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("；"),
      });
      return;
    }
    accepted.push(parsed.data);
  });

  const suspectedDuplicates = findSuspectedDuplicates(accepted);
  const batch = extractionBatchSchema.parse({
    change_id: changeId,
    target_variant: variant,
    source_record_ids: [sourceRecordId],
    requirements: accepted,
    unhandled_sections: [],
    created_at: input.nowIso ?? new Date().toISOString(),
  });
  return { batch, rejected, suspectedDuplicates };
}

/** 按人工/模型裁决把疑似重复合并（纯函数，不改输入） */
export function applyMergeDecisions(
  batch: ExtractionBatch,
  groups: ReadonlyArray<readonly string[]>,
): ExtractionBatch {
  const byId = new Map(batch.requirements.map((r) => [r.requirement_id, r]));
  const mergedIds = new Set<string>();
  const merged: ExtractedRequirement[] = [];

  for (const group of groups) {
    const members = group.map((id) => byId.get(id)).filter((r): r is ExtractedRequirement => !!r);
    if (members.length < 2) continue;
    const result = mergeRequirements(members);
    merged.push(result);
    for (const m of members) mergedIds.add(m.requirement_id);
  }

  const rest = batch.requirements.filter((r) => !mergedIds.has(r.requirement_id));
  return { ...batch, requirements: [...rest, ...merged] };
}

// ── FR-4 串联：从提取结果生成拷问问题清单（纯函数） ──

/** 问题来源：决定用哪套选项，也决定界面标题怎么叫 */
export type InterviewQuestionKind = "clarify" | "unmapped" | "scope";

/** 原文段落分组：同一段原文里的多条需求合成一张卡片，但每条独立决策 */
export interface InterviewQuestionGroup {
  /** heading_path#L起-止 */
  key: string;
  /** 卡片标题，例如「配置差异确认」 */
  title: string;
  heading_path: string[];
  line_range: [number, number];
  /** 本组共几条需求（用于「5 项」的显示） */
  size: number;
}

export interface InterviewQuestionDraft {
  /** 关联的原子需求。一条需求一个问题，所以通常长度为 1 */
  requirement_ids: string[];
  question: string;
  header: string;
  options: Array<{ label: string; description: string }>;
  multiSelect?: boolean;
  /** 问题来源 */
  kind?: InterviewQuestionKind;
  /**
   * AI 建议（只是建议，界面展示，绝不预选答案）。
   * 只有在证据足够时才给；判断不了就不给——瞎猜的建议比不给更糟。
   */
  recommendation?: {
    action: "inherit" | "modify" | "add" | "not_applicable";
    /** 人话理由，必须说明依据（哪个值一致/不同、杭州有没有这项） */
    reason: string;
    /** 0-1，低于 0.5 时界面标「把握不大」 */
    confidence: number;
  };
  /** 原文段落分组；同一 key 的问题在界面上合成一张卡片 */
  group?: InterviewQuestionGroup;
}

/** 四个主选项（文案与动作的对应关系写死在这里，界面只按 label 回显） */
export const INTERVIEW_DECISION_OPTIONS = [
  {
    label: "沿用杭州现有规则",
    action: "inherit" as const,
    description: "这项规则与杭州完全一致，条件、数值和结果都不需要修改。直接继承，不生成新内容。",
  },
  {
    label: "修改杭州现有规则",
    action: "modify" as const,
    description: "杭州已经有这项规则，但本玩法修改了条件、数值、触发时机或结算结果。生成修改草案。",
  },
  {
    label: "新增本玩法规则",
    action: "add" as const,
    description: "杭州基座没有这项规则，这是本玩法独有的机制。新增规则卡。",
  },
  {
    label: "本玩法不采用这项规则",
    action: "not_applicable" as const,
    description: "原文描述有效，但本玩法不启用这项机制。不生成规则卡，记录为不适用。",
  },
];

/** 辅助操作（不占主选项位置） */
export const INTERVIEW_AUX_OPTIONS = [
  { label: "原文有误，需要修正", action: "rewrite" as const, description: "上传资料本身写错了。标记后不生成提案，修正文档再重新提取。" },
  { label: "暂不判断", action: "pending" as const, description: "先保留为未决。不默认继承杭州，也不生成提案，之后可随时改判。" },
];

/** 从陈述里抠出「变体取值」：数字优先，其次常见的开关词 */
function variantValueOf(statement: string): string | number | undefined {
  const num = statement.match(/(-?[0-9]+(?:\.[0-9]+)?)/);
  if (num) return Number(num[1]);
  if (/无封顶|不封顶|没有封顶/.test(statement)) return "none";
  if (/固定开|开启|打开|启用/.test(statement)) return "enabled";
  if (/关闭|不开|禁用/.test(statement)) return "disabled";
  return undefined;
}

/** 值是否等价：数字直接比，字符串统一小写去掉引号 */
function sameValue(a: unknown, b: string | number | undefined): boolean {
  if (b === undefined) return false;
  const norm = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(v);
    return String(v).replace(/^"|"$/g, "").toLowerCase();
  };
  return norm(a) === norm(b);
}

/**
 * 给一条需求推导建议动作。
 *
 * 只在「有明确依据」时给：
 * - 配置类：能比对杭州取值与原文取值 → 一致建议沿用，不同建议修改
 * - 配置类无基座 → 建议新增（杭州确实没有这项）
 * - 规则类：提取阶段已判定 intent（modify/inherit/add）时沿用该判断
 * - intent=unknown 或取值比不出来 → 不给建议
 *
 * 返回 undefined 时界面不显示建议区，用户照常自己判断。
 */
export function recommendAction(input: {
  statement: string;
  category: string;
  changeIntent: string;
  baseRuleRefs: string[];
  baseConfigRefs: string[];
  /** 基座配置的当前取值（id → {name, value}），用于比对 */
  configValues: Map<string, { name: string; value: unknown }>;
}): { action: "inherit" | "modify" | "add" | "not_applicable"; reason: string; confidence: number } | undefined {
  const { statement, category, changeIntent, baseRuleRefs, baseConfigRefs, configValues } = input;

  if (category === "config") {
    const ref = baseConfigRefs[0];
    if (!ref) {
      return {
        action: "add",
        reason: "杭州基座里没有这项配置，属于本玩法新增的参数",
        confidence: 0.8,
      };
    }
    const base = configValues.get(ref);
    if (!base) return undefined;
    const variant = variantValueOf(statement);
    if (variant === undefined) {
      return {
        action: "inherit",
        reason: `原文没写清取值，按沿用杭州处理（杭州 ${base.name} = ${JSON.stringify(base.value)}）`,
        confidence: 0.4,
      };
    }
    if (sameValue(base.value, variant)) {
      return {
        action: "inherit",
        reason: `杭州 ${base.name} = ${JSON.stringify(base.value)}，与原文取值一致`,
        confidence: 0.85,
      };
    }
    return {
      action: "modify",
      reason: `杭州 ${base.name} = ${JSON.stringify(base.value)}，原文为 ${JSON.stringify(variant)}`,
      confidence: 0.75,
    };
  }

  // 规则类：靠提取阶段判定的 intent，不另做猜测
  if (changeIntent === "modify" && baseRuleRefs.length > 0) {
    return { action: "modify", reason: "原文改变了基座已有规则的条件或结果", confidence: 0.6 };
  }
  if (changeIntent === "inherit") {
    return { action: "inherit", reason: "原文与杭州基座保持一致", confidence: 0.6 };
  }
  if (changeIntent === "add") {
    return { action: "add", reason: "杭州没有对应规则，是本玩法独有机制", confidence: 0.65 };
  }
  return undefined;
}

/** 按 category 给分组起个策划看得懂的标题 */
function groupTitleOf(category: string, size: number): string {
  const kindLabel =
    category === "config"
      ? "配置差异"
      : category === "formula"
        ? "算分公式差异"
        : category === "settlement"
          ? "结算差异"
          : category === "timing"
            ? "时序差异"
            : category === "ui"
              ? "界面差异"
              : category === "counter" || category === "record"
                ? "状态记录差异"
                : "规则差异";
  return size > 1 ? `${kindLabel}确认` : kindLabel;
}

/**
 * 从提取批次生成拷问问题清单。
 *
 * 三类来源（对应 v1.2 FR-3.3 的三类问题统计）：
 * 1. 低置信需求（confidence < 0.5 或 change_intent=unknown）→ 让人确认与杭州的关系
 * 2. 未映射需求（有明确 intent 但没匹配到基座卡）→ 让人指定或新增
 * 3. 未处理段落（unhandled_sections）→ 问这段要不要纳入
 *
 * 一条需求一道题，但带上 group 信息：前端把同一段原文的问题聚成一张卡片，
 * 卡片内逐条决策。绝不能把 5 条需求合成一个答案——
 * 「底分沿用、拖底新增」这种混合情况会被强行统一。
 */
export function buildInterviewQuestions(
  batch: ExtractionBatch,
  options: {
    maxQuestions?: number;
    /** 基座配置取值（id → {name, value}），用于生成「建议沿用/修改」的依据 */
    configValues?: Map<string, { name: string; value: unknown }>;
  } = {},
): InterviewQuestionDraft[] {
  const maxQuestions = options.maxQuestions ?? 5000;
  const configValues = options.configValues ?? new Map<string, { name: string; value: unknown }>();
  const out: InterviewQuestionDraft[] = [];

  // 1) 低置信 / 意图不明：一条需求一道题，按原文段落分组
  for (const req of batch.requirements) {
    if (out.length >= maxQuestions) break;
    if (req.confidence >= 0.5 && req.change_intent !== "unknown") continue;
    const anchor = req.evidence_anchor;
    const key = `${anchor.heading_path.join(" > ")}#L${anchor.line_range[0]}-${anchor.line_range[1]}`;
    const size = batch.requirements.filter((r) => {
      if (r.confidence >= 0.5 && r.change_intent !== "unknown") return false;
      const a = r.evidence_anchor;
      return `${a.heading_path.join(" > ")}#L${a.line_range[0]}-${a.line_range[1]}` === key;
    }).length;
    out.push({
      requirement_ids: [req.requirement_id],
      kind: "clarify",
      header: req.category === "config" ? "配置差异确认" : "规则差异确认",
      group: {
        key,
        title: groupTitleOf(req.category, size),
        heading_path: anchor.heading_path,
        line_range: anchor.line_range,
        size,
      },
      // 问题本身就问「这条需求」，不再把整段原文塞进来
      question: req.statement,
      options: INTERVIEW_DECISION_OPTIONS.map((o) => ({ label: o.label, description: o.description })),
      // 建议只作展示，不预选答案
      ...(() => {
        const rec = recommendAction({
          statement: req.statement,
          category: req.category,
          changeIntent: req.change_intent,
          baseRuleRefs: req.base_rule_refs,
          baseConfigRefs: req.base_config_refs ?? [],
          configValues,
        });
        return rec ? { recommendation: rec } : {};
      })(),
    });
  }

  // 2) 未映射：选项不同（不能问「是否沿用杭州」，因为杭州没有对应规则）
  for (const req of batch.requirements) {
    if (out.length >= maxQuestions) break;
    if (req.base_rule_refs.length > 0 || req.change_intent === "add" || req.change_intent === "unknown") continue;
    const anchor = req.evidence_anchor;
    out.push({
      requirement_ids: [req.requirement_id],
      kind: "unmapped",
      header: "找不到杭州对应规则",
      group: {
        key: `${anchor.heading_path.join(" > ")}#L${anchor.line_range[0]}-${anchor.line_range[1]}`,
        title: "找不到杭州对应规则",
        heading_path: anchor.heading_path,
        line_range: anchor.line_range,
        size: 1,
      },
      question: req.statement,
      recommendation: {
        action: "add" as const,
        reason: "杭州基座里没有对应规则，倾向于作为本玩法独有机制新增",
        confidence: 0.6,
      },
      options: [
        { label: "新增本玩法规则", description: "杭州没有这项规则，作为本玩法独有机制新增。" },
        { label: "我来指定杭州对应规则", description: "你知道杭州哪张卡对应，稍后在说明里写出该卡 ID。" },
        { label: "暂不判断", description: "先保留为未决，之后再裁决。" },
      ],
    });
  }

  // 3) 未处理段落
  for (const section of batch.unhandled_sections) {
    if (out.length >= maxQuestions) break;
    // unhandled_sections 只有 heading_path + reason，没有行号
    const lineRange: [number, number] = [0, 0];
    out.push({
      requirement_ids: [],
      kind: "scope",
      header: "是否纳入本次玩法",
      group: {
        key: `${section.heading_path.join(" > ")}#L${lineRange[0]}-${lineRange[1]}`,
        title: "是否纳入本次玩法",
        heading_path: section.heading_path,
        line_range: lineRange,
        size: 1,
      },
      question: `这段原文没有提取出原子需求（${section.reason}）。`,
      options: [
        { label: "本期纳入", description: "需要补充提取，请补充说明这段的内容。" },
        { label: "本期不纳入", description: "属于后续版本范围，暂不处理。" },
      ],
    });
  }

  return out;
}

/** 把问题草稿转成 ask_user_question 的参数形状（供 runtime 直接使用） */
export function toAskUserQuestionArgs(drafts: readonly InterviewQuestionDraft[]): {
  questions: Array<{ question: string; header: string; options: Array<{ label: string; description: string }>; multiSelect?: boolean }>;
} {
  return {
    questions: drafts.slice(0, 4).map((d) => ({
      question: d.question,
      // header 上限 16 字符，超长截断避免整批被 Schema 拒绝
      header: d.header.slice(0, 16),
      options: d.options.slice(0, 4),
      ...(d.multiSelect ? { multiSelect: true } : {}),
    })),
  };
}

/** 归一化：剥掉 markdown 转义与全部非中文/字母数字字符（与 apps/web 的 normalize 同口径） */
function normZh(text: string): string {
  return String(text ?? "")
    .replace(/\\([\\`*_{}[\\]()#+\\-.!|>~])/g, "$1")
    .replace(/[^A-Za-z0-9\u4e00-\u9fff]/g, "")
    .toLowerCase();
}

/**
 * 证据校准（纯函数）：
 * - 行号：statement（原句）在源文本里的首次出现位置；quote_line 给了且对得上就用它，否则用归一化定位
 * - 标题路径：模型只给单层标题时，拼上该行所属的完整标题栈
 */
function calibrateEvidence(
  candidate: { statement: string; evidence_anchor: { heading_path: string[]; line_range: [number, number]; excerpt: string } },
  sourceText: string,
  quoteLine: number | undefined,
): void {
  const lines = sourceText.split(/\r?\n/);
  const needle = normZh(candidate.statement);
  if (needle.length < 6) return; // 「杠成后需要补牌」是 7 字；阈值不能高于最短原子句

  // 1) 行号：优先信 quote_line（归一化后能对上），否则全文归一化定位
  let lineNo = 0;
  if (typeof quoteLine === "number" && quoteLine >= 1 && quoteLine <= lines.length && normZh(lines[quoteLine - 1] ?? "").includes(needle)) {
    lineNo = quoteLine;
  } else {
    for (let i = 0; i < lines.length; i += 1) {
      if (normZh(lines[i] ?? "").includes(needle)) {
        lineNo = i + 1;
        break;
      }
    }
  }

  // 2) 标题栈：模型常只给最内层标题；按定位到的行重建完整路径
  if (lineNo > 0) {
    const stack: string[] = [];
    for (let i = 0; i < lineNo - 1; i += 1) {
      const m = /^(#{1,6})\s+(.+?)\s*$/.exec(lines[i] ?? "");
      if (m) {
        const level = m[1]!.length;
        while (stack.length > 0 && stack.length >= level) stack.pop();
        stack.push(m[2]!);
      }
    }
    const leaf = candidate.evidence_anchor.heading_path.at(-1);
    if (leaf && !stack.includes(leaf)) stack.push(leaf);
    if (stack.length > 0) candidate.evidence_anchor.heading_path = stack;

    // 找到行号且和模型给的不一致 → 用真实行号（单句按单行区间）
    candidate.evidence_anchor.line_range = [lineNo, lineNo];
  }
}
