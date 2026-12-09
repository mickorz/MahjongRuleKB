# Intake 任务状态 Batch 2–5 执行报告

- 日期：2026-12-02
- 需求文档：`dev-docs/design/2026-12-02-任务处理状态记录与回跳需求分析.md`
- 评审意见：`dev-docs/design/2026-12-02-任务处理状态记录与回跳需求分析评审意见.md`
- 结果：Batch 2a / 2b / 3 / 4 / 5 全部落地；全量 **1006 passed / 35 skipped**，`tsc --noEmit` 干净

## 一、Batch 2a（31458d7）第 1 步状态接线

| 改动 | 要点 |
| --- | --- |
| 1.2 判定结果落盘 | `writers.ts` 写入 `subs["1.2"].result`；刷新读 `/intake/status` 恢复，不再重调模型 |
| 1.3 名称自动保存 | 输入防抖 500ms → `POST /baseline/names`；失败在响应里带 `statusWarning` 让页面 toast |
| 1.4 确认 | `draft → <variant>` 改名与 `sourcePath`/`changeId` **同一次 persist**，中途崩溃不会两边都在 |
| 上传 | 重置 `draft` 全 `pending`（新原文作废旧判定） |
| store 修正 | rename 的源任务不存在时**拒绝**——原逻辑会 `freshTask("draft")` 再改名，等于凭空造任务（评审警告的串扰真的发生了） |

## 二、Batch 2b（8d30f70）2.2 事件契约三态 + SSE sink

- `chunk_done` 加 `outcome: succeeded | partial | failed`。**以前 `parseModelJson` 失败也发 `chunk_done`**（`requirements: 0`），前端会当成成功——这正是评审约束 3 点出的漏洞。
- `done` 事件带 `chunks{total, succeeded, partial, failed}`；`chunk_error` 带 `outcome:"failed"`。
- `writers#makeExtractionStatusSink`：`chunk_start → running + activeRun`，每块 `progress`，`done → done/failed + partial`，`error → failed`；串行化不堆 Promise。
- 写盘失败只打日志不拦分析（提取产物才是事实源）。
- 中断后**不自动重跑**：进第 2 步看到 `activeRun.interrupted` 只提示「重新分析」，让人决定（已完成分块在内存里已丢，重跑=烧钱）。

## 三、Batch 3（a07a255）卡片五段进度条 + 回 resume

- `workspace-entry.ts` 改读 status 投影（不再自己看 `_inbox` / `computeSteps`）。
- `/api/workspaces` 带 `entry{url, summary, steps, taskId}`；卡片渲染五段进度条（done 绿 / 当前金 / locked 灰），点某一段直达该步。
- 打开任一 intake 页 `touch` 记 `lastVisited`（与系统建议的 `resume` 分离，回看不覆盖恢复目标）。
- 修一个真 bug：进度条点击处理里 `/\/intake\/[a-z]+$/` 写在模板字符串内，转义被吃成 `//intake/` → 整页内联 JS 语法错误。改用 `indexOf/lastIndexOf` 推路径，并补 `new Function` 语法守卫。

## 四、Batch 4（939caf6）intake.ts 按大步骤拆

- `intake.ts` → `intake/index.ts`（壳：CSS / stepper / 格式化 / 拼装，1241 → 485 行）。
- 五个 `step-N-<id>/page.ts`：各导出 `BODY_n` 与 `JS_n`，**渲染结果与 HEAD 五步全部字节一致**（迁移脚本内置校验）。
- 关键认识：HEAD 的 `intake.ts` 本身是大模板，`\d`、`\``、`\${` 已是模板转义形态，搬进 `page.ts` 的模板字面量要**原样放**，再转义一次会渲染出 `\d`，肉眼看不出来，靠字节比对抓出来。

## 五、Batch 5（本次）5 个逻辑文件拆到节点级

### 5.1 结构

