# P0-07 动态 Skill 使用与上下文注入


## 状态（2026-12-02）：完成

- 实现：`runtime.ts` 拦截 `use_skill`（name 加载 / query 搜索），每轮把正文注入**请求副本**的 system，`tool result` 只回执
- 预算：`SKILL_LIMITS`（同时 3 篇 / 单篇 30KB / 合计 60KB / 搜索 3 次），`requires` 缺工具直接拒绝加载
- 测试：`tests/studio/skills/runtime.test.ts`（6 条核心用例）

## 目标

让模型真正按需发现、加载并持续使用 Skill，形成可验证的 Skill Runtime MVP。

## 需求

- 在任务开始时注入轻量 Skill Catalog，仅含名称和描述；不预加载全部正文。
- 提供 Runtime 控制工具 `use_skill`：`name` 精确加载，或 `query` 搜索候选；两者互斥，搜索不加载正文。
- Runtime 拦截 `use_skill`，调用 SkillProvider，验证当前实际工具集是否满足 `requires`，保存已加载 Skill，并向模型返回简短回执。
- 每轮 Provider 调用重新将已加载 Skill 正文注入 system context，避免消息压缩后丢失；Tool Result 不重复携带全文。
- 设置边界：最多 3 个 Skill、总正文最多 60KB、加载和查询次数纳入工具预算；超限必须显式失败。
- system constraint 必须声明：Skill 不能覆盖系统安全规则、不能创建工具、不能绕过审批。

## 验收

- 测试模型先调用 `use_skill`，下一轮能遵守 Skill 中的特有指令。
- 多轮工具调用后 Skill 指令仍存在；未知 Skill、参数错误、requires 缺失、重复加载和超限均可诊断。
- 既有 Provider 调用、工具白名单与预算机制不回归。
