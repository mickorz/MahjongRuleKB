// Intake 任务状态管理（Batch 1）——公开入口
//
// 分层（v2 §6）：
//   schema      纯 Zod + 键集
//   migration   intake.json(v1) → task-status.json(v2)
//   store       唯一写入口 setSub；锁 / CAS / .bak
//   projection  从业务产物推导 12 节点完成态并与记录合并；聚合五步、摘要
//   navigation  lastVisited（用户看的）与 resume（系统建议的）分离
//
// 不动 intake.ts / app.ts / extraction-runner：本批只提供读取与写入能力，接线是 Batch 2。
export * from "./schema.ts";
export * from "./migration.ts";
export * from "./store.ts";
export * from "./projection.ts";
export * from "./navigation.ts";
