# Node Runtime 解耦任务书 v1.1（01d4044）评审意见

> 用户原文存档，评审对象：commit `01d4044`（任务书 v1.1：三条技术判据）
> 存档日期：2026-12-02

---

我检查了 `01d4044` 的实际提交和任务书 v1.1。

**这次修订通过。我认为已经具备启动第一阶段的条件，但建议在正式进入 Runtime 实验前，再补充一个关于 5.5 应用节点的恢复判据。**

v1.1 评审通过

## 一、三条修订都正确

| 修订 | 我的评价 |
| --- | --- |
| 四态恢复模型 | 正确，避免把中断等同于重试 |
| Node Smoke / Workflow E2E 分离 | 正确，单节点测试与真实流程测试职责不同 |
| 编号锁 + revision CAS | 正确，分别解决编号冲突和更新丢失 |

特别认可这条硬约束：

> Runtime 不得因为进程活着/死了或状态是 running 就自动重放带人工语义的节点。

这是整个 Runtime 设计必须坚持的原则。

## 二、还需要补充一个问题：5.5 应用节点的恢复语义

我发现任务书存在一个小的不完整之处。

目前：

- 5.4 批准：明确永不自动重放。
- 5.5 应用：硬约束也禁止自动重放。
- 但恢复语义表没有单独定义 5.5。

实际上，5.5 可能涉及规则写入、配置更新等业务副作用。

例如：

```
Runtime 开始执行 5.5
       ↓
规则文件已经写入
       ↓
进程 SIGKILL
       ↓
task-status 仍然显示 running
       ↓
Runtime 重启
```

此时不能简单地认为应用失败，然后重新执行。

建议补充：

| 节点 | 中断后的处理 |
| --- | --- |
| 5.4 批准 | 保留人工授权，未批准不自动批准 |
| 5.5 应用 | 检查实际产物和应用记录；已完成则恢复为 completed；无法确定则 needs_review |

另外，Workflow E2E 最好增加一个可选的 5.5 中途强杀测试，验证实际写入与状态记录不一致时不会重复应用。

这不影响 v1.1 文档通过，但应该成为 Runtime 实施前置条件。

## 三、第一阶段我建议严格控制范围

现在不要急着实现 Workflow Runtime。

先完成最小的纯业务函数化。

**第一阶段：Node 去 HTTP 化**

建议先启动

目标结构：

```
intake/
├── step-1-upload/
├── step-2-analyze/
├── step-3-confirm/
├── step-5-proposals/
└── routes.ts
```

核心约束：

```ts
// Node
(kbRoot, input) => Result

// Route
(req, res) => {
  const result = executeNode(...);
  return sendResponse(res, result);
}
```

唯一验收命令：

```
grep -rn "ServerResponse" apps/web/src/intake
```

预期：只在 `routes.ts` 中出现。

注意不要顺手修改：

- Intake 目录结构。
- Task Status Schema。
- Extraction 业务逻辑。
- 提案状态机。
- app.ts 的 URL 路由表。

先做纯结构重构，保证现有行为不变。

## 四、我对最终目标的判断

这次任务书已经把架构目标从「拆分 Intake」提升到了「独立 Workflow 执行内核」。

未来真正的架构应该是：

### MahjongRuleKB Workflow Architecture

**Web**

**CLI**

**Agent**

**Worker**

**Workflow Runtime**

调度、执行、恢复、重试

**三类持久化**

Task Status

业务状态

Execution Journal

执行历史

Artifacts

实际产物

这套架构也很值得沉淀成你未来 pi-agentic-workflow 和其他 AI 应用项目可以复用的能力。

**最终决定：01d4044 通过，Intake 目录继续冻结。第一阶段纯业务函数化可以启动；5.5 恢复语义补入任务书后，再进入完整 Runtime 恢复实验。**
