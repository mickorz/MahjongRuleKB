# Batch 3 技术设计：Proposal 并发写入安全

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Batch3并发写入安全启动评审意见.md`
- 状态：**设计稿，待确认后按 §7 分批实施**（评审要求「先做技术设计，不要立即大规模改代码」）
- 范围冻结（评审 §5）：编号锁 / 唯一 tmp / revision CAS / 真双进程测试；**不做** Apply Intent、Execution Journal、SQLite、Worker、Intake 目录调整

## 1. 三个问题必须分开解决

| # | 问题 | 现象 | 只解决它的手段 |
| --- | --- | --- | --- |
| 1 | 编号竞争 | 两个进程都拿到 `PR-001` → 后者覆盖前者 | **编号分配与写入在同一临界区**（全局写锁） |
| 2 | 临时文件竞争 | 两个进程写同一个 `PR-001.json.tmp` → 内容交错 / rename 失败 | **唯一 tmp 名 + `wx` 独占创建** |
| 3 | 更新覆盖 | A 改正文、B 改状态，都从 revision=1 出发 → A 的修改静默消失 | **revision CAS** |

三者正交：只加锁没 CAS，串行化了但仍会「后写覆盖前写」（用户拿到旧页面提交）；只加 CAS 没锁，编号仍会撞。**必须三件一起**。

## 2. 锁：单写入者模型（全局一把写锁）

```
<kbRoot>/.rule-studio/proposals/.write.lock
```

### 2.1 语义

| 项 | 决定 |
| --- | --- |
| 粒度 | **one lock per kbRoot**（评审取舍：先正确，后谈吞吐）。不做编号锁 + 单提案锁，避免锁顺序与死锁 |
| 加锁范围 | 单个 store 操作的临界区（创建 / 更新 / 状态迁移），**不跨操作持锁**，不做可重入 |
| 读 | 不加锁。原子 rename 保证读到的永远是完整旧版或完整新版 |
| 等待 | `LOCK_WAIT_MS = 3000`（提案写是毫秒级；比状态锁的 2000ms 略宽），轮询 25ms |
| 超时 | 抛 `ProposalConflictError("提案库被其它进程锁住，等待超时")` —— 明确失败，不静默跳过 |
| 归属 | `{ owner: uuid, pid, at }`；释放时**核对 owner 再删**（A 超时后被 B 接管，A 醒来不能删 B 的锁） |

### 2.2 过期锁回收（Windows 下最容易写错的地方）

判定「持有者已死」只有两条路径，**都不按时间抢活跃进程**：

| 现场 | 判定 |
| --- | --- |
| 能读出 `{owner,pid}`，`process.kill(pid,0)` 抛错 | 已死 → 接管 |
| 能读出 `{owner,pid}`，pid 存活 | **等待**（哪怕 `at` 很旧）。活进程可能只是卡在一次写里 |
| 读不出内容（`open` 与 `write` 之间的空窗） | 看文件 mtime：> `LOCK_INIT_GRACE_MS = 1000` 才算残锁 → 接管；否则继续等 |

接管前**再读一次 owner**，与判死时的快照不一致就不删（防「判死 → 别人已接管 → 我们把新锁删了」）。

这套逻辑在 `intake/status/store.ts` 里已经跑过（Batch 5.1 的 P1-4 就是修这个），有 3 条用例覆盖。

### 2.3 PID 重用：刻意选「安全失败」而不是「猜」

跨平台可靠地判断「这个 PID 还是不是当初那个进程」需要进程启动时间：

- Linux：`/proc/<pid>/stat` 第 22 字段
- macOS：`ps -o lstart=`
- Windows：`Get-Process` / WMI，Node 无内置 API

代价大且平台分叉。**取舍**：PID 被重用时锁会被判成「活着」→ 等到 `LOCK_WAIT_MS` → 返回 conflict 错误，由人 `rm .write.lock` 处理。

理由：最坏结果是「一次写入失败 + 一条明确错误」，而不是「两个进程同时写坏提案库」。数据安全优先于可用性。锁内容里的 `at` 只用于诊断，不参与判死。

### 2.4 要不要引第三方锁库？（评审要求评估）

| 方案 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- |
| A. 复用仓库已有实现，抽成 `packages/workspace-core/src/file-lock.ts` | 零依赖（仓库只有 yaml+zod）；逻辑已在状态锁上验证；行为可测可控 | 需要自己维护 | **推荐** |
| B. `proper-lockfile` 等库 | 开箱即用、生态成熟 | 破坏零依赖；其 stale 判定同样基于 mtime 心跳，Windows 语义仍要我们自己验证；多一层传递依赖 | 不采用 |
| C. 系统级文件锁（`flock`/`LockFileEx`） | 内核保证、无残锁 | Node 无跨平台 API（需原生模块）；网络盘/容器语义不同 | 不采用 |

**A 的落法**：把 `status/store.ts` 里的 `acquireLock/releaseLock` 抽到 `workspace-core/file-lock.ts`（参数化锁文件名与等待时长），状态锁与提案锁共用同一份实现。这样只有一份「过期锁回收」代码，改一次两处受益。**这条是 3.1 的可选项**：若想缩小本批 diff，也可以先复制一份到 `proposals/lock.ts`，抽公共实现放到 Batch 4 之前做。我按「先抽」评估过：改 2 个文件 + 3 条既有用例不动，风险低。

## 3. 唯一临时文件

```
PR-001.json.<pid>.<8位随机>.tmp      ← 与目标同目录（rename 必须同卷）
```

流程：

```
持锁
  → open(tmp, "wx")            ← 独占创建，名字冲突就换随机后缀重试（最多 3 次）
  → 写完整 JSON（一次 writeFileSync）
  → rename(tmp, target)        ← 提交点
  → 失败：删 tmp，原 JSON 不动
  → 放锁
