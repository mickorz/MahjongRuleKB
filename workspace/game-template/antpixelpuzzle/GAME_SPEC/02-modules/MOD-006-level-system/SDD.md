# MOD-006 SDD — 关卡系统

> SDD — 关卡系统实现事实（源码 FOODS 673-9084 / LEVEL GENERATION 9086-10323 / loadLevel 11029-11069）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A；LV/E/FOODS 数据结构唯一定义见 SDD_DATA_MODEL §1-§2。行号实测。

## 1. 静态数据

- FOODS 673-9084：每关 `{id,diff:{tier,seed,layout,…},name,pal,chunk,hidden,build()}`（字段表见 SDD_DATA_MODEL §2.1）；`build()` 即程序化像素画（PIXEL ART 段 604 起，mkGrid/paint/inE/outline 工具）。
- TIERS 9128（难度档：normal/hard/expert/intro，含 seed/chaos/links/target）、ARCS 9137-9143（五种节奏曲线 open/mid/end/wave/all，`f:p→难度系数`）、`tierOf(F)` 9144（TIERS 与 diff 合并）。

## 2. 生成：tryBuild（10106-10321）

固定随机源 `rng(9173+(F.sl??li)*7919+attempt*104729+(T.seed||0)*7)`（10110，关位移不移托盘）。阶段序：

1. 蛛网 web（10111-10117）→ 面条 sp/sn（10120-10124）→ 鞭炮串（10127-10135）→ 大块 bigs（10138-10141）→ 镜像对 mirrors（10143）；
2. 埋钥匙类 `bury`（10146-10156：普通钥匙/灯笼/爆米花，3×3，KEYC=-2；hats 成对 10159-10164、magnets/bells/levers 各自 bury 校验失败返回 null）→ 爆米花波及域（10166-10170）→ 水闸 gateBuild（10172）→ 冰冻 hp=2（10175-10184）→ 包装纸 under/under2（10187-10195）→ 落块 slumpMarks（10198）→ 潮汐 tideWet（10201-10203）→ 霉斑 moldBuild（10206）→ **桥 bridgeBuild**（10063-10209，先于 peel 以便规划）→ **爆破区 zoneBuild**（10211）；
3. **peel**（10213-10256）：由外向内逐层吃图生成盒序 boxes；keys 到期 `releaseKeys`、落块随剥落坍陷 slumpPeel、磁铁提升 magPeel、潮汐/霉斑节流；
4. **deal**（10259-10268）：盒按 4/行分 4 列；**ARCS 消费点 10258**——`arc=T.arc?ARCS[T.arc].f:()=>1` 驱动 chaos 漂移（`k+r()*chaos*arc(d)`）与 hot 行 hidden 概率；locks 由 keyTimes 配置（安全行距）、links 同深配对；
5. **E 子对象**（10275-10281）→ 离线托盘 fromLayout（10284-10302）→ **fastSim 校验**（10311，80 次抽托盘，POLICY.ideal 9871 必须可胜）→ 返回 LV（10321，字段见 SDD_DATA_MODEL §1.1）。

`buildLevel` 10022-10029：30 次 attempt 重试 + 全败保底（keys:0, normal）。`buildLevelWith` 10105：tune 工具强制注入 diff.layout。票夹槽位：`ticketBuild(E,T); baseSlots=5+(E.tickets?1:0)`（10279）。

## 3. 指纹与校验

`levelPrint(L)` 10031-10035：形状/层/托盘/机制参数全量 JSON → djb2 hash（base36）；与构建期 tools/verify.mjs 的真解指纹配套——**无已验证胜局的关卡拒绝发布**（10028-10029 注释）。门禁类扩展字段各自追加段（gatePrint 10037、bridgePrint 等）。

## 4. 装配：loadLevel（11029-11069）

`LV=buildLevel(i)` → 复制静态数组到全局运行态（11032-11034，SDD_DATA_MODEL §1.4）→ 机制运行态初始化（gateLoad/webS/slots）→ HUD/难度样式（11041-11044）→ `layout()+renderTray()+coachStart()+updateHud()+maybeIntro()`（11045）→ 步骤日志/尝试号（11046-11047，runPrint=levelPrint）→ **弧线 HUD**（11047-11057：ARCS 消费点二——loadLevel 内 arcCv 装配 11047、drawArcCurve 11052 画曲线、开局 toast）。`quiet=true` 变体（REWIND 落点恢复用）只重画托盘。

## 5. 依赖与被依赖

依赖：MOD-005 的 fastSim（9767，生成期校验）与 POLICY（9871）；被 MOD-001（FOODS 遍历）、MOD-002（dailyLevel 索引 FOODS）、MOD-004/005/008（LV/E 消费）依赖。机制新增路径：FOODS 扩展字段 + tryBuild 阶段 + E 字段 + fastSim 对偶 + live Sync（MOD-003 §3）+ 绘制函数——即「机制四处分布模式」（SDD_OVERVIEW §3）。
