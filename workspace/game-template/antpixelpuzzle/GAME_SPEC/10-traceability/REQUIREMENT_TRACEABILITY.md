# 需求追踪矩阵（Requirement Traceability）

> REQ-BASE 全量编号 → 责任模块 → 定义文档 → 源码证据。口径与 REQUIREMENT_ATOMICITY_AUDIT.md 对齐：
> **正式母需求 45 条（44 显式 + 087 保留 − 086 废弃）**：显式编号 44 条（001-085 空号保留段）+ 审计补编 087；086 已撤销并入 011.1、永久废弃（H1），087 保留拆分 087.1/087.2（H2）。
> 012/013 为正式废弃历史编号，不再作为 REQ-BASE（H4）；033.4 已并入 011.3，033 保留 033.1~033.3（H3）。
> 裁决依据：`dev-docs/design/2026-12-11-P0-1.5审计遗留项裁决意见.md`（2026-12-11 Owner 裁决）。
> 源码行号为 GTA-1~5 转录（B 级），以本目录 SOURCE_EVIDENCE.md 为索引。归属列已消除 FM 旧编号（映射核对见 _audit 报告第四节）。

## REQ-BASE-001~004（游戏概述）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 001 玩法定位与核心体验 | 全局 | 00-overview/GAME_OVERVIEW.md §1.1 | 全局（玩法描述，无单点） |
| 002 引擎形态（原生 Canvas 单文件） | 全局 | 00-overview/GAME_OVERVIEW.md §1.5 + 03-system-design/SDD_OVERVIEW.md §1-2 | index.html 主脚本 604-13887 |
| 003 运行环境（静态 HTTP/离线静默） | 全局 | 00-overview/GAME_OVERVIEW.md §1.5（003.2 依赖 MOD-010 域名门禁与降级） | boot inline 脚本（01-core-flows/GAME_CORE_FLOW.md §2.2）；MOD-010 §1 STAT 门禁 |
| 004 品牌名（蚂蚁搬画/Crumb Colony） | 全局（常量落点：MOD-001 品牌区 / MOD-007 KEY / MOD-010 WX_NAME） | 00-overview/GAME_OVERVIEW.md §1.6 | KEY 10375 附近、WX_NAME 13587 |

## REQ-BASE-005~011（游戏功能）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 005 菜单与关卡选择（005.1-005.9） | MOD-001 | 02-modules/MOD-001-start-menu/MODULE_SPEC.md §4A | renderMenu 13467、CHAPTERS 13454、hereLevel 13495、boot 13871 |
| 006 关卡进入与流程（006.1-006.6；MOD-002 依赖 ?daily 分流） | MOD-001 | 02-modules/MOD-001-start-menu/MODULE_SPEC.md §4A | openLevel 13521、loadLevel 11029、boot 13871-13884 |
| 007 HUD 与结算界面（007.1-007.4） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §4A | showWin 13335、showLose 13349、updateHud 11061 |
| 008 存档系统（008.1-008.5） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §2 + §4A | KEY 10375 及存档键族 |
| 009 教学引导系统（009.1-009.4） | MOD-008 | 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §1-2 + §4A | maybeIntro 13718、coachStart 10814、coachBlocks 10846 |
| 010 每日一关调度（010.1-010.5） | MOD-002 | 02-modules/MOD-002-daily-level/MODULE_SPEC.md §2 + §4A | DAILY 调度段 10883-10989、dailyLevel |
| 011 攻略与帮助系统（011.1-011.3；011.1 关卡攻略页静态内容（已并入原 086，随变体 SOLVED 数据替换）） | MOD-008 | 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §3-4 + §4A | WALKTHROUGH 13825、tapHint、RESCUE 12835-13098（后端）+ 13357-13452（屏上） |

> 原「012/013（战术层/关卡攻略页）」行删除：012/013 已正式废弃登记为历史编号（H4，2026-12-11 裁决），不再作为 REQ-BASE；编号空间无 012/013，内容已并入 011（WALKTHROUGH 13825）。

