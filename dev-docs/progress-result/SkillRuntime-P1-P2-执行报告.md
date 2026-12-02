# Skill Runtime P1/P2 执行报告

- 日期：2026-12-02（接 `SkillRuntime-P0-执行报告.md`）
- 范围：`dev-docs/design/skill-workflow-requirements/` 中 P1-12 ～ P2-16 以及 P0-04/P0-08 的补全
- 工程结果：**16 个需求实现完成**；优化后全量 `npx vitest run` → 62 文件通过 / 3 跳过，**859 passed / 35 skipped**；`npx tsc --noEmit` 无错
- 真实环境验收：**待执行**；当前会话没有 `RULE_STUDIO_WORKSPACE` 与已配置真实模型，不能对外声称已发布
- 参考：`thirdparties/openworkbuddy` 仅提炼方法论（PolyForm Noncommercial，未复制代码）

## 一、本轮新增能力

| 需求 | 交付 |
| --- | --- |
| P0-04 补全 | `llm_request_started/completed` 事件；记录器自动补 `run_started` / `run_completed` / `run_failed`；`GET /api/assistant/runs/<id>/events?after=N` 按 sequence 续读 |
| P0-08 补全 | 事件全集落盘 + `/runs` 页面（run 列表、时间线、Skill 步骤、工具耗时、产物）+ 聊天内 Skill 条目 + `checkpoint_saved` |
| P1-12 | `skills/variant-intake-interview/SKILL.md`（6 步、requires 与 Intake 工具对齐）+ 能力对齐测试 |
| P1-13 | `/runs` 详情面板与 `GET /api/assistant/artifact?path=` 受控预览（只读 `workspace-files/output/**`、64KB） |
| P0-10 | `tests/studio/skills/security.test.ts`（9 条，覆盖 T7.2 九项） |
| P1-14 | 三个通用包的 `package.json` / `README.md` / 独立 `tsconfig.json`；边界与外部消费者端到端测试 |
| P2-15 | 最小 OPC ZIP 读取器 + DOCX/XLSX/PPTX + PDF 解析；扫描版给 OCR 提示；`read_workspace_document` 接入 bytes 通道 |
| P2-16 | `apps/web/src/workflow/agent-cli.ts`：一次性 staging（授权输入/Skill 复制）、环境白名单（密钥类永不外传）、超时/取消真杀进程、产物只从 staging/output 发布回授权输出目录 |

## 二、关键设计与边界

1. **Skill 正文只进请求副本的 system**：`withSkillContext()` 每轮把目录与已加载正文拼到 system 的临时副本上，历史与快照保持干净，所以暂停恢复能重放同一份上下文。
2. **恢复不静默换版本**：快照只存 `loaded_skills`（名称/版本/Hash），恢复时重载比对；不一致抛 `SkillResumeError`，Web 侧把 PendingQuestion 标 `stale` 并返回 409。
3. **工具与权限分离**：`use_skill` / `report_skill_progress` / `read_skill_resource` 都是 Runtime 控制工具，不进业务注册表；`requires` 只做预检，缺工具直接拒绝加载。
4. **写边界只有一条**：`workspace-files/output/**`。`rulebook/specs`、`.rule-studio/transaction`、工作区根一律拒绝，正式规则仍走 Proposal → Approval → Transaction。
5. **可观测性不记录模型推理**：事件只存结构化字段，参数/结果摘要截断 400 字符；events JSONL 逐条落盘，run.json 汇总按 300ms 节流，finish 强制立即落盘。
6. **解析保真度显式化**：`ParsedDocument.metadata.fidelity` 区分 `structured` / `text-only` / `partial`，Office/PDF 的部分提取不能当完整事实源。

## 三、已知限制与偏差

