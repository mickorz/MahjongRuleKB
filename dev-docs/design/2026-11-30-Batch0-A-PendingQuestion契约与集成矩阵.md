# Batch 0-A 交付物：PendingQuestion 契约 + 契约集成矩阵（初版）

- 日期：2026-11-30
- 需求依据：`dev-docs/design/2026-11-30-变体导入与交互式拷问工作流-验证后需求文档-v1.2.md` §3.4、§8
- 评审依据：`...-v1.2评审意见.md`（第 4 轮，要求 Batch 0 追加集成矩阵）
- 状态：**A 包已冻结**；B-E 包待续

---

## 1. A 包交付内容

| 产出 | 路径 | 说明 |
|---|---|---|
| 契约 | `packages/kb-domain/src/contracts/pending-question.ts` | Zod Schema + 纯函数判定，无 I/O |
| 测试 | `tests/studio/contracts/pending-question.test.ts` | 36 个用例，正反向覆盖 |
| 出口 | `packages/kb-domain/src/contracts/index.ts` | 已导出 |

### 1.1 已冻结的契约要点

| 项 | 结论 |
|---|---|
| 状态机 | 六态：`pending → answered → resuming → completed`，终态 `completed / cancelled / stale` 不接受任何转入；`resuming → answered` 允许（租约过期重新排队） |
| 快照规则 | `snapshot_has_assistant_call: z.literal(true)` —— 从 Schema 层禁止「未包含 assistant 调用」的快照，否则恢复会重复追加 |
| 答案事实源 | `answers.json` 唯一；PendingQuestion 只存 `answer_record_id` + `answer_hash` |
| 租约 | `ResumeLease { lease_owner, lease_token, lease_until }`；`acceptsLeaseWrite()` 要求 token 严格递增且 revision 严格递增（CAS） |
| 幂等 | `classifyAnswerSubmission()` 四分类：`accepted / duplicate_same / conflict / terminal`；不同答案 → `conflict`（409），不静默覆盖 |
| 唯一工具约束 | `isAskOnlyToolBatch()`：提问必须是本轮唯一 tool_call |
| 指纹 | `answerContentHash()` 规范化（按 questionIndex 排序、selected 排序、忽略空串），契约层不引 `node:crypto`，由调用方算 sha256 |
| 原子性实现 | **单文件 + temp/rename**（已定）：一个 JSON 含状态 + 答案引用 + 租约，写临时文件后原子替换 |

### 1.2 与 thinkrail 的对齐（REF-013）

| 项 | 处置 |
|---|---|
| `MIN_OPTIONS = 1` / `MAX_OPTIONS = 4` | 照搬，单项问限「确认 AI 推断」 |
| 保留标签 5 个（含 `Discuss this…`） | 照搬，Schema 层拒绝模型自造 |
| `kind: "discuss"` + `reason` 三值 | 照搬，`reason` 仅在 discuss 时允许 |
| `previewFile` / `previewBefore` | 类型保留（便于后续移植），**第一阶段禁用**，业务层拒绝 |

---

## 2. Contract Integration Matrix（A 包相关部分）

评审要求逐维度回答。A 包只涉及 PendingQuestion / AnswerRecord，其余维度待 B-E 包补全。

| 维度 | PendingQuestion | AnswerRecord |
|---|---|---|
| **数据归属** | Change（`.rule-studio/changes/active/<CHG>/pending/`） | Change（同目录 `answers.json`） |
| **写入权限** | 仅 Runtime 写状态与租约；用户只能通过 `/api/assistant/answer` 提交答案（写 AnswerRecord） | 仅 `/api/assistant/answer` 写；AI 不得写 |
| **生命周期** | `pending`（挂起）→ `answered`（答案落盘）→ `resuming`（持租约执行）→ `completed`；异常分支 `cancelled` / `stale`；Change 归档时一并归档 | 一次提交一条，只追加不修改 |
| **数据引用** | `change_id` → Change；`answer_record_id` → AnswerRecord；`tool_call_id` → OpenAI 会话历史 | `question_id` → PendingQuestion |
| **版本管理** | `schema_version` + `code_version`（不兼容标 `stale`）；`revision` 单调递增（CAS 依据） | `answer_hash`（内容指纹，幂等判重） |
| **崩溃恢复** | `answered` 全部重排；`resuming` 租约过期后重排（旧 token 的写入被 CAS 拒绝） | 已落盘即事实，不需恢复 |
| **审计** | `created_at / answered_at / completed_at` + `lease_owner` 记录谁在恢复 | `submitted_at` + `submitted_by` |

### 2.1 待 B-E 包回答的跨契约问题（已识别，未冻结）

| # | 问题 | 依赖包 |
|---|---|---|
| 1 | `UnresolvedDraft` 与 `AnswerRecord` 的关系：拷问结论如何变成 draft | E |
| 2 | Coverage 条目引用 `requirement_id`，而 requirement 来自 extraction，中间是否需要 intake 记录 | C / D |
| 3 | Proposal 的 `evidence[]` 引用链：`requirement_id` + `source_id` + `anchor` 能否闭合 | B / C |
| 4 | `base_binding` 三处校验点的失败产物归属（Change 内的 stale 标记 vs 独立 artifact） | D |
| 5 | TREE 节点与 PendingQuestion 的关联方式（记录 node_id 还是仅靠 question 文本） | E |

---

## 3. 下一步

按评审建议的依赖顺序逐个冻结：**B（Proposal）→ C（Intake）→ D（Coverage）→ E（Interview）**。

B 包冻结前需先裁决：
- `RuleProposalInput` 判别联合的最终字段（对齐 `schema/src/rule.ts`）
- 统一 API `/api/proposals` 的 `proposal_type` 枚举与分发点
- 配置提案与规则提案是否共用 `PR-` 前缀（现有 `proposalIdPattern` 只允许 `DOC-P` 与 `PR`）
