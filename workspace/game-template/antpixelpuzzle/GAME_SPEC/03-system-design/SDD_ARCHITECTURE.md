# SDD_ARCHITECTURE

> SDD — 全局架构实现事实（源码 index.html 604-13886 主脚本）· 证据 B 级（源码直读）
> 分工：SDD_OVERVIEW 是概览（系统形态/模块 mermaid/性能机制）；本文件记录**源码实际结构、启动链、运行时组织**的行号级事实。行号均实测于迁入后的 `source/index.html`（13890 行）。

## 1. 源码实际结构

单 HTML 文件。`<head>` 与 `<body>` 内依次五段脚本（前三段非主体）：

| 段 | 行号 | 内容 |
| --- | --- | --- |
| ld+json + gtag | ~30-45 | SEO 结构化数据；GA4 gtag 载入与 consent 默认值（44 行，EEA 区域 `denied`，其余 `granted`；config `G-LW6CBS5XM6`） |
| inline-2 首屏存档预读 | head 内 | 读 localStorage 提前渲染首屏（避免等待主脚本） |
| inline-3 | head 内 | `window.SOLVED` 注入（构建期从 tools/solutions.json 生成） |
| inline-4（主体） | 604-13886 | 顶层 classic script（非 module、非 IIFE），全部游戏逻辑 |

主体内部按 `/* ==== X ==== */` 段标记组织（行号实测）：

| 段标记 | 行号 | 要点 |
| --- | --- | --- |
| PIXEL ART | 604-9085 | FOODS 673-9084（每关一条，含 `build()` 程序化像素画） |
| LEVEL GENERATION | 9086-10323 | TIERS 9128、ARCS 9137-9143、tierOf 9144、FROST 9429-9448、fastSim 9767（离线/求解模拟）、POLICY 9871、buildLevel 10022、levelPrint 10031、tryBuild 10106-10321 |
| TEXT | 10324-10347 | ZH 词典、t() 10329、pickLang 10332、setLang 10341、applyText 10344 |
| STATE | 10348-10391 | MOVED_MSG 10355、importMoved 10356-10374、KEY/save/persist 10375-10384、全局局内变量 10387-10391（定义见 SDD_DATA_MODEL §2） |
| SOUND | 10393-10722 | Music IIFE 10402-10641（Web Audio 合成 BGM）、Sound 10647-10722（SFX + probe 10668） |
| HELPERS | 10723-10733 | |
| ANT SPRITE | 10734-10795 | drawAnt 程序化蚂蚁 |
| GUIDE | 10796-10882 | 新手教学状态机：coachStart 10814、coachTick 10841 |
| DAILY PUZZLE | 10883-10989 | 调度与记录（见 MOD-002 SDD） |
| LEVEL FLOW | 10990-11075 | STAT 10993、track 家族 10996-11021、SOLVED 11024、loadLevel 11029-11069、drawArcCurve 11052、updateHud 11061 |
| LAYOUT | 11076-11169 | layout 11077-11089、ResizeObserver 11090、trayPt 11093、slotRect 11100、buildGround 11102、buildPic 11123 |
| TRAY | 11170-11393 | renderTray 11182-11249（托盘按钮 onclick→tapBox 11216）、scaleDraw 11250（天平）、takeBox 11291-11334、ticket 帮助函数 11339-11343、FROST live 11394-11402 |
| PATHING | 11428-11511 | PathMap 11437、getBFS 11454、findTarget 11478-11505、polyline 11506、at 11509 |
| SIMULATION | 11512-12296 | TICK 11516、advance 11522、step 11527-11594（胜负判定 11576-11592）、slumpSync 11602、simState 11654、bite 11683-11700、outsideG 11697；其余为各机制 Sync/Fast 对偶实现 |
| （机制绘制区，无大写段标记） | 12297-12834 | FROST 绘制 12297-12333；uturn/zip/hop/ticket 等机制 draw* 12334-12834 |
| RESCUE: TIME REWIND AND HINTS | 12835-13098 | RS 12843、job 12845、tapBox 12855、snapNow 12889、restoreSnap 12896、playOutG 12909、rewindG 12957、stopBg 13020、rescueBg 13023、runJob 13031、choicesG 13046、hintValueG 13063、startGuide 13081、stepGuide 13082-13096 |
| RENDER | 13099-13205 | render 13102-13195、drawWebCage 13196 |
| BOOSTERS: MACHINE GUN + UFO | 13206-13288 | setMode 13211、fireGun 13240 |
| END SCREENS | 13332-13356 | showWin 13335-13348、showLose 13349-13354 |
| RESCUE ON SCREEN | 13357-13452 | startRewind 13365、drawView 13382、drawRewind 13392、hintState 13409、tapHint 13413、markTray 13426、rescueTick 13438、drawKeys 13443 |
| MENU | 13453-13535 | CHAPTERS 13454、renderMenu 13467-13494、hereLevel 13495、menuCentre 13497、menuPlace 13503、hereWatch 13507、gameplay 13520、openLevel 13521、openMenu 13522、parade 13526-13542 |
| DAILY ON SCREEN | 13536-13580 | dailyCard 13540、openDaily 13549、dailyShowWin 13551、dailyShare 13569 |
| WECHAT MINI-GAME ENTRY | 13581-13647 | WX_NAME 13587、wxOn 13588、wxTrack、wxAfterWin 13640 |
| CONTROLS | 13648-13824 | winBreakThen 13655、portalAd/webAd 13671、withBoost 13675、GAME_AD_HOOKS 13687、adNo/adYes 13692-13700、addSlot 与 booster 按钮 13701-13706、maybeIntro 13718-13798、introOk onclick 13813 |
| WALKTHROUGH ON SCREEN | 13825-13859 | coachDraw 13829-13859 |
| LOOP | 13860-13886 | lastT 13862、frame 13863-13866、boot 13871-13884、入口调用 13885-13886 |

