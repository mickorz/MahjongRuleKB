# Intake Node Runtime 解耦评估（下一阶段任务书）

来源：
- `dev-docs/design/2026-12-02-Intake任务状态Batch5.4评审意见.md`（§2/§3/§6，v1.0 依据）
- `dev-docs/design/2026-12-02-NodeRuntime解耦任务书评审意见.md`（v1.1 修订依据：三条技术判据）

状态：**未启动**。本轮 Intake 目录结构已冻结（Batch 5.1–5.4 收口），不再为目录完整性拆文件。

## 修订记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1.0 | 2026-12-02 | 初稿：三问 + 三项已知缺口 + 四步顺序 |
| v1.1 | 2026-12-02 | 按评审意见修订三条技术判据：①恢复改四态、禁止「见 interrupted 就重跑」；②CLI 实验拆成 Node Smoke 与 Workflow E2E；③并发安全补「更新覆盖」与双进程测试。新增 §2 目标（Workflow 独立执行单元）与 §3 持久化三分（Status / Journal / Artifacts） |
| v1.2 | 2026-12-02 | 补 5.5 应用节点的恢复语义（产物 + 应用记录确定性判断，不确定即 `needs_review`）；E2E 增加「5.5 中途强杀」用例；明确第一阶段（Node 去 HTTP 化）范围与唯一验收判据 |

## 一、目标（不是「让节点脱离 HTTP」）

**让业务 Workflow 成为一个独立于 Web Server 与 Agent Session 的执行单元**，可被 Web / CLI / Agent / 后台 Worker 共同调用。

```text
调用入口        Web / CLI / Agent / API
Workflow Runtime 调度 / 执行 / 超时 / 重试 / 恢复
业务 Nodes       Upload / Extract / Proposal
持久化层         Task Status / Execution Journal / Artifacts
```

### 持久化三分（关键，别混）

| 文件/目录 | 回答什么问题 | 不负责 |
| --- | --- | --- |
| `task-status.json`（已有） | 业务任务**现在**是什么状态（12 节点 subs、progress、activeRun） | 执行日志、产物内容 |
| Execution Journal（待建） | Runtime **执行过哪些动作**（run 记录、尝试次数、每次的输入摘要与结论） | 业务状态、产物内容 |
| Artifacts（已有：extraction.json / proposals / sources） | 每个节点产生的**实际结果** | 任务状态、执行历史 |

三者不能互相兼任——这是以后决定是否引入 SQLite / Worker / Durable Execution 的前提。

## 二、要回答的三个问题

| # | 问题 | 判据（能答"是"才算通过） |
| --- | --- | --- |
| 1 | 节点能不能脱离 HTTP 独立运行？ | 每个节点导出「纯业务函数 + 结果类型」，HTTP 只在 `intake/routes.ts`；Node Smoke 脚本能直接调 1.4 / 2.2 / 5.4 |
| 2 | Workflow 能不能脱离当前 Agent Session？ | 五步推进不依赖 `createWorkbenchServer` 的进程内状态；同一工作区可由 CLI 或后台 worker 继续推进 |
| 3 | 任务中断后能不能通过持久化状态恢复？ | 见 §3：Runtime 依据四态**判断下一步该做什么**，而不是见到 `interrupted` 就自动重跑 |

## 三、恢复语义：四态，禁止无脑重跑

中断后每个节点只有四种结论：

| 状态 | 含义 | 谁决定 |
| --- | --- | --- |
| `completed` | 已完成，不再执行（产物在，且与输入一致） | Runtime 按产物推导 |
| `interrupted` | 执行中断，**等待恢复判断**（不是"待重跑"） | Runtime 记录 + 人工/策略 |
| `retryable` | 可以安全重试（幂等、无不确定副作用） | Runtime 按节点声明的幂等性 |
| `needs_review` | 存在不确定副作用，必须人工检查 | Runtime 判定后挂起 |

按节点的副作用分类（**必须写进节点声明，不能靠猜**）：

| 节点 | 中断后处理 | 依据 |
| --- | --- | --- |
| 1.4 确认基线 | 检查产物（manifest / sourcePath / baseline.json）→ 幂等恢复（`retryable`） | Batch 5.1 已实现幂等 |
| 2.2 AI 提取 | 有 extraction 且源 hash 未变 → `completed`；有产物但源已改 → `needs_review`；无产物 → `retryable`（重跑要花钱，默认问人） | `shared/source#extractionStillValid` |
| 5.4 人工批准 | **必须保留人工授权**：中断后回到 `ready` 等批，绝不能自动批准 | 批准是人的签字，不是可重试动作 |
| 5.5 应用 | 检查**实际产物**与**应用记录**：产物已写入且与提案内容一致 → `completed`；产物未写入 → `retryable`；两者不一致或无法判定（写到一半、配置被合并不完全）→ `needs_review` | 应用有业务副作用（规则卡、config.yaml），「状态显示 running」不代表没写成功 |

**硬约束**：Runtime 不得因为「进程活着/死了」或「状态是 running」就自动重放带人工语义的节点（5.4 / 5.5）。

### 5.5 特别说明：状态与产物必须分开判断

```
执行 5.5 → 规则卡已写入 → SIGKILL → task-status 仍是 running → 重启
```

此时「状态说没完成」和「产物其实已写入」矛盾。**只能以产物为准**：
- 目标文件存在且目标 sha256 == 本次写入的 sha256（`applied_sha256` 已在提案里）→ `completed`，补状态不重放
- 目标文件不存在（或仍是旧内容）→ `retryable`
- 目标文件被改过 / 只有部分条目写入 / 拿不到 `applied_sha256` → `needs_review`，禁止自动重试

