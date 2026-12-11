---
name: game-variant-requirements
version: 0.5.0
display_name: 变体需求推导
display_name_en: Game Variant Requirements
description: >
  Derive a complete variant-game requirements specification from a base
  GAME_SPEC document package (multi-document, the single source of truth for
  the base game) plus a raw product brief (variant-brief.md). Performs
  requirement mapping to base modules via the base semantic index
  (REQUIREMENT_TRACEABILITY + MODULE_SPEC REQ-BASE IDs), inheritance /
  replacement / extension / removal / conflict / completeness analysis, and
  emits a numbered full product spec (REQ-INHERIT/MODIFY/ADD/REMOVE) with a
  requirement traceability matrix — a standalone spec an implementation Agent
  can execute without guessing what to inherit.
description_zh: >-
  从基座 GAME_SPEC 多文档包（唯一事实源）+ 原始产品需求（variant-brief.md）推导完整的变体游戏
  需求规格：通过基座语义索引（REQUIREMENT_TRACEABILITY + MODULE_SPEC 的 REQ-BASE 编号）
  需求映射到基座模块，做继承/替换/扩展/删除/冲突/完整性分析，输出带编号的完整目标产品定义
  （REQ-INHERIT/MODIFY/ADD/REMOVE）与需求追踪矩阵——可独立交给实现 Agent 执行，无需猜测继承范围。
---

# 变体需求推导（game-variant-requirements）

Game Template Factory 阶段二：**基座需求 + 产品原始需求 → 完整变体需求规格**。
本 skill 不看源码（源码分析归 `game-template-analysis`），只做需求层的推导与组合。

## 输入

| 输入 | 说明 |
|------|------|
| `GAME_SPEC/` 文档包 | 基座需求**唯一事实源**（阶段一产物，多文档结构，REQ-BASE-* 编号）；不消费任何单文件需求基座 |
| `variant-brief.md` | 产品方原始需求（需求语言，非技术方案） |

> 历史单文件 `GAME_TEMPLATE_REQUIREMENTS.md`（v0.4）已废弃为手写产物：其内容已分布至 GAME_SPEC
> 各文档。若拿到的是单文件，先确认它由 GAME_SPEC 编译生成且指纹一致，否则退回让阶段一重产。

## 基座语义索引（12 章 → GAME_SPEC 多文档映射）

推导过程**禁止依赖固定章节编号**，一律按下列语义索引定位基座信息（在 GAME_SPEC 内按文档路径查找）：

| 语义（旧 12 章口径） | GAME_SPEC 位置 |
|---|---|
| 游戏概述（定位/玩法/环境/引擎） | `00-overview/GAME_OVERVIEW.md` |
| 游戏功能清单（遍历防遗漏的主清单） | `01-core-flows/`（全流程）+ `02-modules/MOD-*/MODULE_SPEC.md`（从目录名提取 MOD 编号与 slug） |
| 核心玩法（规则/操作/胜负） | `05-game-rules/GAME_RULES.md` |
| 模块结构（功能/输入输出/依赖/可变性） | `02-modules/MOD-*/MODULE_SPEC.md`（实现细节见同目录 `SDD.md`） |
| 模块依赖（调用关系/数据流） | `03-system-design/SDD_ARCHITECTURE.md` |
| 数据结构（关卡/配置） | `03-system-design/SDD_DATA_MODEL.md` + `06-level-design/` |
| 美术/音频资源规范 | `07-art-assets/` + `08-audio-animation/` |
| UI 体系（页面/交互） | `04-ui-design/` |
| 外部依赖（广告/统计/第三方） | `03-system-design/SDD_EXTERNAL_INTERFACES.md` + `02-modules/MOD-010-external/` |
| 可变边界（哪里能变） | 各 `MODULE_SPEC.md` 头部状态标记（Base/可变边界）；分级标准见 game-template-analysis 的 `variation-model.md` |
| **不可变约束**（不能动的机制） | 各 `MODULE_SPEC.md` 头部状态行的「不可变约束」标记 + 文内「不可变约束」节（按 REQ-BASE ID 定位，如 REQ-BASE-080 确定性保证） |
| 源码映射（证据位置） | `10-traceability/SOURCE_EVIDENCE.md` |
| **REQ-BASE 全量映射** | `10-traceability/REQUIREMENT_TRACEABILITY.md`（编号 → 归属文档 → 源码位置）；原子性口径见 REQUIREMENT_ATOMICITY_AUDIT.md（按文件名语义查找，新基座在 10-traceability/，历史样本可能在 11-traceability/） |

## 输出

`<VARIANT_ID>_REQUIREMENTS.md`——**完整目标产品规格**（不是差异清单）：

