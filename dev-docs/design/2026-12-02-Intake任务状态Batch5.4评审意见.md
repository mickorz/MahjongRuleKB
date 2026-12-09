# Batch 5.4（c20915a）验收评审意见

> 用户原文存档，评审对象：commit `c20915a`（Batch 5.4 提案节点化与路由收尾）
> 存档日期：2026-12-02

---

这次 Batch 5.4 我已经根据 `c20915a` 的实际提交内容复核过了。

**总体结论：本批次可以验收，提案节点化的方向是正确的。** 而且我认为这次有一个比目录拆分更重要的架构进步：你开始区分「业务产物的生命周期」和「产生这些产物的业务流程」。

Batch 5.4 通过

## 一、这次最重要的架构决策是正确的

你把提案存储从 Intake 中独立出来，我赞成。

原因是：

- 提案是 Change 的通用产物。
- Intake 第 5 步负责生成、编辑、批准和应用提案。
- Workbench 也需要查询和创建提案。
- 未来其他工作流也可能创建提案。

因此，提案存储不应该依赖 Intake。

现在的结构：

```
apps/web/
├── proposals-store.ts
├── proposals-api.ts
│
└── intake/
    └── step-5-proposals/
        ├── 1-plan/
        ├── 2-generate/
        ├── 3-edit-body/
        ├── 4-approve/
        └── 5-apply/
```

这个划分比简单地把 `proposals-api.ts` 拆成五个文件更有价值。

特别是 `proposals-store.ts` 不依赖 HTTP，意味着将来可以让 CLI、Agent、Workbench 共用同一套提案持久化能力。

## 二、还有一个架构边界值得讨论

这里我发现一个小问题，不影响本次验收，但建议下一阶段处理。

### 1. Node 与 HTTP 仍然有一定耦合

目前三个节点的情况：

| 节点      | 纯业务函数                       | HTTP 包装              |
| ------- | --------------------------- | -------------------- |
| 5.3 补槽位 | `updateProposalBody`        | `proposalBodyUpdate` |
| 5.4 批准  | 与 HTTP 混在 `proposalApprove` | 同一个函数                |
| 5.5 应用  | 与 HTTP 混在 `proposalApply`   | 同一个函数                |

例如：

```ts
export function proposalApprove(
  res: ServerResponse,
  kbRoot: string,
  id: string,
  body: Record<string, unknown>,
): void
```

这意味着 5.4 节点不能直接被 CLI、Agent 或其他非 HTTP 执行器复用。

而此前 Extraction 节点已经采用了另一种方式：

```
业务节点
   ↓
返回业务结果
   ↓
intake/routes.ts
   ↓
SSE / JSON
```

所以这里存在一个不完全一致的地方。

**我的建议：不要为了本批次重新改造，但后续统一成纯业务函数 + HTTP Adapter。**

例如：

```ts
// 4-approve/index.ts
export function approveProposal(
  kbRoot: string,
  id: string,
  approver: string,
): ApproveResult {
  // 只处理业务
}

// routes.ts
export function proposalApproveRoute(
  res: ServerResponse,
  kbRoot: string,
  id: string,
  body: Record<string, unknown>,
) {
  const result = approveProposal(kbRoot, id, ...);
  // 转换为 HTTP 响应
}
```

这样未来不管是 HTTP、CLI、Agent 还是后台 Worker，都能调用相同业务能力。

### 2. 通用 API 反向依赖 Intake 节点

还有一个更细的依赖问题：

```
proposals-api.ts
    ├── import proposalApprove
    │       └── intake/step-5-proposals/4-approve
    │
    └── import proposalApply
            └── intake/step-5-proposals/5-apply
```

这使得通用提案 API 依赖 Intake 业务模块。

目前没有功能问题，但从长期架构看，存在反向依赖。

如果以后 Workbench、CLI、Agent 都要直接调用批准和应用能力，可以考虑：

```
proposals/
├── store.ts
├── create.ts
├── approve.ts
└── apply.ts

intake/
└── step-5-proposals/
    └── 调用 proposals/ 的业务能力
```

不过，这需要考虑 Intake 节点状态与 Change 生命周期的关系，不建议现在直接搬迁。

## 三、还有一个并发问题值得列入后续技术债

`proposals-store.ts` 的编号逻辑目前是：

```
读取已有 PR 编号
    ↓
找到最小可用编号
    ↓
返回 PR-xxx
    ↓
写入文件
```

这里没有编号分配锁。

如果两个 Agent 同时创建提案，可能同时拿到 `PR-001`，然后写入同一个文件。

另外，原子写入使用固定 `.tmp` 文件名，并发写同一提案也可能产生竞争。

这是原有实现遗留的问题，不是这次重构引入的回归。但既然现在把 Store 独立出来，未来又希望支持多个执行入口，建议在真正开放并发写入前解决。

## 四、关于你提出的 routes.ts 问题

建议保持现状

我不建议再把 URL 路由表搬进 `intake/routes.ts`。

目前的结构：

```
app.ts
  │
  ├── URL 匹配
  ├── HTTP 方法判断
  ├── 参数解析
  │
  └── 调用业务处理器
          │
          ├── intake/routes.ts
          ├── step-*/index.ts
          └── proposals-api.ts
```

这是合理的装配边界。

原因：

1. `app.ts` 是整个 Web Server 的入口，不只是 Intake。
2. URL 应该有一个唯一真源。
3. `intake/routes.ts` 应该负责 Intake 的 HTTP 实现，而不是重新定义全局 URL。
4. 其他业务模块不应该为了目录整齐而把路由集中到 Intake。

因此，**保持 app.ts 路由表唯一，其他模块提供处理器即可。**

## 五、最终验收意见

### Batch 5.4 验收

| 项 | 结论 |
| --- | --- |
| 代码拆分 | 通过 |
| 提案存储独立 | 通过 |
| 业务动作唯一实现 | 通过 |
| 路由收敛 | 通过 |
| HTTP / Node 分层一致性 | 后续统一 |
| 并发写入安全 | 技术债 |

**测试结果**

1027 passed

35 skipped · TypeScript 检查通过

## 六、下一步我建议不要再继续拆 Intake

从目前的完成情况来看：

- Batch 5.1：状态一致性修复。
- Batch 5.2：统一路由与状态入口。
- Batch 5.3：Extraction 节点化。
- Batch 5.4：Proposal 节点化。

这实际上已经完成了 Intake 这一轮架构收敛。

我建议把下一阶段的重点转向：

**Intake Runtime 的独立执行能力。**

尤其是三个问题：

1. 节点能不能脱离 HTTP 独立运行？
2. Workflow 能不能脱离当前 Agent Session？
3. 任务中断后能不能通过持久化状态恢复？

这与你之前规划的 pi-agentic-workflow、Durable Execution，以及 MahjongRuleKB 的任务状态管理方向是一致的。

我的建议是：**冻结本轮 Intake 目录结构，不再为了目录完整性拆文件。下一阶段专门做 Node Runtime 解耦评估。**
