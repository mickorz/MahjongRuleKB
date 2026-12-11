# MOD-003 SDD — 托盘输入

> SDD — 托盘输入实现事实（源码 TRAY 11170-11356 / tapBox 12855）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；盒子/槽对象唯一定义见 SDD_DATA_MODEL §1.3。行号实测。

## 1. 输入双链

- **DOM 链**：renderTray（11182）重建托盘时绑定 `btn.onclick=()=>{ if(!job&&!rewindFx) tapBox(ci,k) }`（11216，仅首格或 hand 模式可点）。
- **语义链**：`tapBox(ci,k)` 12855-12856（RESCUE 段）——取盒前若 `k===0&&rescueOK()` 先拍快照 `RS.pre={snap:snapNow(),state:simState()}`（12889/11654），`RS.pending=tapColumn(ci)`（12868，连体对取左列）→ 调 `takeBox` → `noteTap`（12857）记录步骤（RS.taps + logStep）。
- 键盘与桌面指针无独立通道：全部输入收敛到 tapBox → takeBox。

## 2. takeBox（11291-11334）校验链（按序短路，失败 toast+低音 blip+logStep）

1. `over||paused||coachBlocks(ci,k)`（11292；coachBlocks 10846 教学未到该步则拦截）；
2. 取盒前 `dueFronts`（到期检查）与 `gateSettle(true)`（水闸先结算）；
3. `locked` 盒 → toast.locked（11294）；
4. `queueWaits`（排号未到）→ toast.queue（11297）；
5. `scaleBuzz`（天平锁侧）→ return（11299）；
6. **连体对**（`b0.link!=null`，11301-11323）：必须双双在前排、配对列存在且未锁、需两个空槽（ticketFree≥2）；无空槽时**向左压实占位槽**（保持顺序，from/slide 滑动动画，`bfsCache=[]` 失效）再入座两槽（11314-11323）；
7. **普通盒**：`ticketSlot(b)` 定槽（11339-11343，票夹占 slots[0] 时同色入夹）；`k>0` 必须 handMode 且扣 `inv.hand`（11323-11324，persist）；
8. 入槽：`LV.cols[ci].splice(k,1)` → 机制 Sync 串（11325）→ `Object.assign(slots[si],{box:b,t:ENTER_T+0.1,…})` + `trayPt(ci,k)` 起飞动画参数（11093，11326-11327）。

## 3. 机制 Sync 钩子串（取盒副作用）

连体对：`potSync/cutSync/tableSync/hopSync/seatSync/togoSync×2/mergeSync`（11315）；普通盒：`ticketSync, potSync, cutSync, refundSync, zipSync, uturnSync, tableSync, hopSync, seatSync, togoSync, mergeSync`（11325）→ 入槽后 `duoSync, bogoSync, blastSync, frostSync`（11327）；连体对额外 `frostSync(pair)`。各 Sync 是机制在 live 侧的即时规则结算（与 fastSim 对偶，见 MOD-006）。收尾 `beltTick(fronts)`（11424：LV.takes++ + slumpSync）、`renderTray()`、`updateHud()`（11061）（11333）。

## 4. 取盒不可达反馈（11328-11333）

入槽后若 `findTarget(si,b.c)` 为空（11328）：区分「已被行进蚂蚁认领（reserved≥hp）」「潮汐淹没」「霉斑覆盖」「水闸关闭」「深埋」五种 toast（深埋且首次触发 `stuckNote(si)` 教学提示，10836）。

## 5. 状态与依赖

状态：`slots/slotCount`（10388）、`handMode`、`LV.cols`（唯一被本模块写）、`bfsCache`（槽重排时清）、RS.pre/pending（MOD-008）。
依赖：MOD-005（findTarget 可达性判定）、MOD-008（coachBlocks/stuckNote/快照）、MOD-006（机制 Sync）、MOD-004（renderTray DOM 与托盘动画、trayPt 坐标换算）、MOD-009（Sound.blip）。
