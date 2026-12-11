# MOD-007 SDD — 结算与存档

> SDD — 结算与存档实现事实（源码 END SCREENS 13332-13356 / STATE 10348-10391）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；save 数据结构唯一定义见 SDD_DATA_MODEL §2.3（REQ-BASE-041/042 归 SDD_DATA_MODEL，本文件不重复字段表）。**REQ-BASE-073 存档迁移合并语义主责在本模块**（裁决 H8）；#import 入口解析在 MOD-010 §4。行号实测。

## 1. 胜利结算 showWin（13335-13348）

`gameplay(false)` → guide 清 → `PORTAL.win()`（try-catch）→ 星数 `usedBoost===0?3:1 个?2:1`（13336）→ `track('win',{s})` + attOpen 收口 → **每日局分流** `dailyShowWin`（13551，MOD-002）→ 普通关：星数超过旧档才写 `save.stars[li]=st; persist()`（13339，**只升不降**）→ 结算 DOM（13340-13345：星/时长/道具数/像素画 drawArt 13333）→ 胜利琶音（13346）→ `wxAfterWin()`（13640，微信引导钩子）。

## 2. 失败结算 showLose（13349-13354）

`replaying` 直接置 over（静默回放到达败局不算新败，13349）→ `track('lose')` → `reviveOffer()`（13360：rescueOK 且未用过 rewind 且有 taps）显示回退按钮 → **教学文案**（13353：2-4 关未通埋点，主按钮改为重新开始）→ 各道具按钮按 `boostOpen/inv/canAd` 显隐 → `over=true; gameplay(false)` → 低音双 blip。失败不扣任何持久状态。

## 3. 存档写入点（全量）

| 写入 | 位置 | 语义 |
| --- | --- | --- |
| `persist()` 10384 | showWin 13339、dailyTaken/dailyWin（10942/10944）、道具增减（withBoost/adYes/addSlot 13684/13697/13701）、invCut 降档（10381）、教学/漏斗标记（coachStart 10814、trackFunnel 11011、slotsNote/stuckNote 10829/10836） | save 整体 JSON 写 `crumb-colony-v2` |
| `cc-att` | nextAttempt 10996 | 尝试次数，独立键 |
| 读档 | 10376 | `{stars:{}}` 保底；无 stars 字段即弃（版本防护） |

**只升不降原则**贯穿：星数取 max、迁移合并取 max/union（§4）、每日记录胜优先（score 比较，10368）。

## 4. 迁移合并（REQ-BASE-073.1，importMoved 10356-10374）

入口由 MOD-010（#import 解析 + 清 hash），本模块承载**合并语义**：`crumb-colony-v2` 主档 stars 逐键 `Math.max`（10363）、inv 同法（10364）、seen 并集（10365）、daily 按分数 `(w?1e6)+(s*1e3)+a` 胜者优先（10366-10368）、语言/音乐/统计 id 仅本地缺时补（10372）、`cc-att` 同样 max（10371）；写 `cc-imported` 时间戳保证**一次性**（10361/10373）；失败整体静默（无部分写入，out 构造完才落盘 10370）。迁移横幅 UI 由 boot 13881 挂（MOVED_MSG 10355，16 语言）。

## 5. 状态与依赖

状态：`save/inv/persist`（10375-10384）、`winTimer`（延迟 500ms 防误触，11576）、`winBusy`（13653 广告插屏锁）、`attOpen/attNo`（10994）。
依赖：MOD-010（track 上报、广告锁 winBreakThen、迁移入口）、MOD-002（每日分流）、MOD-008（reviveOffer 复活入口）、MOD-009（结算音效）；被 MOD-001（解锁判定消费 save.stars）依赖。
