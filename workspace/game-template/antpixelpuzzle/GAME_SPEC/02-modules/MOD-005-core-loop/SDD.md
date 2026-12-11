# MOD-005 SDD — 核心循环

> SDD — 核心循环实现事实（源码 SIMULATION 11512-12296 / PATHING 11428-11511）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；算法概览见 SDD_OVERVIEW §4，与 SDD_ARCHITECTURE §3 运行时组织互参（原 SDD_CORE_ALGORITHMS 不存在，S2 裁决改引此处与 SDD_OVERVIEW）。行号实测。

## 1. 固定步长驱动（11516-11526）

- `TICK=1/120`（11516）+ 累积器：`advance(dt)` 11522-11524 按 `curSpeed()`（rushing 时 RUSH=8 倍速，11519）累积 `accT`，单帧最多 160 步（超出清零防螺旋，11524）；`stepKeys` 每帧。**确定性约定**（11517-11519 注释）：时序以整格计（ANT_SPEED=9.5 格/秒，exitGap 11526），与帧率/像素无关——同一 tap 序列在任何设备演绎一致，这是 RESCUE 回放与 fastSim 校验成立的前提。

## 2. step（11527-11594）单步流程

1. `over||paused` 闸 → `playTime+=dt` → `stepFx`（13289）→ webS 衰减；
2. **槽循环**（11532-11555）：每槽 pulse/thaw/slide/enter 动画计时 → 盒计时 `s.t-=sdt` → `duoSync`（双色盒翻转）→ 盒空（n≤0）出盒/连体等待 → `findTarget(si,b.c)` 无目标置 `s.wait`（下 tick 重试）→ 有目标：`reserved[T.cell]++`（或 webS.pending++，士兵 c<0）→ 生成蚂蚁 `ants.push({go,back,u,uGo,uBack,st:'go',color,cell,…})`（路径 polyline(go)/polyline(back)，咬点在路径 0.42 处）；
3. **蚂蚁推进**（11556-11570）：三态机——go（`u+=ANT_SPEED*sdt` 沿 polyline.at 插值）→ eat（0.16s，士兵 0.3s；到点执行 `bite(cell)`/`biteWeb`）→ back（0.92 速回洞，alpha 渐隐出队）；
4. 粒子衰减 → `gateSettle()`（水闸安顿）；
5. **胜负判定**（11576-11592）：`left===0&&ants===0&&keyFlying===0&&!gunFx&&!ufoFx&&web 收尾完成` → `winTimer=setTimeout(showWin,500)`（13335）；否则 ants 全空且无可动（canBite=false 且无空槽/无票可取）→ `showLose`（13349），失败文案按 水闸/霉斑/togo/排号/连体/天平 逐一归因（11578-11592）。

## 3. 路径与可达（PATHING 11428-11511）

- `getBFS(si)` 11454-11475：扩展网格（W+2×H+2 边框跑道）；`ver` 版本缓存于 `bfsCache[si]`；先 BFS 算 `dist0/par0`（纯步行：边框+已吃空腔），攀爬版 `dist/par` 惰性求（PathMap 11437，climb 二叉堆复用 bfsHD/HE，成本 CLIMB=14）；魔法帽 released 后 `warp` Map 连通两口（11463-11464）。
- `findTarget(si,color)` 11478-11505：负缓存 `tgtNone`（键 `si*1024+color`，由 `ver/tgtVer/bfsCache` 三版本失效，11477-11478）；候选格过滤（冰冻潮汐霉斑桥封区封/面条松端/大块 rep）；落足点取「连通边框的开格」最低 dist0（被封中洞不可达，11582 注释）；排序键 `LV.plan[i]*1e7+dist`（按剥离序优先）。返回 `{cell,bite,pts,steps}`。

## 4. 咬除与结算（11654-11762）

- `bite(i)` 11683-11700：`tgtVer++`；大块（rep 扣 hp，空则 eatBig）→ 普通（hp≤0 时有纸走 `peelCell` 揭层，否则 `eatCell(i)`：grid=-1/hp=0/reserved=0/left--）→ 冰（局部 drawCell + ICE 粒子，11695-11700）。`biteWeb` 11669（蛛网 hp）。`outsideG` 11697（连通空腔，洞口判定共享）。
- `simState()` 11654：把 §2 消费的规则状态打包给 fastSim 求解（fastSim 私有重建，不读全局，SDD_DATA_MODEL §3）。

## 5. 调用链与依赖

frame → advance → step →（findTarget/getBFS、bite/biteWeb、机制 Sync 内联点 gateSettle/duoSync）→ showWin/showLose（MOD-007）。
依赖：MOD-006（LV.plan/机制数据与 Sync 对偶）、MOD-004（bite 增量 drawCell；render 同帧消费）、MOD-003（reserved 认领与 takeBox 联动）、MOD-008（simState/snapNow 快照供 RESCUE；replaying 旁路）、MOD-009（chomp/pop/blip）。
