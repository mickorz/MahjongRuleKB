# SDD_DATA_MODEL

> SDD — 数据模型实现事实（源码 FOODS 673-9084 / STATE 10348-10391 / tryBuild 10106-10322 等）· 证据 B 级（源码直读）
> **本文件是 REQ-BASE-040 / REQ-BASE-041 / REQ-BASE-042 的唯一正式定义文档**（裁决 H5）。其他模块 SDD 与 MODULE_SPEC 不重复定义全局数据结构，一律引用本文件。行号均实测于迁入后的 `source/index.html`。

## 1. REQ-BASE-040：LV 运行时数据结构（局内关卡模型）

### 1.1 生成产物（tryBuild 返回，10321）

`buildLevel(li)`（10022-10029）对 `FOODS[li]` 最多尝试 `tryBuild` 30 次（r 种子随 attempt 递增，10109），全败后以 `keys:0, tier:'normal'` 保底。成功时返回 LV：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `F` | FOODS 条目 | 来源关数据（回读 id/diff/pal） |
| `W`,`H`,`N` | number | 画格宽、高、格数 N=W×H |
| `colors` | string[] | 调色板色值（下标即格子色号） |
| `cell` | Int16Array(N) | 顶层色号；-1 空洞；KEYC=-2 钥匙/灯笼/爆米花/帽子（9088） |
| `hp` | Uint8Array(N) | 每格剩余口数（1 普通，2 冰冻；大块 hp 在首格） |
| `plan`,`planBox` | Int32Array(N) | 剥离序（第几口）/ 归属盒序号 |
| `planL`,`planBoxL` | Int32Array(N)[3] | 分层（纸/缎带）剥离序 |
| `under`,`under2` | Int16Array(N) | 包装纸/缎带下的色号（-1 无） |
| `wrapC`,`ribbonC` | number[]/number | 包装纸色号集、缎带色号 |
| `sp`,`sn` | Int32Array(N) | 面条链前后格（-1 无） |
| `cols` | box[][] | 托盘 4 列（盒对象见 1.3） |
| `baseSlots` | number | 基础槽位（5；有 order 票夹 +1，10279） |
| `bigOf`/`bigs` | Int16Array/对象数组 | 大块映射 / `{x,y,w,h,n,c,cells,rep}` |
| `tier` | TIERS 合并对象 | tierOf(F)（9144）结果，含 `arc`、`seed`、`chaos`、`links`、`target` 等 |
| `E` | E 子对象 | 机制静态数据（见 1.2） |
| `conveyor` | number | 传送带周期（F.conveyor） |
| `need` | object | fastSim 校验结果 `{sensibleWin:'n/16'}`（10322） |
| `keys` | key 对象数组 | 钥匙/灯笼/爆米花/帽子/磁铁/铃铛/闸门拉杆 `{x,y,cells,…}` |
| `web`,`inWeb` | web 对象/Uint8Array | 蛛网区 `{x,y,w,h,hp,cells}` 与格标记 |
| `crackers`,`crOf` | 数组/Int16Array | 鞭炮串 `{fuse,cells,blast}` 与格映射 |
| `mirrors` | 数组 | 镜像格对（chapter 28） |
| `boxCount`,`colored` | number | 盒总数 / 有色格总数 |

### 1.2 E 子对象（机制静态数据，10275-10281）

固定字段：`W,H,N,cell,hp,plan,inWeb,web,keys,bigOf,bigs,conveyor,under,under2,planL,sp,sn,planBoxL,snow,snowFalls,crackers,tide,tideEvery,tideWet,tideCells`。按条件挂载（10276-10281）：`slump/slumpCols`（26 落块）、`zones/zoneOf`（43 定向爆破）、`bridges/brOf/brEnd`（42 搭桥）、`tickets`（27 票夹）、`gates`（30 水闸）、`molds/moldG/moldAt/moldPos/moldK0`（32 霉斑）。E 同时被 fastSim（9767）与 live 两侧只读共享——它是「规则数据」与「运行时状态」的分界。

### 1.3 box（盒）与 slot（槽）对象

