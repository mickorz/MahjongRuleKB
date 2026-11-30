// 内容卡片的投影契约。
// 只描述「展示层需要什么」，不改 Document Schema、不改 segment 身份。
// 分工：projection.ts 负责分组（纯函数），viewer.ts 只消费 groups。

export interface RefName {
  id: string;
  name: string;
}

/** document.json 里的片段原样（无展示附加字段） */
export interface RawSegment {
  segment_id: string;
  text: string;
  lineage: string;
  editable: boolean;
  diff_status: string;
  decision_status: string;
  machine_check_status?: string;
  release_blocker_refs: string[];
  references: Record<string, string[]>;
  base_rule_ref?: string | null;
  base_segment_ref?: string;
}

/** 服务端富化后的片段：多一份 refs_display（ID → 中文名） */
export interface SegmentOut extends RawSegment {
  refs_display: { rules: RefName[]; configs: RefName[] };
}

/**
 * 展示用视图：在完整投影上只增不减，避免后续加审核/来源时再改契约。
 * `text` 故意用 Omit 重定义：SegmentOut.text 是原始全文，
 * SlotView.text 是去掉「规则名·槽位：」前缀后的展示文本，两者必须区分。
 */
export interface SlotView extends Omit<SegmentOut, "text"> {
  /** 槽位标签（触发 / 条件 / …）；解析失败为 null */
  slot: string | null;
  /** 从 raw 精确切出的前缀（含原冒号与空格），如 `白板财神·触发：`；解析失败为 null */
  prefix: string | null;
  /** 去掉前缀后的正文，仅用于展示与编辑 */
  text: string;
  /** 原始完整文本：diff 的 before 值，必须原样保留 */
  raw: string;
}

export type GroupKind = "rule" | "configPanel" | "solo";

export interface GroupView {
  kind: GroupKind;
  /** rule: `${rule_refs[0]}#${首段 segment_id}`；configPanel: `${block_id}#cfg${n}`；solo: segment_id */
  key: string;
  /** rule: 规则中文名（取不到用 ID）；configPanel: 章节标题 + "配置"；solo: "" */
  title: string;
  slots: SlotView[];
}

export interface BlockView {
  block_id: string;
  section_id: string;
  title: string;
  /** 来自 block.type；Batch 1 只透传，不据此分发渲染 */
  type: string;
  /** 保留原字段：TOC 的「N 段」与 window.__segCount 依赖它 */
  segments: SegmentOut[];
  groups: GroupView[];
}

/** projectBlocks 的输入（按块） */
export interface BlockInput {
  block_id: string;
  section_id: string;
  title: string;
  type?: string;
  segments: SegmentOut[];
}
