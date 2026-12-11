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
}): { system: string; user: string } {
  const { variant, changeId, sourceRecordId, chunk, candidateBaseRules = [] } = input;
  const system = [
    "你是麻将玩法规则的结构化提取器。",
    "任务：把给定原文段落拆成「原子需求」——一条需求只表达一件事。",
    "硬性要求：",
    "1. 只输出 JSON 数组，不要任何解释文字；每条字段见下。",
    "2. statement 必须逐字引用原文的一句（一行表格 cell 或一句完整的话），不得改写、概括、合并、补充；标点与用词保持原文。",
    "3. quote_line 给出该句在「原文」里出现的行号（原文首行 = 1）。同一句重复出现时取第一次。",
    "4. 每条必须带 excerpt（≤200 字原文片段，含该句所在的表格行或上下文）。",
    "5. base_rule_refs 只能从候选清单里选；没有候选就留空数组，禁止编造 ID。",
    "6. 原文没写的不要补；不确定的 change_intent 填 unknown，confidence 如实给低分。",
    "7. category 取值：rule / config / formula / settlement / timing / ui。",
    "8. change_intent 取值：inherit / modify / add / not_applicable / unknown。",
    "9. confidence < 0.5 的条目必须把 change_intent 标为 unknown（后续会转成拷问问题）。",
    "",
    "字段：requirement_id（自定义唯一串）、statement（原文原句）、quote_line（原句行号）、category、change_intent、base_rule_refs、slots_hint、confidence、evidence。",
  ].join("\n");

  const candidates = candidateBaseRules.length > 0
    ? `\n候选基座卡（只能从这里选 base_rule_refs）：\n${candidateBaseRules.map((r) => `- ${r.id} ${r.name}`).join("\n")}\n`
    : "\n没有候选基座卡：base_rule_refs 必须为空数组。\n";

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

export interface InterviewQuestionDraft {
  /** 关联的原子需求（问题解决后回填决策用） */
  requirement_ids: string[];
  question: string;
  header: string;
  options: Array<{ label: string; description: string }>;
  multiSelect?: boolean;
}

/**
 * 从提取批次生成拷问问题清单。
 *
 * 三类来源（对应 v1.2 FR-3.3 的三类问题统计）：
 * 1. 低置信需求（confidence < 0.5 或 change_intent=unknown）→ 问「这条原文到底是什么意思」
 * 2. 未映射需求（有明确 intent 但没匹配到基座卡）→ 问「这是沿用/修改/新增哪张基座卡」
 * 3. 未处理段落（unhandled_sections）→ 问「这段要不要纳入本期范围」
 *
 * 只产问题草稿，不做判定；问题最终由人工回答。
 */
export function buildInterviewQuestions(batch: ExtractionBatch, options: { maxQuestions?: number } = {}): InterviewQuestionDraft[] {
  // 不设小上限：每条意图不明的需求都必须被问到，否则第 5 步永远无法
  // 生成提案（intentToAction(unknown) 只能判成「未确认」）。
  // 数量靠下面按原文段落聚类压下来，而不是靠截断。
  const maxQuestions = options.maxQuestions ?? 500;
  const out: InterviewQuestionDraft[] = [];

  // 1) 低置信 / 意图不明 —— 按原文段落聚类成一道题
  //
  // 一张表格常被提取成十几条需求（同一行不同格子），如果逐条出题，
  // 人会看到十几个原文一模一样的提问。同一段落的需求归到一题，
  // requirement_ids 一并带上——答案对整段一起生效，这也符合实情：
  // 一行表格的取值方式本来就一致。
  const pending = new Map<string, typeof batch.requirements>();
  for (const req of batch.requirements) {
    if (req.confidence >= 0.5 && req.change_intent !== "unknown") continue;
    const anchor = req.evidence_anchor;
    const key = `${anchor.heading_path.join(" > ")}#L${anchor.line_range[0]}-${anchor.line_range[1]}`;
    const bucket = pending.get(key);
    if (bucket) bucket.push(req);
    else pending.set(key, [req]);
  }
  for (const [, reqs] of pending) {
    if (out.length >= maxQuestions) break;
    const first = reqs[0]!;
    const excerpt = first.evidence_anchor.excerpt.slice(0, 80);
    const baseRefs = [...new Set(reqs.flatMap((r) => r.base_rule_refs))];
    out.push({
      requirement_ids: reqs.map((r) => r.requirement_id),
      header: "待澄清",
      question: reqs.length > 1
        ? `原文「${excerpt}」这一段提取出 ${reqs.length} 条需求（${reqs.map((r) => r.requirement_id).join("、")}），本玩法应如何处理？`
        : `原文「${excerpt}」这条需求，本玩法应如何处理？`,
      options: [
        // 顺序按「最需要新提案」到「不需要提案」排；第一个是最常见的新增场景
        { label: "新增变体玩法规则", description: "杭州没有这条规则，是本变体独有" },
        { label: "覆盖基座规则", description: "本变体改变了基座已有规则的条件或结果" },
        {
          label: "不要修改规则，沿用基座规则",
          description: `这些条目与基座一致，不改动${baseRefs.length > 0 ? `（${baseRefs[0]}）` : ""}`,
        },
        { label: "玩法规则有误，不纳入当前变体", description: "原文表述有误，或本变体不采用该机制，需说明理由" },
        // 契约上限 4 个选项：更细的说明用输入框的自由输入表达
      ],
    });
  }

  // 2) 未映射
  for (const req of batch.requirements) {
    if (out.length >= maxQuestions) break;
    if (req.base_rule_refs.length > 0 || req.change_intent === "add" || req.change_intent === "unknown") continue;
    out.push({
      requirement_ids: [req.requirement_id],
      header: "基座映射",
      question: `「${req.statement.slice(0, 60)}」对应杭州的哪条规则？`,
      options: [
        { label: "新增规则", description: "杭州没有对应规则，这是本玩法独有" },
        { label: "我指定基座卡", description: "我会给出具体的基座卡 ID" },
        { label: "暂不确定", description: "先记为未决，后续裁决" },
      ],
    });
  }

  // 3) 未处理段落
  for (const section of batch.unhandled_sections) {
    if (out.length >= maxQuestions) break;
    out.push({
      requirement_ids: [],
      header: "范围确认",
      question: `原文「${section.heading_path.join(" > ")}」这段没有提取出原子需求（原因：${section.reason}）。本期是否纳入？`,
      options: [
        { label: "本期不做", description: "属于后续版本范围，暂不处理" },
        { label: "本期要做", description: "需要补充提取，我会再给一次说明" },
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
