# Intake 任务状态 Batch 5.1 执行报告：状态一致性修复

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md`（四项 P1）
- 结果：四项全部修复 + 11 条新测试；全量 **1017 passed / 35 skipped**，`tsc --noEmit` 干净

## 一、P1-1 确认基线不是完整事务

**问题**：`confirmBaseline()` 建骨架 + 移原文 + 写 baseline.json，之后 `recordConfirm()` 写状态。状态写失败时产物已建、原文已离开 `_inbox`，重试会撞「`_inbox` 里没有这个文档」，逼用户重传。

**修法**（两处，缺一不可）：

1. `step-1-upload/4-confirm-baseline`：判据改成「目标位置已有这篇原文」→ 跳过移动，只补写 baseline.json（幂等）。目标有、`_inbox` 也有同名 → 仍是真冲突，报错不覆盖。
2. `status/writers#recordConfirm`：改名失败时先看现场——`draft` 不在了、`variant` 已带同一 `sourcePath` → 视为成功（覆盖「双击确认」「状态写成功但响应丢了」两种重试）。
3. `app.ts` 确认接口把产物与状态拆成两段 try：状态失败返回 **500 `status_not_saved`**，文案明确「再点一次即可补齐，不用重新上传原文」。

## 二、P1-2 提取异常没通知 Sink

**问题**：`variantExtractStream` 的 catch 只给浏览器发 SSE error，`2.2` 停在 `running`、`activeRun` 不清。

**修法**：`sink` 提到 try 外，catch 里 `await sink({ type: "error" })`，等队列落盘再 `res.end()`；落盘失败只打日志（产物才是事实源）。
测试用「无障碍 provider」触发 throw 分支，断言 `2.2 = failed`、`activeRun = null`。

## 三、P1-3 投影的跨任务污染（四处）

| 细节 | 修法 |
| --- | --- |
| `answersCount` 数文件键数 | 改 `answersSettled`：逐题用 `answerKeyOf` 匹配当前问题，旧答案键不再虚高 |
| 提案只按 variant 筛 | `ProposalFact` 带 `changeId`，5.2–5.5 只认 `ctx.changeId` 名下的提案（旧 Change 不继承进度） |
| `/^CHG-d{3}$/` | 改成 `/^CHG-\d{3}$/`，Change 号终于存得进去 |
| 投影不看源文件 hash | `readContext` 复用 `shared/source#extractionStillValid`，与 `registry#stepFact` 同一判据 |

`StepContext.answersCount` 改名 `answersSettled`，`mergeSubs` 的 3.1 判据随之改。

## 四、P1-4 锁文件接管

**问题**：`open(O_EXCL)` 与 `write` 之间有空窗，别的进程读到空文件当过期锁删掉；且活进程的锁超过 10s 就被接管。

**修法**：

- 判死只剩一条路径：**持有者 pid 明确已死**。活进程的锁再旧也不接管（拿不到锁就 2s 后报 `StatusConflictError`，不静默覆盖）。
- 读不出内容时按 mtime 宽限期 1s 判（覆盖 open→write 之间的空窗与「正好崩在这中间」的残锁）。
- 删锁前再读一次 owner，与判死时的快照不一致就不删（判死到删之间的接管）。

## 五、验收

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过 |
| `npm test` | 1017 passed / 35 skipped（Batch 5 后 1006，+11） |
| 新增测试 | 确认幂等 ×2、recordConfirm 幂等 ×1、sink error ×2（writers + HTTP 端到端）、投影 ×3（旧答案键 / hash 失效 / Change 隔离）、锁 ×2（活进程不按锁龄接管 / 空锁宽限期）、提案 change_id ×1 |

## 六、未做（按评审的分批）

- **Batch 5.2**：`app.ts` Intake 路由收口；旧 `intake.json` 退化成「只用于迁移」，不再与 `lastVisited` 并行写（当前页面访问仍写两处）。
- **Batch 5.3**：`extraction-runner.ts` 的 2.1/2.2/2.3 节点化，SSE 端点与业务执行分离。
- **Batch 5.4**：5.3 补槽位 / 5.4 批准 / 5.5 应用节点化，最后统一整理路由。

待办已登记：`dev-docs/todos/intake-batch5-2-5-4-后续批次.md`。
