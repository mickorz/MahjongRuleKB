# xspec Intake 适配 P2 执行报告

- 日期：2026-12-01
- 阶段：P2（原子点与模块稿 · 问答 Gate）—— **不接 AI**
- 状态：**已完成并通过验收**
- 计划：`dev-docs/planning/2026-12-01-xspec-intake适配与Bun交付执行计划.md` §6
- 前置：`dev-docs/progress-result/P1-xspec-Intake基线Gate执行报告.md`

---

## 1. 范围决定与理由

用户明确：**P2 不接模型**。

因此本阶段做的是「读、校验、编辑、问答落盘」，不做「生成」：

| 做 | 不做 |
| --- | --- |
| 解析 `atoms.md` 与 `modules/*.md` | 让模型拆句 |
| 交叉校验（编号、归属、幽灵引用） | 自动修复校验问题 |
| 页面内编辑 `atoms.md` 并保存 | 生成模块稿 |
| 读取 `questions.md`、写 `answers.json` | 改写 `questions.md` 状态 |
| 计算五步门禁 | 生成差异卡（P3） |

好处：先用目标工程**已有的真实产物**（664 条原子点、12 道问题）验证解析器与问答互通，
把 AI 隔离成一个可插拔的后续步骤；解析错了不会伪装成"AI 生成得不好"。

---

## 2. 交付清单

| 文件 | 改动 |
| --- | --- |
| `apps/web/src/xspec-intake/atoms.ts` | 新增：`parseAtoms` / `parseModule` / `readAtomWorkspace` / `saveAtoms` / `saveModule` / 读取原文 |
| `apps/web/src/xspec-intake/questions.ts` | 新增：`parseQuestions` / `readAnswers` / `mergeAnswerText` / `saveAnswers` / `buildQuestionBoard` |
| `apps/web/src/xspec-intake/progress.ts` | 第 2 步 done = 交叉校验零问题；第 3 步 done = 上一步成立且无未答问题 |
| `apps/web/src/xspec-intake/page.ts` | 新增 `atomsBody` / `confirmBody`；前端接「保存 atoms」「提交答复」 |
| `apps/web/src/xspec-intake/xspec-app.ts` | `GET/POST atoms`、`GET questions`、`POST answers`；页面注入两个视图 |
| `tests/server/xspec-atoms.test.ts` | 新增 24 条（解析、校验、保存、answers 互操作） |
| `tests/server/xspec-app.test.ts` | 补 8 条 HTTP 用例（门禁变化、校验拒绝、answers 形状） |

---

## 3. 与目标工程脚本对齐的硬契约

### 3.1 atoms.md

```markdown
# 原子点

来源：`xtemp/原文.md`
共 664 条

- **A001**｜模块：ST-002 开局前准备
  - 原句：四人好友房。
- **A004**｜模块：超出范围 / 包厢
  - 原句：支持换座。
```

- 与 `scripts/baseline-candidates.js` 的模块解析口径一致（`^- \*\*(A\d+)\*\* 原句`）
- `共 N 条` 与实际条数不符会被判为问题（目标工程确实会手改这个头部）

### 3.2 modules/*.md

```markdown
# ST-002 开局前准备

- **A001** 四人好友房。
- **A002** 固定 8 局、底分 1。
- 〔已确认口径 Q-01〕只有吃牌记摊。      ← 注记行，解析时忽略
```

### 3.3 questions.md / answers.json

- `questions.md` 的 7 个槽（类别/位置/反问/选项/建议/状态/答复）与「## 用户答复」节都要能读；
- `answers.json` 仍是 `{ "Q-01": { "answer": "...", "at": 1699... } }`；
- 拼接规则与 `ask-board.js` 逐字一致：`option` / `按建议` / `custom` 用「；补充：」连接。

上面前两条决定了「UI 与命令行 Skill 能否互相接续」，因此写进了测试，不只是注释。

---

## 4. 关键设计决定

1. **原子点、模块稿由用户/Skill 提供，页面只做校验与保存。**
   `saveAtoms` 先解析再写盘：编号重复、缺「原句」直接 400 且不落盘——写坏一次，第 3 步的候选与检查会全歪。
