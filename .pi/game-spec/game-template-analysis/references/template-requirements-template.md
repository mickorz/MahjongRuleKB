# 需求基座生产规范（GAME_SPEC 多文档包）

> Game Template Factory v0.5：阶段一「源码 → 需求基座」的输出规范。
> 定位：**能被后续 Agent 独立读取使用的游戏需求基座文档包**，不是源码研究报告。
> 核心要求：① 需求语言（功能/输入/输出/依赖，不是函数名罗列）② 事实与推断分离 ③ 可变边界 ④ 脱离对话可独立使用。
> **v0.5 变更**：单文件 `GAME_TEMPLATE_REQUIREMENTS.md`（v0.4，12 章固定结构）已废弃为手写产物，
> 需求基座改为多文档 GAME_SPEC 包（唯一事实源）；文末保留 12 章 → 多文档映射供历史对照。

## 文档包目录骨架（已验证样本：`workspace/game-template/antpixelpuzzle/GAME_SPEC/`）

```
GAME_SPEC/
├── README.md                    # 导航 + 阅读路径 + 与历史产物的关系
├── DOCUMENT_AUDIT.md            # 覆盖矩阵与审计（生成方自评，独立 Agent 复核另做）
├── 00-overview/                 # 游戏概述
│   ├── GAME_OVERVIEW.md         # 定位/玩法类型/核心特色/内容范围
│   └── SPEC_INDEX.md            # 文档索引（编号 → 文档 → 内容）
├── 01-core-flows/               # 核心流程
│   ├── GAME_CORE_FLOW.md        # 启动/主界面/玩法/胜负/结算全流程
│   ├── GAME_STATE_FLOW.md       # 状态机
│   └── GAME_EXCEPTION_FLOW.md   # 异常流程
├── 02-modules/                  # 功能模块：MOD-001~N，一模块一目录（核心）
│   └── MOD-xxx-<slug>/
│       ├── MODULE_SPEC.md       # 功能需求（本规范 §模块条目）
│       ├── SDD.md               # 源码事实与系统设计
│       ├── ACCEPTANCE.md        # 验收标准
│       └── UI_DESIGN.md         # 适用时（有界面模块）
├── 03-system-design/            # 全局系统设计（源码现有架构忠实记录，不含设计推断）
│   ├── SDD_OVERVIEW.md / SDD_ARCHITECTURE.md
│   ├── SDD_DATA_MODEL.md        # 数据结构（关卡/配置）
│   └── SDD_EXTERNAL_INTERFACES.md  # 外部依赖（广告/统计/第三方）
├── 04-ui-design/                # UI 规格（页面清单/跳转/全局规范）
├── 05-game-rules/               # 游戏规则（玩法规则/判定/计分/特殊机制/边界）
│   └── GAME_RULES.md
├── 06-level-design/             # 关卡与数值（结构/配置字段/生成算法/难度）
├── 07-art-assets/               # 美术资源（风格/清单/规格）
├── 08-audio-animation/          # 音效与动画规格
├── 09-acceptance/               # 验收与测试（测试计划/回归矩阵）
├── 10-traceability/             # 追踪（追踪主目录）
│   ├── REQUIREMENT_TRACEABILITY.md  # REQ-BASE 全量映射（编号 → 归属文档 → 源码位置）
│   ├── SOURCE_EVIDENCE.md           # 源码证据索引
│   └── UNRESOLVED_ISSUES.md         # 未确认问题（推断项，不得与事实混排）
    └── REQUIREMENT_ATOMICITY_AUDIT.md  # 原子性审计：新基座放本目录（与追踪文件同级）
```

> 目录约定（统一标准）：四个追踪文件（REQUIREMENT_TRACEABILITY / SOURCE_EVIDENCE / UNRESOLVED_ISSUES /
> REQUIREMENT_ATOMICITY_AUDIT）**新基座一律放 `10-traceability/`**，不创建 11-traceability 目录。
> 历史样本蚂蚁搬画存在 `11-traceability/`（GTA-6 批次产物），**保留不迁移**；消费方按**文件名语义查找**，
> 先查 `10-traceability/` 再兼容 `11-traceability/`，禁止硬编码目录号。

## 模块条目规范（02-modules/MOD-*/MODULE_SPEC.md）

模块文档头部必须是**状态引用行**（供变体 skill 做可变边界与不可变约束判断）：

