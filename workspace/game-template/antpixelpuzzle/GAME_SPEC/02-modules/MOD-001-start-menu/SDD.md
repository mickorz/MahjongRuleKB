# MOD-001 SDD — 启动与菜单

> SDD — 启动与菜单实现事实（源码 MENU 13453-13535 / LOOP 13860-13886）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；全局架构见 SDD_ARCHITECTURE（启动链），数据见 SDD_DATA_MODEL。行号实测于迁入后 `source/index.html`。

## 1. 启动（LOOP 段尾部）

- 入口 13885-13886：`window.claude?.hot?.ready ? hot.ready(boot) : boot(hot.data ?? {})`。
- `boot(data)` 13871-13884：pickLang（10332）→ applyText → 语言选择器 → 图标注入 → `initParade()`（13527）→ `renderMenu()` → `menuPlace()` → **深链裁决**：`?daily`/`#daily`→`openDaily('link')`（13549，MOD-002）；`#level-N`→`openLevel(n-1)`；热载 `data.screen==='game'`→`openLevel(data.li)`；迁移横幅（13881）→ `requestAnimationFrame(frame)`。
- `frame` 13863-13866：menu 屏 30fps 调 `renderParade(dt,T)`；每帧 `coachDraw()`（13829，MOD-008）。

## 2. 菜单渲染

- `renderMenu()` 13467-13483：重建 `#levels`；`dailyCard()`（13540，MOD-002）置顶；遍历 FOODS（13471）——解锁判定 `i===0||(save.stars[i-1]||0)>0`，章节头按 CHAPTERS（13454，`from===i` 插入 13472），卡片 DOM 含编号/星数/`tierName`/`arcName`（13473-13474）、`lazyArt`（13475，IntersectionObserver 懒画像素画）；`onclick→openLevel(i)`（13476）；新玩家首卡加 start 手势并挂漏斗 `m1`/`t1`（trackFunnel 11011，13478）；`here` 徽章（13479）；总星数 13481；滚动位置保持（13482）。
- 定位：`hereLevel()` 13495（首个无星关，扫前向后）、`menuCentre()` 13497（scrollTo，respect reduced-motion）、`menuPlace(i)` 13503-13506（进菜单位置；`arrive` 动画类）、`hereWatch()` 13507-13515（「回到第 {n} 关」按钮 + IntersectionObserver 显隐 + 箭头方向）；字体就绪后未触摸则二次定位（13518）；菜单触摸即 `menuTouched=true`（13516）。

## 3. 屏切换与生命期

- `openLevel(i)` 13521：Sound.init → `daily=null` → 菜单隐藏/game 显示 → `screen='game'` → `loadLevel(i)`（11029）。
- `openMenu()` 13522-13525：trackQuit → 清 rescue/rewind/intro/coach/keyFx/弹窗 → `LV=null` → renderMenu → 返回定位（13524-13525：每日局回顶；普通关：刚通且下一关即 here 则落 here，否则停在本关）。
- `gameplay(on)` 13520： playing 标记 + `window.PORTAL.start/stop`（try-catch，portal 构建计时上报）。
- 状态：`screen`（10387）、`playing`（13519）、`menuCards/menuTouched/hereObs/hereSeen`（13500 段）。菜单与关卡共用 #board canvas——menu 屏画 #parade，不画棋盘。

## 4. 阅兵动画

`parade` 13526、`initParade` 13527（FOODS 全调色板取样 16 只蚂蚁）、`renderParade` 13529-13542（地面噪点种子固定 rng(9)，蚂蚁 sin 轨迹）。菜单屏视觉主体，无逻辑耦合。

## 5. 调用链与依赖

- 上游：boot → renderMenu/menuPlace；卡片 onclick → openLevel → loadLevel（MOD-006/MOD-004）。
- 下游依赖：FOODS/CHAPTERS（MOD-006）、dailyCard（MOD-002）、lazyArt/drawArt（13333，MOD-006 美术）、coach 标记 `save.seen.coach`（MOD-008）、trackFunnel/STAT（MOD-010）、PORTAL（SDD_EXTERNAL_INTERFACES §2）。
