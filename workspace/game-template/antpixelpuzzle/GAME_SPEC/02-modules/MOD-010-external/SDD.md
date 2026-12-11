# MOD-010 SDD — 外联平台（含迁移入口）

> SDD — 外联平台实现事实（源码 LEVEL FLOW 10990-11075 / CONTROLS 广告 13648-13706 / WECHAT 13581-13647 / importMoved 10356-10374）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；全局接口/门禁/降级清单唯一定义见 SDD_EXTERNAL_INTERFACES（本文件为模块视角，不重复全局矩阵）。行号实测。

## 1. 统计外联（LEVEL FLOW 10990-11075）

- 门禁 `STAT` 10993（主站域名白名单）+ `statPid` 10994（localStorage cc-pid 随机 id）。
- 事件：`track(e,x)` 11005（GA4 gaLevel 11001 + sendBeacon '/api/ev'）、`trackDaily` 11007、`trackMusic` 11009、`trackFunnel` 11011（一次性，标记 save.seen）、`trackQuit` 11012；每日局带期号 y 不发步骤日志（11006 注释）。
- 步骤日志：`runSeq/runPrint` 11020 + `logStep` 11021（t/x/g/u/s/r/h 语法，上限 600 条；格式注释 11013-11019），随胜负 sendBeacon 供 tools/replay.mjs 回放。
- SOLVED 装载：`window.SOLVED`（11024，构建期注入；本模块只读，消费在 MOD-008 rewindG）。

## 2. 广告外联（CONTROLS 13648-13706）

- 插屏：`winBreakThen(type,go)` 13655-13657（WEBADS.brk，胜利屏跳转前；无 WEBADS/每日局/winBusy 并发锁则直通）。
- 激励视频：`portalAd/webAd/canAd` 13671；`withBoost(k,use)` 13675-13683（库存优先；WEBADS.offer 预检后再弹窗，绝不承诺无货奖励）；`#adNo` 13692 拒绝；兑现 `#adYes` 13693-13701（暂停→SDK show 13700→120 秒守卫 finish(false) 防挂死 13699→成功 `inv[k]++; persist()` 13697）。
- `window.GAME_AD_HOOKS` 13687-13691：本模块**对外提供**的 pause/resume/drop 钩子（广告模块延迟加载后反向调用）；`drop` 防迟到广告恢复旧暂停态。
- 道具按钮装配：addSlot 13701、四 booster onclick 13702-13705、败屏道具 13706 各入口。

## 3. 微信入口（WECHAT 13581-13647）

- 开关 `wxOn` 13588（zh-CN + 非门户 + 主站/localhost 白名单）；上下文 `wxCtx` 13590（desk/wx/phone 三态决定引导文案 WX_HOW 13595）。
- 常量：`WX_NAME 13587`（'蚂蚁搬画'）、WX_IMG、WX_AFTER=5。
- 入口点：菜单侧栏（13633）、胜利屏 nudge（`wxAfterWin` 13640-13646，第 5 关后一次性）、面板（13599-13631，扫码/存图/复制名三路径，复制失败回退 textarea 13626-13628）。
- 上报：`wxTrack`（13600-13603，dy/wx 类事件，走 §1 门禁）。**无 SDK 依赖，纯展示引流**；存档不互通（13584 注释，面板明示）。

## 4. 迁移入口（importMoved 10356-10374）

职责（裁决 H8：本模块为 **#import 入口**；合并语义主责 MOD-007 §4）：顶层求值期 IIFE——解析 `#import=<base64url JSON>[&h=原fragment]`（10356）→ `history.replaceState` 立即清 hash（10357-10358）→ base64url 解码容错（10359）→ 一次性守卫 `cc-imported`（10361）→ **调 MOD-007 的合并语义**写入 → 置 `window.__ccMoved`（横幅通知由 boot 13881 挂）。任何一步失败静默返回。

## 5. 平台钩子（PORTAL/gtag）

- `window.PORTAL`（门户构建注入）：gameplay start/stop（13520）、showWin.win（13335）、rewarded（13700）、dailyLink 置空（13568）、分享水印分支（13560）、wxOn 排除（13588）。
- `gtag`：head 44 行载入（EEA consent 默认 denied，500ms 等待更新）；gaLevel（11001-11004）存在性检测后发 level_start/level_complete。

## 6. 调用链与依赖

被 MOD-007（track/winBusy）、MOD-002（trackDaily/dailyLink）、MOD-003（无直接；广告锁间接）、MOD-009（广告 pause 联动）、MOD-008（coachLog→小程序 report）调用；依赖 SDD_EXTERNAL_INTERFACES §3 的 window 挂载面（WEBADS/PORTAL/gtag/claude.hot），自身不持久化业务数据（仅 cc-pid/cc-imported 辅助键）。