2. **「仅提交」不算阻塞。**
   `answers.json` 有条目但 `questions.md` 状态仍「待确认」时，页面显示「已提交，待按答案重算」并允许继续。
   理由：无 AI 模式下状态翻转要靠 Skill/人；若把它当阻塞条件，流程会永久卡在第 3 步。
   该取舍写在 `questions.ts` 注释与本报告，避免以后被当成 bug「修掉」。
3. **第 3 步本身必须可进。**
   问答页是执行 Gate 的地方，锁住它等于无法回答；锁的是第 4 步（卡片预览）。
   这条在测试里被显式断言（`before.steps[2].kind === "current"`、`before.steps[3].kind === "locked"`）。
4. **低置信与「超出范围」只警告不阻塞。**
   它们是 xspec 流程里需要人确认的信息，不是格式错误；页面给出条数并提示应进问题清单。
5. **原子点预览限 60 条。**
   664 条的完整表会让页面变重；全量内容在「编辑 atoms.md」的编辑器里，避免为了好看牺牲响应速度。

---

## 5. 验收实测

### 5.1 真实产物（`E:/WorkProjects/xc-spec-clarify/xtemp/杭州麻将核心需求/diff`）

| 检查 | 结果 |
| --- | --- |
| `GET /api/xspec/intake/atoms` | 664 条原子点 / 11 个模块稿 / `problems` 为空 / 警告「2 条超出范围」 |
| `GET /api/xspec/intake/questions` | 12 题，12 已确认、0 待重算、0 未答、`ready=true` |
| 五步状态 | `select done · 基线已确认` → `atoms done · 664 条原子点 · 11 个模块稿` → `confirm done · 12/12 已确认` → `cards locked（P3）` |
| 页面 | `/intake/atoms` 绿色横幅「交叉校验通过」+ 模块汇总表 + 前 60 条预览 + 50KB 编辑器；`/intake/confirm` 12 张卡片全部显示「已确认：按建议」 |

### 5.2 门禁行为（测试与实测一致）

| 场景 | 期望 | 实际 |
| --- | --- | --- |
| 缺 atoms.md / modules | 第 3 步锁，原因提「atoms.md」 | 一致 |
| 交叉校验有问题 | 第 2 步不算完成，原因提「修好交叉校验」 | 一致 |
| 有问题未答 | 第 3 步可进、第 4 步锁，原因提「答完」 | 一致 |
| 答完（含仅提交） | 第 3 步完成，第 4 步仍锁（P3 未实现） | 一致 |
| 保存非法 atoms.md | 400 `atoms_empty` / `atoms_duplicate`，文件不落盘 | 一致 |
| 提交未知题号 | 忽略，不产生孤儿键 | 一致 |
| answers.json 为坏 JSON | 按空答复处理，页面不崩，原文件保留 | 一致 |

### 5.3 清理

`xtemp/P2自检/`、临时请求体已删除；目标工程 `git status` 无我方改动。

---

## 6. 质量门禁

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 无错误 |
| 全量测试（有工作区） | **1129 / 1129**（P2 前 1097，新增 32） |
| CI 形态（无工作区） | 693 通过 + 34 跳过 |
| 默认麻将工作台 | 未受影响 |

---

## 7. 已知不足（有意留到后续）

- **卡片预览（第 4 步）仍锁**：属于 P3，需要 `baseline-candidates.js` 调用、阶段卡生成、diff 预览与二次确认；
- **没有生成能力**：模块稿与问题清单必须由人/Skill 写入 `xtemp/`，工作台只校验与编辑；
- **问题卡片视觉层级偏平**（类别/位置/编号都是同一种灰胶囊）：功能可用，样式打磨等有真实反馈再做；
- **frontier（前沿）未建模**：`questions.md` 没有显式依赖字段，P2 全部待答题一次展示；若后续要严格按 xspec 的「前沿」分批，需要先与 Skill 约定依赖标记，不能由 UI 猜。

---

## 8. 下一阶段（P3）

1. 调 `baseline-candidates.js`（`spawn` 参数数组，不拼 shell），读 `candidates/<阶段>.md`；
2. 由模块稿 + answers 生成阶段卡与 `index.md` 的**内存预览**，输出 unified diff；
3. `preview_id` 绑定输入 hash，`commit` 前重算，变了就拒；
4. 二次确认后原子写 `knowledge/<玩法>/`，随后跑 `check-cards.js` 并展示未完成项；
5. 无差异阶段不建文件；旧未管理卡阻断而非删除。
