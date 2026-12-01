# xspec Intake 适配 P1 执行报告

- 日期：2026-12-01
- 阶段：P1（基线推荐与确认 Gate）
- 状态：**已完成并通过验收**
- 计划：`dev-docs/planning/2026-12-01-xspec-intake适配与Bun交付执行计划.md` §5
- 前置：`dev-docs/progress-result/P0-xspec-Intake适配执行报告.md`

---

## 1. 阶段目标与达成

P1 要让 Intake 里出现 xspec 的**第一个硬门**：基线没被用户确认，就不许拆原子点；而且 UI 写出的 `baseline.md` 必须能被命令行 Skill 直接续用。

| 目标 | 结果 |
| --- | --- |
| 候选集合由代码确定（不猜） | 达成（排除目标自身、排除链有问题的库） |
| 给一个可解释的建议 | 达成（原文来自差异库→建议该库；否则→全文基线） |
| 未确认时第 2 步锁定 | 达成（reason 写明 Gate） |
| `baseline.md` 与现有脚本兼容 | 达成（真实脚本跑通，见 §4） |
| 库在确认前被删除/改名 | 达成（重新校验后报错，不写坏文件） |

---

## 2. 交付清单

| 文件 | 改动 |
| --- | --- |
| `apps/web/src/xspec-intake/baseline.ts` | 新增：解析/渲染/候选/建议/写入/确认 |
| `apps/web/src/xspec-intake/progress.ts` | 第 1 步 done 改为「会话 + 原文有效 + 基线已确认」；第 2 步 gate 增加基线条件 |
| `apps/web/src/xspec-intake/page.ts` | 新增「确认基线」区块（候选单选 + 展开链 + 不可用库折叠 + 确认按钮） |
| `apps/web/src/xspec-intake/xspec-app.ts` | `GET/POST /api/xspec/intake/baseline`；页面注入 baseline 视图 |
| `tests/server/xspec-baseline.test.ts` | 新增 16 条（含真实脚本契约） |
| `tests/server/xspec-app.test.ts` | 增 5 条 HTTP 用例；原有 2 条按基线 Gate 修正预期 |

---

## 3. 硬契约（后续阶段不得改）

`xtemp/<玩法>/diff/baseline.md` 必须包含这三行，且「推荐目录」行是命令行 Skill 的唯一读取点：

```markdown
- 推荐目录：`knowledge/杭州麻将/`
- 短名：杭州麻将
- 状态：已确认
```

- 读取方：`scripts/baseline-candidates.js` 的 `/^-\s*推荐目录：`([^`]+)`/m`
- 「状态」只接受 `待确认` / `已确认`，其它文本一律按「待确认」处理（宁可拦住，也不放过）

---

## 4. 验收实测

### 4.1 UI 与状态（真实目标工程 `E:/WorkProjects/xc-spec-clarify`）

| 检查 | 结果 |
| --- | --- |
| `GET /api/xspec/intake/baseline` | 候选 3 个：`通用基座`、`杭州麻将`、`【萧山麻将】…`；建议 `knowledge/杭州麻将/`；`problems` 空 |
| 建会话后未确认 | `select: current（待确认基线）`、`atoms: locked（先确认基线）` |
| `POST /baseline {path, confirm:true}` | 200，`status=confirmed`，`baseline.md` 落 `xtemp/P1自检/diff/` |
| 确认后状态 | `select: done（基线已确认 · 杭州麻将）`、`atoms: current（待拆解）`、3–5 locked |
| 选目标自身作基线 | 400 `baseline_self` |
| 磁盘文件 | 三行契约齐全；`## 依据` / `## 不选其他库的原因` 各按事实生成 |

### 4.2 与命令行 Skill 的互操作（关键）

把 UI 产出的会话交给目标工程原脚本：

```bash
node .opencode/skills/xspec-structure-diff/scripts/baseline-candidates.js P1自检 ST-002
# [baseline-candidates] 基线链 2 层，展平基线卡 97 张
# [baseline-candidates] ST-002：候选 10 张（共 94 张有分），已写 candidates/ST-002.md
```

脚本能沿 UI 写的「推荐目录」向上展开 `通用基座 → 杭州麻将` 并展平 97 张基线卡，说明 P1 的互操作成立。

测试层也固化了这件事：`xspec-baseline.test.ts` 里有一条把真实脚本复制进临时工程后执行（源脚本不存在时自动跳过，CI 不依赖外部工程）。

### 4.3 清理

自检用的 `xtemp/P1自检/`、临时请求体已删除；目标工程 `git status` 无我方新增文件。

---

## 5. 质量门禁

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 无错误 |
| 全量测试（有工作区） | **1097 / 1097**（P1 前 1076，新增 21） |
| CI 形态（无工作区） | 661 通过 + 34 跳过 |
| 默认麻将工作台 | 未受影响 |

---

## 6. 遗留与下一阶段（P2）

P2 需要替换 Intake 第 2/3 步为「原子点 + 模块稿 + 问答 Gate」，本阶段已为其铺好的部分：

- `baseline.md` 已确认 → 才能进入第 2 步（P2 可直接信这个前提）；
- `session.json` 的原文 hash 校验已就位（原子点证据锚点要绑它）；
- 页面区块化写法已验证（基线区块可照搬到原子点/问题区块）。

P2 待定的一项产品边界（计划 §10 已列）：**AI 拆解是否第一版就接**。当前实现未调用任何模型；若第一版只做「读取/编辑已有 `atoms.md`」，则 P2 可先做解析 + 展示 + 问题回答，把模型生成放到 P2.5。
