# 第三方参考项目清单（REFERENCES.md）

> 维护规则：所有第三方项目只读，不修改源码；复用代码前必须核对 License；本文件随仓库入库。
> 引入方式分两类：本地只读目录（默认也随仓库入库，重新下载/克隆覆盖更新；需排除的单独在 .gitignore 追加）与 Git Submodule（固定 commit，gitlink 入库）。
> 引入日期：逐条在表格登记时记录。

| ID | 项目 | 仓库 | 本地路径 | 固定 commit | License | 复用策略 | 研究目的 |
|---|---|---|---|---|---|---|---|
| REF-002 | PrdGameSkill | `https://github.com/mickorz/PrdGameSkill`（submodule 跟踪分支 `main`） | `thirdparties/PrdGameSkill` | `d28ed0a16cad8d9c23dde925e591ef326b81874d`（2026-11-24 引入，与远端 `main` 一致） | 未发现 LICENSE 文件 | 只读参考，禁止复制任何代码 | 游戏 PRD 技能库与 Interactive Game PRD 方法论；Game Requirement IR、交互式 HTML 需求文档与规则模拟器思路，供 MahjongRuleKB 后续 PRD / 规则代码生成对接参考。**其自身子模块（thirdparties/*）不拉取** |
| REF-003 | OpenSpec | `https://github.com/Fission-AI/OpenSpec`（submodule 跟踪分支 `main`） | `thirdparties/OpenSpec` | `f1cd852f4edce22b8df9548a4df889172ca8ff25`（2026-11-24 引入，与远端 `main` 一致，tag @fission-ai/openspec@2.2.0） | MIT（Copyright 2025 FISSION AI INC） | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | Spec-driven development（SDD）规范与工作流方法论；供 Rule Studio 的提案、规格变更与验收流程设计参考 |
| REF-004 | universal-spec-mcp | `https://github.com/ahmedelpannann/universal-spec-mcp`（submodule 跟踪分支 `main`） | `thirdparties/universal-spec-mcp` | `36c0eceb0a2c7e82fe7d2ea74f3596fcebf104f2`（2026-11-24 引入，与远端 `main` 一致） | MIT | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | MCP 形式的规格（spec）工作流工具；供 Rule Studio 的规格变更与校验流程设计参考 |
| REF-005 | zenstory | `https://github.com/zenstory-ai/zenstory`（submodule 跟踪分支 `main`） | `thirdparties/zenstory` | `93f3654ede5230bb62d51d9a7fd0f6b7827cfc46`（2026-11-25 引入，与远端 `main` 一致） | AGPL-3.0 | 只读参考，**禁止复制任何代码**（AGPL 传染风险）；布局思路提炼后写入本项目自己的文档 | 对话式创作工作台的三栏布局实现：跨断点单树、可拖拽面板、常驻状态栏、侧栏 tab 化、Diff 审阅交互；供 Rule Studio 本地 Web 工作台的布局与冲突裁决 UI 参考。调研结论：`dev-docs/research/2026-11-25-zenstory UI布局调研与借鉴.md` |
| REF-006 | docwriter | `https://github.com/docwriter-org/docwriter`（submodule 跟踪分支 `main`） | `thirdparties/docwriter` | `449f41cbe74d2bf5fd89f478b7e67951ce77746f`（2026-11-27 引入，与远端 `main` 一致） | MIT（Copyright 2026 DocWriter contributors） | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | 本地 Markdown 编辑器，写作者与 AI agent 共同评审修改；供 Rule Studio 本地 Web 工作台的编辑器与 AI 协作评审交互参考 |
| REF-007 | PlotPilot | `https://github.com/shenminglinyi/PlotPilot`（submodule 跟踪分支 `master`） | `thirdparties/PlotPilot` | `fcd87ab81c9b977edb76669f4f652bbd2d2670b4`（2026-11-27 引入，与远端 `master` 一致，tag v4.8.1） | Apache 2.0 + Commons Clause v1.0 | 只读参考，禁止复制代码用于销售用途（Commons Clause 限制），保守处理为仅提炼方法论 | 【墨枢】作者的领航员（剧情写作 AI 导航工具）；供 Rule Studio 生成链路中的章节装配与文档导航思路参考 |
| REF-008 | markra | `https://github.com/markrahq/markra`（submodule 跟踪分支 `v2`） | `thirdparties/markra` | `50dbe6459c8ff194dc1ce4842f6396a7b66f2b9d`（2026-11-27 引入，与远端 `v2` 一致，tag v2.14.9） | AGPL-3.0 | 只读参考，**禁止复制任何代码**（AGPL 传染风险）；交互思路提炼后写入本项目自己的文档 | 所见即所得 Markdown 编辑器，原生集成 AI、数据本地化；供 Rule Studio Web 工作台的编辑器与 AI 辅助编辑交互参考 |
| REF-009 | storyflow | `https://github.com/isoenthusiast/storyflow`（submodule 跟踪分支 `main`） | `thirdparties/storyflow` | `eb3ded9aab80e74ad9f2ac0165ee3c97be6ae632`（2026-11-28 引入，与远端 `main` 一致） | MIT（Copyright 2026 StoryFlow contributors） | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | 对话式编辑台：把想法变成故事，带可视化工作流与可选 agent 协助；供 Rule Studio 对话编辑意图路由与工作流编排参考 |
| REF-010 | xc-ui-flow | 本地目录 `E:\WorkProjects\xc-ui-flow`（junction 链接至 `thirdparties/xc-ui-flow`，**不入库**，见 .gitignore） | `E:\WorkProjects\xc-ui-flow` | 本地仓库 HEAD `4bbd259d760ecc066091174ce2aa8f7b30056b31`（2026-11-28 引入时记录，本地目录会随开发漂移，不锁 commit） | Apache 2.0 | 只读参考，复用方法论时可复制（Apache 2.0 允许），需保留版权声明 | 本地开发的 UI 流程参考项目（Electron + Web）；供 Rule Studio 本地 Web 工作台的界面流程参考 |
| REF-011 | skills（Matt Pocock） | `https://github.com/mattpocock/skills`（submodule 跟踪分支 `main`） | `thirdparties/skills` | `255351f0a1d3a3a1b6fcf87200c1110f5e8c5777`（2026-11-30 引入，与远端 `main` 一致，tag v1.3.2-20-g255351f） | MIT（Copyright 2026 Matt Pocock） | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | Matt Pocock 的日常工程 agent skills（小型、可组合、适配任意模型）；供 Rule Studio 的 SKILL.md 编写风格与 skill 工作流拆分方式参考 |
| REF-012 | grillboard | `https://github.com/wayne930242/grillboard`（submodule 跟踪分支 `main`） | `thirdparties/grillboard` | `fad2b798dd059b75dc30a26373ed00919340ff4a`（2026-11-30 引入，与远端 `main` 一致） | MIT（Copyright 2026 Wei Hung） | 只读参考，复用方法论时可复制（MIT 允许），需保留版权声明 | 浏览器里的实时决策树访谈（claude CLI 会话渲染为卡片画布，非 MCP 往返）；供 Rule Studio 需求澄清/规则方裁决访谈交互（对应 unresolved.yaml 裁决流程）的界面参考 |
| REF-013 | thinkrail | `https://github.com/JetBrains/thinkrail`（submodule 跟踪分支 `main`） | `thirdparties/thinkrail` | `27241a387e63b62b1cc8d60b1692d0de49819285`（2026-11-30 引入，与远端 `main` 一致） | Apache 2.0 | 只读参考；`pi-extensions/ask-user-question` 的 `src/core.ts`（245 行，type-only import，纯函数）与 `src/questionnaire.ts`（87 行）允许复制，需保留版权头并在仓库 NOTICE 声明 | pi 生态的结构化提问工具实现（`ask_user_question`）：参数契约、1-4 选项校验、answered/deferred/abandoned 三态结果、`terminate: true`（pi Runtime 语义，非 OpenAI 原生，本仓库需自建暂停恢复）；供 Rule Studio 变体导入的交互式拷问环节移植（见 `dev-docs/design/2026-11-30-变体导入与交互式拷问工作流-验证后需求文档-v1.2.md` §3）。TUI/Dialogs 部分不移植 |
| REF-014 | PiBot（apps/desktop 桌面壳） | 本地目录 `E:\WorkProjects\pi-code-mode\thirdparties\PiBot`（junction 未建，不入库，见 .gitignore） | `E:\WorkProjects\pi-code-mode\thirdparties\PiBot` | 本地仓库 HEAD 随上游漂移，不锁 commit（2026-11-30 评估 desktop 桌面壳时记录） | Apache 2.0（NOTICE：不得使用 PiBot 名称/logo） | 只读参考，复用方法论时可复制（Apache 2.0 允许），须保留版权声明且不得用 PiBot 品牌名 | Electron 桌面端打包参考：窗口创建（dev loadURL / 打包 loadFile）、electron-builder.yml 的 NSIS 配置、ELECTRON_RUN_AS_NODE 跑内嵌服务、createRequire banner 兼容 CJS 依赖；Rule Studio 桌面端（apps/desktop）据此自写薄壳，未复制其代码 |
| REF-015 | cc-switch | `https://github.com/farion1231/cc-switch`（submodule 跟踪分支 `main`） | `thirdparties/cc-switch` | `754fed72d428c66c1e6ed45f38601ac25ded90c6`（2026-11-30 引入，与本地参考副本 xc-ui-flow/thirdparties/cc-switch 的 HEAD 一致，tag v4.0.43） | MIT（Copyright 2025 Jason Young） | 只读参考，复用方法论/界面时须保留版权声明（MIT 允许） | Claude Code / Codex / Gemini CLI / Pi 等十余种 Agent CLI 的供应商配置一键切换器（Tauri 2 桌面应用）：多供应商 profile 管理、MCP / Skills / Prompt 集中管理、各 CLI 配置文件读写适配。供 Rule Studio 的「服务商与模型」设置面板与多 provider 切换交互参考（对应 providers.json 与 /settings 的演进方向） |
| REF-016 | openworkbuddy | `https://github.com/CatCatUncle/openworkbuddy`（submodule 跟踪分支 `main`） | `thirdparties/openworkbuddy` | `ac0143962cae8abfa0af13adcc5cb061aea67377`（2026-12-01 引入，与远端 `main` 一致，v0.21.1） | **PolyForm Noncommercial 1.0.0**（部分目录如部署/CI 配置、辅助脚本、评估任务集、skill 模板、文档中的代码样例另以 MIT 授权，清单见 `COMMERCIAL-LICENSE.md`；商用须购买商业授权） | 只读研究，**禁止复制代码**（非商用许可 + 商用需付费）；只可提炼方法论与界面流程，写入本项目自己的文档并标注来源 | 本机优先、源码可查看的 AI 办公工作台：把请求与素材转成可编辑的 PPTX/DOCX/XLSX/HTML，自选模型与 Skills/MCP 工具，执行过程可查看、成果可核对；供 Rule Studio 的「需求 → 可编辑交付物」链路与 skill 编排交互参考 |
| REF-017 | OpenGame | `https://github.com/nexu-io/opengame`（submodule 跟踪分支 `main`） | `thirdparties/opengame` | `0394c784052522637eb4eae29323d4b3201da2bc`（2026-12-11 引入，与远端 `main` 一致） | Apache 2.0 | 只读参考，复用方法论时可复制（Apache 2.0 允许），需保留版权声明 | 开源 Super Game Agent：把本地 coding agent（Claude Code / Codex / DeepSeek 等）变成游戏工作室，25 个可玩模板（3D/体素/像素/9:16）remix 与 re-style、自动化逻辑校验/平衡模拟/headless playtest、发布 9 游戏平台 + 9 广告网络；供 `.pi/game-spec/` 的 game-template-analysis / game-variant-requirements（源码逆向 → 基座策划案 → 变体需求）与模板变体生成、游戏验收门禁思路参考 |

## Submodule 引入与登记流程

1. 引入：`git submodule add <仓库地址> thirdparties/<项目名>`，克隆后固定到目标 commit。
2. 忽略规则：`.gitignore` 默认不忽略 `thirdparties/`，无需白名单；如某个本地只读目录不入库，单独追加该目录的 ignore 条目。
3. 登记：在本文件表格新增一行，固定 commit 用 `git -C thirdparties/<项目名> rev-parse HEAD` 获取；License 读取仓库内 LICENSE 文件，无 LICENSE 的仓库填「未发现 LICENSE 文件」并将复用策略标为「只读研究，禁止复制任何代码」。
4. 一并提交：`.gitmodules`、submodule gitlink、本文件。
5. 本地只读目录：无 gitlink，其余流程相同（登记、提交清单）；不入库的单独追加 ignore 条目。

## 说明

1. Submodule 只作为源码研究与方法论参考，不代表全部集成进最终产品；集成决策记录在 `dev-docs/research/`。
2. 更新方式：本地目录用重新下载/克隆覆盖；Submodule 用 `git submodule update --remote <path>` 固定新 commit 并更新本表。
3. 复用第三方代码前核对其 License 与版权声明；复用思想则把提炼后的内容写进本仓库自己的文档并标注来源。
