// 内容分组投影单测：分组边界、槽位解析、编辑前缀保真、全局顺序不变量
import { describe, it, expect } from "vitest";

import { projectBlocks } from "../../apps/web/src/content-cards/projection.ts";
import type { BlockInput, SegmentOut } from "../../apps/web/src/content-cards/types.ts";

let seq = 0;

interface Opts {
  rule?: string;
  ruleName?: string;
  config?: string;
  configName?: string;
  text: string;
  lineage?: string;
  editable?: boolean;
}

function seg(o: Opts): SegmentOut {
  seq += 1;
  const id = `SEG-${String(seq).padStart(6, "0")}`;
  const rule = o.rule ? [o.rule] : [];
  const config = o.config ? [o.config] : [];
  return {
    segment_id: id,
    text: o.text,
    lineage: o.lineage ?? "base",
    editable: o.editable ?? true,
    diff_status: "not_applicable",
    decision_status: "confirmed",
    release_blocker_refs: [],
    references: { requirement_refs: [], rule_refs: rule, config_refs: config, source_evidence_refs: [] },
    refs_display: {
      rules: o.rule ? [{ id: o.rule, name: o.ruleName ?? o.rule }] : [],
      configs: o.config ? [{ id: o.config, name: o.configName ?? o.config }] : [],
    },
  };
}

function block(segments: SegmentOut[], title = "游戏规则概述", id = "DOC-XS-000001"): BlockInput {
  return { block_id: id, section_id: "overview", title, type: "paragraph", segments };
}

const slotsOf = (blocks: BlockInput[]) => projectBlocks(blocks).flatMap((b) => b.groups.flatMap((g) => g.slots));

