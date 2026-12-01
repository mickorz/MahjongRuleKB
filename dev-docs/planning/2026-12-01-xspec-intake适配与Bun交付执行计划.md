# xspec Intake 适配与 Bun 单文件交付执行计划

- 日期：2026-12-01
- 状态：待评审，未实施
- 关联分析：[2026-12-01-xspec结构化工作台Bun单文件适配差异分析.md](../design/2026-12-01-xspec结构化工作台Bun单文件适配差异分析.md)
- 源工程：`MahjongRuleKB`
- 目标工程：`E:/WorkProjects/xc-spec-clarify`
- 最终交付：`E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/tools/rule-studio.exe`

---

## 1. 目标与边界

### 1.1 目标

把当前 RuleStudio 的 **Intake 五步向导**改造成 `xspec-structure-diff` 的可视化执行入口。

它不是新建一套平行流程，也不是把 `knowledge/` 复制进 exe。运行时直接读取并在确认后写入目标工程：

```text
E:/WorkProjects/xc-spec-clarify/
├── knowledge/                              基线、需求原文、最终差异卡
├── xtemp/<玩法名>/diff/                    过程稿和问答，gitignore
└── .opencode/skills/xspec-structure-diff/  流程规则、检查脚本、最终 tools/rule-studio.exe
```

现有 OpenCode Skill 和 Intake UI 的产物必须互通：

- UI 写出的 `baseline.md`，原 Skill 的第 2/3/4 步能够直接读取；
- Skill 写出的 `atoms.md`、`questions.md`、`answers.json`、阶段卡，UI 刷新后必须直接展示；
- UI 不得创造另一套 xspec 专属 JSON 作为业务事实源；
- UI 辅助状态只允许写可再生的 `xtemp/<玩法>/diff/session.json`。

### 1.2 本期不做

- 不改写、迁移或删除目标工程已有 `knowledge/`、`xtemp/` 资产；
- 不替换现有 `xspec-structure-diff` 的五个 Skill 和三个辅助脚本；
- 不自动执行 Git commit/push；
- 不把 `knowledge/` 打进 exe，也不复制到 `%LOCALAPPDATA%`；
- 不让模型在信息缺失时补规则，所有歧义必须进入 xspec 问答 Gate；
- 不将麻将的 `rulebook/`、`documents/`、Proposal/Transaction、编译器抽象成“通用规则引擎”；
- 不破坏默认麻将 flavor 的 Web、Bun、Electron 打包和现有测试。

### 1.3 目标形态

```mermaid
flowchart LR
    A[选择知识原文] --> B[确认基线]
    B --> C[原子点和模块稿]
    C --> D[确认问题]
    D --> E[卡片预览]
    E --> F[检查并写入知识库]
    D --> C
```

这是 Intake 的五个主体步骤；`确认基线` 是第 1 步和第 2 步之间的强制 Gate，不作为额外的第 6 步。其含义完全服从 xspec：基线未确认，绝不拆原子点。

---

## 2. 先决条件与固定决策

开始编码前，必须确认以下决策。前两项若未确认，P1/P2 停止；P0 仍可只读实施。

| ID | 决策 | 推荐默认 | 原因 |
| --- | --- | --- | --- |
| D1 | 原文来源 | 仅可选 `knowledge/` 内 Markdown | 用户已提出直接读取 knowledge；避免外部路径持久化和复制语义 |
| D2 | AI 拆解 | 启用，复用用户级 `providers.json` | 当前 Intake 已有完整模型配置和调用通路；只需替换输出契约 |
| D3 | 最终写入 | 第 5 步展示精确 diff + 二次确认后直写 `knowledge/<玩法>/` | 保持 UI 闭环，但避免误写 Git 事实源 |
| D4 | 目标根发现 | `--project-root` > `XSPEC_PROJECT_ROOT` > 从 exe 向上发现 | 自动使用方便，显式参数可用于 CI/调试 |
| D5 | 新玩法目录名 | 用户输入原样目录名，允许中文；禁止空、`.`、`..`、分隔符 | xspec 当前目录是人类标题，不应强制 slug |
| D6 | 检查脚本 | 继续用目标工程现有 `baseline-candidates.js`、`check-cards.js` | 防止 UI 与 Skill 的规则判据分叉 |
| D7 | UI URL | xspec flavor 使用 `/intake`，麻将 flavor 维持现状 | 同一用户入口，按运行 flavor 注入领域实现；不新造第二套导航 |

