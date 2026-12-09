# Node Runtime 第一阶段验收与 5.5 Apply Intent 评审意见

> 用户原文存档，评审对象：commit `147338b`（第一阶段 Node 去 HTTP 化 + 任务书 v1.2 + 执行报告）
> 存档日期：2026-12-02

---

我复核了 147338b 的实际代码变更、任务书 v1.2 和执行报告。

整体结论：**第一阶段 Node 去 HTTP 化通过**，环境问题建议选择「排除临时软链路径」，暂时不要把 pi-agentic-workflow 纳入 MahjongRuleKB 的 TypeScript 编译范围。

不过，我发现一个需要特别注意的地方：5.5 的恢复判据与实际写入顺序之间可能存在一个崩溃窗口，下面会单独说明。

## 一、第一阶段验收

**通过** `147338b`

这次改造的方向正确：

- `approveProposal()` 不再依赖 `ServerResponse`。
- `applyProposal()` 返回结构化结果。
- 5.3 的 HTTP 包装移到了 `intake/routes.ts`。
- 5.4、5.5 的 HTTP 适配留在 `proposals-api.ts`，避免跨工作流依赖环。
- `httpStatus` 只是建议值，业务错误由 `error` 表达。

特别认可最后一点：业务节点不应该把 HTTP 状态码当成自己的核心语义。

验收结果：

| 项目 | 结果 |
| --- | --- |
| Node 去 HTTP 化 | 通过 |
| 结构契约测试 | 通过 |
| 提案状态机 | 19 条全绿 |
| 全量测试 | 1028 passed / 35 skipped |
| 目录、Schema、URL 表 | 未改动 |

这次没有为了满足形式上的「所有 HTTP 适配都放 routes.ts」而制造循环依赖，我也认可这个取舍。

## 二、5.5 恢复语义有一个必须解决的崩溃窗口

**P1 · Runtime 实验前修正**

我对照了实际代码，发现 v1.2 的 B2 验收条件和当前实现还存在一个矛盾。

当前 `applyProposal()` 的执行顺序：

```
applyProposal()
    │
    ├── 生成 content
    │
    ├── applyRuleProposal()
    │      ├── 写入目标文件
    │      └── 返回 appliedSha256
    │
    ├── 写入 proposal.applied_sha256
    └── 写入 proposal.status = applied
```

参考：
- `apps/web/src/intake/step-5-proposals/5-apply/index.ts`
- `packages/studio-runtime/src/transaction/apply-rule.ts`

假设进程恰好在这里被杀：

```
目标文件已经写入
       ↓
applyRuleProposal 返回
       ↓
      SIGKILL
       ↓
proposal.applied_sha256 尚未落盘
```

重启后，磁盘上的文件确实已经更新，但 proposal 中拿不到 `applied_sha256`。

按照 v1.2 自己的规则：拿不到 `applied_sha256` → `needs_review`。

因此无法同时满足 B2 所要求的 `completed`。

### 我的建议：增加 Apply Intent

在真正写入目标文件之前，先持久化一次应用意图。

```ts
interface ApplyIntent {
  transactionId: string;
  proposalId: string;
  targetPath: string;
  beforeSha256: string | null;
  expectedAfterSha256: string;
  createdAt: string;
}
```

执行顺序调整为：

```
生成目标内容
     ↓
计算 expectedAfterSha256
     ↓
持久化 ApplyIntent
     ↓
原子写入目标文件
     ↓
写入 proposal.applied_sha256
     ↓
proposal.status = applied
     ↓
完成事务记录
```

恢复时：

| 磁盘实际状态 | 恢复决策 |
| --- | --- |
| hash 等于 expectedAfterSha256 | `completed`，补状态 |
| hash 等于 beforeSha256 | `retryable` |
| hash 两者都不匹配 | `needs_review` |

这样 B2 才真正可实现。

建议将 ApplyIntent 作为 Execution Journal 的最小实现，而不是把执行日志塞进 `task-status.json`。

另外，从 `147338b` 的文件变更来看，B2 目前是写入任务书的验收场景，还不是已经落地的自动化回归测试。