- box：`{c,n,id,locked,link,hidden}` 基础 + 机制标记字段（`due,qn,tm/tn,st,pt,ct,rf,zp,bg,ut,bl,mg,c2,n2,fz,…`）。字段集以 levelPrint（10031-10035，指纹序列化穷举）与 fastSim 复制处（9770）为准；`id` 是 deal 时的序号，`link` 指向配对盒 id。
- slot：`{box,t,pulse}` 初始化（11038）+ 运行时字段 `from,slide,enter,ex,ey,done,wait,dz,tkAt,tkShown,thawT`（takeBox 11291 / step 11527 / 冻槽机制写入）。

### 1.4 运行时副本与动态字段

loadLevel（11029-11039）把 LV 的静态数组**复制**为全局运行时状态：`grid=Int16Array.from(LV.cell)`、`under/under2/lay/reserved/hp` 同理，`left=LV.colored`、`ver++`。游玩中只改全局副本，LV 静态字段不再变；动态挂到 LV 上的有：`LV.takes`（取盒计数，11032）、`LV.sl`（落块活动位置）、`LV.slumpAir/LV.slumpFx`、`LV.togos`、`LV.moldK/moldFx`、`LV.crState`、`LV.bogoOn/LV.bogoRm`、`LV.tideOn/LV.tideA`。

生命周期：buildLevel（每次 loadLevel 重建）→ loadLevel 复制 → 游玩中只改副本 → `openMenu`（13522）置 `LV=null`。快照/回放（snapNow 12889）按 1.3-1.4 的全集深拷贝。

## 2. REQ-BASE-041：FOODS / CHAPTERS / save / SOLVED 数据结构

### 2.1 FOODS（673-9084）

关卡静态数据库，数组每条：

| 字段 | 含义 |
| --- | --- |
| `id` | 关卡英文 id（亦为存档无关的稳定名；ZH['food.'+id] 词条在 10325 由 FOODS 派生） |
| `diff` | `{tier,seed,layout,…}`：难度档、剥离随机种子、tune 离线设计的托盘 `layout:{cols,links,locks,hidden,due,duos}`（10105 buildLevelWith 强制注入；另有 `arc`、`intro`、`keyZone` 等机制开关） |
| `name` | 中文名 |
| `pal` | 色号→色值 |
| `chunk` | `[min,max]` 每盒格数区间 |
| `hidden` | 面朝下盒比例 |
| `build()` | 程序化像素画函数，返回 mkGrid 画格（604 段）；机制扩展字段（`web,bigs,keys,ice,wrap,bridge,hats,magnets,bells,levers,tide,molds,conveyor…`）由 tryBuild 按名消费 |

### 2.2 CHAPTERS（13454）

`{key:'chapter.n',from,to}` 38 条，每章 20 关，覆盖 0-759（FOODS 全量）；renderMenu（13472）按 `from===i` 插入章节头。

### 2.3 save（KEY='crumb-colony-v2'，10375-10382）

```text
save = {
  stars: { [li]: 0-3 },        // 每关星数；>0 即解锁下一关（renderMenu 13471 遍历行）
  inv:   { slot,hand,gun,ufo }, // 道具库存，INV0=1 起步（10378-10379）
  seen:  { coach,full,stuck,m1,t1,'b_<boost>',<mech>… }, // 教学与漏斗一次性标记（trackFunnel 11011）
  daily: { 'yyyymmdd': { a:尝试数, w:是否胜, s:星, t:秒 } }, // dailyRec 10938
  invCut: 1,                    // 老玩家一次性降档标记（10380）
}
```
`persist()`（10384）整对象 JSON 写 localStorage，try-catch 吞写失败（隐私模式）。**周边独立键**（同 localStorage，不入 save）：`cc-att`（每关尝试次数，nextAttempt 10996）、`cc-pid`（统计随机 id，10994）、`crumb-colony-lang`（setLang 10342）、`cc-music`（Sound.setMusic 10656）、`cc-imported`（迁移一次性标记，importMoved 10356-10374）。

### 2.4 SOLVED（11024）

`window.SOLVED`（inline-3 构建期注入）：`{[li]: '列序字符串'}`，tools/verify.mjs 验证过的真实解；RESCUE 回退点（rewindG 12957）与指纹（levelPrint 10031）配套使用。非持久化、随构建更新。

### 2.5 持久化关系

