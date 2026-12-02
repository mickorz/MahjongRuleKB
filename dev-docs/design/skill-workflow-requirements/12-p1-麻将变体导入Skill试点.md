# P1-12 麻将变体导入 Skill 试点


## 状态（2026-12-02）：完成

- 实现：`skills/variant-intake-interview/SKILL.md`（6 个 steps，requires 与 Intake 工具对齐）
- 测试：`tests/server/builtin-skills.test.ts`（requires ⊆ 真实工具集、步骤与约束文案）
- 未做：用真实萧山资料跑完整对话需要 `RULE_STUDIO_WORKSPACE` 与已配置模型，属人工验收项（本会话未执行）。

## 目标

以“变体资料分析与交互式拷问”验证 Skill Runtime 对麻将领域的实际价值，不移植 Grillboard Runtime。

## 需求

- 新建 `variant-intake-interview` Markdown Skill，明确：读取原始资料、提取原子需求、匹配杭州基座、覆盖检查、提出问题、形成决策草稿的步骤。
- 复用既有 Intake Tools、Rule Copilot Tools、Interview 契约、PendingQuestion、Change 和 Proposal，缺失的受限工具仅写入当前 Change 的中间产物。
- AI 只能形成可追溯决策草稿，须保留证据；不得自行确认 unresolved 或 release blocker，不得直接改 specs。
- 试点输入为工作区内授权的萧山资料，输出包括原子需求、基座映射、覆盖矩阵、待确认问题和决策草稿。

## 验收

- 完整运行中能加载 Skill、读取资料、调用基座工具、等待用户回答并恢复。
- 结果可进入人工复核与 Proposal，未经审批不会改动正式规则。
- 三个已知发布阻塞项仍保持未决，除非规则方明确裁决。
