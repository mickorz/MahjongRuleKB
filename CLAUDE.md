# CLAUDE.md

本仓库（MahjongRuleKB）的开发过程文档管理规范。

## 关键决策（已定，不要重开）

### Rule Studio 不走 PiBot 二开路线（2026-11-24 终止）

已实测过：环境打通 1 天、改名要动 30+ 文件（i18n 约 130 处 + 打包身份 + 数据目录名）、Capability 裁剪留下 142 处 UI 与宿主侧引用并叠加每次上游合并的冲突。结论：**不要再找「大而全的 Agent 桌面应用」做基座**，也不要自建完整 Agent 运行时。

- 备份（要查历史实现去这两处，不要重写）：KB 分支 `archive/rule-studio-pibot`；fork `mickorz/PiBot` 的 `main`（`d0f0d09`，含改名、NOTICE 派生声明、README 裁剪说明）
- 现行路线：`studio` CLI 内核（浏览 / `propose` / `validate` / `diff` / `apply` / 历史，提案存 `<kb>/.rule-studio/`，门禁进程内）→ 配 `SKILL.md` 用现成 AI 客户端驱动 → 再叠本地 Web 工作台（Node 服务 + React，仅监听 `127.0.0.1`，不用 Electron）
- 前提：KB 领域层先拆成纯函数：`packages/schema/src/` + `parser/` + `packages/compiler/src/` 不得 `import "node:*"`、不读写 `process`，磁盘与命令行只在 `cli/`；编译器不修改输入、结果与编译次数和变种顺序无关
- 与路线无关、必须保留的设计（不要因换路线而推翻）：提案与门禁 G1-G4、事务状态机（先取写锁再校验 Hash、新建文件回滚、`recovery_failed` 不自动重试）、Agent 工具白名单、G5 Gold Set 门禁默认关闭且只由用户触发
- 产品需求与评审结论仍然有效：`dev-docs/design/2026-11-24-RuleStudio需求文档.md`、两轮评审原文、`dev-docs/design/2026-11-24-RuleStudio技术路线对比.md`

### 工作区物理分离（2026-11-30）

`documents/` 与 `packages/rulebook/` 已从代码仓库移出，改为自包含**工作区**目录（`workspace.json` + `documents/` + `rulebook/` + `.rule-studio/`）。代码仓库只留程序（apps/packages/tests）。

- 当前工作区：`E:\KBWorkspaces\mahjong`（由旧仓库布局迁移，`node apps/cli/src/init-workspace.ts --from <旧仓库> --to <工作区>`）
- 所有读写数据的命令/服务都需要 `RULE_STUDIO_WORKSPACE` 指向工作区；未设置时 CLI 给初始化指引，读真实数据的测试自动跳过（vitest.config.ts 条件排除）
- 路径契约唯一定义：`packages/compiler/src/paths.ts`（相对工作区根）；证据路径旧前缀 `packages/rulebook/` 在入口由 `upgradeLegacyAssetPath` 升级为 `rulebook/`
- 设计：`dev-docs/design/2026-11-30-工作区物理分离设计.md`

## 开发文档目录：`dev-docs/`

`dev-docs/` 是本仓库专门保存开发过程文档的目录（随仓库入库，正常提交推送）。

> 边界：仓库根 `docs/` 是**读者向**文档（随项目分发、README 链接引用）；
> `dev-docs/` 只服务开发过程，两者不混放。

### 规则

1. **所有开发过程文档必须放在 `dev-docs/` 目录下**，不要散落在仓库根目录或其他位置。
2. **新建文档时先判断类型**，放入对应类型的子文件夹；子文件夹不存在时按需创建。
3. 子文件夹按文档类型分类，命名使用小写英文和连字符（kebab-case），例如：

   | 类型 | 子文件夹 | 说明 |
   |------|----------|------|
   | 设计方案 | `dev-docs/design/` | 架构设计、技术方案、接口设计 |
   | 会议记录 | `dev-docs/meeting/` | 会议纪要、讨论记录 |
   | 问题排查 | `dev-docs/troubleshooting/` | Bug 分析、故障排查、复盘 |
   | 调研笔记 | `dev-docs/research/` | 技术调研、选型对比、学习笔记 |
   | 任务计划 | `dev-docs/planning/` | 任务拆解、进度计划、里程碑 |
   | 任务待办 | `dev-docs/todos/` | 后续计划中的任务池（backlog，尚未启动的任务想法与待办清单） |
   | 执行进度 | `dev-docs/progress/` | 阶段性进度总结、里程碑状态 |
   | 执行报告 | `dev-docs/progress-result/` | 阶段完整执行报告、验收结果（区别于 progress 的持续进度表） |
   | 使用指南 | `dev-docs/guides/` | 操作手册、环境搭建、工作流说明 |
   | 经验沉淀 | `dev-docs/experience/` | 踩坑记录、问题解决方案、经验教训 |

4. 若现有分类不适用，可新建类型子文件夹，但需保持命名风格一致，并在本文件表格中补充登记。
5. **需求/计划文档生命周期归档**：`dev-docs/design/` 中的需求文档完成后，移动到 `dev-docs/design/completed/` 下归档；`dev-docs/planning/` 中的执行/计划文档同理，完成后移动到 `dev-docs/planning/completed/`；`dev-docs/todos/` 中的待办同理，完成后移动到 `dev-docs/todos/completed/`。归档由后续会话自动执行，无需向用户确认。
6. 文档统一使用 Markdown 格式，文件名应能体现内容，例如 `2026-10-03-workflow-design.md`。
7. **自动归类，无需询问**：发现 `dev-docs/` 根目录下有未归类的文档时，直接按内容判断类型并移动到对应子文件夹，不要向用户确认。

