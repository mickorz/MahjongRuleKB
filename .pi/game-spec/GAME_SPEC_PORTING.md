# GAME_SPEC Skills 移植说明（PORTING）

> 移植自 webbuild-kb（Game Template Factory v0.5）：`game-template-analysis`（阶段一：源码→需求基座策划案）与 `game-variant-requirements`（阶段二：基座+brief→变体需求规格）。
> 位置：本仓库 `.pi/game-spec/`（专放游戏 spec 相关 skill，与麻将规则侧 `skills/rule-copilot`、`skills/variant-intake-interview` 分离）。
> 本轮为**原样移植**，以下清单标注「可直接使用」与「待适配」项——适配知识库与变体流程时按此推进。

## 1. 可直接使用（零适配）

| 项 | 说明 |
|----|------|
| spec-standard 四件套 | GAME_SPEC_STANDARD / ID_STANDARD / TRACEABILITY_STANDARD / DOCUMENT_TEMPLATES——文档体系方法论，领域无关 |
| template-requirements-template.md | 需求基座 12 章模板（章节结构通用，内容按领域填充） |
| analysis-method.md 的方法学 | 证据分级（A/B/C）/ fp 稳定化 / 原子需求粒度 / Self-contained 原则 |
| variation-model.md | 可变边界五级分类与三层变更模型 |
| extract-inline-js.mjs | HTML 内联脚本提取与符号索引（纯 Node 零依赖，输入参数化） |

## 2. 待适配（领域与路径）

### 2.1 路径硬编码（4 个脚本）

| 硬编码 | 现值（webbuild-kb） | 适配方向 |
|--------|--------------------|---------|
| `REPO` 推导 | `HERE/../../../..` → webbuild-kb 根 | 改为 CLI 参数 `--repo` 或环境变量 |
| `BASE_DIR` | `workspace/game-clone/standalone/antpixelpuzzle` | 改为知识库目标（如 `RULE_STUDIO_WORKSPACE` 工作区） |
| `SERVE`（game-clone skill） | webbuild-kb 的 serve-game.mjs | MahjongRuleKB 无此 skill——按需替换或删除 |
| playwright 依赖 | webbuild-kb `workspace/common` | MahjongRuleKB 无——需 `npm i -D playwright` 或移除浏览器验证层 |

涉及脚本：`build-variant.mjs` / `validate-variant.mjs` / `replay-solved.mjs`（`extract-inline-js.mjs` 零依赖可直接用）。

### 2.2 领域语义（SKILL.md 与文档内容）

| 项 | 现状（游戏策划案域） | 适配方向（麻将规则知识库域） |
|----|--------------------|---------------------------|
| 基座/变体模型 | 蚂蚁搬画 → Ocean Puzzle | **天然同构**：杭州基础规则（base/hangzhou）→ 萧山差异规则（variants/xiaoshan）——基座/变体词汇直接映射 |
| 「游戏策划案」12 章结构 | 概述/流程/模块/SDD/UI/规则/关卡/美术/音效/验收 | 裁剪为「规则域」结构：规则卡结构/配置字段/条款差异/数值参数/验收 |
| 样本引用 | antpixelpuzzle（60 关/40 机制/116 原子行为） | 标注为外部参考样本；MahjongRuleKB 首个样本待产 |
| SOLVED/求解器/fastSim | 游戏专属（蚂蚁搬画附属能力） | 麻将域无对应——**不移植**（skill 已定位为附属能力） |
| 求解器相关性 | 关卡可解性 | 麻将变体可对应「规则一致性/完备性校验」（编译器已具备） |

### 2.3 与现有 skills 的关系（互补，不替代）

| 现有 skill | 关系 |
|-----------|------|
| `rule-copilot` | 规则咨询（读侧）——GAME_SPEC 方法论可为其提供文档体系 |
| `variant-intake-interview` | 变体访谈（输入侧）——其产出可直接作为 game-variant-requirements 的 variant-brief.md |

### 2.4 建议适配顺序

1. `extract-inline-js.mjs` 先跑通（零适配，可用于任何 HTML/JS 源码盘点）。
2. 决定 MahjongRuleKB 的「基座/变体」对象：杭州基础规则卡 = 基座，萧山差异规则 = 变体。
3. 按 GAME_SPEC_STANDARD 裁剪规则域目录骨架（建议：00 概述 / 01 规则域流程 / 02 规则模块 / 03 数据模型（Zod schema）/ 04 验收 / 05 追踪）。
4. game-variant-requirements 的八步推导（映射/继承/替换/扩展/删除/冲突/完整性/验收）直接适用——杭州→萧山的差异规则卡就是首个变体需求样本。
