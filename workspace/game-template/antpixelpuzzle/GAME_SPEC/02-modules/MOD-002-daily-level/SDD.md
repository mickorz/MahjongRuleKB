# MOD-002 SDD — 每日一关

> SDD — 每日一关实现事实（源码 DAILY PUZZLE 10883-10989 / DAILY ON SCREEN 13536-13580）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；存档结构（save.daily）唯一定义见 SDD_DATA_MODEL §2.3。行号实测。

## 1. 调度（DAILY PUZZLE 段 10883-10989）

- 常量 10899-10901：`DAILY_EPOCH`（期号纪元 2026-09-30，UTC 天号）、`DAILY_FROM`（调度起点 2026-07-01）、`DAILY_GAP=60`（同关重出最小间隔）、`DAILY_HARD_DAYS=[3,0]`（每周日/周四出难关）、`DAILY_EASY`（45 关 id）/`DAILY_HARD`（92 关 id）两个池。
- 时钟：`dailyClock` 10902（`=Date.now()`，测试工具可替换——唯一时间注入点）、`dailyDay` 10903（**北京时区**天号 `floor((ms+8h)/864e5)`）、`dailyHard` 10904、`dailyNo` 10905（期号=day-EPOCH+1）、`dailyKey` 10906（'yyyymmdd'，存档键与分享 d 参数）。
- 选关 `dailyLevel(day)` 10909-10922：**确定性伪随机**——懒初始化 `dailySeq`（easy/hard 索引池 + last 出现表），逐期生成：按「距上次出现最久优先 + id 哈希」排序，距上次 ≥GAP 的为新鲜池，取前 5 个候选后按 `imul(j+1,0x9E3779B1)>>>7` 定选。无随机源依赖，任何客户端同一 day 算出同一关。
- 机制清单 `DAILY_MECHS` 10923（40 项）、`levelMechs` 10924（扫关卡的机制标记）、`introNext` 10929（每日局可连着介绍多个未见过机制，MOD-008 消费）。

## 2. 记录（写 save.daily）

- `dailyOpen(day)` 10935：建 `daily={day,key,n,li,counted:false}`（全局 `daily` 变量，10387 段声明，13521/13522 清）。
- `dailyRec(day,make)` 10938：取/建 save.daily[key]={a:0}。
- `dailyTaken()` 10942：**首盒计数**——由 noteTap（12859，MOD-005 调用链上的 RESCUE 段）触发，`counted` 防重复，a++ 且 persist。
- `dailyWin(st,…)` 10944-10947：w=true 记星/时长/道具（s/t），返回 {rec,first}。
- `dailyStreak` 10948-10950（向昨日回溯连胜）、`dailyState` 10951（new/open/won 三态，菜单卡与结果显示消费）。

## 3. 屏上层（DAILY ON SCREEN 13536-13580）

- `dailyCard()` 13540-13548：菜单顶卡，按 dailyState 显示「今日新局/第 a 次挑战/已完成★」，onclick→`openDaily('menu')`。
- `openDaily(src)` 13549-13550：Sound.init → dailyOpen → trackDaily('dy_open',src) → 切屏 → `loadLevel(daily.li)`。
- 胜利分流：showWin（13338）遇 `daily` 直接转 `dailyShowWin`（13551-13553）→ `dailyWin` + `dailyResult`（13554-13567，结果屏 drawDailyCard 10960 画纪念卡 `dailyPng`）。
- 分享：`dailyLink` 13568（PORTAL 构建为空串）、`dailyShare` 13569-13575（系统分享面板，无则复制文案+链接）、`dailySave` 13576-13577（下载 png）。

## 4. 状态与调用链

状态：全局 `daily`（10935 建，openLevel/openMenu 13521-13522 置 null）、`dailyPng`、save.daily（持久化）。
调用链：boot 深链/菜单卡 → openDaily → dailyOpen+trackDaily → loadLevel；游玩 tapBox → noteTap → dailyTaken；showWin → dailyShowWin → dailyResult/dailyShare。
依赖：MOD-006（FOODS[daily.li] 与 levelMechs）、MOD-001（菜单卡置顶）、MOD-010（trackDaily/dailyLink 的 PORTAL 分支）；数据模型见 SDD_DATA_MODEL §2.3。
