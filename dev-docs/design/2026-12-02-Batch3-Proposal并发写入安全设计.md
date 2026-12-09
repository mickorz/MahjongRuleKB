# Batch 3 技术设计：Proposal 并发写入安全

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Batch3并发写入安全启动评审意见.md`
- 状态：**v1.1 已批准**，按 §7 分批实施（3.1 起）
- 范围冻结（评审 §5）：编号锁 / 唯一 tmp / revision CAS / 真双进程测试；**不做** Apply Intent、Execution Journal、SQLite、Worker、Intake 目录调整

## 修订记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1.0 | 2026-12-02 | 初稿：三个问题正交、单写入者模型、锁库评估、唯一 tmp、revision CAS、六组双进程测试、3.1–3.5 |
| v1.1 | 2026-12-02 | 按 `2026-12-02-Batch3设计稿v1.1评审意见.md` 修锁协议三处：①`pidAlive` 区分 ESRCH/EPERM/未知（只有明确 ESRCH 才算死）；②锁内容用「临时文件 + hard link 原子发布」消除空锁窗口，读不出内容时**不自动接管**（安全失败）；③接管加独立仲裁锁，单一路径删除，删除前重核身份。另加：sweep 必须持锁、`updateProposal` 与外部副作用的边界（apply 不塞进 updater）、磁盘/运行时 revision 分型、编号上限（支持到 9999，超出报错）。确认两项决策：抽 `workspace-core/file-lock.ts`；3.5 纳入本轮（仅后端） |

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
| 实现 | `packages/workspace-core/src/file-lock.ts`，异步（`await`），状态锁与提案锁共用 |

### 2.2 过期锁回收（v1.1 三处修正）

#### (a) pidState：只有 ESRCH 才算死

```ts
type PidState = "alive" | "dead" | "unknown";
process.kill(pid, 0) → 无异常 = alive；ESRCH = dead；EPERM = alive（存在但无权限）；
其它 = unknown → 一律不接管
```

旧实现 `catch { return false }` 把 EPERM 当成死，会把**活着的进程**的锁抢走。v1.1 修正。

#### (b) 锁发布：不留空窗

```
内容写入唯一 tmp ──→ linkSync(tmp, lock)  ← 独占且「出现即完整」
                          │ EEXIST = 有人先发布，正常等待
                          │ 其它错误（FS 不支持 hard link 等）
                          ↓
                    回退 open(wx) + write（退回旧语义，但此时按 (c) 安全失败）
```

因为锁文件出现时内容已完整，「空锁 = 残锁」这个判断不再需要，也就没有「A 挂起、B 误判」的窗口。

**读不出内容（空文件 / 坏 JSON）时：不自动接管**。等满 `LOCK_WAIT_MS` 后抛错，错误信息带锁路径与排查提示（人工确认后删锁）。这是刻意选择：一个不可识别的锁，宁可让人看一眼，也不能猜着删。

#### (c) 接管仲裁：单一路径删除

多个进程同时发现残锁时，用独立仲裁文件 `<lock>.takeover`（独占创建）决出唯一接管者：

```
拿到仲裁 → 重新读取锁内容 → 复核「owner 与判死时的快照一致」且 pidState 仍为 dead
        → 才 unlink 旧锁
        → 释放仲裁
没拿到仲裁 → 老实等待，不参与删除
```

- 复核与删除都在仲裁内完成，杜绝「C 删掉 B 刚建的新锁」。
- 仲裁文件自身残留（接管者崩溃）：mtime 超过 `TAKEOVER_GRACE_MS = 5000` 视为残留可删——仲裁临界区只有几毫秒，5s 足够；即便误删，两个进程都还在仲裁逻辑内、都会重新复核旧锁身份，删除旧锁是幂等的，最终仍只有一个能创建新锁（`wx`/`link` EEXIST）。
- 接管过程异常 → 让等待超时报错，不冒进删除。

这套逻辑是 `intake/status/store.ts` 现有实现的加强版（Batch 5.1 的 P1-4 只修了「不按锁龄抢活进程」与「删前核 owner」），v1.1 补齐 (a)(b)(c) 三点后抽到 workspace-core。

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

**A 的落法（评审已确认，不再是可选项）**：`packages/workspace-core/src/file-lock.ts` 提供

```ts
export type PidState = "alive" | "dead" | "unknown";
export function pidState(pid: number): PidState;
export async function acquireFileLock(file: string, options?: { waitMs?: number; pollMs?: number }): Promise<LockHandle>;
export function releaseFileLock(lock: LockHandle): void;
```

`status/store.ts` 与 `proposals/store.ts` 都改用它，不保留两套实现。锁文件名与等待时长由调用方给（状态锁 2000ms / 提案锁 3000ms）。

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

**清理**：`listProposals` 已过滤 `.tmp` 结尾（新名字仍匹配）；另加 `sweepProposalTemps(kbRoot)`。

**v1.1 修正：sweep 必须在同一把全局写锁内执行**。否则它会删掉别的进程正在写的 tmp（那个进程持锁、tmp 刚创建，mtime 很新——但「10 分钟」是拍的值，锁内执行才是正解）。所以 `sweepProposalTemps` 也 `await acquireFileLock(...)`，删掉 `mtime > 10min` 的 `*.tmp`。

不入库、不参与编号分配（`nextProposalId` 只认 `PR-<数字>.json`）。

## 4. revision 与 CAS

### 4.1 数据兼容（磁盘 / 运行时分型，v1.1）

```ts
/** 磁盘形态：旧文件没有 revision */
interface StoredProposalOnDisk extends Omit<StoredProposal, "revision"> {
  revision?: number;
}

