# SDD_EXTERNAL_INTERFACES

> SDD — 外部接口、依赖与门禁实现事实（源码 LEVEL FLOW 10990-11075 / CONTROLS 13648-13824 / WECHAT 13581-13647 / STATE 10348-10391）· 证据 B 级（源码直读）
> 模块级细节见 02-modules/MOD-010-external/SDD.md；本文件是全局视角的唯一正式清单。行号均实测于迁入后的 `source/index.html`。

## 1. 门禁（开关常量）

| 门禁 | 行号 | 判定 | 关闭效果 |
| --- | --- | --- | --- |
| `STAT` | 10993 | `/^(antpixelpuzzle\.com\|ants\.pomodiary\.com)$/.test(location.hostname)` | 所有 track* 直接 return，零外发 |
| `statPid` | 10994 | localStorage `cc-pid`，无则生成随机 id（try-catch） | 同上 |
| `gaLevel` gtag 检测 | 11001 | `typeof gtag!=='function'` | GA4 事件跳过（小程序/app/portal 构建无 gtag） |
| `wxOn` | 13588 | `lang==='zh-CN' && !window.PORTAL && 主站域名白名单（含 localhost）` | 微信入口全部不渲染 |
| `wxAfterWin` wxOn | 13640 | 同 wxOn | 胜利屏不加微信引导 |

## 2. 四层外联（MOD-010 承载，全局契约在此）

### 2.1 统计层（LEVEL FLOW 段，10990-11075）

- `track(e,x)`（11005）：GA4（gaLevel 11001-11004：level_start / level_complete）+ 自建 `navigator.sendBeacon('/api/ev', …)`（载荷 `{p,e,l,a,d,t,b,g[,y,…x]}`）；非 start 且非 daily 时附 `sendRun(e)` 步骤日志。
- `trackDaily(e,w)`（11007，dy_open/dy_share）、`trackMusic(on)`（11009）、`trackFunnel(e,flag)`（11011，一次性漏斗，标记写 save.seen）、`trackQuit`（11012，中途退出）。
- 步骤日志格式与含义：11013-11019 注释（`t`/`x`/`g`/`u`/`s`/`r`/`h` 前缀，十分之一秒时长后缀；上限 600 条，logStep 11021）。
- 尝试号：`cc-att` localStorage（nextAttempt 10996）；每日局走独立事件带期号 `y`（daily.n）。

### 2.2 广告层（CONTROLS 段，13648-13706）

- 插屏：`winBreakThen(type,go)`（13655-13657）——胜利屏跳转前调用 `window.WEBADS.brk`；无 WEBADS/每日局/并发锁 `winBusy` 时直接 `go()`。
- 激励视频：`portalAd()`/`webAd()`（13671）双源；`withBoost(k,use)`（13675-13683）——有库存直接用，否则 `WEBADS.offer` 预检后再弹确认框（`adFor`），绝不承诺无法兑现的奖励。
- 兑现：`#adYes`（13693-13701）——暂停（GAME_AD_HOOKS.pause）→ `PORTAL.rewarded(finish)` 或 `WEBADS.show(finish)`（13700）；**120 秒守卫**（13699 setTimeout finish(false)）防 SDK 永不回答；成功 `inv[k]++; persist()`。`#adNo`（13692）拒绝。
- `window.GAME_AD_HOOKS`（13687-13691）：pause/resume/drop 三钩子，供延迟加载的广告模块暂停游戏；`drop` 让迟到的广告不能恢复旧暂停态。

### 2.3 微信入口层（WECHAT 段，13581-13647）

纯展示引流，无 SDK 依赖：菜单侧栏与胜利屏 nudge（13633/13643）、面板按 `wxCtx`（13590，desk/wx/phone）给三种引导文案 WX_HOW（13595）；`wxTrack(e,from)`（dy 类事件，走 §2.1 门禁）；`wxAfterWin`（13640）第 WX_AFTER=5 关后胜利屏一次性 nudge。WX_NAME 13587（`蚂蚁搬画`）。

### 2.4 迁移层（STATE 段，10348-10374）

`importMoved()`（10356-10374，IIFE，顶层求值期执行）：解析 `#import=<base64url JSON>[&h=原fragment]` → 立刻 `history.replaceState` 清 hash → 一次性合并旧域存档（`cc-imported` 标记；stars/inv 取 max、seen/daily 并集且胜优先、语言/音乐/统计 id 仅本地缺时补）→ 写回 `crumb-colony-v2` 与 `cc-att`，置 `window.__ccMoved`。通知 UI 由 boot（13881）挂一次性横幅（MOVED_MSG 10355，16 语言）。**入口职责归 MOD-010，合并语义（REQ-BASE-073）主责 MOD-007**（裁决 H8）。

## 3. window 挂载面（全量）

| 全局 | 注入方 | 消费方 |
| --- | --- | --- |
| `window.SOLVED` | inline-3 构建期 | RESCUE 回退点（11024） |
| `window.L10N_ALL` / `window.LANG_NAMES` | 构建期 | pickLang/setLang/applyText（10332-10347） |
| `window.WEBADS` | web/ads.js（仅网站构建，延迟加载） | winBreakThen/withBoost/adYes（13655+） |
| `window.PORTAL` | scripts/build-portal.mjs 注入 | gameplay（13520）、showWin（13335）、rewarded（13700）、dailyLink（13568）、drawDailyCard 水印（13560） |
| `window.GAME_AD_HOOKS` | 本脚本（13687） | 广告模块反向调用 |
| `window.claude.hot` | 开发热载宿主 | 入口 13885-13886（ready/snapshot） |
| `gtag` | head gtag.js | gaLevel（11001） |
| `report`（可选） | 小程序构建 | coachLog（10840，We 分析事件） |

## 4. 平台依赖与失败降级

| 依赖 | 使用点 | 降级行为 |
| --- | --- | --- |
| localStorage | save/persist/cc-* 全家 | 全部 try-catch：读失败给默认值（10376），写失败静默；存档不持久但游戏可玩 |
| navigator.sendBeacon | track 家族 | try-catch 包裹（11005-11018），失败静默 |
| Web Audio | Sound.init（10649-10654） | try-catch 置 `ctx=null`，全游戏静音运行；首次交互解锁（13669） |
| Clipboard API | dailyShare/wx copy（13569/13625） | try-catch 回退隐藏 textarea（13626-13628） |
| IntersectionObserver | hereWatch（13507）/lazyArt | `'IntersectionObserver' in window` 检测，无则按钮常显/直接画 |
| ResizeObserver | layout 重排（11090） | 无则不自动重排（手动转屏触发重进） |
| document.fonts | 菜单二次定位（13518） | 存在性检测，无则跳过 |
| matchMedia | wxCtx（13590）/reduced-motion（13500） | 标准可用性假设 |
| gtag | 11001 | 非函数即跳过 |
| PORTAL/WEBADS | 各使用点 try-catch + 存在性判断 | 门户/网站外全部视为「无广告」：withBoost 库存空时提示 noBoost（13677） |

## 5. 约束

1. 新增外联必须过门禁常量并走 sendBeacon 例外白名单；禁止在门禁外直接 fetch。
2. 一切外发载荷匿名（随机 cc-pid），不含存档内容。
3. 迁移合并只增不减（max/union），失败静默且不留部分状态（写入前全量构造 `out`）。
