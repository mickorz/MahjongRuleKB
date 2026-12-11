# 交付文件：Game Spec 文档体系 Skill 移植（game-template-analysis / game-variant-requirements）

> 交付日期：2026-12-10 · 交付 commit：0b16c1b（本仓库 main）
> 来源工程：webbuild-kb（Game Template Factory v0.5，commit 7484b3e）
> 交付性质：Skill 原样移植 + 待适配清单（知识库/变体流程适配为后续工作）
>
> 位置变更（2026-12-11）：三个 Skill 已从 `skills/` 移至 `.pi/game-spec/`（专放游戏 spec 相关 skill），本文 `skills/` 路径为交付时点快照。

## 一、交付概述

将 Game Template Factory 的两个核心 Skill 移植到本仓库 `skills/` 目录（遵循本仓库顶层 skills/ 组织约定，与 rule-copilot、variant-intake-interview 并列）。

| Skill | 能力 | 版本 |
|-------|------|------|
| `skills/game-template-analysis` | 阶段一：源码/资产 → 需求基座策划案（GAME_SPEC 文档包） | 0.5 |
| `skills/game-variant-requirements` | 阶段二：基座策划案 + 产品原始需求 → 完整变体需求规格 | 0.4.0 |

移植说明（可直接用/待适配清单）见 `skills/GAME_SPEC_PORTING.md`。

**补充交付**：Game Template 产物目录 `workspace/game-template/`（271 文件 / ~9.5MB）——基座策划案文档包与 Ocean Puzzle 变体源/构建产物（详见 §二.2 与 §六）。

## 二、交付物清单（Batch 1：15 文件 + 补充：产物目录 271 文件）

```
skills/
├── GAME_SPEC_PORTING.md                    # 移植说明与适配清单
├── game-template-analysis/
│   ├── SKILL.md                            # 工作流编排（基座生产九步）
│   ├── references/
│   │   ├── spec-standard/                  # 公共规范四件套（领域无关，直接可用）
│   │   │   ├── GAME_SPEC_STANDARD.md       # 文档体系标准（三原则/目录骨架/SDD 三分法/三层变更）
│   │   │   ├── ID_STANDARD.md              # 16 类 ID 前缀与追溯链规范
│   │   │   ├── TRACEABILITY_STANDARD.md    # 三层变更登记/覆盖矩阵/审计独立性
│   │   │   └── DOCUMENT_TEMPLATES.md       # TPL-01~06 文档模板集
│   │   ├── analysis-method.md              # 逆向分析方法（证据分级/fp 稳定化/原子粒度）
│   │   ├── variation-model.md              # 可变边界五级分类与五条变化轴
│   │   ├── template-requirements-template.md # 需求基座 12 章文档模板
│   │   └── engines/canvas-inline.md        # 原生 Canvas 单文件引擎档案（含实测经验）
│   └── scripts/
│       ├── extract-inline-js.mjs           # 内联脚本提取+符号索引（零依赖，可直接用）
│       ├── build-variant.mjs               # 变体构建器（游戏域专用，待适配）
│       ├── validate-variant.mjs            # 变体验收器（游戏域专用，待适配）
│       └── replay-solved.mjs               # 解回放回归（游戏域专用，待适配）
└── game-variant-requirements/
    └── SKILL.md                            # 八步推导工作流（映射/继承/替换/扩展/删除/冲突/完整性/验收）
```

## 二.2 补充交付：Game Template 产物（workspace/game-template/，271 文件 / ~9.5MB）

```
workspace/game-template/
├── .gitignore                              # 排除 builds 回归运行产物与比对记录
├── antpixelpuzzle/
│   └── GAME_SPEC/                          # 基座策划案文档包（57 文档，标准结构 v0.5）
│       ├── README.md                       # 导航 + 阅读路径
│       ├── 00-overview/                    # GAME_OVERVIEW + SPEC_INDEX
│       ├── 01-core-flows/                  # 核心流程/状态机/异常流程
│       ├── 02-modules/MOD-001~010/         # 每模块 MODULE_SPEC + SDD + ACCEPTANCE [+UI_DESIGN]
│       ├── 03-system-design/               # SDD 四件
│       ├── 04-ui-design/                   # 页面清单/跳转/全局规范
│       ├── 05-game-rules/GAME_RULES.md
│       ├── 06-level-design/                # LEVEL_SPEC/CONFIGURATION
│       ├── 07-art-assets/                  # 风格/清单/规格
│       ├── 08-audio-animation/             # 音频/动画规格
│       ├── 09-acceptance/                  # 测试计划/回归矩阵
│       ├── 10-traceability/                # 追踪矩阵/源码证据/未确认问题
│       └── DOCUMENT_AUDIT.md               # 覆盖矩阵与审计（自评初稿）
├── variants/ocean-puzzle/                  # Ocean Puzzle 变体源
│   ├── variant.json                        # 变体配置（主题/存档键/每日池/i18n/ground）
│   ├── levels.variant.mjs                  # 20 关定义（六要素+build）
│   ├── solution.json                       # 解序列+逐关指纹+统计
│   ├── variant-brief.md                    # 产品原始需求（输入侧样本）
│   └── levels-40-append.txt                # 生成器追加段（历史产物）
└── builds/ocean-puzzle/                    # 独立可部署产物（GTA-5 时点 20 关版）
    ├── index.html + _local.html
    ├── fonts.css + fonts/（193 woff2）+ img/
    ├── resources-manifest.json             # 全文件 SHA256
    └── build-meta.json                     # 构建元数据
```