判定依据来自两处，缺一不可：提案记录的 `applied_sha256` + 磁盘上的实际文件。

## 四、已知不满足的地方（评估起点）

1. **节点与 HTTP 耦合**（评审 §2.1）：`4-approve/proposalApprove`、`5-apply/proposalApply` 直接把 `ServerResponse` 当参数；`routes.ts` 里 1.x 的处理器也是 `(res, kbRoot, body)` 形态。Extraction 节点已经是「纯结果 + 上层转 HTTP」，两者不一致。
2. **通用 API 反向依赖 Intake**（评审 §2.2）：`proposals-api.ts` 为了 approve/apply 去 import `intake/step-5-proposals/*`。长期应改成 `proposals/{store,create,approve,apply}`，intake 节点调用它。
3. **并发写入安全**（评审 §3，技术债，重构前就有）——**两类问题都要解决，唯一 tmp 名只解决一半**：
   - **编号分配**：`nextProposalId` 是「读 → 找最小空号 → 写」，无分配锁，两个入口会抢同一个 `PR-001`。
   - **更新覆盖**：`writeProposalAtomic` 用固定 `.tmp` 名，并发写同一提案会互相踩；且没有 revision CAS，A 的更新会被 B 静默覆盖（丢失写入）。
   - 方向：创建走「分配锁 / 原子占位 → 唯一 PR ID → 唯一 tmp → 原子提交」；更新走「读 revision → 改 → CAS 校验 → 原子提交」。
   - 验证：**真双进程测试**（fork/spawn 两个进程），不用 Promise 并发模拟。

## 五、第一阶段（Node 去 HTTP 化）范围与验收

**唯一判据**

```bash
grep -rn "ServerResponse" apps/web/src/intake
# 预期：只匹配 intake/routes.ts
```

**范围**：节点导出 `(kbRoot, input) => Result`；HTTP 适配只在 `intake/routes.ts`。

**不要顺手改**（评审明确）：
- Intake 目录结构（冻结）
- Task Status Schema
- Extraction 业务逻辑
- 提案状态机
- `app.ts` 的 URL 路由表

**跨工作流通用的提案动作**（approve / apply / edit-body）的 HTTP 适配放在 `apps/web/src/proposals-api.ts`（提案自己的 HTTP 入口），不进 `intake/routes.ts`——否则 `proposals-api` ↔ `intake` 会互相 import 成环。

纯结构重构，行为零变化：`proposals-api.test.ts` 19 条必须全绿。

## 六、建议顺序（每步独立验收）

1. **纯业务函数化**（低风险，纯重构）：nodes 全部改成 `(kbRoot, input) => Result`，HTTP 适配集中到 `intake/routes.ts#*Route`。判据：`grep -r "ServerResponse" apps/web/src/intake` 只出现在 `routes.ts`。
2. **提案能力上移**：`proposals-api.ts` 拆成 `proposals/{store,create,approve,apply}`；`proposals-api.ts` 只做 HTTP 适配；intake 节点改为调用 `proposals/*`。判据：`apps/web/src/proposals/*` 不 import `intake/`。
3. **并发写入安全**：锁 + 唯一 tmp + revision CAS + 双进程用例（见 §4.3）。
4. **Runtime 解耦验证**（见 §7）。

## 七、验收实验：CLI 独立执行 + 强杀恢复

分两类，**不要混成一条链**（评审 §2.2）：

**A. Node Smoke Test**（单节点，各自独立）
- 1.4 确认基线：临时工作区 + 一篇 `_inbox` 原文 → 调纯函数 → 断言 manifest / sourcePath / baseline.json。
- 2.2 提取：注入 fake client → 断言三态事件与 extraction.json。
- 5.4 批准：**用预先构造好的 ready 提案** → 断言 `approved`；再断言对已 `applied` 的提案调用被拒。不得绕过人工批准语义（不能直接 apply 未批准提案）。

**B. Workflow E2E**（完整业务流程，不是三个节点直连）
1. 启动 Workflow（CLI，不经过 HTTP）
2. 依次执行：1.1 上传 → 1.2 判定 → 1.3 命名 → 1.4 确认 → 2.1/2.2/2.3 提取 → 3.1 作答（脚本化答案）→ 5.1 计划 → 5.2 生成 → 5.3 补正文 → 5.4 批准（模拟人工）→ 5.5 应用
3. 在 **2.2 跑到一半**、**5.4 之前** 两个点分别 `SIGKILL`（必做）
4. 重启 Runtime，读持久化状态
5. 断言恢复判定：2.2 有产物→不重跑；5.4 未批准→回到等待人工，不自动批准
6. 继续执行至产物正确（规则卡落盘、提案 `applied`）

**B2. 5.5 中途强杀（可选，建议在 Runtime 实验阶段做）**
- 在 `applyRuleProposal` 写完目标文件、尚未写回提案 `applied` 时 `SIGKILL`
- 重启后断言：判定为 `completed`（以磁盘产物 + `applied_sha256` 为准），**不重复应用**
- 反例保护：把目标文件改成别的 sha256 → 断言判定为 `needs_review`，不自动重试

## 八、不在本轮范围

- 继续拆 Intake 目录（3.2 / 4.1 保持无独立目录，它们确实没有逻辑）。
- URL 路由表搬离 `app.ts`（评审 §4 结论：保持 app.ts 唯一真源，其他模块只提供处理器）。
- 引入 SQLite / Worker / Durable Execution 框架：先由 §7 实验暴露卡点，再据此决策。