/** 运行时形态：业务代码永远面对确定的数字 */
interface StoredProposal {
  // …原有字段 + revision: number
}
```

- 读：`normalizeProposal(raw: StoredProposalOnDisk): StoredProposal` → `revision ?? 0`，其它字段原样（**不改旧 JSON、不批量迁移**）
- 写：`revision = 当前 + 1`，写成数字字段
- 状态机 19 条不受影响（只断言 status/path/错误码）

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

### 4.2.1 updater 的副作用边界（v1.1，评审 §3.2）

`updateProposal` 的 updater **必须是纯的**：只改传进来的对象、返回新对象或拒绝。副作用（写文件、调模型、发事件）不能塞进 updater。

`apply.ts` 是例外：它要写规则库里的目标文件，属于**外部副作用**，不能当纯 updater 用。

为什么不能「一锁到底」：写目标文件可能耗时（多文件事务），持着提案写锁做慢 IO 会阻塞所有其它提案写入。也不引入 `applying` 中间态（状态机冻结）。

本批采用**两道锁内操作 + 中间副作用**：

```
① 锁内：读 current → canApply → 校验基座快照 → 算出 content（纯计算）
   出锁
② 出锁：applyRuleProposal 写目标文件（慢 IO，不持锁）
   进锁
③ 锁内：updateProposal(①读到的 revision, cur => 标记 applied/failed)
```

- ③ 若返回 `revision_conflict`：说明这期间有人改了提案 → 返回 conflict + 当前版本，不覆盖（目标文件已写的事实要人工核对，本批只如实报错）
- ①→③ 之间的崩溃窗口（目标已写、提案未写回）**本批不修**，按任务书 v1.4 留给 Batch 4 的 Apply Intent

业务层其余三个模块（create / approve / edit-body）都是纯 updater，可直接走 `updateProposal`。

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

**v1.1：3.5 纳入本批（仅后端）**。前端读取/回传 revision 放到 Batch 4 或对应 UI 批次。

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

**3.1 的异步化审查面（评审 §4）**：锁是异步的，Proposal 写入链全变 `Promise`：

| 文件 | 变化 |
| --- | --- |
| `workspace-core/file-lock.ts` | 新增（`pidState` / `acquireFileLock` / `releaseFileLock`） |
| `intake/status/store.ts` | 改用公共锁；空锁不再按宽限期接管（配套用例改写） |
| `proposals/store.ts` | `createStoredProposal` / `updateProposal` / `sweepProposalTemps` 异步；唯一 tmp；revision 归一 |
| `proposals/{create,approve,edit-body}.ts` | `async`（内部走 `updateProposal`） |
| `proposals/apply.ts` | `async`（两道锁内操作 + 中间副作用） |
| `proposals-api.ts` | `handleProposals` / 各 Http 适配 `async`；`app.ts` 里 `await` |
| `intake/routes.ts` + `2-generate` | `intakeGenerate` / `generateProposals` `async` |
| 测试 | 19 条状态机 + flow 测试补 `await` |

编号上限（评审 §3.4）：扫描正则放宽为 `^PR-(\d+)\.json$`，输出仍 `padStart(3)`（`PR-001`…`PR-999`，之后 `PR-1000`）；**上限 9999，超出抛错**，不静默回绕。

## 8. 本批不做（评审 §5）

Apply Intent、Execution Journal、SQLite、Worker、Intake 目录调整、运行时调度。应用节点的崩溃窗口仍按 `intake-node-runtime-解耦评估.md` v1.4 留给 Batch 4。