```
# MOD-005 核心游戏逻辑（推进 / 寻路 / 啃食 / 胜负）

> 状态：Base（基座全量继承，不可变约束）· 来源：REQ-BASE-021、REQ-BASE-080 · 源码：advance 10920、bite 11081
```

`状态` 取值与含义：

| 状态标记 | 含义 |
|---------|------|
| Base（基座全量继承） | 变体默认继承 |
| Base（…，**不可变约束**） | 变体不得修改（冲突需求必须拒绝或降级） |
| Base（…，键名须变体隔离） | 继承但存档键/外部标识须按变体替换 |
| Base（**变体默认全部隔离/删除**） | 外联类模块，变体默认移除 |

正文章节约定（可增不可删核心章节）：

```
## 1. 功能目标与职责     （需求语言，不罗列函数名）
## 2. 核心算法 / 实现方式 （关键机制，带行号证据与可信度 A/B/C）
## 3~N. 领域章节          （按模块性质：胜负判定/边界情况/数据格式…）
## N. 验收条件            （可执行判据）
## N+1. 源码证据          （文件、函数、行号）
## 文档族（本模块）       （MODULE_SPEC / SDD / ACCEPTANCE / UI_DESIGN 关系）
## 关联                  （全局流程、全局 SDD、追踪文档的相对路径）
## §4A 原子需求清单       （REQ-BASE 母需求拆分的原子条目，如有）
```

## 证据规范

- 每条重要需求：`REQ-BASE-<编号>` + 来源代码摘录 + 行号 + 可信度（A 运行时验证 / B 源码直接证据 / C 推断）
- 推断项必须标注「未确认问题」并登记到 `10-traceability/UNRESOLVED_ISSUES.md`，不得与事实混排
- 事实来源优先级：运行时验证 > 源码直读 > 页面元数据（页面文案常过期）
- REQ-BASE 全量映射集中在 `10-traceability/REQUIREMENT_TRACEABILITY.md`；编号空间允许空号（保留段），
  显式编号总量与原子性口径以 REQUIREMENT_ATOMICITY_AUDIT.md 为准（按文件名语义查找；禁止在其它文档写死条数）

## 可变边界分级（沿用 variation-model 五级）

| 级别 | 含义 |
|------|------|
| 保留 | 变体不动 |
| 配置化 | 改数据/配置即可 |
| 资源替换 | 换文件不动代码 |
| 扩展 | 需要加接口/hook |
| 重构 | 需要动代码结构（标注风险） |

分级结论写在各 `MODULE_SPEC.md` 头部状态标记与正文中（不再设单独的「可变模块章」）。

## 与其它文档的关系

- 上游：源码逆向分析文档（GTA 00~06 系列，事实来源；中间产物，放 `dev-docs/research/game-template/<游戏>/`）
- 下游：`game-variant-requirements` skill 消费**整个 GAME_SPEC 包** + variant-brief → 生成变体需求文档
- 本包**不含变体信息**，只描述「这款游戏有什么能力、边界在哪」
- 变体侧的同构文档包（如产出）每个文档头部标注「Base 继承 / MODIFY / 替换」处置标记与 REQ-V 追踪

## 附：v0.4 单文件 12 章 → v0.5 多文档映射（历史对照）

| v0.4 单文件章节 | v0.5 GAME_SPEC 位置 |
|---|---|
| 1 游戏概述 | 00-overview/GAME_OVERVIEW.md |
| 2 游戏功能 | 01-core-flows/ + 02-modules/MOD-*/MODULE_SPEC.md |
| 3 核心玩法 | 05-game-rules/GAME_RULES.md |
| 4 模块结构 | 02-modules/MOD-*/MODULE_SPEC.md（+ SDD.md） |
| 5 模块依赖 | 03-system-design/SDD_ARCHITECTURE.md |
| 6 数据结构 | 03-system-design/SDD_DATA_MODEL.md + 06-level-design/ |
| 7 美术资源 | 07-art-assets/ + 08-audio-animation/ |
| 8 UI 体系 | 04-ui-design/ |
| 9 外部依赖 | 03-system-design/SDD_EXTERNAL_INTERFACES.md + 02-modules/MOD-010-external/ |
| 10 可变模块 | 各 MODULE_SPEC.md 头部状态标记 |
| 11 不可变约束 | 各 MODULE_SPEC.md 的不可变约束标记（按 REQ-BASE ID 定位） |
| 12 源码映射 | 10-traceability/SOURCE_EVIDENCE.md |
