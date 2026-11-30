// 内容分组投影：Document 片段 → 展示分组。纯函数，不碰 DOM / fs / process。
//
// 分组规则（按连续区间切分，不做全局归并——全局归并会重排片段顺序）：
//   1. 相邻片段 rule_refs[0] 相同 → 同一张规则卡；换规则就换卡，同规则再次出现则再开一张
//   2. 连续纯配置片段 → 一个配置面板
//   3. 无任何引用 → solo（走旧 .seg 渲染）
//
// 不变量：groups.flatMap(g => g.slots).map(s => s.segment_id) 与输入顺序完全一致。
import type { BlockInput, BlockView, GroupView, SegmentOut, SlotView } from "./types.ts";

const ruleRefs = (s: SegmentOut): string[] => s.references?.rule_refs ?? [];
const configRefs = (s: SegmentOut): string[] => s.references?.config_refs ?? [];
const isConfigSeg = (s: SegmentOut): boolean => configRefs(s).length > 0 && ruleRefs(s).length === 0;

/** 片段文本里第一个冒号位置（中英文都认）；没有返回 -1 */
const firstColon = (text: string): number => {
  const m = /[：:]/.exec(text);
  return m ? m.index : -1;
};

/**
 * 规则槽位解析：只按「已知规则名」匹配前缀，因此规则名里带「·」也不会误切。
 * 解析失败时 slot/prefix 为 null，text 保持 raw——绝不丢内容。
 */
function parseRuleSlot(seg: SegmentOut): SlotView {
  const raw = seg.text;
  const base: SlotView = { ...seg, slot: null, prefix: null, text: raw, raw };
  const ruleId = ruleRefs(seg)[0];
  const name = seg.refs_display?.rules?.find((r) => r.id === ruleId)?.name ?? ruleId;
  if (!name) return base;
  const head = `${name}·`;
  if (!raw.startsWith(head)) return base;
  const rest = raw.slice(head.length);
  const idx = firstColon(rest);
  if (idx < 1) return base;
  return {
    ...seg,
    slot: rest.slice(0, idx).trim(),
    // 前缀精确切出，不重新拼接：保留原冒号类型与空格
    prefix: raw.slice(0, head.length + idx + 1),
    text: rest.slice(idx + 1),
    raw,
  };
}

/** 配置项解析：前缀 = 「配置名 + 分隔符」，编辑时只改值 */
function parseConfigSlot(seg: SegmentOut): SlotView {
  const raw = seg.text;
  const idx = firstColon(raw);
  if (idx < 1) return { ...seg, slot: null, prefix: null, text: raw, raw };
  return {
    ...seg,
    slot: null,
    prefix: raw.slice(0, idx + 1),
    text: raw.slice(idx + 1),
    raw,
  };
}

const soloSlot = (seg: SegmentOut): SlotView => ({ ...seg, slot: null, prefix: null, text: seg.text, raw: seg.text });

const ruleNameOf = (seg: SegmentOut): string => {
  const ruleId = ruleRefs(seg)[0];
  return seg.refs_display?.rules?.find((r) => r.id === ruleId)?.name ?? ruleId;
};

/** 单块投影：按连续区间切分 */
function projectBlock(block: BlockInput): BlockView {
  const segments = block.segments;
  const groups: GroupView[] = [];
  let i = 0;
  let cfgSeq = 0;

  while (i < segments.length) {
    const head = segments[i];

    // 规则卡：连续同 rule_refs[0]
    if (ruleRefs(head).length > 0) {
      const key = ruleRefs(head)[0];
      const run: SegmentOut[] = [head];
      let j = i + 1;
      while (j < segments.length && ruleRefs(segments[j]).length > 0 && ruleRefs(segments[j])[0] === key) {
        run.push(segments[j]);
        j += 1;
      }
      groups.push({
        kind: "rule",
        key: `${key}#${head.segment_id}`,
        title: ruleNameOf(head),
        slots: run.map(parseRuleSlot),
      });
      i = j;
      continue;
    }

    // 配置面板：连续纯配置
    if (isConfigSeg(head)) {
      const run: SegmentOut[] = [head];
      let j = i + 1;
      while (j < segments.length && isConfigSeg(segments[j])) {
        run.push(segments[j]);
        j += 1;
      }
      cfgSeq += 1;
      groups.push({
        kind: "configPanel",
        key: `${block.block_id}#cfg${cfgSeq}`,
        title: `${block.title}配置`,
        slots: run.map(parseConfigSlot),
      });
      i = j;
      continue;
    }

    // 孤立片段：保持旧渲染
    groups.push({ kind: "solo", key: head.segment_id, title: "", slots: [soloSlot(head)] });
    i += 1;
  }

  return {
    block_id: block.block_id,
    section_id: block.section_id,
    title: block.title,
    type: block.type ?? "paragraph",
    segments,
    groups,
  };
}

/** 全部块投影。顺序、数量、segment_id 与输入完全一致 */
export function projectBlocks(blocks: ReadonlyArray<BlockInput>): BlockView[] {
  return blocks.map(projectBlock);
}