```

**不复用 `workspace-core/writeJsonAtomic`**：它先把 target rename 成 `.bak`，再 rename tmp→target，中间存在「正式文件缺失」窗口；`readProposal` 也不走 `readJsonRecover`。提案库要求「任何时刻磁盘上要么旧完整版、要么新完整版」，所以直接 `rename(tmp → target)`（POSIX 原子；Windows 会覆盖目标，需 `EPERM/EBUSY` 重试 3×20ms）。

**清理**：`listProposals` 已过滤 `.tmp` 结尾（新名字仍匹配）；另加 `sweepProposalTemps(kbRoot)` 在服务启动时删掉超过 10 分钟的 `.tmp`（正在写的进程持有锁，10 分钟足够长）。不入库、不参与编号分配（`nextProposalId` 的正则只认 `PR-\d{3}\.json`）。

## 4. revision 与 CAS

### 4.1 数据兼容

```ts
interface StoredProposal {
  // …原有字段
  revision?: number;   // 新增，可选：旧文件没有
}
```

- 读：`normalizeProposal(raw)` → `revision ?? 0`，其它字段原样（**不改旧 JSON，不写回**）
- 写：统一 `revision = 当前 + 1`，写成数字字段
- 状态机测试的 19 条不受影响（它们只断言 status/path/错误码）

### 4.2 唯一写入口（评审 §5 的收口要求）

`proposals/store.ts` 新增两个写 API，其它模块（`create/approve/apply/edit-body`、`proposals-api`）**不再直接碰 fs**：

```ts
// 创建：编号分配 + 写入在同一临界区
createStoredProposal(kbRoot, input: NewProposalInput): StoredProposal