### P0 开始前的环境检查

```bash
# 源工程
cd C:/Users/<user>/orca/workspaces/MahjongRuleKB/chat
bun --version
node --version

# 目标工程的结构标记
Test-Path E:/WorkProjects/xc-spec-clarify/knowledge
Test-Path E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/references/yaml/flow.yaml
Test-Path E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/references/rules.md
node E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/scripts/check-cards.js <一个已有玩法名>
```

最后一条不要求当前已有玩法检查必须为零问题；它的目的只是确认目标机 Node 与脚本入口可执行。

---

## 3. 总体架构与模块边界

### 3.1 运行配置

新增运行 flavor，但默认行为不变：

| 配置 | 默认麻将模式 | xspec 模式 |
| --- | --- | --- |
| `RULE_STUDIO_FLAVOR` | `mahjong` | `xspec` |
| 项目根 | `RULE_STUDIO_WORKSPACE` 或 `RULE_STUDIO_KB` | `--project-root` / `XSPEC_PROJECT_ROOT` / 自动发现 |
| 领域数据 | `workspace.json`、`documents/`、`rulebook/` | `knowledge/`、`xtemp/`、xspec skill 根 |
| Intake 页面 | 现有 `/intake` | xspec `/intake`，同 URL 但由 flavor 分发 |
| 用户数据 | `%LOCALAPPDATA%/RuleStudio` | `%LOCALAPPDATA%/RuleStudio/xspec` |
| Bun 产物 | `build/bun/` | `build/xspec-bun/` |

**不在一个 API 内通过大量 `if (flavor)` 混杂领域。** 只在服务入口做一次 flavor 分派：

```text
index / bun-entry
  └─> create server
        ├─> mahjong：当前 app.ts / intake.ts 不变
        └─> xspec：xspec-app.ts / xspec-intake routes and page
```

复用 HTTP 公共能力时再抽薄层工具（JSON 响应、同源写保护、静态资源），不抽“通用工作流领域模型”。

### 3.2 计划新增文件

```text
apps/web/src/xspec-intake/
├── paths.ts                 项目根发现、逻辑路径验证、符号链接/逃逸防护
├── knowledge.ts              枚举 knowledge、解析 index、加载基线链
├── session.ts                session.json 与来源 hash 失效判断
├── baseline.ts               baseline.md 创建、解析、确认/撤销确认
├── progress.ts               由 xspec 事实文件计算五步状态与访问门禁
├── atoms.ts                  atoms.md/modules 的解析与写入边界
├── questions.ts              questions.md 解析、answers.json 写入和前沿计算
├── cards.ts                  候选脚本调用、阶段卡/index 预览、原子提交
├── check.ts                  Node 脚本调用、check 结果读取和逐条结论
├── routes.ts                 GET/POST API 路由
├── page.ts                   xspec Intake 页面和内联前端脚本
└── types.ts                  仅 UI/API transport 类型，不复制 xspec 文件真相

apps/web/src/xspec-app.ts     xspec server 装配、页面/静态/API 路由
apps/desktop/xspec-bun-entry.ts
                              xspec Bun 启动入口，直接注入 project root
.pi/skills/build-desktop/scripts/stage-xspec-assets.mjs
                              仅 stage 静态资源，不压 knowledge
```

计划修改：

```text
apps/web/src/index.ts                         根据 RULE_STUDIO_FLAVOR 选择入口
apps/desktop/package.json                     xspec 产物名称或版本元信息（若需要）
.pi/skills/build-desktop/scripts/build-desktop.mjs
                                              支持 --flavor xspec 与独立输出
.pi/skills/release-delivery/scripts/deliver-exe.mjs
                                              支持 --flavor xspec、xspec smoke、VERSION.txt
.pi/skills/{build-desktop,release-delivery}/SKILL.md
                                              记录新 flavor 使用方式
.gitignore                                    通常无需新增，build/ 已 ignore
```

原则：`packages/schema`、`packages/compiler`、`packages/studio-runtime` 不因 xspec 改动。xspec 是 apps 层的目标项目适配器。