describe("规则卡分组", () => {
  it("1. 同一 rule_ref 的 5 个槽位合成 1 张卡", () => {
    const name = "白板财神";
    const label = "HJ-R-CAISHEN";
    const segs = ["触发", "条件", "否则", "结果", "验收"].map((s) =>
      seg({ rule: label, ruleName: name, text: `${name}·${s}：内容-${s}` }),
    );
    const [g] = projectBlocks([block(segs)])[0].groups;
    expect(projectBlocks([block(segs)])[0].groups).toHaveLength(1);
    expect(g.kind).toBe("rule");
    expect(g.title).toBe(name);
    expect(g.slots.map((s) => s.slot)).toEqual(["触发", "条件", "否则", "结果", "验收"]);
  });

  it("2. 规则名自带「·」时不被误切", () => {
    const name = "财神·特殊牌";
    const [s] = slotsOf([block([seg({ rule: "HJ-R-X", ruleName: name, text: `${name}·触发：正文` })])]);
    expect(s.slot).toBe("触发");
    expect(s.prefix).toBe(`${name}·触发：`);
    expect(s.text).toBe("正文");
  });

  it("3. A / B / A 交错：切成 3 张卡且顺序不变", () => {
    const a1 = seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" });
    const b1 = seg({ rule: "B", ruleName: "乙", text: "乙·触发：二" });
    const a2 = seg({ rule: "A", ruleName: "甲", text: "甲·条件：三" });
    const groups = projectBlocks([block([a1, b1, a2])])[0].groups;
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.title)).toEqual(["甲", "乙", "甲"]);
    expect(slotsOf([block([a1, b1, a2])]).map((s) => s.segment_id)).toEqual([a1.segment_id, b1.segment_id, a2.segment_id]);
  });

  it("4. 不同 rule_ref 绝不合并", () => {
    const segs = [
      seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" }),
      seg({ rule: "B", ruleName: "乙", text: "乙·触发：二" }),
    ];
    expect(projectBlocks([block(segs)])[0].groups).toHaveLength(2);
  });

  it("5. 跨块同名规则各自分卡", () => {
    const one = block([seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" })], "概述", "DOC-1");
    const two = block([seg({ rule: "A", ruleName: "甲", text: "甲·条件：二" })], "玩法", "DOC-2");
    const views = projectBlocks([one, two]);
    expect(views[0].groups).toHaveLength(1);
    expect(views[1].groups).toHaveLength(1);
    expect(views[0].groups[0].key).not.toBe(views[1].groups[0].key);
  });

  it("6. modified / added / inherited 混合时按槽位保留各自 lineage", () => {
    const segs = [
      seg({ rule: "A", ruleName: "甲", text: "甲·触发：一", lineage: "modified" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·条件：二", lineage: "added" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·结果：三", lineage: "default_inherited" }),
    ];
    const [g] = projectBlocks([block(segs)])[0].groups;
    expect(g.slots.map((s) => s.lineage)).toEqual(["modified", "added", "default_inherited"]);
  });

  it("14. 多引用时第一引用作归并键，其余引用完整保留", () => {
    const s = seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" });
    s.references.rule_refs = ["A", "B"];
    const [g] = projectBlocks([block([s])])[0].groups;
    expect(g.key.startsWith("A#")).toBe(true);
    expect(g.slots[0].references.rule_refs).toEqual(["A", "B"]);
  });

  it("15. 同一规则重复出现时 group key 不重复", () => {
    const segs = [
      seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" }),
      seg({ rule: "B", ruleName: "乙", text: "乙·触发：二" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·条件：三" }),
    ];
    const keys = projectBlocks([block(segs)])[0].groups.map((g) => g.key);
    expect(new Set(keys).size).toBe(3);
  });

  it("16. 空正文 / 无槽位规则不丢内容", () => {
    const s = seg({ rule: "A", ruleName: "甲", text: "" });
    const [g] = projectBlocks([block([s])])[0].groups;
    expect(g.slots).toHaveLength(1);
    expect(g.slots[0].text).toBe("");
    expect(g.slots[0].raw).toBe("");
  });
});

describe("配置面板分组", () => {
  it("9. 连续 6 个配置段合成 1 个面板，被规则段打断则拆成 2 个", () => {
    const cfg = (i: number) => seg({ config: `HJ-C-${i}`, configName: `项${i}`, text: `项${i}：值${i}` });
    const six = [1, 2, 3, 4, 5, 6].map(cfg);
    const single = projectBlocks([block(six)])[0].groups;
    expect(single).toHaveLength(1);
    expect(single[0].kind).toBe("configPanel");
    expect(single[0].slots).toHaveLength(6);
    expect(single[0].title).toBe("游戏规则概述配置");

    const split = projectBlocks([
      block([cfg(1), cfg(2), seg({ rule: "A", ruleName: "甲", text: "甲·触发：x" }), cfg(3)]),
    ])[0].groups;
    expect(split.map((g) => g.kind)).toEqual(["configPanel", "rule", "configPanel"]);
  });

  it("8. 配置项解析出「名 + 分隔符」前缀，只暴露值", () => {
    const s = seg({ config: "HJ-C-RENSHU", configName: "人数", text: "人数：4（固定四人）" });
    const [slot] = projectBlocks([block([s])])[0].groups[0].slots;
    expect(slot.prefix).toBe("人数：");
    expect(slot.text).toBe("4（固定四人）");
    expect(slot.raw).toBe("人数：4（固定四人）");
  });

  it("10. config_refs 与 rule_refs 同时存在 → 归入规则卡", () => {
    const s = seg({ rule: "A", ruleName: "甲", text: "甲·条件：一", config: "HJ-C-X" });
    const [g] = projectBlocks([block([s])])[0].groups;
    expect(g.kind).toBe("rule");
  });

  it("11. 无引用段 → solo，不影响其他组", () => {
    const views = projectBlocks([
      block([
        seg({ text: "整段说明文字。" }),
        seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" }),
      ]),
    ]);
    expect(views[0].groups.map((g) => g.kind)).toEqual(["solo", "rule"]);
  });
});

describe("不变量与兼容性", () => {
  it("12. 段序列与输入完全一致（数量 / 顺序 / 唯一）", () => {
    const segs = [
      seg({ text: "孤立段" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·触发：1" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·条件：2" }),
      seg({ rule: "B", ruleName: "乙", text: "乙·触发：3" }),
      seg({ config: "C1", configName: "项1", text: "项1：v1" }),
      seg({ config: "C2", configName: "项2", text: "项2：v2" }),
      seg({ rule: "A", ruleName: "甲", text: "甲·结果：4" }),
    ];
    const got = slotsOf([block(segs)]).map((s) => s.segment_id);
    expect(got).toEqual(segs.map((s) => s.segment_id));
    expect(new Set(got).size).toBe(segs.length);
  });

  it("13. 旧格式单段内联槽位：解析失败但不丢内容，仍在规则卡内", () => {
    const s = seg({ rule: "HJ-R-DINGZHUANG", ruleName: "定庄", text: "定庄：触发：每场首小局开始。；条件：四名参战玩家已在局内。" });
    const [g] = projectBlocks([block([s])])[0].groups;
    expect(g.kind).toBe("rule");
    const slot = g.slots[0];
    expect(slot.slot).toBeNull();
    expect(slot.prefix).toBeNull();
    expect(slot.text).toBe(s.text);
    expect(slot.raw).toBe(s.text);
  });

  it("7. 编辑后带前缀重新投影，仍识别同一槽位", () => {
    const name = "白板财神";
    const s = seg({ rule: "HJ-R-CAISHEN", ruleName: name, text: `${name}·触发：原文` });
    const first = projectBlocks([block([s])])[0].groups[0].slots[0];
    // 模拟界面编辑：prefix + 新正文
    const edited: SegmentOut = { ...s, text: `${first.prefix}改过的正文` };
    const again = projectBlocks([block([edited])])[0].groups[0].slots[0];
    expect(again.slot).toBe("触发");
    expect(again.text).toBe("改过的正文");
    expect(again.raw).toBe(`${name}·触发：改过的正文`);
  });

  it("17. prefix 一致性：raw === prefix + text；prefix=null 时 text === raw", () => {
    const segs = [
      seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" }),
      seg({ rule: "A", ruleName: "甲", text: "没有前缀的正文" }),
      seg({ config: "C1", configName: "项1", text: "项1：v1" }),
      seg({ text: "孤立" }),
    ];
    for (const slot of slotsOf([block(segs)])) {
      if (slot.prefix === null) expect(slot.text).toBe(slot.raw);
      else {
        expect(slot.raw.startsWith(slot.prefix)).toBe(true);
        expect(slot.raw).toBe(slot.prefix + slot.text);
      }
    }
  });

  it("18. 可编辑段含规则 ID：投影不动原文（ID 保真的前提）", () => {
    const raw = "依据 `HJ-R-LUNZHUANG` 与 XS-R-ZHUANGJIA-02 进行结算。";
    const s = seg({ rule: "HJ-R-CAISHEN", ruleName: "白板财神", text: `白板财神·触发：${raw}` });
    const slot = projectBlocks([block([s])])[0].groups[0].slots[0];
    expect(slot.text).toBe(raw);
    expect(slot.raw).toContain("`HJ-R-LUNZHUANG`");
    expect(slot.raw).toContain("XS-R-ZHUANGJIA-02");
  });

  it("19. 未改动的片段投影后 raw 不变（失焦可据此判定无改动）", () => {
    const s = seg({ rule: "A", ruleName: "甲", text: "甲·触发：一" });
    const slot = projectBlocks([block([s])])[0].groups[0].slots[0];
    expect(slot.raw).toBe(s.text);
    expect(slot.prefix + slot.text).toBe(slot.raw);
  });

  it("block.type 透传，缺省回退 paragraph", () => {
    const withType = projectBlocks([block([seg({ text: "x" })])])[0];
    expect(withType.type).toBe("paragraph");
    const noType = projectBlocks([{ block_id: "D", section_id: "s", title: "t", segments: [seg({ text: "y" })] }])[0];
    expect(noType.type).toBe("paragraph");
  });
});