| 项 | 说明 |
| --- | --- |
| SSE 续播 | 事件已全量落盘，断线续读用 `?after=` 轮询实现；SSE 仍负责实时推送（未做 SSE 的 Last-Event-ID 续播） |
| P1-12 真实资料端到端 | Skill 与工具集对齐、步骤齐全，但用真实萧山资料跑完整对话需要 `RULE_STUDIO_WORKSPACE` 与已配置模型，属人工验收，本会话未执行；验收步骤见 `dev-docs/guides/2026-12-02-变体导入Skill真实环境验收.md` |
| P2-16 隔离边界 | CLI 已改为一次性 staging：只复制授权输入/Skill，真实 workspace 不再作为 cwd；仍非 OS 级沙箱，不可信二进制应在容器或隔离账号运行 |
| P2-16 MCP/HTTP | 只完成 CLI 适配（需求要求「至少一种」）；MCP/HTTP 等确认外部服务后按同一接口扩 |
| PDF | 只提取文本层（未压缩与 FlateDecode）；扫描件、加密件明确报错/告警，无 OCR |
| Skill 目录缓存 | 每轮对话重新扫盘，Skill 数量上来后再加签名缓存 |

## 三之二、intake AI 分析口径接入（2026-12-02 追加）

`/intake` 第 2 步的 AI 拆解原先用仓库内置提示词，既没读目标工程的技能，也没给模型看基线已有卡片。
现改为（实现 `apps/web/src/xspec-intake/clarify.ts` + `ai.ts`）：

| 项 | 来源 | 上限 |
| --- | --- | --- |
| 执行技能 | `<目标工程>/.opencode/skills/<step>/SKILL.md`（`2-diff-atom-skill`） | 8KB，去 front matter |
| 差异口径 | `<目标工程>/.opencode/skills/xspec-structure-diff/references/rules.md` | 6KB |
| 基线已有卡片 | `<目标工程>/knowledge/<基线链>` 的 `#### ID 名称` | 6KB / 每库 40 条 |

- **口径源只读 + 每次运行复制快照**：源工程（默认 `E:/WorkProjects/xc-spec-clarify`，可用工作区配置 `.rule-studio/xspec-clarify.json` 的 `source_root` / `XSPEC_PROJECT_ROOT` / `RULE_STUDIO_CLARIFY_ROOT` 指定）按内容哈希复制到 `<工作区>/.rule-studio/xspec-snapshot/xc-spec-clarify-<hash>/`，之后所有读取都走快照；源工程不写入任何文件。
- 快照复用与轮换：哈希未变直接复用（不重复复制）；变了生成新目录并保留最近 3 份；先写临时目录再 rename，避免半套快照。未设置 `RULE_STUDIO_WORKSPACE` 时快照落系统临时目录。
- 任一项缺失都降级为内置提示词并写 `warnings`（不假装已按技能执行）；`AnalyzeResult.basis` 回传实际使用的技能、rules 字数、卡片数，服务端日志同时打印。
- 外部口径放在提示词前段，**JSON 输出格式要求固定在后段并声明优先级**，防止外部文档改掉输出契约。
- 真实工程实测：技能 891 字 / rules 1759 字 / 基线卡片 80 条 / 提示词约 4.9KB。
- 测试：`tests/server/xspec-clarify.test.ts`（10 条）；快速核对脚本 `dev-examples/xspec-clarify-check/check.ts`。

## 四、测试索引

| 范围 | 文件 |
| --- | --- |
| Skill 解析/检索/prompt | `tests/packages/skill-runtime.test.ts` |
| Runtime 加载/预算/恢复/进度/资源 | `tests/studio/skills/runtime.test.ts` |
| 安全边界 | `tests/studio/skills/security.test.ts` |
| Skill 磁盘扫描 | `tests/server/skills-provider.test.ts` |
| 内置 Skill 与工具对齐 | `tests/server/builtin-skills.test.ts` |
| 工作区工具 | `tests/server/workspace-tools.test.ts` |
| 运行事件 / `/runs` / 产物预览 | `tests/server/runs.test.ts` |
| intake 分析口径（技能/知识） | `tests/server/xspec-clarify.test.ts` |
| 外部 CLI 适配 | `tests/server/agent-cli.test.ts` |
| 文档解析（文本/结构化） | `tests/packages/document-parser.test.ts` |
| 文档解析（Office/PDF） | `tests/packages/document-parser-office.test.ts` |
| workspace-core | `tests/packages/workspace-core.test.ts` |
| package 边界与消费者 | `tests/packages/package-boundary.test.ts` |
