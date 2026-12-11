# MOD-008 SDD — 教学与救援

> SDD — 教学与救援实现事实（源码 GUIDE 10796-10882 / RESCUE 12835-13098 与 13357-13452 / WALKTHROUGH 13825-13859 / maybeIntro 13718-13798）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；快照字段集见 SDD_DATA_MODEL §1.4。行号实测。

## 1. 新手教学（GUIDE 段 10796-10882）

- `coachStart()` 10814-10815：仅第 1 关未见过 `save.seen.coach` 且未通关时跑 COACH1（10813 三步脚本：tap/slots note/tap2）。
- 状态机：`coachRun/coachNext/coachAim` 10816-10820（`coach={steps,i,s,t,wait,ci,takes}`）；目标点选取 `coachPick` 10822（POLICY.ideal 的前排盒，且当前可吃）。
- 附加提示：`slotsNote` 10829-10834（剩 1 空槽指一次；≤5 关每局、6 关起每存档一次、10 关毕业）、`stuckNote(si)` 10836-10839（2-4 关首次深埋误取，指槽代替 toast，每存档 2 次）——被 takeBox 11362 与 coachTick 空闲路径调用。
- `coachTick` 10841-10843：等待/推进（tap 步由 LV.takes 变化驱动）；`coachUp` 10844（活动判定，takeBox/coachDraw 消费）；`coachBlocks` 10846（教学未放行则拦 tapBox）。
- 屏上绘制：`coachDraw` 13829-13859——每帧从 tray/board/booster 条实测坐标重排（coachSpot/coachRing/coachDim 挖洞/coachHand/coachBubble），无独立布局状态（coachKey 13828 缓存文案）。

## 2. 新机制介绍（maybeIntro 13718-13798）

`introNext`（10929：普通关看 F.intro，每日局扫 levelMechs 未见过项）→ 有则 `paused=true` 弹 #introBox（13720），按机制名逐支绘制示例（13723-13797，draw*Art 系列）→ `#introOk` onclick（13813）：解除暂停、`save.seen[m]=1; persist()`、递归 maybeIntro（每日局可连报）；无机制可讲则转 `maybeBoostCard`（13815，新道具介绍）。

## 3. 救援后端（RESCUE: TIME REWIND AND HINTS 12835-13098）

- 记忆：`RS` 12843（taps/snaps/states/pre/pending/tainted/revived/hints…）；限额 `HINTS_PER_LEVEL=2, REVIVES_PER_LEVEL=1`；确定性随机 `SOLVE_RND=()=>0.5` 12844。**资格** `rescueOK` 12850：本局无道具（usedBoost=0）且未污染且非 hand 模式（boost/后排取盒使 fastSim 地图失真，12837-12840 注释）。
- 采集：`tapBox` 12855 前拍 `RS.pre={snap:snapNow(),state:simState()}`；`snapNow` 12889-12895（规则状态全集深拷贝）/`restoreSnap` 12896-12902（恢复 + ver++/bfsCache 清）。
- 求解：`playOutG` 12909（静默回放：quietFx/replaying/speed=3）；`rewindG` 12957-13019（从败局向回逐点用「已保留 taps + SOLVED 真解/ideal/solve 策略」回放，找最晚仍胜点）；`stopBg/rescueBg` 13020-13030（后台低优先搜索）；`choicesG` 13046-13058 / `hintValueG` 13063-13075（逐选 fastSim+求解判 safe/dead/open；预算 CHOICE_LOOK=150/CHOICE_RECHECK=800（13045），未证死不标死——489 关教训，13039-13044 注释）。
- 分帧调度：`job={g,done,fail}` + `runJob(ms)` 13031-13035（frame 内每帧喂 20-40ms，RESCUE 运行即暂停逻辑推进，SDD_ARCHITECTURE §2.4）。
- 引导：`startGuide/stepGuide` 13081-13096（GUIDE_MAX=15 步，HINT_LOOK=3，13062）；guide 标记托盘（markTray 13426-13437）与 HUD（hintHud）。

## 4. 救援屏上（RESCUE ON SCREEN 13357-13452）

`startRewind` 13365-13379（播放回退 + 后台求解，落点 R.end 恢复局面并 `startGuide('revive')`）；`drawView` 13382-13390（快照换入→render→finally 换出，无副作用重放）；`drawRewind` 13392-13406（冷色调磁带动画）；`hintState/tapHint` 13409-13423（先算「是否有将败一步」再扣次数）；`rescueTick` 13438（状态指纹变化才重画 HUD/托盘标记）；`drawKeys` 13443（飞行钥匙 DOM）。

## 5. 依赖

MOD-005（fastSim/playOutG 共享确定性；simState/snapNow 读核心状态）、MOD-006（SOLVED 真解与 levelPrint/runPrint 指纹）、MOD-003（tapBox 包装输入）、MOD-001（coach 在 boot/loadLevel 链启动）、MOD-010（coachLog→小程序 report；track 无关）。存档标记（save.seen）见 SDD_DATA_MODEL §2.3。