## REQ-BASE-020~024（核心玩法）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 020 取盒规则（020.1-020.9） | MOD-003 | 02-modules/MOD-003-tray-input/MODULE_SPEC.md §4A + 05-game-rules/GAME_RULES.md §2 | takeBox 11291-11334 |
| 021 蚂蚁行军与啃食（021.1-021.7） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §2 + §4A + 05-game-rules/GAME_RULES.md §3 | advance 11522、step 11527、bite 11683 |
| 022 胜负判定（022.1-022.3） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §3 + §4A + 05-game-rules/GAME_RULES.md §1（胜利条件）/§7（RUSH 边界） | 11576-11592（step 内联） |
| 023 确定性引擎（023.1） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4 + §4A（概述引用：00-overview/GAME_OVERVIEW.md §1.2） | TICK 11516；A 级 speed3/30 逐位一致（SOURCE_EVIDENCE A 级表） |
| 024 玩法机制目录 40 机制（024.1-024.2） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4A + 05-game-rules/GAME_RULES.md §4 | DAILY_MECHS 10923、levelMechs 10924 |

## REQ-BASE-030~036（关卡与引擎支撑）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 030 关卡定义六要素（030.1-030.3） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §2 + §4A + 06-level-design/LEVEL_CONFIGURATION.md | FOODS 673-9084 |
| 031 关卡生成算法（031.1-031.6） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §3 + §4A + 06-level-design/LEVEL_SPEC.md | tryBuild 10106-10225 |
| 032 指纹与验证纪律（032.1-032.2） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4 + §4A | levelPrint 10031、SOLVED 11024 |
| 033 求解器与回放原语（033.1-033.3；033.4 RESCUE 已并入 011.3，H3 完成） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4A（011.3 见 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §4） | fastSim 9767、smartPlay 9890、playOutG 12909、rewindG 12957-13019 |
| 034 渲染系统三层管线（034.1-034.4） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §2 + §4A | layout 11077、buildPic 11123、render 13102-13195 |
| 035 输入系统双链（035.1-035.3） | MOD-003 | 02-modules/MOD-003-tray-input/MODULE_SPEC.md §4A | CONTROLS 13648、renderTray 11182 |
| 036 音频触发系统（036.1-036.3） | MOD-009 | 02-modules/MOD-009-audio/MODULE_SPEC.md §4A + 08-audio-animation/AUDIO_SPEC.md | Music 10402-10641、Sound 10647-10722 |

## REQ-BASE-040~043（数据结构）——原合并行拆分

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 040 LV 运行时数据模型（040.1 字段集） | 全局 | 03-system-design/SDD_DATA_MODEL.md（**现存根需扩写**；过渡承载：02-modules/MOD-006-level-system/MODULE_SPEC.md §2、01-core-flows/GAME_STATE_FLOW.md） | 证据待补（loadLevel 11029 段字段直读，需扩写后回填） |
| 041 FOODS/CHAPTERS/save/SOLVED 数据结构（041.1） | 全局 | 03-system-design/SDD_DATA_MODEL.md（现存根需扩写；过渡承载：MOD-006 §4 / MOD-007 §2 / MOD-002 §2） | FOODS 673-9084；KEY 10375 及存档键族 |
| 042 全局局内状态变量集（042.1） | 全局 | 03-system-design/SDD_DATA_MODEL.md（现存根需扩写；过渡承载：01-core-flows/GAME_STATE_FLOW.md 局内子状态节） | 全局变量散布声明（SDD_DATA_MODEL §042） |
| 043 每日调度数据（043.1） | MOD-002 | 02-modules/MOD-002-daily-level/MODULE_SPEC.md §2 + §4A | DAILY 调度段 10883-10989 |

## REQ-BASE-050~053（美术资源）→ 07-art-assets

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 050 程序化像素画（050.1-050.3） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md | FOODS build 673-9084、drawArt 13333 |
| 051 字体三槽位本地化（051.1） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md（字体三槽位）+ 04-ui-design/UI_GLOBAL_STANDARDS.md | fonts.css + 193 woff2（包外资产，证据待补） |
| 052 程序化精灵（052.1-052.3） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md | 精灵绘制 drawArt 13333/artOf、KEY_PX 9090 |
| 053 地面配色 11 色（053.1） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §2 + §4A + 07-art-assets/ASSET_SPEC.md | buildGround 11102 段 |