save.stars 决定解锁与菜单定位（hereLevel 13495；解锁判定在 renderMenu 13471 遍历行）；save.daily 由 DAILY 家族读写（10883-10989 段）；save.seen 由教学（coachStart 10814）与漏斗（trackFunnel 11011）写入。除 save 家族外，局内状态（§3）一律不落盘——刷新即失，存档不存局中局面。

## 3. REQ-BASE-042：全局局内状态变量集（STATE 10387-10391 及散布声明）

| 声明行 | 变量 | 类型/初值 | 含义 | 重置点 |
| --- | --- | --- | --- | --- |
| 10387 | `screen` | 'menu' | 当前屏（'menu'/'game'） | openMenu/openLevel |
| 10387 | `li` | 0 | 当前关索引 | loadLevel |
| 10387 | `LV` | null | 当前关运行时模型（§1） | openMenu 置 null |
| 10387 | `grid,under,under2,lay,reserved,hp` | TypedArray(N) | 棋盘运行时副本（§1.4） | loadLevel |
| 10387 | `keysState` | 数组 | 钥匙类对象活动副本 `{...k,released}` | loadLevel |
| 10387 | `keyFlying,keyFx` | number/数组 | 钥匙飞行动画 | loadLevel |
| 10387 | `webS` | null/对象 | 蛛网运行态 `{...LV.web,hp0,pending,broken,shake,fade,esc}` | loadLevel |
| 10387 | `paused,ver,left` | bool/number | 暂停；棋盘版本号（BFS 缓存键）；剩余有色格 | loadLevel（ver 只增不减） |
| 10388 | `exitFx,slots,slotCount,ants,parts,speed,over,handMode` | — | 出盒特效；7 槽数组；槽数；蚂蚁；粒子；倍速；终局；随手拿模式 | loadLevel |
| 10389 | `ufoMode,gunFx,ufoFx,usedBoost,playTime,bfsCache` | — | UFO 模式；枪/UFO 特效；道具用量；局时；每槽 PathMap 缓存 | loadLevel（dpr/geo 除外） |
| 10390 | `dpr` | 1-2 | 设备像素比 | layout（11089） |
| 10391 | `geo,picCache,groundCache,winTimer` | — | 布局参数；两离屏画布；胜利延迟句柄 | layout（geo 11085 / dpr 11086）/ loadLevel |
| 12843 | `RS` | 对象 | 救援记忆 `{taps,snaps,states,pre,pending,tainted,revived,hints,known,seen,bg,bgRest,deadAt}` | rescueReset 12851 |
| 12844 | `HINTS_PER_LEVEL=2, REVIVES_PER_LEVEL=1` | 常量 | 救援限额 | — |
| 12845-12848 | `job,quietFx,replaying,guide` | — | 分帧作业；静默回放旁路；到达败局不再判负；引导状态 | stopJob/rescueReset |
| 11477 | `tgtVer,tgtV,tgtT,tgtB,tgtNone` | — | 可吃性缓存版本与负缓存 | loadLevel（bfsCache=[]） |
| 10935 | `daily` | null/对象 | 当日每日局 `{day,key,n,li,counted}` | dailyOpen/openMenu |
| 10809/10830 | `coach,fullShown,stuckShown` | — | 教学状态机与一次性标记 | coachStart |
| 13717 | `introOk` | null/函数 | 新机制弹窗确认回调 | maybeIntro 13718 |
| 10993-11021 | `statPid,attNo,attOpen,runSeq,runPrint` | — | 统计 id；尝试号；步骤日志 | loadLevel（attNo/attOpen/runSeq 11053） |
| 13862 | `lastT` | ms | 帧间计时 | — |
| 13653 | `winBusy` | bool | 广告插屏期间锁结算按钮 | winBreakThen |
| 13500 | `menuCards,menuTouched,hereObs,hereSeen` | — | 菜单卡片缓存与定位状态 | renderMenu |

生命周期规则：**页面级**（screen/dpr/geo/菜单态/RS 常量）；**局级**（其余全部）在 loadLevel（11029-11054）重置、openMenu（13522）清场。fastSim（9767）不读写以上全局——它用 E + 参数重建私有状态，这是求解可分帧、可静默的根据。
