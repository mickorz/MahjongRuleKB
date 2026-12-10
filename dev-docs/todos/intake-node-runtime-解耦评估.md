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
| v1.4 | 2026-12-02 | 澄清 B2 反例 3 与判定表冲突：`beforeSha256 === null`（新建文件）时删除/缺失无法区分「尚未写入」与「写后被删」，**接受 `retryable`**；反例 3 改用原本存在的目标文件（`beforeSha256 != null`）。新增 §九 进度：Batch 2 已完成 |
| v1.3 | 2026-12-02 | 按第一阶段验收评审修 5.5 崩溃窗口：现实现「先写目标文件、后落 `applied_sha256`」导致 SIGKILL 后拿不到期望 hash，v1.2 的 B2 无法达成 `completed`。新增 **Apply Intent**（写目标文件前先持久化意图）作为 Execution Journal 最小实现，恢复三态判定改用「磁盘 hash vs before/expected」；明确 B2 目前只是场景，第四阶段必须落成自动化用例 |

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

此时「状态说没完成」和「产物其实已写入」矛盾。**只能以产物为准。**

#### 崩溃窗口（v1.3 必读）

现有 `applyProposal()` 的顺序是：写目标文件 → 拿到 `appliedSha256` → 写回提案 `applied_sha256` / `status`。
若 SIGKILL 落在「目标文件已写、提案未写回」之间，磁盘已更新但提案里**没有** `applied_sha256`。
按 v1.2 的规则「拿不到 applied_sha256 → needs_review」，B2 要求的 `completed` 永远达不成。

**修正：写目标文件之前先持久化一次「应用意图」（Apply Intent）。**

```ts
interface ApplyIntent {
  transactionId: string;      // 本次应用的唯一标识
  proposalId: string;
  targetPath: string;         // 相对工作区
  beforeSha256: string | null; // 写入前目标文件的 hash（新建为 null）
  expectedAfterSha256: string; // 内容已生成，写前就能算出
  createdAt: string;
}
```

执行顺序（不可调换）：

```
生成目标内容
    ↓
计算 expectedAfterSha256
    ↓
持久化 ApplyIntent          ← 这一步之后崩溃也能判定
    ↓
原子写入目标文件
    ↓
写回 proposal.applied_sha256
    ↓
proposal.status = applied
    ↓
标记 Intent 完成（或归档）
```

恢复判定（只比磁盘 hash 与 Intent）：

| 磁盘实际 hash | 判定 | 动作 |
| --- | --- | --- |
| == `expectedAfterSha256` | `completed` | 补写提案 `applied_sha256` / `status = applied`，**不重写文件** |
| == `beforeSha256`（或文件不存在且 before 为 null） | `retryable` | 重新应用（幂等：先重新生成 Intent） |
| 两者都不匹配 | `needs_review` | 禁止自动重试，等人工 |
| 没有 Intent | `retryable` | 说明还没开始写，安全重来 |

**Apply Intent 属于 Execution Journal，不进 `task-status.json`**——它是执行历史，不是业务状态（见 §1 持久化三分）。存放位置建议 `<kb>/.rule-studio/journal/<transactionId>.json`，完成后保留（审计用），不在恢复路径上删除。

#### 与 `applied_sha256` 的关系

`applied_sha256` 仍是**提案**的业务事实（这张卡现在对应哪个文件版本）；Intent 是**执行**事实（这次应用走到哪一步）。两者都在场时以磁盘 hash 为准，Intent 提供期望值，`applied_sha256` 用于事后审计与二次应用保护。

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

**B2. 5.5 中途强杀（v1.3：从「可选场景」升级为第四阶段必做自动化用例）**
- 在 `applyRuleProposal` 写完目标文件、尚未写回提案 `applied` 时 `SIGKILL`
- 重启后断言：磁盘 hash == Intent.expectedAfterSha256 → 判定 `completed`，补状态且**不重复写文件**
- 反例 1：目标文件在写入前被杀（hash == beforeSha256）→ 判定 `retryable`，重跑一次成功
- 反例 2：目标文件被第三方改成别的 sha256 → 判定 `needs_review`，不自动重试
- 反例 3：**原本存在的目标文件**（`beforeSha256 != null`）被第三方删除 → `needs_review`
- 边界（v1.4 澄清）：新建文件（`beforeSha256 === null`）写后被删，与「尚未写入」在磁盘上不可区分 → **接受 `retryable`**（重放一次，结果幂等）；要区分就得另存证据（如目标目录的写入标记），不做
- 注意：B2 目前只在任务书里，**不是已落地的回归测试**；第四阶段必须先把它写成用例再谈 Runtime 完成

## 八、不在本轮范围

- 继续拆 Intake 目录（3.2 / 4.1 保持无独立目录，它们确实没有逻辑）。
- URL 路由表搬离 `app.ts`（评审 §4 结论：保持 app.ts 唯一真源，其他模块只提供处理器）。
- 引入 SQLite / Worker / Durable Execution 框架：先由 §7 实验暴露卡点，再据此决策。

## 九、进度

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| Batch 2.1 存储上移 | 完成 | `apps/web/src/proposals/store.ts` |
| Batch 2.2 创建上移 | 完成 | `proposals/create.ts`；5.2 不再 import `proposals-api` |
| Batch 2.3 批准/应用上移 | 完成 | `proposals/{approve,apply}.ts`；节点只留 STATUS_KEY + re-export |
| Batch 2.4 正文编辑上移 | 完成 | `proposals/edit-body.ts`；HTTP 适配留在 `intake/routes.ts` 与 `proposals-api.ts` |
| Batch 2.5 结构契约 | 完成 | `tests/server/proposals-boundary.test.ts` 四条契约 + 5.2/5.3 回归用例 |
| Batch 3.1 公共锁 + 唯一 tmp + 写入口 | 完成 | `workspace-core/file-lock.ts`（锁协议 v1.1）；`proposals/store.ts` 统一写入口 |
| Batch 3.1.1 | 完成 | Takeover 仲裁修复 + Apply 跨进程互斥 + 目标文件唯一 tmp + HTTP `expected_revision` 校验 |
| Batch 3.2–3.5 | 未启动 | 编号并发 / CAS 双进程 / 六组测试 / HTTP revision 契约（3.5 的校验与 GET revision 已随 3.1.1 提前做掉） |
| Batch 4 Runtime 解耦验证 | 未启动 | 含 Apply Intent 与 B2 自动化用例 |