```text
apps/web/src/intake/
├── index.ts                 五步页面壳（Batch 4）
├── registry.ts              五步注册表：顺序/标签/进度文件/访问裁判  ← 原 intake-progress
├── tools.ts                 Intake 五个只读工具集（跨节点的能力面，整份保留）
├── shared/                  节点共用的纯逻辑（谁都能用，不含状态）
│   ├── inbox.ts             _inbox 文件读写（原 intake-baseline）
│   ├── source.ts            源文件清单 / 按标题切块 / 产物是否还绑现存源文件（原 intake-tools + intake-progress）
│   ├── match.ts             需求陈述 ↔ 基座卡打分（原 intake-tools）
│   ├── skeleton.ts          规则卡骨架正文 + 类型字母表（原 intake-proposals）
│   ├── answers.ts           回答落盘 + 稳定键（原 intake-progress）
│   ├── decision.ts          回答 → 处置动作（原 intake-proposals）
│   └── name.ts              名称清洗（原 intake-baseline）
├── step-1-upload/
│   ├── page.ts
│   ├── 1-upload-doc/index.ts        1.1
│   ├── 2-recommend-baseline/        1.2
│   │   ├── index.ts                 候选/推荐/资产自检
│   │   ├── prompt.ts                技能正文、口径、提示词
│   │   └── client.ts                浏览器侧脚本（原 intake-baseline-client）
│   ├── 3-name-workspace/index.ts    1.3
│   └── 4-confirm-baseline/index.ts  1.4
├── step-3-confirm/1-answer/
│   ├── index.ts                     3.1 入口与状态键
│   └── coverage.ts                  3.1 后置动作：覆盖矩阵同步（原 intake-coverage）
└── step-5-proposals/
    ├── 1-plan/index.ts              5.1 提案计划（只算不写）
    └── 2-generate/index.ts          5.2 生成提案
```

原 6 个文件（`intake-baseline / intake-progress / intake-proposals / intake-coverage / intake-tools / intake-baseline-client`）已删除，不留双份。

### 5.2 对评审约束的两处收敛（与原文不同，已写进测试）

1. **新增 `shared/` 层**。评审要求「节点之间不得互相 import」，但同一批纯函数（源文件清单、回答键、决策映射）天然被 3 个节点共用，硬塞进某一节点会变成跨步引用。收敛为：节点只许依赖 `shared/`、自己目录的附属文件、以及**同一步更靠前的节点**（方向向前、无环）。`tests/server/intake-structure.test.ts` 会用 AST 级正则扫描整个节点树强制这条。
2. **`tools.ts` 不拆进节点**。五个工具是助手一次会话里连调的能力面，拆开会让每个节点都拿不到完整清单；纯函数部分（清单/切块/打分）已抽到 `shared/`。

### 5.3 未做（保持原判断）

- **7 个节点仍无目录**：2.1 / 2.3（逻辑在 `studio-runtime/src/pipeline/extraction.ts` 与 `extraction-runner.ts`）、3.2（批量是 3.1 的 UI 循环，无独立状态）、4.1（只读，只有 `page.ts`）、5.3 / 5.4 / 5.5（路由与提案操作仍在 `app.ts` 与 `proposals-api.ts`，属「最后统一整理 app.ts 路由」那一批）。
- `step.ts` 的 `defineSubStep` 仍是骨架：节点现在导出 `STATUS_KEY`，但 `derive/run` 契约仍在 `status/projection.ts` 集中实现（50 条测试覆盖）。把 derive 搬进节点会让 `status/` 反向依赖 `step-*/`，形成循环，暂缓。

### 5.4 验收

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过 |
| `npm test` | 1006 passed / 35 skipped（拆分前 1004；新增 2 条结构契约） |
| 行为改动 | 无。纯搬移：切片脚本按原行号切片，未改函数体 |
| 引用修正 | `app.ts`、`extraction-runner.ts`、`intake/index.ts`、5 个测试文件 |

## 六、遗留

1. 2.1/2.3 的代码归属仍在 apps 层的 `extraction-runner.ts`（418 行），要拆到 `step-2-analyze/` 需同时处理 SSE 端点，独立小批次。
2. `app.ts` 的第 5 步路由（approve/apply/edit-body/server generate）尚未收口到节点目录。
3. `step.ts` 工厂与节点 `derive/run` 的归位（见 5.3）。
