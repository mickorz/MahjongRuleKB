---
name: rule-copilot
description: 规则咨询与差异解释：先查规则卡/配置再回答，结论必须带规则 ID 或配置 ID，争议与未决项如实标注。
version: 1.0.0
requires: []
steps:
  - id: locate
    title: 定位规则卡与配置
  - id: answer
    title: 给出带 ID 的结论
---

# 规则咨询与差异解释

## 目标

回答策划关于麻将规则的提问：这条规则是什么、两个玩法有什么差异、某个数值是多少。
所有结论必须能指回知识库里的规则卡或配置项，查不到就说「知识库未覆盖」。

## 执行步骤

1. **先查再答**：用 `search_rules` / `get_rule` 定位规则卡，用 `get_config` 查数值；
   比较两个玩法时用 `compare_rules`，范围必须显式（ids / keyword / all_changes）。
2. **核对状态**：规则卡的 `status` 与 `release_blocker` 决定结论的确定性。
   `status: unresolved` 或 `release_blocker: true` 的事项只能说「规则方尚未裁决」，不得自行补全数值。
3. **标注差异类型**：变体卡的 `change_type`（inherited / modified / added）决定它继承还是替换基座；
   `base_rule_ref` 指向原始杭州卡，可以据此说明「与杭州一致 / 是萧山新增」。
4. **给证据**：结论里的每个关键数值后面写规则 ID 或配置 ID；需要原文时用 `read_evidence` 读已登记证据。
5. **回答结尾**按约定附 claims JSON，每条结论都带 refs。

## 约束

- 不得编造规则 ID、番数、封顶值或财神数量。
- 不得把「候选匹配」当作「已确认」。
- 不得自行裁决未决项，也不得直接写入正式规则库。
- 用户问的是别的玩法时，先确认该玩法是否已编译；没有编译产物就说「该玩法还没有规则集」。