## REQ-BASE-060~062（UI 体系）→ 04-ui-design

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 060 双屏 SPA 与浮层体系（060.1-060.2） | 全局 | 04-ui-design/UI_PAGE_INVENTORY.md §1 + 01-core-flows/GAME_CORE_FLOW.md §2.1 | #menu/#game 切换 openLevel 13521/openMenu 13522 |
| 061 主题 CSS 变量 :root 13 项（061.1） | 全局 | 04-ui-design/UI_GLOBAL_STANDARDS.md | :root 53-70 |
| 062 弹性布局与移动端适配（062.1-062.3） | 全局（实现：MOD-004 layout） | 04-ui-design/UI_GLOBAL_STANDARDS.md | layout 11077-11089、ResizeObserver |

## REQ-BASE-070~073（外部依赖）→ MOD-010

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 070 统计上报可选层（070.1-070.5） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §1 + §4A | LEVEL FLOW 10990-11075 |
| 071 广告系统可选层（071.1-071.5） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §2 + §4A | CONTROLS 13648-13824 |
| 072 微信入口可选层（072.1-072.2） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §3 + §4A | WECHAT 13581-13645 |
| 073 旧域存档迁移（073.1） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §2 + §4A | importMoved 10356 |

> 073 说明（H8，2026-12-11 裁决）：主责 MOD-007（073.1 迁移与存档合并语义）；MOD-010 标题为「外联与平台（统计 / 广告 / 微信 / 迁移入口）」，其 §4 保留 #import 迁移入口职责（importMoved 10356），合并语义不在 MOD-010 重复维护。

## REQ-BASE-080~087（不可变约束与难度曲线）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 080 确定性引擎不可变 | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4（节标题即定义） | TICK 11516/advance 11522；A 级 speed3/30 逐位一致 |
| 081 主链不可随意重构（MOD-008 RESCUE 为依赖消费方） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §8 | takeBox 11291→step 11527→findTarget 11478→bite 11683→胜负 10974 |
| 082 可解性自验纪律 | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §8（生成落地：§3 第 4 步 + §4A 031.4） | deal fastSim 留一槽（tryBuild 10106 段）、SOLVED 11024 |
| 083 存档键隔离 | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §6（落地：§3 + §4A 008.5） | KEY 10375 及存档键族 键族；GTA-5 键族替换 21 处（A 级） |
| 084 pal 字符集约束 | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §9（落地：§3 第 1 步 + §4A 030.3/050.2） | keys.indexOf（tryBuild 10106 段） |
| 085 机制钩子串改动需全回归 | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §9 | step/takeBox 钩子锚点（frost/web/mold/gate/scale/tide/snow） |
| 087 难度曲线 ARCS 模型与 HUD 可视化（087.1/087.2） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md（087.1，§10）+ 04-ui-design/UI_PAGE_INVENTORY.md §3（087.2） | ARCS 9137-9143、关卡生成消费 10258-10263、drawArcCurve/drawArcHud 11052-11060 |

## SOURCE_EVIDENCE（源码证据索引）

| 证据 | 类型 | 位置 |
|------|------|------|
| 运行时 FOODS/CHAPTERS/SOLVED 计数 | A | GTA-1/5 运行时验证记录 |
| speed 3 vs 30 逐位一致 | A | GTA-2/5 diag 实验 |
| takeBox 插桩行为链 | A | GTA-1/5 插桩 |
| fp 稳定化收敛 | A | GTA-5 Batch 1/2 |
| 840/840 turbo 回放 | A | GTA-2 |
| fastSim 分歧 19 realOnly | A | GTA-2 |
| 全部源码摘录 | B | 行号（本文档与 00-06） |
| hot 钩子协议 / tuned target 玩家侧对应 / 小程序构建差异 | C | UNRESOLVED_ISSUES.md |
