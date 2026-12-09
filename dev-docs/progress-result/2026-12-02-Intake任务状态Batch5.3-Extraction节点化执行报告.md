# Intake 任务状态 Batch 5.3 执行报告：Extraction 节点化

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Intake节点级拆分与后续批次评审意见.md` §3 Batch 5.3
- 结果：`extraction-runner.ts`（418 行）拆成 2.1/2.2/2.3 三个节点 + 编排 + 事件契约；SSE/JSON 端点搬进 `intake/routes.ts`；全量 **1026 passed / 35 skipped**，`tsc --noEmit` 干净

## 一、拆分

```text
apps/web/src/intake/step-2-analyze/
├── events.ts                  事件契约（ExtractionProgressEvent / RunInput / RunResult / ChunkTally）
├── index.ts                   编排：2.1 → 2.2 → 2.3，只发 start/assembling/done，不含 HTTP
├── 1-chunk-source/            2.1 读源文件 → sha256 → 按标题与长度切块（不调模型）
├── 2-extract-chunks/          2.2 挑候选基座卡 → prompt → 调模型 → 解析 → 三态事件
└── 3-assemble-extraction/     2.3 装配 batch → 拷问问题 → 原子写 extraction.json
apps/web/src/intake/shared/
└── extraction.ts              产物只读入口 readExtraction（2.3 写、3.1/5.x 读 → 只能放 shared）
```

| 约束 | 落实 |
| --- | --- |
| 传输不进节点 | 三个节点都不 `import node:http`、不出现 `text/event-stream` / `res.write`（结构测试断言） |
| 2.1 只管文件与切块 | 不 import 模型层、不 build prompt（结构测试断言） |
| 单块失败不整批中止 | 2.2 内 `chunk_error` 后继续下一块，三态计数交给编排 |
| 装配是唯一写产物的地方 | 2.3 `tmp → rename`；`readExtraction` 提到 shared 供跨步读 |

## 二、HTTP 收口

- `variantExtractStream` / `variantExtract`（约 200 行）从 `app.ts` 搬进 `intake/routes.ts`，改名 `intakeExtractStream` / `intakeExtract`；参数解析抽成 `parseExtractParams`（两个端点的 maxChunks 上限 40 / 20 保留）。
- `app.ts` 2141 → 1993 行；现在只剩 URL 表 + 一行调用。
- 2.2 的状态落盘仍在 `status/writers#makeExtractionStatusSink`（由 routes 订阅 onProgress），`catch` 里 `await sink({type:"error"})` 的 P1-2 修复原样保留。

## 三、验收

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过 |
| `npm test` | 1026 passed / 35 skipped（5.2 后 1024，+2 结构契约） |
| 行为改动 | 无。事件形状、`runExtraction` 返回结构、`extraction.json` 内容字段全部不变 |
| 引用修正 | `app.ts`、`routes.ts`、`3.1 coverage`、`5.1 plan`、`status/writers`、`dev-tools/smoke/real-extract.ts`、sink 测试 |
| 抖动 | 一次全量跑出现单条用例抖动（providers GET models），连跑三次不复现，判为并行下的端口/时序抖动 |

## 四、遗留

- Batch 5.4：5.3 补槽位（`/api/proposals/:id/body`）、5.4 批准、5.5 应用仍在 `app.ts` / `proposals-api.ts`，最后统一整理路由。
- `dev-docs/todos/intake-batch5-2-5-4-后续批次.md` 已更新（5.3 勾掉）。