```
一、产品概述
二、继承原游戏的需求（REQ-INHERIT-*：逐条映射基座模块 + 验收标准）
三、修改原游戏的需求（REQ-MODIFY-*：基座映射 + 实现方式 + 验收标准）
四、新增需求（REQ-ADD-*）
五、删除需求（REQ-REMOVE-*：映射基座 + 删除后影响分析）
六、模块实现要求（玩法/美术/UI/主题/存档/关卡数据）
七、资源需求
八、兼容性约束
九、验收标准（编号门槛表）
十、待确认问题
十一、需求追踪矩阵（REQ → 实现位置 → 证据，实现阶段回填）
```

## 推导过程（八步，逐项回答）

| 步骤 | 回答的问题 | 基座信息来源（语义索引） |
|------|-----------|------------------------|
| 需求映射 | 每条原始需求对应基座哪个模块（REQ-BASE-*）？ | `REQUIREMENT_TRACEABILITY.md` 全量映射 |
| 继承分析 | 哪些基座功能**直接保留**（含隐性继承：玩家默认预期的功能）？ | `MODULE_SPEC.md`（02-modules/MOD-* 逐个遍历）+ `01-core-flows/` |
| 替换分析 | 哪些模块需要替换内容/数据？ | `MODULE_SPEC.md` 头部可变边界 + `07-art-assets/` + `08-audio-animation/` |
| 扩展分析 | 是否需要基座没有的新能力？ | `GAME_OVERVIEW.md`（内容范围）+ 全模块清单反向核对 |
| 删除分析 | 哪些原有功能要移除？删除后的影响（空引用/死代码/布局空洞）？ | `MODULE_SPEC.md` + `SDD_ARCHITECTURE.md`（依赖面） |
| 冲突检查 | 新需求是否与基座不可变约束冲突？ | 各 `MODULE_SPEC.md` 的不可变约束标记（按 REQ-BASE ID） |
| 完整性检查 | 遍历基座功能清单，逐项标注继承/修改/删除——**防遗漏** | `REQUIREMENT_TRACEABILITY.md` 全量映射 + `02-modules/` 各 MODULE_SPEC 实际 REQ-BASE 编号 |
| 验收定义 | 每条需求如何证明完成（可执行判据） | `09-acceptance/ACCEPTANCE_TEST_PLAN.md` + `REGRESSION_MATRIX.md` |

## 推导规则

1. **完整规格原则**：变体需求必须覆盖基座功能清单的**每一项**（继承也要显式列出），实现 Agent 不应自行猜测继承范围。
   遍历基准：`10-traceability/REQUIREMENT_TRACEABILITY.md` 的 REQ-BASE 全量映射为索引，与 `02-modules/` 各
   MODULE_SPEC 头部实际标注的 REQ-BASE 编号**双向核对**（两边都要遍历到，编号对不上记入「待确认问题」，不得跳过）。
   不预设基座需求条数——以包内实际编号为准，条数口径见 REQUIREMENT_ATOMICITY_AUDIT.md（按文件名语义查找）。
2. **隐性需求挖掘**：原始 brief 的每条需求都可能牵连基座中未提及的模块（例：换主题牵连 canvas 硬编码色、SEO meta、分享文案）——
   用语义索引中的资源规范（`07-art-assets/` + `08-audio-animation/`）与外联清单（`SDD_EXTERNAL_INTERFACES.md` +
   `MOD-010-external/`）逐项核对。
3. **冲突优先**：与基座不可变约束冲突的需求必须显式拒绝或降级，并写入「待确认问题」。不可变约束一律通过
   REQ-BASE 编号与 MODULE_SPEC 实际文档定位；在 GAME_SPEC 中找不到对应约束文档时标记「约束来源缺失」，
   **不得自行推断或放宽**。
4. **验收前置**：每条需求在推导阶段就定义验收判据（可执行），实现阶段不再发明标准。
5. **证据回填**：追踪矩阵在实现阶段回填「实现位置 + 证据」，推导阶段留空。

## 与其它 Skill 的关系

- 上游：`game-template-analysis`（产出 GAME_SPEC 文档包）
- 下游：`game-variant-implementation`（设计待定：需求文档 + 原始源码 → 变体程序，Engine Profile 适配实现层）

## 已验证样本

- 基座（本仓库）：`workspace/game-template/antpixelpuzzle/GAME_SPEC/`（MOD-001~010，REQ-BASE 编号空间 001-087）
- 变体需求：webbuild-kb 侧 `ocean-puzzle/OCEAN_PUZZLE_REQUIREMENTS.md`（27 条 REQ + 追踪矩阵，运行时证据核实通过）；
  **本仓库尚未迁入**，仅作外部参考，不作为本 skill 的输入契约样本
