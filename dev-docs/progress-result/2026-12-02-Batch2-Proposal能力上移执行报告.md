# Batch 2 执行报告：Proposal 能力上移

- 日期：2026-12-02
- 依据：`dev-docs/design/2026-12-02-Proposal能力上移启动评审意见.md`（2.1–2.5 + 六条约束 + 四条结构契约）
- 结果：Proposal 与 Intake 的**反向依赖已消除**；全量 **1040 passed / 35 skipped**，`tsc --noEmit` 零错误

## 一、开批前的只读依赖盘点（评审要求）

| 被依赖方 | 调用方 |
| --- | --- |
| `proposals-store.ts` | 3 个 intake 节点（5.3/5.4/5.5 读业务实现）+ `proposals-api.ts` + 1 条结构测试 |
| `proposals-api.ts` | `app.ts`（HTTP 入口）+ **`2-generate`（业务节点 import HTTP 模块 ← 要修的反向依赖）** |
| `intake/step-5-proposals/{3,4,5}` | `proposals-api.ts`（**反向依赖**）+ `intake/routes.ts`（5.3 的 HTTP 适配） |

盘点确认了评审的判断：**5.2 业务节点直接 import `proposals-api.ts`** 是最硬的一处。

## 二、按 2.1 → 2.5 分批

| Batch | 内容 | 验收 |
| --- | --- | --- |
| 2.1 | `proposals-store.ts` → `proposals/store.ts` | 存储相关测试通过 |
| 2.2 | `createProposalRecord` → `proposals/create.ts`；`2-generate` 改指它 | 5.2 不再 import `proposals-api` |
| 2.3 | 批准 / 应用 → `proposals/{approve,apply}.ts`；节点留 `STATUS_KEY` + re-export | 19 条状态机测试全绿 |
| 2.4 | 正文编辑 → `proposals/edit-body.ts`；节点留 re-export | 编辑行为不变（新增 3 条用例） |
| 2.5 | 结构契约 + 回归用例 | 见 §三 |

目标结构：

```text
apps/web/src/proposals/
├── store.ts        提案读写 / 编号 / 基座快照
├── create.ts       校验 → 推导路径与内容 → 分配编号 → 原子落盘
├── approve.ts      ready → approved
├── apply.ts        approved → 落盘（基座/目标双校验）
└── edit-body.ts    改 ready 提案正文
proposals-api.ts   只有 HTTP：参数解析 / 调业务 / 转换响应（91 行）
```

Intake 的 5.3/5.4/5.5 节点变成 7 行的入口（`STATUS_KEY` + re-export），**业务实现不再有两份**。

## 三、结构契约（新增 `tests/server/proposals-boundary.test.ts`）

| # | 契约 | 结果 |
| --- | --- | --- |
| 1 | `proposals/` 不 import `intake/` | 通过（只看 import 语句，注释提到路径不算） |
| 2 | `proposals-api.ts` 不 import `intake/` | 通过 |
| 3 | intake 节点调用 `proposals/` | 通过（5.2/5.3/5.4/5.5 + routes 都断言了具体 import 路径） |
| 4 | `proposals/` 不碰 HTTP（无 `node:http` / `ServerResponse`） | 通过 |

另外断言「批准/应用/创建/改正文的实现只有一份」（intake 节点里不许再出现 `function approveProposal` 等）。

## 四、回归用例（评审要求的两条）

`tests/server/intake-proposals-flow.test.ts`：

- **5.2 生成**：计划 → 生成两条（inherit + add），落盘提案带 `change_id: CHG-001`、`status: ready`、`target_path` 在本变体目录；二次生成编号递增不覆盖。
- **5.3 编辑**：ready 的 rule 提案改正文后读回一致；空正文 `empty_body`、不存在 `proposal_not_found`、**inherit 提案 `no_body`**。

## 五、守住的不变量（评审六条约束）

1. 提案状态机未改（`proposals-api.test.ts` 19 条全绿：ready→approved→applied、目标被改 409、基座升级 409、CSRF、404）。
2. HTTP 接口与错误码未改。
3. 提案 JSON 落盘结构未改（字段一字未动）。
4. 未处理并发锁 / CAS（留给 Batch 3）。
5. 未实现 Apply Intent（留给 Batch 4）。
6. Intake 目录结构未动：只改了节点内部 import 与「节点 → proposals」的调用方式。

## 六、顺手完成的两件小事

- **layer-guard 的 import 正则补全**（评审建议）：从只看 `from` 扩展到 side-effect import / 动态 `import()` / `require()`。
- **任务书 v1.4 澄清 B2 反例 3**：`beforeSha256 === null`（新建文件）写后被删，与「尚未写入」在磁盘上不可区分 → **接受 `retryable`**；反例 3 改用原本存在的目标文件（`beforeSha256 != null`）才判 `needs_review`。这条写死了第四阶段写 B2 用例前必须先看的口径。

## 七、下一步

Batch 3 并发写入安全（编号分配锁 + 唯一 tmp 名 + revision CAS + **真双进程**测试）。这是提案 Store 独立之后第一个真正的设计任务，不再只是搬文件。