## 2. 启动链

1. **顶层求值**（页面加载，同步、顺序即依赖顺序）：FOODS → 生成器（TIERS/ARCS/tryBuild）→ TEXT → STATE（先跑 `importMoved()`（10356）合并旧域存档，再建 `save`）→ SOUND → … → CONTROLS（DOM onclick 绑定）→ LOOP 函数定义。
2. **入口**（13885-13886）：`window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {})`——开发热载宿主等待 ready，普通环境立即 `boot({})`。
3. **boot（13871-13884）**：
   - `pickLang()`（10332）→ `applyText()`（10344）→ 语言选择器装配（`window.L10N_ALL`）；
   - 图标注入 `svgOf(GUN_PX/UFO_PX)` → `initParade()`（13527）→ `renderMenu()`（13467）→ `menuPlace()`（13503）；
   - **深链裁决**（一次读 URL，此后无路由）：`?daily`/`#daily` → `openDaily('link')`（13549）；`#level-N` → `openLevel(n-1)`（13521）；热载 `data.screen==='game'` → `openLevel(data.li)`；
   - 迁移通知（`window.__ccMoved` 时挂一次性 toast，13881；标记由 importMoved 10373 写入）；
   - `requestAnimationFrame(frame)` 启动主循环。
4. **frame（13863-13866）主循环**：60fps（game 屏）/30fps（menu 屏）节流。
   - game 屏：`job` 存在时优先 `runJob(30)`（回放/求解分帧让路，rewind 播放期间 40ms）；否则 `advance(dt)` → `coachTick(dt)` → `stepGuide(6)` → `rescueBg(3)`；绘制侧 `rewindFx ? drawRewind(now) : render(now)+drawKeys()+rescueTick()+scaleDraw(now)`；
   - menu 屏：`renderParade(dt,T)`（13529 阅兵动画）；
   - `coachDraw()`（13829）每帧重排教学覆盖层。

## 3. 运行时组织

| 层 | 载体 | 说明 |
| --- | --- | --- |
| 状态层 | 全局 `let` 变量（10387-10391、12843-12848）+ `LV` 挂载字段 | 唯一定义见 SDD_DATA_MODEL §2；RESCUE 快照/恢复直接整组换入换出这些全局（snapNow 12889 / restoreSnap 12896） |
| 逻辑层 | `advance`（11522）→ `step`（11527-11594） | 固定步长 `TICK=1/120`（11516）+ 累积器 `accT`，单帧最多 160 步防螺旋（11524）；全清后 RUSH=8 倍速（11519）；蚂蚁三态机 go/eat/back 内联于 step；逻辑确定性是 RESCUE/fastSim 共享前提（SOLVE_RND 12844 恒 0.5） |
| 路径层 | `getBFS`（11454）/`findTarget`（11478） | 扩展网格 BFS + 缓存版本号（`ver`/`tgtVer`/`bfsCache`），可吃性负缓存 `tgtNone`（11477） |
| 渲染层 | `render`（13102-13195） | groundCache（静态地面，buildGround 11102）→ picCache（画作，增量重绘 drawCell）→ DOM HUD 三层合成；dpr 缩放 10390 |
| 输入层 | CONTROLS（13648-13824）DOM 绑定 + 托盘按钮 onclick（11216） | 统一入口 `tapBox`（12855）→ `takeBox`（11291）；首交互解锁音频（13712-13714 capture 监听） |
| 分帧作业 | `job={g,done,fail}` + `runJob(ms)`（13031） | rewind/hint 求解用 generator 分帧；`quietFx`/`replaying`（12846-12847）旁路音效、toast 与步骤日志 |
| 持久化 | `save` + `persist()`（10375-10384） | localStorage `crumb-colony-v2`；全部数据模型见 SDD_DATA_MODEL |
| 外联 | LEVEL FLOW（10990-11075）+ 广告钩子 + 微信入口 | 门禁与降级见 SDD_EXTERNAL_INTERFACES |

模块间依赖方向与机制四处分布模式见 SDD_OVERVIEW §3（mermaid）与 SDD-MODULE-ARCHITECTURE；本文件不重复。线程与调度、性能机制（离屏画布/类型化数组/缓存版本号）见 SDD_OVERVIEW §4-§5。

## 4. 架构约束（实现事实，非建议）

- 顶层 classic script：函数/常量间依赖靠**声明顺序**满足（boot 之前的顶层代码在定义时即执行，如 importMoved、CONTROLS 绑定）；新增顶层代码不得依赖在其后定义的绑定。
- 逻辑与渲染同帧分离但单线程：任何 step 内改动全局状态都会被同帧 render 读到；RESCUE 的 `drawView`（13382）正是靠「换入快照→render→finally 换出」实现无副作用重放。
- 机制新增沿用「四处分布」：FOODS diff 数据 + tryBuild 规划 + fastSim 对偶 + live Sync 钩子（参考 slump/bridge/zone 在 10106-10322 内的写法）。