## 三、环境问题：我的明确选择

### 选择 B：tsconfig exclude

我检查了两个仓库的实际配置。

**MahjongRuleKB** 当前 `tsconfig.json`：

```json
{
  "include": ["packages", "apps", "tests"],
  "exclude": ["node_modules", "thirdparties", "apps/desktop"]
}
```

根目录 `package.json` 没有配置 npm workspaces。

**pi-agentic-workflow** 有独立的 npm workspace：

```json
{ "workspaces": ["packages/*"] }
```

三个包的依赖也有明显区别：

| 包 | 依赖 | 我的判断 |
| --- | --- | --- |
| core | acorn | 应当可以被其他宿主复用 |
| pi-adapter | Pi Coding Agent、Pi AI | Pi 专用适配层 |
| storage-jsonl | core | 可选持久化实现 |

这恰好符合此前确定的架构边界：Core 保持宿主无关，Pi 依赖只放在 Adapter，持久化实现通过接口注入。

### 为什么不选另外两个？

**A. 补依赖：不推荐**

如果把这些依赖加到 MahjongRuleKB：
- 会让 MahjongRuleKB 被迫承担 Pi SDK 依赖。
- 会把临时引入的外部源码变成当前仓库的类型检查责任。
- 可能让两个项目的依赖版本互相影响。

**C. Workspace 引用：现在不推荐**

两个项目仍然是独立仓库。要真正建立跨仓库 Workspace，需要调整包管理、依赖安装、构建和版本管理，不是简单增加一个 references 就能解决的。现在做这件事太早。

### 具体执行决策

修改 MahjongRuleKB 的 `tsconfig.json`：

```json
{
  "exclude": [
    "node_modules",
    "thirdparties",
    "apps/desktop",
    "packages/@pi-agentic-workflow"
  ]
}
```

注意：TypeScript 的 exclude 只影响文件发现。如果以后直接从项目源码导入这些软链里的 `.ts` 文件，它们仍可能进入编译。

因此还应增加验收：`npx tsc --noEmit`，并检查编译文件列表中不再包含 `packages/@pi-agentic-workflow/`。

pi-agentic-workflow 自己则在自己的仓库运行：`npm ci`、`npm run typecheck`。

两个仓库分别对自己的代码负责。

## 四、未来真正接入时怎么做？

建议保留下面的依赖方向：

```
@pi-agentic-workflow/core     Workflow DSL / Scheduler / Checkpoint / Events（宿主无关）
        ↑
pi-adapter                    Pi Agent Session
storage-jsonl                 JSONL 持久化
        ↑
MahjongRuleKB                 业务 Nodes + 自己的 Host Adapter
pi-code-mode                  Windows Sandbox + SQLite
```

这里有一个重要原则：**MahjongRuleKB 应该复用 Workflow Core，而不是直接继承 pi-agentic-workflow 的整个运行环境。**

等第二阶段真正开始接入时，再通过正式 package 依赖和固定版本引入需要的能力。当前软链只是开发期参考，不应决定两个仓库的构建边界。

## 五、最终决策汇总

| 事项 | 决策 |
| --- | --- |
| 147338b 第一阶段 | 通过 |
| Intake 目录 | 继续冻结 |
| 5.5 Apply Intent | Runtime 实验前补充 |
| 环境问题 | 选择 B：tsconfig exclude |
| 补充 MahjongRuleKB 依赖 | 不做 |
| 建立跨仓库 Workspace | 暂缓 |
| pi-agentic-workflow 独立类型检查 | 保留 |

我建议下一步只做两件事：

1. 排除临时软链路径，恢复 MahjongRuleKB 独立的全量 TypeScript 检查。
2. 把 Apply Intent 崩溃恢复契约补入任务书，作为第四阶段 Runtime E2E 的前置条件。

然后再进入第二阶段 Proposal 能力上移。

这条路线既能保持两个项目独立演进，也不会提前把 pi-agentic-workflow 的运行时依赖带进 MahjongRuleKB。
