# P0-04 通用 Agent 协议与执行事件


## 状态（2026-12-02）：完成

- 实现：沿用 `packages/studio-runtime/src/assistant/runtime.ts` 的 `RuntimeEvent` + `onEvent`；新增 `skill_loaded` / `skill_failed` / `skill_step` / `skill_resource_read`
- 事件持久化：`apps/web/src/skill-events.ts`（`.rule-studio/assistant/runs/<RUN-ID>/{events.jsonl,run.json}`，先落盘后推送，带递增 sequence；`run_started` / `run_completed` / `run_failed` 由记录器自动补齐）
- 模型请求事件：`runtime.ts` 的 `callModel` 发 `llm_request_started` / `llm_request_completed`（轮次、耗时、本轮工具数）
- 断线续读：`GET /api/assistant/runs/<id>/events?after=N`（按 sequence 拿增量）
- 测试：`tests/server/runs.test.ts`、`tests/studio/skills/runtime.test.ts`
- 未抽独立 `agent-protocol` 包（见 P0-01 审计结论）；`ToolResult.context` 改为可选以容纳文件类工具。

## 目标

复用或抽取当前 Assistant 的通用通信契约，使 Skill、工作区工具和现有麻将工具使用同一套 Tool Call 与运行事件模型。

## 需求

- 冻结并复用 ToolSpec、ToolCall、ToolResult、ChatMessage、ExecutionContext 与 Runtime Event 公共定义；麻将专用工具留在领域层。
- 定义有序执行事件：`run_started`、`llm_request_started`、`llm_request_completed`、`tool_started`、`tool_completed`、`tool_failed`、`waiting_user`、`runtime_resumed`、`run_completed`。
- 每个事件包含 run ID、递增 sequence、时间、关联 tool call、耗时和可安全展示的摘要。
- 事件先持久化后推送；持久化实现可复用 JSONL，接口不绑定数据库。
- 记录实际工具结果与 Provider 调用情况；禁止记录或展示模型隐藏推理。

## 验收

- 现有 Assistant 工具调用可产生完整有序事件。
- 浏览器或 SSE 订阅端可按 sequence 断线续读。
- 契约不依赖具体 Provider、麻将规则或 Web 页面。

## 不包含

- 不在本需求重写 Provider。
- 不强制立即创建独立 `agent-runtime` package；以 P0-01 审计结论为准。
