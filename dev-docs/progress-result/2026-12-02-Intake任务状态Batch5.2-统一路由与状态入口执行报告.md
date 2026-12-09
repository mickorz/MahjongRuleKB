# Intake 任务状态 Batch 5.2 执行报告：统一路由与状态入口

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md` §3 Batch 5.2
- 结果：**两套导航状态合并为一套**（旧 `intake.json` 退休）、Intake 业务处理器全部搬出 `app.ts`；全量 **1024 passed / 35 skipped**，`tsc --noEmit` 干净

## 一、状态入口：判据只剩一处

| 之前 | 现在 |
| --- | --- |
| `registry#computeSteps` 自己读 `_inbox` / `extraction` / 提案算「这一步做完没」 | `intake/steps.ts#stepStates` 只把 `status/projection` 的投影翻译成 `StepState`，不碰磁盘 |
| 页面访问同时写旧 `intake.json`（`writeProgressFile`）+ 新 `lastVisited` | 只记 v2 的 `lastVisited`；`writeProgressFile` / `readProgressFile` / `progressPath` 全部删除 |
| 旧文件永远留着，`readStatus` 每次文件缺失都可能重新迁移它 | v2 写成功后 `removeLegacy` 退休旧文件；之后不会再迁移回来（有测试锁定） |
| `registry.ts` 235 行（含 4 个读盘事实函数） | 70 行，只剩顺序/标签/`StepState` 形状/`canVisit` |

`stepFact` / `countProposals` / `extractionStillValid`（重复实现）随 `computeSteps` 一起删掉——产物校验现只有 `shared/source#extractionStillValid` 一处。

**行为可见变化**：五步的 done/locked 与越权重定向改由 12 节点投影决定。之前会出现「工作区卡片说第 2 步做完了、进页面又说源文件过期」的双标准，现在两处同源。

## 二、路由：app.ts 只留 URL 表与装配

- 新增 `apps/web/src/intake/routes.ts`（292 行）：1.x 页面/状态/上传/判定/命名/确认、3.1 作答、5.1 计划、5.2 生成、知识库拷贝、新建玩法。
- `app.ts` 2335 → 2141 行；Intake 每条路由缩成一行调用，业务实现不再出现（结构测试断言 7 个函数名在、7 个业务调用已消失）。
- 新增 `apps/web/src/http-response.ts`：`json` / `text` / `NO_STORE` 从 app.ts 提出，两个文件共用。
- **没搬**：`/extract`、`/extract/stream`（2.x，Batch 5.3）、提案正文编辑与批准/应用（5.3-5.5，Batch 5.4）——按评审的分批，不混批。

## 三、验收

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过 |
| `npm test` | 1024 passed / 35 skipped（5.1 后 1017，+7） |
| 新增测试 | 五步状态来自投影 ×2（空工作区 / 1.4+extraction 后）、越权 303 回退 ×1、页面不写旧 `intake.json` ×1、旧文件退休 + 不复活 ×1、结构契约 ×2 |
| 语义变化 | 无 API 形状变化；`StepState.summary` 不再是「文件数/需求数」的人话（前端本来没用这个字段） |

## 四、遗留

- Batch 5.3：`extraction-runner.ts` 的 2.1/2.2/2.3 节点化，SSE 端点与业务执行分离（现在仍在 `app.ts`）。
- Batch 5.4：5.3 补槽位 / 5.4 批准 / 5.5 应用节点化。
- 待办清单已更新：`dev-docs/todos/intake-batch5-2-5-4-后续批次.md`。
