# P0-1 验收 4：最小推导样本（Variant Skill 追溯性验证）

> 日期：2026-12-11 · 性质：dry-run 验证，**不是**实验 A 的正式 VARIANT_REQUIREMENTS.md
> 目的：证明按 game-variant-requirements SKILL 的语义索引推导时，每条变体需求能追溯到具体 REQ-BASE 编号（含原子编号），而非只引用大章节。
> 输入：`GAME_SPEC/`（唯一事实源）+ `variants/ocean-puzzle/variant-brief.md`（9 条产品需求）
> 样本模块：MOD-005（核心游戏逻辑）——brief 第 2 条「核心消除玩法保留」+ 第 9 条「保留难度与机制」的直接消费者

## 一、brief → 基座模块映射（需求映射步）

| brief 条目 | 推导动作 | 映射基座需求 |
|---|---|---|
| 1. 海洋主题像素解谜游戏 | 全局定位继承 + 主题替换 | REQ-BASE-001（定位继承）+ 050/053/061（替换） |
| 2. 核心消除玩法保留 | **继承**（见第二节示范） | MOD-005 全部原子需求 |
| 3. 更换所有像素画（海洋生物） | 替换 | REQ-BASE-050.1-050.3、REQ-BASE-052.1-052.3 |
| 4. 深蓝色海洋主题 | 替换 | REQ-BASE-053.1（地面配色 11 色）、REQ-BASE-061.1（:root 主题变量） |
| 5. 名称改 Ocean Puzzle | 修改 | REQ-BASE-004（品牌名，常量落点 MOD-001/MOD-007/MOD-010） |
| 6. 重新设计菜单文案 | 替换 | REQ-BASE-005.1-005.9 内文案位 + i18n |
| 7. 取消微信推广入口 | **删除** | REQ-BASE-072.1-072.2（微信入口可选层；071 广告按 brief 字面保留待澄清，070 统计不删） |
| 8. 独立存档 | 配置化修改 | REQ-BASE-083（存档键隔离，不可变约束）+ REQ-BASE-008.1-008.5（键族替换） |
| 9. 保留原有难度和机制 | 继承 | REQ-BASE-024.1-024.2（40 机制目录）+ REQ-BASE-030/031（六要素与生成算法） |

## 二、继承推导示范（MOD-005，brief 条目 2+9 的展开）

八步推导之「继承分析 + 完整性检查」对该模块的输出。**每条继承需求显式列出**，实现 Agent 无需猜测：

| 变体需求 | 追溯（REQ-BASE 原子编号 → 定义处） | 验收判据 |
|---|---|---|
| REQ-INHERIT-A1 保留固定步长推进 | REQ-BASE-021.1 → MOD-005 §4A | TICK=1/120 不变；RUSH=8 仅改呈现节奏 |
| REQ-INHERIT-A2 保留出蚁节奏 | REQ-BASE-021.2 → MOD-005 §4A | exitGap=1.35 体长/ANT_SPEED |
| REQ-INHERIT-A3 保留占位防同格 | REQ-BASE-021.3 → MOD-005 §4A | reserved 占位行为不变 |
| REQ-INHERIT-A4 保留 BFS/Dijkstra 寻路 | REQ-BASE-021.4 → MOD-005 §4A | lane+dist0、climb 代价 14、warp/磁铁修正 |
| REQ-INHERIT-A5 保留咬食三分支 | REQ-BASE-021.5 → MOD-005 §4A | 大块/覆盖层 peel/普通 eatCell |
| REQ-INHERIT-A6 保留搬回计数与胜负 | REQ-BASE-021.6 + 022.1/022.2 → MOD-005 §4A | left-- 清零触发；失败判定四条件 |
| REQ-INHERIT-A7 保留 RUSH 收尾 | REQ-BASE-022.3 → MOD-005 §4A | 8 倍速不改结局 |
| REQ-INHERIT-A8 保留确定性（不可变约束） | REQ-BASE-023.1 + REQ-BASE-080 → MOD-005 §4 | 蚂蚁计时按格数；A 级 speed3/30 逐位一致 |
| REQ-INHERIT-A9 保留负缓存策略 | REQ-BASE-021.7 → MOD-005 §4A | tgtNone ver/tgtVer 失效 |
| REQ-INHERIT-A10 求解器仅作验证附属 | REQ-BASE-033.1-033.3 → MOD-005 §4A | fastSim 预筛 + playOutG 真实校验（033.4 RESCUE 待裁决 H3，本轮按 033 现口径列出） |

**主题替换与本模块的隔离证明**（完整性检查的反向验证）：brief 条目 3/4 的替换对象是 050/052/053/061（素材与 CSS），全部不在 MOD-005 的输入输出路径上——MOD-005 的 15 条原子需求**零修改、零删除**，即「换皮不动逻辑」在需求层成立。

## 三、待确认问题（推导规则 1/3 的产出）

1. brief 第 7 条「取消微信推广入口」未提及统计（070）与广告（071）：按字面仅删 072，但 ocean-puzzle variant.json 的 injectCss 同时隐藏了 `.wxside/.wx-chip/.wxnudge`（微信侧栏）——需产品方确认 070/071 是否一并移除。
2. REQ-BASE-033.4（RESCUE）挂靠待裁决（_audit H3）：本样本暂按 033 现口径列为继承。
3. REQ-BASE-004 品牌名常量落点跨 MOD-001/007/010 三个模块，变体继承时需三处联动替换（083 存档键隔离已覆盖 KEY）。

## 四、结论

- 追溯粒度达标：10 条继承需求全部落到 **REQ-BASE 原子编号（xxx.y）**，非章节引用。
- 双向核对生效：推导以 TRACEABILITY 全量映射 + MOD-005 §4A 双源核对，无遗漏原子条目。
- 语义索引可用：所有定义处按 SKILL 语义索引定位成功（验收 3 的 21/21）。
- 完整变体需求文档（含 REQ-MODIFY/ADD/REMOVE 全集与追踪矩阵）属实验 A 正式产出，本样本不替代。
