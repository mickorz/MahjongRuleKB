# Intake 后续批次待办（Batch 5.2–5.4）

来源：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md` §3
状态：未启动（Batch 5.1 已完成，见 `dev-docs/progress-result/2026-12-02-Intake任务状态Batch5.1-状态一致性修复执行报告.md`）

## Batch 5.2 统一路由与状态入口

- [ ] `app.ts` 里的 Intake 路由收口到 `intake/routes.ts`（评审 §4.1 的规划），`app.ts` 只装配。
- [ ] **两套导航状态合并**：现在页面访问同时写旧 `intake.json`（`registry#writeProgressFile`）与新状态的 `lastVisited`。
      约定：旧文件只负责 v1→v2 迁移，不再作为导航源；`computeSteps` 的调用点逐个换成 `projectTask`。
- [ ] 删掉 `registry#computeSteps` 后，`stepFact` 的判据与 `status/projection` 合并（避免第二套完成判据，P1-3 的衍生项）。

## Batch 5.3 Extraction 节点化

- [ ] `extraction-runner.ts` 的 2.1 分块 / 2.2 逐段调模型 / 2.3 装配拆进 `step-2-analyze/{1-chunk-source,2-extract-chunks,3-assemble-extraction}`。
- [ ] SSE 端点与业务执行分离：HTTP 传输留在 `apps/web`，节点只产出事件流，不碰 `ServerResponse`。
- [ ] 分块状态（`2.2.progress`）的写入仍在 `status/writers#makeExtractionStatusSink`，不进节点。

## Batch 5.4 提案节点化

- [ ] 5.3 补槽位（`edit-body`）、5.4 批准、5.5 应用从 `app.ts` / `proposals-api.ts` 迁到 `step-5-proposals/`。
- [ ] 迁移完成后统一整理这批路由（与 5.2 的 `routes.ts` 合并）。

## 长期分层（评审 §4，作为约束写进后续实现）

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| Step / Node | 业务操作与页面 | 全局任务管理 |
| Status | 状态、进度、恢复 | 业务产物写入 |
| Runtime / Route | 调度、HTTP、SSE | 业务规则本身 |
