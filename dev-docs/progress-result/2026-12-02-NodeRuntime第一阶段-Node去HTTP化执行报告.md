# Node Runtime 第一阶段执行报告：Node 去 HTTP 化

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-NodeRuntime第一阶段评审意见.md`（v1.1 通过 + 5.5 恢复语义补充 + 第一阶段范围与唯一判据）
- 结果：第一阶段完成；**唯一验收命令在仓库里返回空**（除 `routes.ts` 外无 `ServerResponse`）；全量 **1028 passed / 35 skipped**

## 一、验收

```bash
$ grep -rn "ServerResponse" apps/web/src/intake | grep -v "routes.ts"
（无输出）
```

新增结构测试把这个判据固化：`intake/` 下除 `routes.ts` 外，任何文件出现 `ServerResponse` 或 `node:http` 即失败。

## 二、改了什么（纯结构，行为零变化）

| 节点 | 之前 | 现在 |
| --- | --- | --- |
| 5.3 补槽位 | 已有纯函数 `updateProposalBody` + 节点内 HTTP 包装 | 节点只留纯函数；HTTP 包装移到 `intake/routes.ts`（`proposalBodyGet` / `proposalBodyUpdate`） |
| 5.4 批准 | `proposalApprove(res, …)` 与业务混在一起 | `approveProposal(kbRoot, id, approver?) => ApproveResult`；HTTP 适配在 `proposals-api.ts` |
| 5.5 应用 | `proposalApply(res, …)` 与业务混在一起 | `applyProposal(kbRoot, id) => ApplyResult`；HTTP 适配在 `proposals-api.ts` |

失败结果不再是「直接写响应」，而是数据：

```ts
{ ok: false, httpStatus: 409, error: "not_ready", proposalId, proposalStatus: "applied", hint: "只有 ready 可批准" }
```

`httpStatus` 只是**建议值**，CLI / Agent 按 `error` 自行处理——这就是「节点能脱离 HTTP 独立运行」的最小形态。

## 三、HTTP 适配放在哪，为什么

| 动作 | HTTP 入口 | 理由 |
| --- | --- | --- |
| 1.x / 2.2 / 3.1 / 5.1 / 5.2 / 5.3 | `intake/routes.ts` | intake 自己的 HTTP 层 |
| 5.4 批准 / 5.5 应用 | `apps/web/src/proposals-api.ts` | 这是**跨工作流通用**的提案动作（工作台也调），且 stage 2 会把它们上移到 `proposals/`；放进 `routes.ts` 会让 `proposals-api` ↔ `intake` 互相 import 成环 |

## 四、没动的东西（评审明确禁止）

- Intake 目录结构（冻结）
- Task Status Schema
- Extraction 业务逻辑
- 提案状态机（19 条 `proposals-api.test.ts` 全绿：ready→approved→applied、目标被改 409、基座升级 409、CSRF、404）
- `app.ts` 的 URL 路由表

## 五、任务书同步到 v1.2（评审补充）

- **5.5 恢复语义**：以产物为准，不给「状态说 running」骗。产物已写入且 sha256 == `applied_sha256` → `completed`（补状态、不重放）；产物未写入 → `retryable`；不一致或无法判定 → `needs_review`，禁止自动重试。
- **E2E 增加 B2 用例**（5.5 中途强杀）：在目标文件写完、提案状态未写回之间 `SIGKILL`，重启后断言判定为 `completed` 且不重复应用；反例（目标被改成别的 sha256）断言 `needs_review`。
- 新增「第一阶段范围与验收」一节，把唯一判据和禁止顺手改的清单写死在任务书里。

## 六、环境问题：已在 v1.3 按评审选择处理

工作区里出现了未跟踪的软链 `packages/@pi-agentic-workflow/{core,pi-adapter,storage-jsonl}` → `E:\WorkProjects\pi-agentic-workflow\packages\*`。`tsconfig` 的 `include: ["packages", …]` 会把这些一起检查，而本仓库没有装它们依赖的 `acorn` / `@earendil-works/pi-ai/compat`，于是 `npx tsc --noEmit` 报错。

**评审决定：选 B（tsconfig exclude），不补依赖、不建跨仓库 workspace。** 已落地：

- `tsconfig.json` 的 `exclude` 加 `"packages/@pi-agentic-workflow"`，注明明原因（两个仓库各自负责自己的类型检查）。
- 验收恢复：`npx tsc --noEmit` **零错误**。
- 契约测试锁住范围：`tests/contract/layer-guard.test.ts` 断言 exclude 里有该路径，且仓库源码不允许 `import … @pi-agentic-workflow`（否则 exclude 挡不住，需改成正式 package 依赖）。
- pi-agentic-workflow 侧自行 `npm ci && npm run typecheck`。

## 七、下一步

按任务书顺序：

1. ~~第一阶段：Node 去 HTTP 化~~（本报告）
2. 第二阶段：Proposal 能力上移（`proposals/{store,create,approve,apply}`，消除 `proposals-api` → `intake` 反向依赖）
3. 第三阶段：并发写入安全（编号分配锁 + 唯一 tmp + revision CAS + 双进程测试）
4. 第四阶段：Runtime 解耦验证（CLI 执行 + 两个 SIGKILL 点 + 5.5 强杀可选用例）
