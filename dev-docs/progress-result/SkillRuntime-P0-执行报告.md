# Skill Runtime P0 执行报告

- 日期：2026-12-02
- 需求来源：`dev-docs/design/skill-workflow-requirements/`
- 参考：`thirdparties/openworkbuddy`（PolyForm Noncommercial，只提炼方法论，未复制代码）
- 结果：P0-01～P0-07 完成；P0-08/P0-09 已落地；P0-10 回归通过；P1-11（read_skill_resource）顺带完成
- 测试：`npx vitest run` → 56 文件通过 / 3 跳过；**811 passed / 35 skipped**；`npx tsc --noEmit` 无错

## 一、交付清单

### 新 package

| 包 | 内容 | 测试 |
| --- | --- | --- |
| `packages/workspace-core` | `src/paths.ts` 纯函数（相对路径规范化、glob 权限、敏感文件、读写分离）；`src/node.ts` 唯一碰磁盘的实现（realpath 校验、`tmp + rename` 原子写、默认不覆盖、搜索） | `tests/packages/workspace-core.test.ts`（15） |
| `packages/document-parser` | `ParsedDocument`（metadata/content.text/sections/tables/warnings）+ 解析器注册表：md / txt / json / yaml / csv；不支持类型与超限显式抛错 | `tests/packages/document-parser.test.ts`（7） |
| `packages/skill-runtime` | SKILL.md front matter 严格解析（name/description/version/requires/steps，SHA-256）、候选检索（中文二元组 + 点名优先）、prompt 片段（catalog / 已加载全文 / 回执 / 搜索结果）、`use_skill` 与 `report_skill_progress` 工具契约、预算常量 | `tests/packages/skill-runtime.test.ts`（10） |

### Runtime 与适配层

| 位置 | 变更 |
| --- | --- |
| `packages/studio-runtime/src/assistant/runtime.ts` | 新增 `skills` / `resumeSkills` 选项、`SkillResumeError`；拦截 `use_skill`（加载/搜索，预算与 requires 预检）、`report_skill_progress`；每轮把 Skill 目录与已加载正文注入 **请求副本** 的 system（不污染历史与快照）；新增事件 `skill_loaded` / `skill_failed` / `skill_step`；`RuntimeResult.loadedSkills`；`onAskUserQuestion` 带上 `loadedSkills` |
| `apps/web/src/skills/provider.ts` | `SkillProvider` 磁盘实现：只扫 `<repo>/skills` 与 `<kbRoot>/.rule-studio/skills`；坏文件跳过并告警；同名冲突两份都剔除；资源读取限 `references` 等文本类型与 20KB |
| `apps/web/src/workspace-tools.ts` | 6 个工作区工具：`list_workspace_files` / `read_workspace_file` / `read_workspace_document` / `search_workspace_files` / `write_workspace_file` / `verify_workspace_artifact`；读全工作区，**写只到 `workspace-files/output/**`** |
| `apps/web/src/app.ts` | 三个 assistant 入口注入 `createSkillProvider` / `createWorkspaceTools`；响应带 `loaded_skills`；快照存 `loaded_skills`，恢复时校验，不一致返回 409 `skill_stale` |
| `apps/web/src/pending-store.ts` | `MessageSnapshot` 增加可选 `loaded_skills`（只存名称/版本/Hash） |
| `packages/studio-runtime/src/query/types.ts` | `ToolResult` 成功分支的 `context` 改为可选（规则查询仍带，文件类工具没有规则上下文） |
| `skills/rule-copilot/SKILL.md` | 第一个内置 Skill：先查再答、标注 status/blocker、差异类型、证据要求 |

### 测试

`tests/studio/skills/runtime.test.ts`（9）：加载后下一轮 system 含正文、tool result 只回执、query 只搜索、未知名/参数错/requires 缺工具均不加载且不中断、重复加载不重复占位、超 3 个与正文超限被拒、无 provider 时模型看不到 `use_skill`、进度上报只对已加载且声明 steps 的 Skill 生效、恢复按快照校验（变更/缺失显式失败）。

`tests/server/skills-provider.test.ts`（6）、`tests/server/workspace-tools.test.ts`（8）。

## 二、边界确认（对照需求验收）

- Skill 不是权限：`requires` 只做预检，缺工具直接拒绝加载并列出缺失项。
- 正式规则不可写：工作区工具写白名单只有 `workspace-files/output/**`，写 `rulebook/specs/**` 被拒（有用例）。
- 不静默换版本：恢复时 Hash/版本不一致抛 `SkillResumeError`，Web 侧把 PendingQuestion 标 `stale` 并返回 409。
- 不重写 Runtime：仍是原有 Tool Call 循环，新增的只是两个控制工具的拦截与 system 注入。
- 分层未破坏：新增 `node:fs` 只出现在 `packages/workspace-core/src/node.ts`、`apps/web/src/skills/`、`apps/web/src/workspace-tools.ts`；`layer-guard` 全绿。

## 三、已知限制

1. `read_skill_resource`（P1-11）已完成：只读已加载 Skill 自己的文本资源，产生 `skill_resource_read` 事件，跨 Skill / `..` / 超限被拒。
2. Skill 目录每轮对话都重新扫盘（无缓存）。当前 Skill 数量少，先不做签名缓存；数量上来再加。
3. 进度上报是模型自报，只影响界面；不参与「任务是否成功」的判定。
4. Workspace 文件工具尚未在界面单独展示产物清单（P1-13）。
5. 未提交 git（本次会话只落文件）。

## 四、下一步

| 顺序 | 需求 | 说明 |
| --- | --- | --- |
| 1 | P1-12 | 写 `variant-intake-interview` Skill，用萧山资料跑通「读资料 → 匹配基座 → 拷问 → 决策草稿」 |
| 2 | P1-13 | 执行详情面板：run 摘要、步骤时间线、产物预览 |
| 3 | P1-14 | package 独立 `package.json` / exports / 外部消费者样例 |
| 4 | P2-15 / P2-16 | Office 解析扩展、外部 Agent CLI 或 MCP 适配 |
