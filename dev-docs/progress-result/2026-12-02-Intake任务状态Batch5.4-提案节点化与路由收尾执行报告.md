# Intake 任务状态 Batch 5.4 执行报告：提案节点化与路由收尾

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md` §3 Batch 5.4
- 结果：5.3/5.4/5.5 三个节点就位，提案存储原语独立成 `proposals-store.ts`；**评审列的 5.2–5.4 批次全部收口**；全量 **1027 passed / 35 skipped**，`tsc --noEmit` 干净

## 一、三层切开

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 存储 | `apps/web/src/proposals-store.ts`（107 行，新增） | `<kb>/.rule-studio/proposals/*.json` 的读/写/编号/基座快照/列表。不碰 HTTP |
| 通用入口 | `apps/web/src/proposals-api.ts`（335 → 128 行） | `POST/GET /api/proposals`：创建（`createProposalRecord`，也是 5.2 的写入通道）与列表。批准/应用/补槽位不再在这里实现 |
| 业务节点 | `intake/step-5-proposals/{3-edit-body,4-approve,5-apply}` | 5.3 补槽位（65 行）/ 5.4 批准（24 行）/ 5.5 应用（68 行），含各自的 HTTP 包装 |

`handleProposals` 仍是一个入口，但 approve/apply 直接委托给节点——同一个业务动作只有一份实现（结构测试断言 `proposals-api.ts` 里不再有 `approveProposal` / `applyStoredProposal` / `updateProposalBody`）。

## 二、路由收尾

- `/api/proposals/:id/body` 的 GET/POST 全部交给 `3-edit-body`（`proposalBodyGet` / `proposalBodyUpdate`），`app.ts` 只剩一行调用。
- `app.ts` 1993 → **1985 行**；结构测试断言 app.ts 里不再出现 `updateProposalBody(` / `readProposalBody(` / `canApprove(` / `applyRuleProposal(`。
- 路由表仍在 `app.ts`（URL 唯一真源，5.2 已定），业务实现分布在 `intake/routes.ts` 与 `step-*/` 节点：这是「装配 vs 实现」的边界，不是第二套路由。

## 三、验收

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过 |
| `npm test` | 1027 passed / 35 skipped（5.3 后 1026，+1 结构契约） |
| 行为改动 | 无。提案创建/批准/应用/补槽位的状态机、错误码、落盘内容全部不变（19 条 proposals-api 用例全绿） |
| 回归覆盖 | `tests/server/proposals-api.test.ts`（创建→ready→批准→应用→目标被改 409→基座升级 409→列表→404→CSRF）原样通过 |

## 四、批次收口后的架构状态

```text
intake/
├── index.ts / registry.ts / steps.ts / routes.ts        页面壳、五步表、状态适配、HTTP 装配
├── shared/                                             inbox / source / match / skeleton / answers / decision / name / extraction
├── status/                                             schema / migration / store / projection / navigation / writers
├── step-1-upload/{1-upload-doc,2-recommend-baseline,3-name-workspace,4-confirm-baseline}
├── step-2-analyze/{1-chunk-source,2-extract-chunks,3-assemble-extraction} + events.ts + index.ts
├── step-3-confirm/1-answer（+ coverage.ts）
└── step-5-proposals/{1-plan,2-generate,3-edit-body,4-approve,5-apply}
```

评审 §4 的三层约束现已在代码里成形：Node 只做业务、Status 只管状态、Route 只管传输。仍未建目录的节点：3.2（3.1 的 UI 循环）、4.1（只读，仅 `page.ts`）——它们没有独立逻辑，不为凑目录建空壳。