## 进度文件夹：`dev-docs/progress/` 与报告文件夹：`dev-docs/progress-result/`

`dev-docs/progress/` 专门用于记录项目阶段性执行进度；`dev-docs/progress-result/` 专门用于沉淀阶段完整执行报告（区别于 progress 的持续进度表：progress 是滚动维护的状态，progress-result 是一次成稿的阶段报告）。

### 规则

1. **阶段完成必须记录**：每完成一个阶段/里程碑，必须更新进度文档，不得只提交代码不更新进度。
2. **双文件夹同步更新**：每次执行完一个里程碑，除更新 `dev-docs/progress/` 外，还必须同步更新 `dev-docs/progress-result/` 中的对应阶段执行报告（新建或追加）。两个文件夹缺一不可。
3. **每阶段独立报告文件**：阶段报告按阶段命名（`P0-执行报告.md`、`P1-执行报告.md`、`P2-执行报告.md`...），**新阶段内容必须写入新文件，禁止向其他阶段的报告文件追加**（含 `cat >>`）。已完成阶段的报告视为只读；报告内引用其他阶段（如"P2 方向"）允许，但不承载其他阶段的执行记录。
4. **进度文档要求维护到位**：更新 `dev-docs/progress/执行进度.md`（持续维护的总进度文档）中的里程碑状态表，并视情况为该阶段新建独立进度/验收文档；记录内容包括：完成时间、交付清单、commit 记录、经验索引、遗留问题。
5. **进行中也要反映**：阶段启动、中途重要节点（如架构决策、验收通过/失败）都应同步到进度文档，保证文档与仓库实际状态一致。
6. 新的进度文档放入本文件夹，命名体现阶段或日期，例如 `P0-验收报告.md`、`2026-10-03-执行进度.md`。

## 经验文件夹：`dev-docs/experience/`

`dev-docs/experience/` 专门用于沉淀开发过程中遇到的坑点和解决方案。

### 规则

1. **遇到坑必须记录**：开发中碰到坑（如环境问题、依赖冲突、隐蔽 Bug、反直觉行为等）并解决后，将问题现象、原因分析、解决步骤记录到 `dev-docs/experience/` 下，一篇文档记录一个问题。
2. **解决问题前先查经验**：每次遇到问题时，必须先到 `dev-docs/experience/` 下查找是否之前碰到过类似问题：
   - 若有记录，优先按已有经验尝试解决，解决后视情况补充更新原记录（如新的解决方法、适用版本变化）。
   - 若无记录，解决完成后再将完整过程沉淀为新文档。
3. 经验文档建议结构：**问题现象 → 排查过程 → 根因 → 解决方案 → 预防/注意事项**，文件名体现问题关键词，例如 `node-version-conflict.md`。

## 评审意见处理

用户在对话中发送评审意见（对已有设计/计划文档的批注、修改建议、评审结论）时，必须先将评审意见原文完整保存到 `dev-docs/design/` 下，命名为 `<日期>-<被评审文档名>评审意见.md`，再根据评审意见修改对应文档；修改后在被修改文档头部加修订记录，说明按哪份评审意见做了哪些变更。评审意见中引用的数字、事实要核对原文，与实测不一致时按实测写并在修订记录中注明。

## 开发工具：`packages/dev-tools/`（替代已删除的 `dev-examples/` 沙盒）

2026-12-02 起不再有 `dev-examples/`。开发期工具与冒烟脚本统一放 `packages/dev-tools/`，按 package 管理：

1. **工具（`src/`）**：可复用、纯函数 + CLI、纳入类型检查。新增工具必须 `import { isMain } from "./main.ts"` 守卫 CLI 入口（Windows 下 `import.meta.url` 是 `file:///C:/`，字符串拼 `argv[1]` 永远不相等），并在 `package.json` 登记 npm script。
2. **冒烟脚本（`smoke/`）**：需要真实模型/网络，手动跑、不进 CI、不纳入类型检查。只验证链路跑通，不作质量断言。
3. **不再接受一次性 patch 脚本**：以前 `dev-examples/patch-*.mjs` 那种「对源码做字符串替换」的脚本一律不写——直接改源码。目录重构后的引用修正用 `npm run migrate-imports`（带 `--dry` 预览）。
4. 运行产物（日志、临时输出、字体等生成物）不入库；目录本身与脚本随仓库入库。详细说明见 `packages/dev-tools/README.md`。
5. 毕业路径：`smoke/` 里验证通过的逻辑 → 合入 `apps/`/对应 `packages/` → 删除冒烟脚本。

## 第三方参考项目：`thirdparties/` 与清单 `thirdparties/REFERENCES.md`

`thirdparties/` 存放只读的外部参考项目（本地目录或 Git Submodule）；`thirdparties/REFERENCES.md` 是参考项目清单（地址、License、固定 commit、研究目的），随仓库入库。

### 规则

1. **引入必登记**：每引入一个第三方项目（无论本地目录还是 Submodule），必须同步更新 `thirdparties/REFERENCES.md`：ID（REF-xxx 连续编号）、仓库地址、本地路径、固定 commit、License、复用策略、研究目的。
2. **只读参考**：仅用于查阅方法论、模板和文档结构，不得直接修改任何第三方项目内容。
3. **Submodule 固定 commit**：Submodule 固定明确 commit 并随仓库提交（克隆后 `git submodule update --init --recursive` 还原）；`.gitignore` 默认不忽略 `thirdparties/`，直接引入即可；不入库的本地只读目录单独追加 ignore 条目。
4. **升级方式**：本地目录用重新下载/克隆覆盖；Submodule 用 `git submodule update --remote` 固定新 commit 并更新清单。
5. **复用前检查**：复用第三方代码前核对其 License 与版权声明；无 License 的仓库只读研究、禁止复制代码。