---

## 4. 阶段 P0：xspec 启动、项目根和只读选择原文

### 4.1 目标

让未打包的 xspec 服务、以及位于目标 `tools/` 下的 xspec Bun exe，均能直接发现并读取目标项目的 `knowledge/`。此阶段不写 `knowledge/`，不调用模型，不改 xspec Skill 文件。

### 4.2 P0.1：实现安全的项目根发现

**文件：** `apps/web/src/xspec-intake/paths.ts`、`apps/desktop/xspec-bun-entry.ts`

1. 定义 `isXspecProjectRoot(dir)`：仅当下列三项均为真实目录/文件时返回 true：
   - `knowledge/`；
   - `.opencode/skills/xspec-structure-diff/references/yaml/flow.yaml`；
   - `.opencode/skills/xspec-structure-diff/references/rules.md`。
2. 参数解析：`--project-root <path>` 缺值或非法时立即报错；不可静默忽略。
3. 根定位优先级：参数 → `XSPEC_PROJECT_ROOT` → exe 目录/开发启动 cwd 向上逐级查找，最多到磁盘根。
4. 自动发现得到多个候选时，不猜；打印候选并要求显式参数。
5. 所有后续逻辑路径通过 `resolve(root, rel)` 得到，并验证结果以 `root + sep` 开头；逻辑路径拒绝绝对路径、空段、`.`、`..`、平台分隔符混用。
6. 对 `knowledge`、`xtemp`、xspec skill 目录的入口路径执行 `lstat`，拒绝符号链接；以防链接指向项目根外。

**测试：** `tests/server/xspec-paths.test.ts`

