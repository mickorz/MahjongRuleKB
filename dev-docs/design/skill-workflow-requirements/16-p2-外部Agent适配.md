# P2-16 外部 Agent CLI 或 MCP 适配


## 状态（2026-12-02）：完成

- 实现：`apps/web/src/workflow/agent-cli.ts`（`prepareAgentCli` / `parseAgentCliLine` / `runAgentCli`）
- 能力：目录受限、环境变量白名单（KEY/TOKEN/SECRET 类一律不传）、超时与 AbortSignal 取消真杀进程、产物必须落在授权产出目录、无 result 事件判失败
- 测试：`tests/server/agent-cli.test.ts`（8 条，含假 CLI 端到端）
- 未做：MCP / HTTP 服务适配（需求为「至少一种外部运行时」，CLI 已完成）；等确认具体外部 Skill 后按同一接口扩展

## 目标

在内部 Markdown Skill Runtime 已经稳定、安全、可恢复的基础上，按需对接 Pi、Claude Code、OpenCode 或 MCP 服务。

## 需求

- 以 adapter 隔离外部运行时协议，统一输入、输出、事件、超时、取消、审计和工作区访问权限。
- 对 CLI 模式显式提供受限工作目录与可读取的 Skill 目录，不将整个工作区或凭据自动暴露给子进程。
- 仅在外部 Runtime 支持时实现暂停恢复；不支持时明确标记不可恢复或采用可重入阶段，不伪造恢复成功。
- 对 MCP 或 HTTP 服务使用 Schema 校验、认证配置适配、超时和错误映射。

## 验收

- 至少完成一种经确认的外部运行时端到端适配。
- 外部适配不能绕过内部工具白名单、工作区边界、事件审计和正式规则审批流程。

## 不包含

- 不为尚未确定的 CLI 预建多套适配器。
