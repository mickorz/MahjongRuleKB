# @mahjong-kb/skill-runtime

Markdown Skill（`SKILL.md`）的解析、候选检索与提示词片段。**纯函数，不读磁盘**——目录扫描由调用方注入 `SkillProvider`。

## SKILL.md 格式

```markdown
---
name: variant-intake-interview      # kebab-case，必填
description: 一句话说明何时使用      # 必填
version: 1.0.0                      # 可选
requires: [read_file]               # 可选：只做能力预检，不授权
steps:                              # 可选：进度展示用
  - id: read-source
    title: 读取原始资料
---
正文（执行规范）
```

## 用法

```ts
import { parseSkillFile, catalogFor, catalogBlock, skillBlock, parseUseSkillArgs } from "@mahjong-kb/skill-runtime";

const parsed = parseSkillFile(text);         // 不合规直接抛 SkillMetaError
const candidates = catalogFor(descriptors, userMessage);
const system = catalogBlock(candidates, descriptors.length) + skillBlock(loadedSkills);
```

## 约定

- `requires` 只用于预检；缺工具时宿主应拒绝加载，而不是假装能执行。
- `contentHash` 是正文 SHA-256，用于暂停恢复时判断 Skill 是否变化。
- 预算常量集中在 `SKILL_LIMITS`（同时加载 3 篇 / 单篇 30KB / 合计 60KB / 搜索 3 次）。
