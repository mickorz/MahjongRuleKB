# Intake 后续批次待办（Batch 5.2–5.4）

来源：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md` §3
状态：Batch 5.2、5.3 已完成（报告见 `dev-docs/progress-result/` 下同名 Batch 5.2 / 5.3 文件）；5.4 未启动

## Batch 5.2 统一路由与状态入口（已完成 2026-12-02）

- [x] `app.ts` 里的 Intake 路由收口到 `intake/routes.ts`，`app.ts` 只留 URL 表与装配。
- [x] 两套导航状态合并：旧 `intake.json` 退休（只负责迁移，v2 写成功后删除），`stepStates` 改由投影生成。
- [x] 删掉 `registry#computeSteps` / `stepFact` / `countProposals`，判据只剩 `status/projection` 一处。

## Batch 5.3 Extraction 节点化（已完成 2026-12-02）

- [x] `extraction-runner.ts` 的 2.1 / 2.2 / 2.3 拆进 `step-2-analyze/{1-chunk-source,2-extract-chunks,3-assemble-extraction}`，编排在 `step-2-analyze/index.ts`，事件契约在 `events.ts`。
- [x] SSE 端点与业务执行分离：`intakeExtractStream` / `intakeExtract` 在 `intake/routes.ts`，节点不碰 `ServerResponse`。
- [x] 分块状态（`2.2.progress`）的写入仍在 `status/writers#makeExtractionStatusSink`，不进节点。
- [x] `readExtraction` 提到 `intake/shared/extraction.ts`（2.3 写、3.1/5.x 读）。

## Batch 5.4 提案节点化

- [ ] 5.3 补槽位（`edit-body`）、5.4 批准、5.5 应用从 `app.ts` / `proposals-api.ts` 迁到 `step-5-proposals/`。
- [ ] 迁移完成后统一整理这批路由（与 5.2 的 `routes.ts` 合并）。

## 长期分层（评审 §4，作为约束写进后续实现）

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| Step / Node | 业务操作与页面 | 全局任务管理 |
| Status | 状态、进度、恢复 | 业务产物写入 |
| Runtime / Route | 调度、HTTP、SSE | 业务规则本身 |
