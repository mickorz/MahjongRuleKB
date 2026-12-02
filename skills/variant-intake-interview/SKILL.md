---
name: variant-intake-interview
description: 变体资料分析与交互式拷问：读原始文档、提取原子需求、匹配杭州基座、检查覆盖，并把不明确处问清、形成可追溯决策草稿。
version: 1.0.0
requires:
  - read_uploaded_source
  - list_base_inventory
  - get_base_rule
  - match_requirements
  - check_coverage
  - ask_user_question
steps:
  - id: read-source
    title: 读取变体原始资料
  - id: extract-requirements
    title: 提取原子需求
  - id: match-base
    title: 匹配杭州基座
  - id: check-coverage
    title: 检查基座覆盖
  - id: interview
    title: 交互式拷问
  - id: decision-draft
    title: 形成决策草稿
---

# 变体需求分析与交互式拷问

## 目标

把一份新的麻将玩法资料变成**可追溯的原子需求**，同时说明每条需求与杭州基座的关系：
继承、修改、新增，还是基线未覆盖。信息不全的地方向规则方提问，不自作主张。

## 执行步骤

1. **读取原始资料**：`read_uploaded_source` 先列清单，再按标题分段读取（`heading` 过滤，
   `max_chars` 分批）；证据引用要带行号，后面每条需求都要能指回原文。
2. **提取原子需求**：一条需求只描述一个可判定的事实（一个动作、一个数值、一个时机）。
   同一段里混了多条就拆开；含义重叠的合并并保留全部出处。
3. **匹配杭州基座**：`list_base_inventory` 找候选，`get_base_rule` 读全文确认。
   匹配必须给出基座规则 ID，不能凭名称相似就下结论。
4. **检查覆盖**：`check_coverage` 明确每条需求落在哪一类：
   `inherited`（与基座一致）/ `modified`（改了什么）/ `added`（基座没有）/ `not_applicable`（本玩法不涉及）。
5. **交互式拷问**：只问「缺了它整条需求无法判定」的问题，一次问完（`ask_user_question`，
   1-4 个问题，每题 2-4 个选项）；能自己查到的不要问。
6. **形成决策草稿**：按需求分组列出「候选结论 + 证据 + 待确认项」。
   草稿是给人工复核的，不是最终规则。

## 约束

- 不得自行确定未知规则、数值或时机；`status: unresolved` 与 `release_blocker` 只能由规则方裁决。
- 不得把候选匹配写成已确认；每条结论都必须区分「原文写了」与「我们推测」。
- 不得直接写入正式规则库：产物只能是中间草稿，正式改动走 Proposal → Approval → Transaction。
- 用户回答后继续同一份任务，不要重头再来，也不要重复问已答过的问题。
- 原文没有的内容就说「基线未覆盖」，不要用常识补全。