- 正常根接受；
- 缺 knowledge / 缺 flow.yaml 分别拒绝；
- `../`、绝对路径、`C:\`、重复分隔符拒绝；
- 子路径 resolve 后不逃逸；
- 可用临时目录模拟 tools 在正确层级的向上发现；
- 发现不到根时错误包含下一步修法。

### 4.3 P0.2：读取 knowledge 并解析最小元数据

**文件：** `knowledge.ts`

1. 扫描 `knowledge/*/index.md`，忽略非目录、隐藏目录、符号链接；目录按中文 locale 排序。
2. 读取 `index.md` 的：标题、`## 类型`（全文）、`## 基线` 下 `- 目录：`、短名、作用域。
3. 返回库分类：`full`、`variant`、`invalid`。`invalid` 带可读错误（缺 index、基线目录不存在、循环引用、基线超 8 层）。
4. 基线链只读解析函数 `resolveBaselineChain(game)`，保留目录、标题和层级；检测循环。
5. 枚举每个库下第一层/阶段 Markdown 文件，不读取工程外文件。

**测试：** `tests/server/xspec-knowledge.test.ts`

- 使用临时 fixture 建「通用基座 → 杭州麻将 → 萧山麻将」；
- 多全文库；循环基线；声明不存在目录；缺 index；中文目录名；
- 返回顺序固定，不依赖宿主文件系统顺序。

### 4.4 P0.3：xspec Intake 页面第 1 步与 session

**文件：** `session.ts`、`progress.ts`、`page.ts`、`routes.ts`、`xspec-app.ts`

1. 页面仍沿用 `/intake`、`/intake/select` 等 URL 和当前纸色五步框架；xspec 标签替换为：
   - 选择原文
   - 原子点与模块稿
   - 确认问题
   - 卡片预览
   - 检查与写入
2. 第 1 步显示：知识库目录、每个库的类型/基线链、可选 Markdown、目标玩法名输入框。
3. 点击开始创建 `xtemp/<玩法>/diff/session.json`，最小字段：`version`、`source_path`、`source_sha256`、`target_game`、`created_at`、`updated_at`。
4. 校验：目标玩法不能等于原文所在知识库、不能等于任何基线链目录；若目录已存在，必须显示「继续已有流程」或「重新开始」两种动作，绝不悄悄覆盖。
5. session 存储相对 `knowledge/` 路径，不存机器绝对路径。
6. 每次 `computeXspecSteps` 计算状态时，重算来源 hash；hash 不一致时将第 2–5 步锁定，提示回第 1 步重建，不删除旧过程稿。

**API：**

| API | 结果 |
| --- | --- |
| `GET /api/xspec/intake/library` | 库、分类、阶段 Markdown 与基线链摘要 |
| `GET /api/xspec/intake/source?game=&path=` | 经白名单验证后的 Markdown 内容 + hash |
| `POST /api/xspec/intake/session` | 创建或显式重置 session；必须有同源写头 |
| `GET /api/xspec/intake/state?game=` | 五步状态和锁定原因 |

**P0 验收：**

```bash
# 未打包开发启动
RULE_STUDIO_FLAVOR=xspec XSPEC_PROJECT_ROOT=E:/WorkProjects/xc-spec-clarify \
node apps/web/src/index.ts

# 关键检查
curl http://127.0.0.1:<port>/api/xspec/intake/library
curl http://127.0.0.1:<port>/intake
```

- `/intake` 返回 200，能列出 `knowledge/通用基座`；
- 改一行被选择的原文后刷新，步骤显示来源变更，后续锁定；
- `knowledge/` 和 `xtemp/` 外没有读写；
- 默认 `RULE_STUDIO_FLAVOR` 不设时，当前麻将 `/intake` 行为和测试不变。

---

## 5. 阶段 P1：基线确认 Gate

### 5.1 目标

以 `1-diff-baseline-skill` 的规则驱动 Intake，不确认基线不允许拆句。UI 写出的 `baseline.md` 被现有 `baseline-candidates.js` 直接认可。

### 5.2 实现项

**文件：** `baseline.ts`、`progress.ts`、`page.ts`、`routes.ts`

1. 输入：P0 session 中的来源文件、目标玩法和 `knowledge` 库索引。
2. 推荐算法第一版允许由模型产生“推荐理由”，但**候选集合与禁止条件必须代码确定**：
   - 不包含目标玩法；
   - 全文基线和已有差异库分列；
   - 已有差异库的基线链完整才可选；
   - 无法区分多个全文基线时返回 `needs_user_choice`，绝不自动选择。
3. 推荐结果 UI 显示：推荐目录、短名、基线完整链、选择理由、不选其他候选理由。
4. 写入 `baseline.md` 使用 Skill 能读取的固定字段：

   ```markdown
   # 基线推荐

   - 推荐目录：`knowledge/杭州麻将/`
   - 短名：杭州麻将
   - 状态：待确认

   ## 依据
   ...
   ```

5. 用户点确认才将状态更新为 `已确认`；选择其他候选则重写推荐与依据、状态仍为 `待确认`。
6. 来源 hash 或目标玩法改变时：不覆盖旧 baseline，创建新会话/明确 reset 后再写；避免旧确认跨原文误用。
7. `computeXspecSteps`：没有已确认 baseline 时，第 2–5 步全部 `locked`；状态理由直接写「请先确认基线」。

**API：**

| API | 行为 |
| --- | --- |
| `GET /api/xspec/intake/baseline?game=` | 读已有 baseline 或计算候选 |
| `POST /api/xspec/intake/baseline/recommend` | 写待确认推荐 |
| `POST /api/xspec/intake/baseline/confirm` | 确认指定候选，更新为已确认 |

**测试：** `tests/server/xspec-baseline.test.ts`

- 未确认时禁止 `/analyze`；
- 确认后解锁；
- `baseline.md` 的推荐目录能被目标 `baseline-candidates.js` 读到；
- 目标作为自身基线被拒；
- 多个无从区分的全文库要求人工选择；
- 基线循环、缺阶段文件都不能确认。

**P1 验收：** 在 UI 选择「萧山麻将」为目标时能正确展示 `通用基座 → 杭州麻将` 作为可用基线链；确认后直接在目标工程执行：

```bash
node .opencode/skills/xspec-structure-diff/scripts/baseline-candidates.js <玩法名> <阶段码>
```

读取 `baseline.md` 成功（若尚无 modules，应只因缺模块稿退出，而不是因基线格式不识别）。

---

## 6. 阶段 P2：原子点、模块稿与问答 Gate

### 6.1 目标

把当前 Intake 第 2/3 步替换为 xspec 第 2 步和按需第 5 步；模型输出必须是 xspec 的 Markdown 过程稿，不是现有 extraction JSON。

### 6.2 先定义纯解析器与格式校验

**文件：** `atoms.ts`、`questions.ts`

在接模型前先实现：

1. `parseAtomsMarkdown`：解析 `atoms.md` 的编号、原句、模块、低置信标记；拒绝重复编号、空原句、缺模块。
2. `parseModuleMarkdown`：解析 `modules/ST-*.md` 的 `- **Axxx** 原句`；核对每个原子点全局恰好出现一次。
3. `parseQuestionsMarkdown`：解析 Q 编号、类别、位置、反问、建议、状态、选项；严格执行范围确认/漏项/自动推荐/待澄清的选项规则。
4. `readAnswers` / `writeAnswers`：完全兼容 `ask-board.js` 现在写的 `answers.json` 结构（`option`、`accept`、`custom` 合并成可读答案）；页面只写 `answers.json`，绝不直接改问题的状态或正文。
5. `frontierQuestions`：按 question 依赖关系计算可答前沿；若现有 Markdown 不含显式依赖字段，第一版按文件顺序全部待确认题展示，并在 P2 评审决定是否扩展格式。不得偷偷编造依赖。

**测试：** `tests/server/xspec-atoms.test.ts`、`tests/server/xspec-questions.test.ts`

- CRLF/LF 兼容；中文原文；重复原子点；跨模块漏放；一个原子点重复出现；
- 有选项与开放问题；`accept/custom/option` 三种 answers；
- UI 写出的 answers 由 `ask-board.js` 页面读出；ask-board 写出的 answers 由 UI 读出。

### 6.3 AI 拆解执行

**文件：** `atom-workflow.ts`（若需新增；或并入 `atoms.ts`）、Provider 适配器

1. 复用现有 `providers.json` 解析和 LLM 请求客户端；不要再造 API Key 存储。
2. 输入仅包括：选定原文、确认的基线摘要、`references/rules.md` 的范围规则、明确的 Markdown 输出格式。输入原文包含相对路径、行范围、SHA-256。
3. 模型先产出可验证的候选结果；服务端写入临时文件，解析/交叉校验通过后 rename 为 `atoms.md` 和 modules。
4. 生成时遇到下列任何情形，写问题而不补全：矛盾、触发缺结果、范围不明、低置信归类、原文未写但生成卡需要补做法。
5. 原文每句至少一个原子点；不允许模型将多句合并、改写或静默丢弃。无法识别为句子的段落也必须完整记录为待澄清原子点。
6. 若没有可用 Provider，不降级编造：显示“未配置模型”，允许用户把已有 `atoms.md/modules` 放入 `xtemp` 后通过 UI 继续查看和回答。
7. 新一轮分析仅在用户确认「覆盖本轮 atoms/modules/questions 草稿」后执行；保留旧文件副本的策略采用目标工程当前工作习惯，不能新增 `.rule-studio`。

### 6.4 确认问题 UI

1. 复用现有 Intake 第 3 步的问题卡、选项、确认按钮和自定义文本框；文案改为 xspec 的类别、位置、建议。
2. 预设选项严格读取 `questions.md` 的 `选项` 槽；开放问题不伪造单选项，只展示文本回答。
3. 写 `answers.json` 后重新请求状态；不直接把 `questions.md` 改成已确认（这属于 xspec ask skill/后续修订动作）。
4. 展示“仍有待确认题”时后续卡片预览和写入保持锁定；全部答案存在后，允许继续，但如果问题文件仍待 Skill 修订，页面要写清“答案已登记，待按答案重算模块/卡片”。

**P2 验收：**

- 选择源文后每句都在 `atoms.md` 出现；
- 每个 A 编号只出现于一个 module；
- 低置信和范围外内容都有问题记录；
- 用 UI 写入的 `answers.json` 被 `ask-board.js` 读出；反向由 ask-board 写入时 UI 也可展示；
- 未确认问题不得进 P3 写卡。

---

## 7. 阶段 P3：卡片预览、二次确认、检查

### 7.1 目标

将当前 Intake 第 4/5 步的“需求清单与 Proposal”替换为 xspec 第 3/4 步：先展示基线候选与将生成的差异卡，再确认写 `knowledge/<玩法>/`，最后必须通过检查或明确失败。

### 7.2 候选基线卡与预览

**文件：** `cards.ts`、`check.ts`

1. `spawn(process.execPath, [baselineCandidatesScript, game, stage])` 执行现有 `baseline-candidates.js`；不使用 shell，不把玩法名拼接为命令字符串。
2. 捕获 stdout/stderr（各设大小上限）及退出码。脚本报错返回结构化错误，页面不能显示“候选为空”伪装成功。
3. 读取 `candidates/<阶段>.md`，以原格式显示；修改卡 ID 只能由候选清单选择。
4. 根据 modules 和确认后的 answers 生成**内存中的** `ST-*.md` / `index.md` 预览；同时给每条内容标原子点来源和基线卡。
5. 预览生成前逐项阻断：baseline 未确认、存在待确认问题、模块交叉校验失败、修改卡不在候选、空槽/未决内容、目标路径已是基线链之一。
6. UI 显示：新增/修改文件清单、每个文件 unified diff、写入路径、预计影响的基线卡、阻断项。

### 7.3 原子写入与防误覆盖

1. `POST /commit-preview` 只计算 diff，不写 `knowledge`；返回一个 `preview_id`（内容 hash）和写入文件 hash。
2. `POST /commit` 必须带 `preview_id` 与 `confirm: true`；服务端重新生成预览并比较 hash。任何输入、baseline、modules、answers、目标文件变更时，拒绝写入，要求用户重看 diff。
3. 写入时临时文件与 `rename` 原子替换；所有文件先写临时文件，失败时清理本轮 temp 并保留原始 knowledge。
4. 仅允许写 `knowledge/<validated-game>/index.md` 和 `ST-*.md`。拒绝 `index.md` 以外任意顶层文件、拒绝删基线库、拒绝跨玩法目录。
5. 目标玩法目录已有文件时，第一版默认只改由预览列出的阶段和 index；不执行目录清空。模块稿没有的旧卡不能静默删除，必须作为“需要人工处理”阻断。

### 7.4 检查与完成口径

1. 写入后运行 `check-cards.js <玩法>`，由它输出 `check-mechanical.md`、`base-coverage.md`。
2. 服务端/页面再读取 `check.md`；逐 A 编号显示：已写入、与基线相同、超出范围、未完成。
3. 机械检查有 problems 或 `check.md` 有未完成时，第 5 步显示失败、列出重跑阶段；不显示“已完成”。
4. 仅当全量原子点都有合法结论、无确定性问题、无待确认问答时，状态标记完成。

**测试：** `tests/server/xspec-cards.test.ts`、`tests/server/xspec-check.test.ts`

- `preview` 无写入；
- 错 preview hash 拒绝 commit；
- 写入失败时原文件不变；
- 修改卡不在候选拒绝；新增卡撞基线 ID 拒绝；
- `check-cards.js` 非零退出完整返回 stderr；
- 无差异阶段不创建；旧未管理卡阻断而非删除。

**P3 验收：**

- 浏览器看到的 diff 与 `git -C E:/WorkProjects/xc-spec-clarify diff -- knowledge/<玩法>` 一致；
- 目标工程已有 `check-cards.js` 复跑通过；
- 用 OpenCode 从第 4 步继续时能直接读取 UI 写出的阶段卡与 index；
- 任意未确认问题无法绕过 API 直写知识库。

---

## 8. 阶段 P4：Bun xspec flavor 与 tools 交付

### 8.1 构建入口

**文件：** `apps/desktop/xspec-bun-entry.ts`

1. 复用当前 Bun 入口的：`--no-open`、`--port`、自动端口、127.0.0.1、浏览器打开、静态 widget 解出。
2. 移除：`kb-default.zip` import、`workspace.json` 判据、首启解压 `<data>/kb`、`RULE_STUDIO_KB`、工作区模板等麻将环境变量。
3. 加入：`--project-root` 解析、xspec 根发现、`RULE_STUDIO_FLAVOR=xspec`、`XSPEC_PROJECT_ROOT=<resolved root>`、用户数据目录 `<LocalAppData>/RuleStudio/xspec`。
4. import xspec 服务入口而非默认麻将 `apps/web/src/index.ts`；明确打印：项目根、knowledge 路径、tools 路径、最终 URL。
5. 参数错误/根无效时退出码非零且打印修法，不开浏览器。

### 8.2 Build 脚本

**文件：** `build-desktop.mjs`、`stage-xspec-assets.mjs`

1. 增加 `--flavor mahjong|xspec`，默认 `mahjong`，未知值立即失败。
2. `--flavor xspec` 要求 `XSPEC_PROJECT_ROOT`（或显式 `--project-root`）有效；校验三项 xspec 根标记。
3. xspec stage 只复制静态 widget，**不读取或打包 knowledge/xtemp**。
4. 输出：`build/xspec-bun/XSpecIntake-<version>-win-x64.exe`；不能覆盖 `build/bun/RuleStudio...exe`。
5. xspec smoke 从编译产物运行：临时用户数据目录、`--project-root` 指向真实/fixture 项目根，验证：
   - `/intake` 200；
   - `/api/xspec/intake/library` 200 且包含全文基线；
   - `/api/xspec/intake/source` 可读一个 Markdown；
   - 静态 widget 200；
   - 临时用户数据不出现 knowledge 副本。
6. 现有 default / `--electron` / `--both` 语义不变。若 xspec 不支持 Electron，`--flavor xspec --electron` 立即清晰报“不支持”，不要悄悄打麻将包。

### 8.3 Delivery 脚本

**文件：** `deliver-exe.mjs`

1. 增加 `--flavor xspec`；默认仍保持当前交付语义直到用户明确切换（或待 xspec 成为唯一交付后再调整默认）。
2. xspec 默认目标仍是：

   ```text
   E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/tools
   ```

3. 取 `build/xspec-bun/` 的 exe，复制为稳定名 `rule-studio.exe`；按现有“ExecutablePath 在目标目录中”的规则停旧实例。
4. `VERSION.txt` 写：`product: xspec-intake-workbench`、`knowledge_mode: direct-project-read`、MahjongRuleKB 提交、目标工程 skill revision、构建时间、sha256、文件大小、启动命令。
5. 从**目标 tools 路径**启动交付文件，显式 `--project-root` 指向目标工程，跑 P4 smoke；结束必须杀进程、清临时用户数据；不允许留下 `.smoke-data`。
6. 只 `git add .opencode/skills/xspec-structure-diff/tools`，提交前报告目标工程其它 WIP，不连带 add；push 仅用户要求时执行。

**P4 验收：**

```bash
XSPEC_PROJECT_ROOT=E:/WorkProjects/xc-spec-clarify \
node .pi/skills/build-desktop/scripts/build-desktop.mjs --flavor xspec

XSPEC_PROJECT_ROOT=E:/WorkProjects/xc-spec-clarify \
node .pi/skills/release-delivery/scripts/deliver-exe.mjs --flavor xspec
```

- `tools/rule-studio.exe` 可双击或 CLI 启动；
- 把 `%LOCALAPPDATA%/RuleStudio/xspec` 删掉后，仍直接读取当前目标 knowledge；
- 默认麻将 Bun 包重新打包及四项现有 smoke 均通过；
- `git check-ignore` 证明 tools 可提交、`build/` 不可提交。

---

## 9. 测试与质量门禁总表

| 层级 | 重点 | 最小门禁 |
| --- | --- | --- |
| 纯函数/文件契约 | paths、knowledge 链、baseline、atoms、questions、preview hash | Vitest 临时 fixture；覆盖逃逸、循环、中文目录、CRLF |
| HTTP API | 同源写保护、锁定访问、错误码、预览不写入 | server 测试；所有写接口带/不带头、越级访问 |
| 与 xspec Skill 集成 | baseline 格式、answers 格式、候选/检查脚本 | 对目标工程 fixture 或隔离复制执行现有 JS 脚本 |
| UI | 步骤锁定、基线 Gate、问题自定义答案、diff 二次确认 | 浏览器 smoke；关键文本和状态可见 |
| Bun 构建 | 不内嵌 knowledge、从 project root 读取 | xspec build 产物启动检查 |
| 交付 | tools 内实际文件，不是 build 里的原文件 | 从 tools 启动四项路由/API，sha256 与 VERSION 一致 |
| 回归 | 当前麻将模式 | `npx tsc --noEmit`；有工作区全量 Vitest；无工作区 CI Vitest；默认 Bun smoke |

每个 P 阶段结束固定执行：

```bash
npx tsc --noEmit
RULE_STUDIO_WORKSPACE="E:/KBWorkspaces/mahjong" npx vitest run
npx vitest run
```

P0 起新增 xspec fixture 测试，不依赖真实 `E:/WorkProjects` 的未提交 WIP，避免 CI 失真。真实目标工程只用于最后的集成/交付烟测。

---

## 10. 风险、回滚与执行顺序

| 风险 | 预防 | 回滚方式 |
| --- | --- | --- |
| UI 和 Skill 文件格式不兼容 | 先做 parser/fixture，再调用真实辅助脚本 | xspec flavor 独立，不影响默认麻将；删除 `xtemp` 新会话文件即可 |
| 错根导致写到其他项目 | 三重根标记、显式参数优先、所有写前前缀校验 | 拒绝启动/拒绝写；不做跨根恢复猜测 |
| 原文更新后使用旧分析 | 每次状态计算 hash，变化即锁后续 | 不删除旧过程，用户明确 reset 生成新会话 |
| 预览与提交之间数据变了 | preview_id 绑定所有输入 hash，commit 时重算 | 拒绝提交，重新预览 |
| Node 脚本升级改变格式 | 集成测试使用目标 Skill 的固定 revision | 交付 VERSION 标 skill revision；不兼容则阻止 build |
| 打包被运行中的 exe 锁住 | 沿用按绝对 ExecutablePath 停旧进程 | 失败即报告具体 PID/路径，禁止换路径绕过 |
| 改动拖成通用框架 | 各 flavor 模块隔离，只提取薄 HTTP/文件工具 | 保持 xspec 目录可删除，不改 core packages |

推荐执行序列必须是 **P0 → P1 → P2 → P3 → P4**。P4 永远最后：先验证未打包的 xspec Intake 和现有 Skill 真能互操作，再固化为 exe；不要先制作一个只能打开、不能正确写流程文件的安装包。

---

## 11. 交付物清单与完成定义

完成时应有：

1. xspec flavor 的源代码、单元/API/集成测试；
2. 更新后的 build-desktop、release-delivery Skill 说明与脚本；
3. `build/xspec-bun/XSpecIntake-<version>-win-x64.exe`（被 ignore）；
4. 目标工程 `tools/rule-studio.exe` 与含 xspec 契约的 `VERSION.txt`；
5. 目标工程仅 tools 路径的提交（是否 push 由用户指示）；
6. `dev-docs/progress/` 进度记录、对应新阶段的 `dev-docs/progress-result/` 报告、遇到问题时的 `dev-docs/experience/` 记录。

宣称完成前必须同时满足：

- UI 创建的 xspec 过程可由命令行 Skill 从中间步骤继续；
- Skill 创建/修改的过程可由 UI 显示；
- 未确认基线、待确认问题、失效来源、无效 preview 任一存在时不能写 `knowledge/`；
- tools 下的交付 exe 从目标位置真实运行，读取实时 knowledge，而非内嵌快照；
- 默认麻将模式的类型检查、两套 Vitest 和 Bun 冒烟全绿。

---

## 12. 当前状态与下一操作

当前仅完成分析与本计划，**没有修改业务代码、打包入口或目标工程文件**。

下一操作是 P0.1：先实现并测试 xspec 项目根发现与逻辑路径防护。它是所有读取/写入安全边界的根，不通过前不得创建任何 xspec API 或 Bun 入口。

---

## 引用

- Bun 单文件编译：https://bun.sh/docs/bundler/executables
- Node.js `path.resolve`：https://nodejs.org/api/path.html#pathresolvepaths
- Node.js `fs.lstat`：https://nodejs.org/api/fs.html#fslstatsyncpath-options
- Node.js `child_process.spawn`：https://nodejs.org/api/child_process.html#child_processspawncommand-args-options
- 当前 Intake 页面：`apps/web/src/intake.ts`
- 当前 Intake 进度门禁：`apps/web/src/intake-progress.ts`
- 当前 Bun 打包：`.pi/skills/build-desktop/`
- xspec 流程：`E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/references/yaml/flow.yaml`
- xspec 规则：`E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/references/rules.md`