// 更新：锁内重读 → CAS → updater → revision+1 → 原子提交
updateProposal(
  kbRoot: string,
  id: string,
  expectedRevision: number | undefined,
  updater: (current: StoredProposal) => StoredProposal | UpdateRejection,
): UpdateResult
```

`UpdateResult`：

```ts
| { ok: true; proposal: StoredProposal }
| { ok: false; reason: "not_found" }
| { ok: false; reason: "revision_conflict"; current: StoredProposal }
| { ok: false; reason: "rejected"; error: string }   // updater 主动拒绝（状态机不允许）
```

`expectedRevision === undefined` 的行为：用锁内刚读到的 revision 作为期望值（等价于「基于最新版更新」，即当前语义）。**这样 19 条既有用例与所有老客户端行为不变**，只有显式传 revision 的调用方获得严格 CAS。

业务层改造点（每个都只是把「读 + 判断 + 写」换成一次 `updateProposal`）：

| 模块 | 现在 | 改成 |
| --- | --- | --- |
| `create.ts` | `nextProposalId()` + `writeProposalAtomic()` | `createStoredProposal()`（编号在锁内分配） |
| `edit-body.ts` | 读 → 校验 ready → 写 | `updateProposal(…, expected, cur => 校验后返回新对象)` |
| `approve.ts` | 读 → `canApprove` → 写 | 同上（可带 `expected` 绑定用户审核的版本） |
| `apply.ts` | 读 → 校验 → 应用 → 写回（含两处失败标记） | 同上；**注意**：应用有外部副作用（写规则文件），保留「先算内容、后写提案」的次序，本批不引入 Apply Intent |

### 4.3 HTTP 契约（增量、可选）

| 接口 | 增量 | 冲突响应 |
| --- | --- | --- |
| `GET /api/proposals/:id/body` | 响应加 `revision` | — |
| `POST /api/proposals/:id/body` | 接受可选 `expected_revision` | 409 `{ error: "revision_conflict", current_revision, current_body }` |
| `POST /api/proposals/:id/approve` | 接受可选 `expected_revision` | 同上 |
| `POST /api/proposals/:id/apply` | 接受可选 `expected_revision` | 同上 |

规则：**不传 = 老行为**（不校验），传了 = 严格 CAS。既有前端不改也不会坏；改了才有「拿旧页面提交会被拒」的保护。

## 5. 六组双进程测试

### 5.1 脚手架

Node v24 可直接执行 `.ts`（仓库已有 `node apps/cli/src/validate.ts` 的先例），所以子进程用：

```
spawn(process.execPath, ["tests/server/fixtures/proposal-worker.ts", "create", kbRoot, JSON.stringify(payload)])
```

worker 只做「调 store API + 把结果 JSON 打到 stdout」，`exitCode` 表达成功/失败。父进程用 `Promise.all` 起 2–3 个真进程，读各自 stdout 断言。

并发编排不用「碰运气同时命中」：worker 支持 `--wait-file <path>`（父进程 touch 后一起开始），避免测试偶发变成串行而假通过。

### 5.2 验收矩阵（评审 §4 原文 → 可执行断言）

| 用例 | 编排 | 断言 |
| --- | --- | --- |
| **B3-1 编号竞争** | 2 进程同时 `create`（wait-file 同步起跑） | 两个 `id` 不同；磁盘上两个提案都在；`listProposals()` 恰好 2 条 |
| **B3-2 同文件更新** | 2 进程同时改同一提案的**不同字段**（A 正文 / B approved_by） | 两个字段都留下（串行化 + 锁内重读）；最终 revision = 起始 + 2 |
| **B3-3 CAS 冲突** | 2 进程都带 `expected_revision = 1` 改同一提案 | 只有一个成功；另一个 `revision_conflict` 且 `current_revision === 2`；磁盘正文是成功者的内容 |
| **B3-4 不同文件更新** | 2 进程改不同提案 | 都成功；两文件各自 revision+1；无 `revision_conflict` |
| **B3-5 锁异常退出** | 进程 A 拿锁后写好自己的 pid 再 `SIGKILL`，B 随后写入 | B 在 `LOCK_WAIT_MS` 内接管并成功；A 的临时文件不残留污染 |
| **B3-6 临时文件异常** | A 创建 tmp 并写入一半后 `SIGKILL`（不 rename） | 原 `PR-001.json` 内容不变；`listProposals()` 不把 tmp 当提案；B 能继续正常写入；`sweepProposalTemps` 能清掉它 |

补充用例（不占批次名额，但必须有）：
- 锁内 updater 抛错 → 不落盘、revision 不变、锁已释放（回归防护）
- `expectedRevision` 不传 → 走兼容路径（等价旧行为）
- 旧提案（无 revision 字段）读取 → `revision = 0`，一次更新后写回 `1`
- **Windows 真机**：以上全部在 Windows 下跑（`npm test`，不 mock 文件系统）

### 5.3 时间预算

6 组 × 2–3 进程 × 毫秒级写 → 本地预计 +6–10s。单条 timeout 设 30s，避免慢机抖动误判。

## 6. 风险与取舍

| 风险 | 处理 |
| --- | --- |
| 加锁后每次写入多 1–3ms | 可接受（提案是人工节奏操作，不是热路径） |
| 进程持锁时被 SIGKILL | 锁残留；下个进程按 §2.2 判死接管（pid 死 → 秒级恢复） |
| PID 重用导致锁不回收 | 刻意安全失败（§2.3），错误信息提示手工删锁 |
| Windows `rename` 覆盖失败（EPERM） | 重试 3×20ms，仍失败则报错（不静默） |
| 旧提案无 revision | 读时补 0，首次写升级；不写迁移脚本 |
| 加锁范围扩大导致死锁 | 单锁 + 不跨操作持锁 + 不嵌套调用 store 写 API（`apply` 内不调 `updateProposal` 再嵌套） |

## 7. 分批实施（每批独立验收、独立 commit）

| 批 | 内容 | 验收 | 改动面 |
| --- | --- | --- | --- |
| **3.1** | 抽 `workspace-core/file-lock.ts`（可选）+ `proposals/lock.ts` + 唯一 tmp + 写入口收口到 `store.ts`（`createStoredProposal` / `updateProposal` 骨架，CAS 先按 undefined 走兼容） | 现有 19 条 + 全量绿；`atomic-write`（B3-6 基础）用例 | `proposals/store.ts`、4 个业务模块、`workspace-core` |
| **3.2** | 编号分配进临界区（`createStoredProposal` 真用锁） | B3-1 | 小 |
| **3.3** | revision 字段 + CAS（`expectedRevision` 生效）+ 4 个业务模块改用 `updateProposal` | B3-2 / B3-3 / B3-4 + 三个补充用例 | 中 |
| **3.4** | 双进程测试全套 + `sweepProposalTemps` | B3-5 / B3-6 收口，Windows 真机 | 新增测试与 fixture |
| **3.5**（可选） | HTTP 层可选 `expected_revision` + GET body 返回 revision + 前端回传 | 409 `revision_conflict` 用例；不传时行为不变 | `proposals-api.ts`、`intake/routes.ts`、步骤 3 页面脚本 |

3.1 先不启用严格 CAS，是为了让「并发安全」和「契约变更」分开验收——本批最大风险是锁本身写错，不该和 HTTP 契约混在一起排查。

## 8. 本批不做（评审 §5）

Apply Intent、Execution Journal、SQLite、Worker、Intake 目录调整、运行时调度。应用节点的崩溃窗口仍按 `intake-node-runtime-解耦评估.md` v1.4 留给 Batch 4。
