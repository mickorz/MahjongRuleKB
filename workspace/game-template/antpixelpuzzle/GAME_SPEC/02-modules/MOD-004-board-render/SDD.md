# MOD-004 SDD — 棋盘渲染

> SDD — 棋盘渲染实现事实（源码 LAYOUT 11076-11169 / RENDER 13099-13205 / ANT SPRITE 10734-10795）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；三层管线与性能机制概览见 SDD_OVERVIEW §5。行号实测。

## 1. 布局（LAYOUT 11076-11169）

- `layout()` 11077-11089：按 #stage 可用尺寸算格宽 `cs`（0.5px 步进防模糊）、画格偏移 `geo={cs,W,H,ox,oy,fx,fy,fw,fh,holeX,holeY,slotY,slotH}`（11085）；`dpr` 钳制 1-2（10390）；同步 board 的 CSS 尺寸与物理尺寸（11087）；随后 `buildGround()+buildPic()` 重画、清蚂蚁 stale 标记（11088）。`ResizeObserver`（11090）game 屏自动重排。
- 槽位几何：`slotRect(i)` 11100（均分 + 8px gap）、`slotDisp(i)` 11096（滑位/飞入插值）、`trayPt(ci,k)` 11093（托盘 DOM 坐标换算到棋盘系，供飞入动画与 MOD-003）。

## 2. 离屏画布

- `buildGround()` 11102-11122：静态层（地面噪点种子固定 rng(42)、砧板、洞口、夜色底），只在 layout/loadLevel/rewind 落点重建，产物 `groundCache`。
- `buildPic()` 11123 起：画作层 `picCache`（W×cs·dpr），逐格 `drawCell`（11131：色块/纸/缎带/面条/大块分色）。**增量重绘契约**：bite（11695）只对受损格 `q.setTransform(dpr…)+drawCell(q,i)`，整图重画仅发生在 loadLevel、eatCell 揭层、slumpSync（11602）、restoreSnap（12896）。

## 3. render 主合成（13102-13195）

顺序（单 canvas g）：groundCache 平铺 →（枪后坐震动偏移 13106）→ picCache 按格贴图 → 夜色/灯（13108）→ keysState 各类键物（13109-13111）→ 大块 hp 数字（13112-13115）→ 蛛网 drawWebCage（13196-13204）→ 特效下层 renderFxUnder（13303）→ 霉斑/水闸 → 蚂蚁（drawAnt 10734-10795，程序化三段体+搬运块）→ exitFx/parts/枪弹/UFO 特效 → 步骤引导/提示 → 特效上层 renderFxOver（13310）。**imageSmoothingEnabled=false**（13107）保像素风。天平指针独立层 `scaleDraw`（11250，节流重画）。

## 4. 托盘与 HUD（DOM 侧）

- `renderTray(show)` 11182-11249：重建托盘 DOM（4 列 × 前 2+更多），front/back/hidden/locked/纸色类名，票夹/连体/传送带入场动画类；按钮绑定即 MOD-003 的输入链（11216）。静默回放旁路（11184-11185）。
- HUD 数值：`updateHud` 11061-11082（剩余格数/弧线 drawArcHud 11059/传送带进度/四道具按钮态含广告标记）、`updateLeft` 11060。

## 5. 状态与依赖

状态：`geo/picCache/groundCache/dpr`（10390-10391）；只读 `grid/hp/under/under2/lay/left/slots/ants/parts/exitFx/keyFx/webS/keysState`（绘制即状态投影，无独立渲染状态——REWIND drawView 13382 靠换入全局快照复用同一管线）。
依赖：MOD-006（LV 画格/大块/机制图形数据）、MOD-005（蚂蚁/特效数据由 step 产出）、MOD-008（RESCUE 复用 render；guide 托盘标记在 MOD-003 DOM）、MOD-009（无）。
