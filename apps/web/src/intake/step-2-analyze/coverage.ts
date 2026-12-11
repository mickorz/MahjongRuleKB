// 原文行级覆盖分析（对齐 xc-spec-clarify/tool-web 的 atoms.mjs 口径）
//
// 为什么需要：模型自由改写 statement 时，只有行级覆盖能回答「原文的这句话拆到了没有」。
// 口径与 tool-web 保持一致：
// - 内容行：跳过标题、空行、表格分隔行、归一化后不足 8 字的行、「见 x.y.z」类纯指引
// - 行覆盖：内容行按 3 字滑窗，在全部原子点原句的并集中命中率 ≥ 60% 记为已覆盖
// - 改写嫌疑：原子点原句归一化后不是原文的子串（tool-web 用「逐字命中」口径）
//
// ponytail: 覆盖率不看章节归类（tool-web 同款取舍）；极短原句会同时触及多行，只影响「触及原子点」列
import { normalizeText } from "../shared/normalize.ts";

const isSeparator = (line: string): boolean => {
  const bare = line.replace(/\s/g, "");
  return /^\|?:?-{1,}(:?\|:?-{1,})*:?\|?$/.test(bare) && bare.includes("-");
};

function shingles(text: string): Set<string> {
  const t = normalizeText(text);
  const set = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i += 1) set.add(t.slice(i, i + 3));
  return set;
}

/** 重叠系数：|a∩b| / min(|a|,|b|)，短原句落在长行内、长原句盖住短行都接近 1 */
function overlap(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size === 0) return 1;
  let hit = 0;
  for (const sh of small) if (large.has(sh)) hit += 1;
  return hit / small.size;
}

function hitRatio(target: Set<string>, haystack: Set<string>): number {
  if (target.size === 0) return 1;
  let hit = 0;
  for (const sh of target) if (haystack.has(sh)) hit += 1;
  return hit / target.size;
}

export interface SourceLine {
  /** 1 起的原文行号 */
  n: number;
  text: string;
  /** 完整标题路径（chunk 拼好的） */
  chapter: string;
  set: Set<string>;
}

export interface CoverageAtom {
  id: string;
  /** 原子点原句（逐字引用） */
  quote: string;
  statement: string;
  heading: string;
  baseRefs: string[];
}

export interface CoverageReport {
  lines: Array<{
    n: number;
    chapter: string;
    text: string;
    /** 行在原子点并集中的命中率（0-1） */
    ratio: number;
    covered: boolean;
    /** 触及该行的原子点 ID */
    atoms: string[];
  }>;
  /** 改写嫌疑：原句归一化后不是原文子串 */
  rewriteSuspects: Array<{ id: string; quote: string }>;
  profile: {
    atoms: number;
    /** 原句逐字命中（归一化后是原文子串） */
    verbatim: number;
    /** 内容行总数 / 已覆盖 */
    coveredLines: number;
    totalLines: number;
    /** 未覆盖行样本（最多 20 条，给「漏拆确认」用） */
    uncoveredSample: Array<{ n: number; chapter: string; text: string }>;
  };
}

/** 原文按标题切章节，只保留可核对的内容行 */
export function sourceLines(text: string, headingOfLine: (lineNo: number) => string): SourceLine[] {
  const lines = text.split(/\r?\n/);
  const out: SourceLine[] = [];
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || isSeparator(line)) return;
    // 「见 2.3.2」类纯指引不单独核对（同 tool-web / check-atom-coverage 口径）
    const bare = normalizeText(line).replace(/见\d{1,3}(?:\.\d+)*/g, "");
    if (bare.length < 6) return;
    out.push({ n: index + 1, text: line, chapter: headingOfLine(index + 1) || "全文", set: shingles(bare) });
  });
  return out;
}

/**
 * 行级覆盖分析。
 * @param sourceText 原文全文
 * @param headingOfLine 行号 → 完整标题路径（2.1 切块时已建立行号映射）
 * @param atoms 原子点（statement 应为逐字原句；改写嫌疑按 quote 判）
 */
export function analyzeCoverage(sourceText: string, headingOfLine: (lineNo: number) => string, atoms: CoverageAtom[]): CoverageReport {
  const lines = sourceLines(sourceText, headingOfLine);
  const srcNorm = normalizeText(sourceText);

  const quotes = atoms.map((a) => ({ ...a, set: shingles(a.quote || a.statement), norm: normalizeText(a.quote || a.statement) }));
  const union = new Set<string>();
  for (const q of quotes) for (const sh of q.set) union.add(sh);

  const cover = lines.map((line) => {
    const ratio = hitRatio(line.set, union);
    const atomsHit = quotes
      .filter((q) => q.set.size > 0 && overlap(q.set, line.set) >= 0.6)
      .map((q) => q.id);
    return { n: line.n, chapter: line.chapter, text: line.text, ratio, covered: ratio >= 0.6, atoms: atomsHit };
  });

  const verbatim = quotes.filter((q) => q.norm.length > 0 && srcNorm.includes(q.norm)).length;
  const rewriteSuspects = quotes
    .filter((q) => q.norm.length >= 6 && !srcNorm.includes(q.norm))
    .map((q) => ({ id: q.id, quote: q.quote || q.statement }));

  const coveredLines = cover.filter((c) => c.covered).length;
  return {
    lines: cover,
    rewriteSuspects,
    profile: {
      atoms: atoms.length,
      verbatim,
      coveredLines,
      totalLines: lines.length,
      uncoveredSample: cover
        .filter((c) => !c.covered)
        .slice(0, 20)
        .map((c) => ({ n: c.n, chapter: c.chapter, text: c.text })),
    },
  };
}
