# P0-06 Skill 发现与安全加载


## 状态（2026-12-02）：完成

- 实现：`packages/skill-runtime/src/{schema,catalog}.ts`（纯函数）+ `apps/web/src/skills/provider.ts`（磁盘扫描）
- 只扫 `<repo>/skills` 与 `<kbRoot>/.rule-studio/skills`；坏文件跳过并告警；同名冲突两份都剔除
- 测试：`tests/packages/skill-runtime.test.ts`、`tests/server/skills-provider.test.ts`

## 目标

发现并安全加载标准 Markdown Skill，而不让 Skill 本身获得额外权限。

## 需求

- 支持受控内置目录与当前工作区 `.rule-studio/skills/`；不自动把开发 Agent 的 `.pi/skills` 当成产品 Skill。
- 解析 `SKILL.md` 的 YAML frontmatter：`name`、`description`、`version`、`requires`；严格校验名称、类型和重复名称。
- 加载正文并计算 SHA-256；返回 `SkillDescriptor` 和 `LoadedSkill`，包含来源、版本、Hash、正文长度和加载时间。
- 限制正文最大 30KB，扫描目录失败或单个 Skill 格式错误不能导致 Assistant 整体不可用。
- 拒绝目录逃逸、符号链接逃逸和同名静默覆盖；不执行 Skill 内 scripts。

## 验收

- 可列出并精确加载合法 Skill，非法 frontmatter、重复名、超限和不存在 Skill 均有明确错误。
- 加载结果不自动读取 references，也不自动授予 requires 中列出的工具。

## 不包含

- 不做在线安装、Marketplace、自动更新和脚本执行。
