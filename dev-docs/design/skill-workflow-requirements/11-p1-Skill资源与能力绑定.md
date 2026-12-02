# P1-11 Skill 资源与能力绑定


## 状态（2026-12-02）：完成

- 实现：`read_skill_resource` 控制工具（`runtime.ts` + `skill-runtime/src/tool.ts`）；provider 侧 `readResource` 限本 Skill 目录、文本类型、20KB
- 测试：`tests/studio/skills/runtime.test.ts`（已加载才可读、未加载/越界/失败均拒绝）、`tests/server/skills-provider.test.ts`

## 目标

允许已加载 Skill 按需读取其自身 references、templates 等静态资源，并透明说明其所需工具与当前宿主能力的匹配结果。

## 需求

- 提供 `read_skill_resource(skill, path)`，只能访问已加载 Skill 的根目录内、允许类型和大小范围内的相对资源。
- 支持 md、txt、json、yaml、yml、csv；禁止绝对路径、`..`、跨 Skill 访问和符号链接逃逸。
- `requires` 只用于预检与可观测提示；当前工具集不满足时，明确列出缺失项并阻止完整执行。
- 资源读取产生 `resource_read` 事件、审计和内容摘要；不预读取整个 resources 目录。

## 验收

- 已加载 Skill 能读取自己的合法 reference；未加载、跨目录、超限和非法格式请求均被拒绝。
- Skill 不会因 `requires` 声明取得未被宿主注册的工具。
