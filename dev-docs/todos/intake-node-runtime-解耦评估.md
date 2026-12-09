# Intake Node Runtime 解耦评估（下一阶段任务书）

来源：`dev-docs/design/2026-12-02-Intake任务状态Batch5.4评审意见.md` §2 / §3 / §6
状态：**未启动**。本轮 Intake 目录结构已冻结（Batch 5.1–5.4 收口），不再为目录完整性拆文件。

## 一、要回答的三个问题

| # | 问题 | 判据（能答"是"才算通过） |
| --- | --- | --- |
| 1 | 节点能不能脱离 HTTP 独立运行？ | 每个节点导出「纯业务函数 + 结果类型」，HTTP 只在 `intake/routes.ts`；能用 20 行脚本直接调 1.4 确认 / 2.2 提取 / 5.4 批准 |
| 2 | Workflow 能不能脱离当前 Agent Session？ | 五步推进不依赖 `createWorkbenchServer` 的进程内状态；同一工作区可由 CLI 或后台 worker 继续推进 |
| 3 | 任务中断后能不能通过持久化状态恢复？ | 进程被杀后重跑，能从 `task-status.json` 的 subs/activeRun 判断「该重跑哪一段」，不需要人点 |

## 二、已知不满足的地方（评估起点）

1. **节点与 HTTP 耦合**（评审 §2.1）：`4-approve/proposalApprove`、`5-apply/proposalApply` 直接把 `ServerResponse` 当参数；`routes.ts` 里 1.x 的处理器也是 `(res, kbRoot, body)` 形态。Extraction 节点已经是「纯结果 + 上层转 HTTP」，两者不一致。
2. **通用 API 反向依赖 Intake**（评审 §2.2）：`proposals-api.ts` 为了 approve/apply 去 import `intake/step-5-proposals/*`。长期应改成 `proposals/{store,create,approve,apply}`，intake 节点调用它。
3. **并发写入安全**（评审 §3，技术债）：
   - `nextProposalId` 是「读 → 找最小空号 → 写」，没有分配锁，两个执行入口会抢同一个 `PR-001`。
   - `writeProposalAtomic` 用固定 `.tmp` 名，并发写同一提案会互相踩。
   - 修复方向：编号分配走 `workspace-core/atomic` 的锁 + 单调递增（或先建占位文件再改名），tmp 名带 pid/随机后缀。

## 三、建议顺序（每步都能独立验收）

1. **纯业务函数化**（低风险，纯重构）：nodes 全部改成 `(kbRoot, input) => Result`，HTTP 适配集中到 `intake/routes.ts#*Route`。判据：`grep -r "ServerResponse" apps/web/src/intake` 只出现在 `routes.ts`。
2. **提案能力上移**：`proposals-api.ts` 拆成 `proposals/{store,create,approve,apply}`；`proposals-api.ts` 只做 HTTP 适配；intake 节点改为调用 `proposals/*`。判据：`apps/web/src/proposals/*` 不 import `intake/`。
3. **并发写入安全**：编号分配加锁 + tmp 名唯一；补「两个进程同时创建提案」的用例。
4. **Runtime 解耦评估结论**：用一个 20 行 CLI 脚本跑 1.4→2.2→5.4，记录卡点；据此决定是否需要 Durable Execution（Pi agentic workflow 那条线）。

## 四、不在本轮范围

- 继续拆 Intake 目录（3.2 / 4.1 保持无独立目录，它们确实没有逻辑）。
- URL 路由表搬离 `app.ts`（评审 §4 结论：保持 app.ts 唯一真源，其他模块只提供处理器）。
