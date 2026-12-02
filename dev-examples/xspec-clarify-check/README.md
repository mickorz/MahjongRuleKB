# xc-spec-clarify 口径快照核对

只读检查 intake AI 分析用的口径：每次都把口径源（技能 + rules.md + 知识库）按内容哈希快照到工作区，
之后只读快照，源工程只读。

```bash
node dev-examples/xspec-clarify-check/check.ts
```

输出：源工程、工作区配置、快照路径与是否新复制、技能字数、rules 字数、基线卡片数、阶段清单、提示词长度。

口径源优先级：`<工作区>/.rule-studio/xspec-clarify.json` 的 `source_root` > `XSPEC_PROJECT_ROOT` /
`RULE_STUDIO_CLARIFY_ROOT` > 默认 `E:\WorkProjects\xc-spec-clarify`。
未设置 `RULE_STUDIO_WORKSPACE` 时，快照落系统临时目录（仍然不写源工程）。