> 注：builds 为 GTA-5 时点产物（20 关版）；60 关版产物在 webbuild-kb 侧未随本批迁移（validation 运行产物按 .gitignore 排除）。

## 三、能力说明

### game-template-analysis（阶段一）

从源码逆向分析生成**需求基座策划案**（GAME_SPEC 文档包）：12 章固定结构、REQ-BASE 原子需求编号、事实/推断分级（A/B/C）、可变边界五级分类（保留/配置化/替换/扩展/重构）、源码映射与证据索引。

- 输出物示例（外部参考）：webbuild-kb `antpixelpuzzle/GAME_SPEC/`（57 文档/46 条母需求/116 条原子行为/覆盖矩阵五向全过）。

### game-variant-requirements（阶段二）

从基座策划案 + 产品原始需求（variant-brief）推导**完整变体需求规格**：八步推导（映射/继承/替换/扩展/删除/冲突/完整性/验收前置），输出带 REQ-VAR 编号的完整目标产品定义（非差异清单，Self-contained）。

- 输出物示例（外部参考）：webbuild-kb `ocean-puzzle/OCEAN_PUZZLE_REQUIREMENTS.md`（27 条 REQ + 追踪矩阵 + 运行时证据）。

## 四、可直接使用（零适配）

| 项 | 说明 |
|----|------|
| spec-standard 四件套 | 文档体系方法论（目录骨架/ID 规范/追踪/审计），领域无关 |
| DOCUMENT_TEMPLATES 模板集 | 各文档固定章节模板（裁剪规则：可增不可删核心章节） |
| variation-model | 可变边界五级分类与五条变化轴判定 |
| template-requirements-template | 需求基座 12 章模板 |
| extract-inline-js.mjs | 纯 Node 零依赖，可直接用于任何 HTML/JS 源码盘点 |
| 分析方法学（analysis-method） | 证据分级/fp 稳定化/原子粒度/Self-contained 原则 |

## 五、待适配清单（后续知识库与变体流程适配）

### 5.1 路径硬编码（3 个脚本）

| 硬编码 | 现值 | 适配方向 |
|--------|------|---------|
| REPO 推导 | `HERE/../../../..` → webbuild-kb 根 | 改 CLI 参数 `--repo` 或本仓库根推导（层级不同需重算） |
| BASE_DIR | `workspace/game-clone/standalone/antpixelpuzzle` | 改为知识库目标对象（见 §5.2） |
| SERVE 依赖 | webbuild-kb 的 game-clone serve-game.mjs | 本仓库无 game-clone skill——按需移除浏览器验证层或自建 |

- playwright 依赖：本仓库未装（需要时 `npm i -D playwright`）；`extract-inline-js.mjs` 不受影响。
- `extract-inline-js.mjs` 可直接使用。

### 5.2 领域语义适配（游戏策划案 → 麻将规则知识库）

| 维度 | 游戏域现状 | 麻将规则域适配建议 |
|------|-----------|------------------|
| 基座/变体模型 | 蚂蚁搬画 → Ocean Puzzle | **天然同构**：杭州基础规则卡（base/hangzhou）= 基座，萧山差异规则（variants/xiaoshan）= 变体 |
| GAME_SPEC 12 章 | 概述/流程/模块/SDD/UI/规则/关卡/美术/音效/验收 | 裁剪为规则域结构：规则卡结构/配置字段/条款差异/数值参数/一致性验收（SDD 可对接 packages/schema 的 Zod 定义） |
| 原子需求 | 游戏行为（点击/入槽/行军/胜负） | 规则条款（番型/计分/禁止事项/流程差异） |
| SOLVED/求解器/fastSim | 游戏专属附属能力 | **不移植**——麻将域对应物为编译器一致性校验（packages/compiler 已具备） |

### 5.3 与现有 skills 的关系（互补，不替代）

| 现有 skill | 关系 |
|-----------|------|
| `rule-copilot` | 规则咨询（读侧）——GAME_SPEC 文档体系可为其提供结构化规则文档 |
| `variant-intake-interview` | 变体访谈（输入侧）——访谈产出可直接作为 game-variant-requirements 的 variant-brief.md |

## 六、验收状态

| 项 | 状态 |
|----|------|
| 15 文件完整移植 | ✅（0b16c1b） |
| 移植说明 | ✅ GAME_SPEC_PORTING.md |
| 脚本在 MahjongRuleKB 环境运行 | ⏳ 待适配（§5.1） |
| 领域语义适配 | ⏳ 待启动（§5.2，建议首个样本：杭州→萧山） |
| Game Template 产物迁移 | ✅ 271 文件（GAME_SPEC 57 文档 + 变体源 + 构建产物） |

## 七、参考

- 方法论出处：webbuild-kb `dev-docs/progress-result/`（GTA-1~5 与 v0.4/v0.5 执行报告）
- 基座策划案样本：本仓库 `workspace/game-template/antpixelpuzzle/GAME_SPEC/`（57 文档，迁移自 webbuild-kb）
- 变体需求规格样本：webbuild-kb 与本仓库 `dev-docs/research/game-template/ocean-puzzle/OCEAN_PUZZLE_REQUIREMENTS.md`（两侧同文）
