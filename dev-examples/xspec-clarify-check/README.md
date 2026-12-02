# xc-spec-clarify 口径快速核对

只读检查 intake AI 分析的口径来源（技能 / rules.md / 基线卡片）：

```bash
node dev-examples/xspec-clarify-check/check.ts
```

输出目标工程根、可用技能与正文长度、阶段清单、卡片数、最终提示词长度与开头。
工程根默认 `E:\WorkProjects\xc-spec-clarify`，可用 `XSPEC_PROJECT_ROOT` 覆盖。
