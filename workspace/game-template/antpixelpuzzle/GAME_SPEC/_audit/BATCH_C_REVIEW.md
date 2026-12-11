# Batch C 独立复核报告（P0-1.5 裁决落地验证）

> 复核人：Batch C 独立复核 Agent（不采信 Batch A/B 结论，全部从头实测）
> 复核日期：2026-12-11
> 裁决依据：`dev-docs/design/2026-12-11-P0-1.5审计遗留项裁决意见.md`
> 复核对象：`GAME_SPEC/`（排除 `_audit/`）；源码 `source/index.html`（13890 行，grep/sed 分段实测）
> 方法说明：所有数字均来自本次独立 grep/sed 扫描；所有行号均用 sed 逐行核对语义。

---

## 一、数量口径最终裁定

### 1.1 扫描方法与首轮陷阱声明

- 母编号：`grep -rEo "REQ-BASE-[0-9]{3}"`（输出含文件名，可正确排除 `_audit/`）→ 全包唯一 **46** 个。
- 原子编号首轮扫描曾误得 119：`grep -h`（不输出文件名）使 `grep -v "_audit"` 过滤失效（过滤的是编号文本而非路径），混入了 `_audit/` 内旧口径材料（含 053.2 等已废弃编号）。修正为 `--exclude-dir=_audit` 后唯一原子编号 **118** 个。此陷阱登记于此，后续统计脚本应使用 `--exclude-dir`。

### 1.2 正式母需求 = 45（成立）

**正式活跃清单（45）**：`REQUIREMENT_TRACEABILITY.md` 表体实测 45 行：

| 段 | 编号 | 数 |
| --- | --- | --- |
| 概述 | 001-004 | 4 |
| 功能 | 005-011 | 7 |
| 核心玩法 | 020-024 | 5 |
| 关卡与引擎支撑 | 030-036 | 7 |
| 数据结构 | 040-043 | 4 |
| 美术 | 050-053 | 4 |
| UI | 060-062 | 3 |
| 外部依赖 | 070-073 | 4 |
| 不可变约束 | 080-085 | 6 |
| 补编 | 087 | 1 |

**废弃/历史登记类提及（不计入正式）**：

| 编号 | 出现次数 | 位置与性质 |
| --- | --- | --- |
| 086 | 1 | `11-traceability/REQUIREMENT_ATOMICITY_AUDIT.md:68` 废弃登记（「已撤销并入 011.1，本表不再保留该行」，H1） |
| 012/013 | 0（完整 ID） | 正式包零出现；废弃登记以文字形式存在于 ATOMICITY_AUDIT 头部（第 5 行）与 TRACEABILITY 011 节后说明行（H4） |

46 − 086 = **45 ✓ 与裁决预期一致，无其他偏差**。

### 1.3 正式原子需求 = 117（成立）

全包唯一原子编号 **118** 个，其中：

| 编号 | 出现次数 | 性质 |
| --- | --- | --- |
| 033.4 | 2 | 均为历史注记（「已并入 011.3」）：`MOD-005-core-loop/MODULE_SPEC.md:102`、`REQUIREMENT_ATOMICITY_AUDIT.md:199`。非正式定义 |

118 − 1 = **117 ✓ 与裁决预期一致**。另核：

- 087 拆分 +2（087.1/087.2 均有正式定义）✓
- 053 正式包仅 053.1（S1 裁决「不虚构 053.2」已落地；053.2 仅存在于 `_audit/` 旧材料，指纹已排除 `_audit/**`，不构成污染）✓
- 011 拆 3 条（011.1 承载原 086）✓

**结论：45 / 117 口径成立，与裁决第四节预期完全吻合。**

---

## 二、Batch A 八项落地验证表（8/8 通过）

| 项 | 验证方法 | 结果 | 证据位置 |
| --- | --- | --- | --- |
| H1（086 并入 011.1） | grep 086 全包；读 MOD-008 011.1 定义 | ✅ 通过。086 从 TRACEABILITY 45 行表移除，仅存 ATOMICITY_AUDIT:68 废弃登记；011.1 正式定义承载语义：「关卡攻略页（WALKTHROUGH：每关附 SOLVED 验证解序列可视化）」，TRACEABILITY 011 行明写「随变体 SOLVED 数据替换」 | `MOD-008-tutorial-rescue/MODULE_SPEC.md:67`、`TRACEABILITY:28`、`ATOMICITY_AUDIT:68` |
| H2（087 保留拆分） | grep 087.1/087.2；sed 核三个行号段 | ✅ 通过。087.1 定义于 MOD-006 §10 并与 LEVEL_SPEC §3 互引；087.2 定义于 UI_PAGE_INVENTORY §3；分工与裁决一致（主责 MOD-006、087.2 归 UI、初始化/更新时点 MOD-001 006.5 + MOD-007 007.1、MOD-004 不担主责）。源码行号逐一属实：9137-9143 = `const ARCS={open/mid/end/wave/all}` 五型 ✓；10258-10263 = deal 内 `arc(i/(nB-1))` 盒序扰动 + `r()<F.hidden*arc(...)` hidden 放大 ✓；11052-11060 = drawArcCurve（11052 起，60 段绘制+prog 进度点）/ drawArcHud（11060，`LV.tier.arc` 存在才画）✓ | `MOD-006/MODULE_SPEC.md:67,85,126`、`UI_PAGE_INVENTORY.md:28`、`LEVEL_SPEC.md:37`、源码 9137-9143/10258-10263/11052-11060 |
| H3（033.4 并入 011.3） | grep 033.4；读 MOD-005/MOD-008 原子清单 | ✅ 通过。033 仅剩 033.1/033.2/033.3（MOD-005:98-100），033.4 两处均为「已并入」历史注记；011.3 承载 RESCUE 语义（「时间回溯：快照链+fastSim 粗筛+playOutG 真实校验的着陆点搜索」，MOD-008:69） | `MOD-005/MODULE_SPEC.md:98-102`、`MOD-008/MODULE_SPEC.md:69` |
| H4（012/013 废弃） | grep REQ-BASE-012/013 正式包 | ✅ 通过。完整 ID 零出现（仅 `_audit` 旧报告有）；废弃登记：ATOMICITY_AUDIT 头部第 5 行 + TRACEABILITY「012/013 行删除」说明（011 节后） | `ATOMICITY_AUDIT.md:5`、`TRACEABILITY.md:27` |
| H6（004/060-062 归位） | grep + 读定义行实质 | ✅ 通过。004 于 GAME_OVERVIEW §1.6（中文名/英文名/WX_NAME 同值 13587）；060 于 UI_PAGE_INVENTORY §1（双屏切换+浮层体系清单，实质定义）；061（:root 13 变量）/062（弹性布局+ResizeObserver+dpr）于 UI_GLOBAL_STANDARDS，均含实现落点行号；083 与 004 的边界（显示名 vs 存档键）在 MOD-007 §6 明确分离 | `GAME_OVERVIEW.md:39-41`、`UI_PAGE_INVENTORY.md:7`、`UI_GLOBAL_STANDARDS.md:3,7`、`MOD-007/MODULE_SPEC.md:43` |
| H7（081-085 独立定义） | grep 定位五节；逐节读内容 | ✅ 通过。081→MOD-005 §8、085→MOD-005 §9、082→MOD-006 §8、084→MOD-006 §9（原 provisionalReasons 漏项已补）、083→MOD-007 §6，模块归属与裁决一致。五节均为「规范性定义+边界+验证方法」三段式实质内容（081 主链函数链+重构边界+回放验证；082 fastSim 留一槽纪律+playOutG 真回放配套；083 键族清单+整体换键规则+零残留验证；084 pal⊆build 字符集约束；085 钩子锚点+全回归要求），非一句状态说明 | `MOD-005/MODULE_SPEC.md:41,58`、`MOD-006/MODULE_SPEC.md:45,56`、`MOD-007/MODULE_SPEC.md:39` |
| H8（073 主责 MOD-007） | 读 MOD-010 标题/§4、MOD-007 008.4/073.1 | ✅ 通过。MOD-010 标题含「迁移入口」；§4 明写「迁移与合并语义主责 MOD-007 的 073.1……本节仅保留 #import 入口职责」（引用 10356 importMoved）；MOD-007 008.4 写明「旧域迁移合并语义归 073.1，不重复维护」、073.1 写明主责合并语义——两节范围互斥、三处互引一致 | `MOD-010/MODULE_SPEC.md:1,25-26`、`MOD-007/MODULE_SPEC.md:23,75,77` |
| H12（来源行规范） | 抽 3 个模块头部 + 全量扫 10 个头部 | ✅ 通过。抽查 MOD-001/003/009，并全量核对 10 个模块：来源行全部使用完整 `REQ-BASE-XXX` ID；「来源：」与「依赖：」分列，依赖项均标注主责方（如 MOD-008「依赖：REQ-BASE-081（主责 MOD-005，RESCUE 为依赖消费方）」） | 各模块 `MODULE_SPEC.md` 头部（第 3 行） |

---

## 三、Batch B SDD 抽查表（13/13 通过，锚点行号 100% 命中）

| SDD | 抽查锚点 | grep/sed 结果 | 语义相符 |
| --- | --- | --- | --- |
| SDD_ARCHITECTURE | inline-4 604-13886；FOODS 673-9084；WX_NAME 13587；RESCUE 段 12835-13098 函数表 | 604 = `PIXEL ART` 段头、13886 = boot 调用尾行；673 = `const FOODS=[`、9084 = `];`；13587 = `const WX_NAME='蚂蚁搬画'`；12835 = 段头、12909/12957 与函数表一致 | ✅ |
| SDD_DATA_MODEL（专项） | 040/041/042 三节挂编号；FOODS 673-9084；tryBuild 返回 10321；E 10275-10281；KEY 10375-10382；SOLVED 11024；STATE 10387-10391；CHAPTERS 13454 | 文件头声明「REQ-BASE-040/041/042 唯一正式定义文档」（第 4 行）；§1=040（1.1 生成产物/1.2 E/1.3 box-slot/1.4 运行时副本）、§2=041（2.1-2.5）、§3=042 三节全部挂编号。行号逐一属实：10321 = tryBuild `return {F,W,H,N,...}` ✓；10275 = `const E={W,H,N,cell,hp,plan,...}` ✓；10375 = `const KEY='crumb-colony-v2'` ✓；11024 = `const SOLVED=window.SOLVED||{}` ✓；10387 = `let screen='menu', li=0, LV=null,...` ✓；13454 = `const CHAPTERS=[...]` ✓。**唯一性核验：全包 grep `LV={`/`FOODS=[` 结构定义仅此文件，其余均为引用** | ✅ |
| SDD_OVERVIEW | buildLevel 10022；fastSim 9767；render 13102 | 三处函数定义行全部命中 | ✅ |
| SDD_EXTERNAL_INTERFACES | STAT 10993；wxOn 13588 | 10993 = 域名门禁正则 ✓；13588 = wxOn 条件表达式 ✓ | ✅ |
| MOD-001 SDD | renderMenu 13467；boot 13871 | `function renderMenu(){` ✓；`function boot(data){ pickLang(); applyText();...` ✓ | ✅ |
| MOD-002 SDD | DAILY 段 10883；dailyClock 10902 | 10883 = `/* DAILY PUZZLE */` 段头 ✓；10902 = `let dailyClock=...` ✓ | ✅ |
| MOD-003 SDD | takeBox 11291-11334；tapBox(RESCUE 包装) 12855；renderTray 11182 | 三处函数定义行全部命中（12855 为 RESCUE 段 tapBox 包装，语义相符） | ✅ |
| MOD-004 SDD | layout 11077；buildPic 11123；ANT SPRITE 10734-10795 | 11077/11123 函数定义 ✓；10734 = `/* ANT SPRITE */` 段头 ✓ | ✅ |
| MOD-005 SDD | TICK 11516；advance 11522；step 11527-11594；bite 11683 | 四处全部命中（11516 = `const TICK=1/120`） | ✅ |
| MOD-006 SDD | TIERS 9128；ARCS 9137-9143；tryBuild 10106-10321；loadLevel 11029 | 全部命中（9128 = `const TIERS={`；10106 = `function tryBuild(...)`；11029 = `function loadLevel(i,quiet=false)`） | ✅ |
| MOD-007 SDD | showWin 13335-13348；showLose 13349；persist 10384 | 全部命中（10384 = `const persist=()=>{...}`） | ✅ |
| MOD-008 SDD | playOutG 12909；rewindG 12957-13019；RESCUE 段 12835 | 12909 = `function* playOutG(lv,keep,pol,from=null)` ✓；12957 = `function* rewindG(lv,taps,states,snaps,prog={})` ✓（详见第五节第 1 条） | ✅ |
| MOD-010 SDD | importMoved 10356-10374；SOLVED 11024；STAT/WECHAT 段 | 10356 = `function importMoved(){...#import= 正则` ✓；11024 ✓ | ✅ |

**补充核验**：

- **S2 死链**：MOD-005/MOD-006 SDD 已改引 SDD_OVERVIEW §4 与 SDD_ARCHITECTURE §3 / SDD_DATA_MODEL；`SDD_CORE_ALGORITHMS` 仅在 MOD-005 SDD:4 的说明文字中出现（明注「原 SDD_CORE_ALGORITHMS 不存在，S2 裁决改引」），无死链引用。✅
- **重复复制抽查（MOD-001、MOD-008）**：两模块 SDD 均为「实现事实」体（函数调用链/内部逻辑/行号证据），MODULE_SPEC 为「需求规格」体（功能目标/触发/输入输出/验收），无重复复制。✅
- **S3**：GAME_OVERVIEW 无 `04-sdd` 等旧路径残留。✅

---

## 四、行号回填抽查（TRACEABILITY 抽 8 行，8/8 匹配）

| REQ | TRACEABILITY 证据列 | 实测（sed） | 结果 |
| --- | --- | --- | --- |
| 004 | KEY 10375 附近、WX_NAME 13587 | 10375 = `const KEY='crumb-colony-v2'`；13587 = `const WX_NAME='蚂蚁搬画'` | ✅ |
| 006 | openLevel 13521、loadLevel 11029、boot 13871-13884 | 13521 = `gameplay 13520/openLevel` 行 ✓；11029 = `function loadLevel(i,quiet=false)` ✓；13871 = `function boot(data)` ✓ | ✅ |
| 007 | showWin 13335、showLose 13349、updateHud 11061 | 三处函数定义行全部命中 | ✅ |
| 011 | WALKTHROUGH 13825、RESCUE 12835-13098 + 13357-13452 | 13825 = `/* WALKTHROUGH ON SCREEN */` 段头 ✓；12835/13357 两段头 ✓ | ✅ |
| 021 | advance 11522、step 11527、bite 11683 | 三处函数定义行全部命中 | ✅ |
| 022 | 11576-11592（step 内联） | 11576 = 胜利判定行（`left===0 && ants.length===0 ... winTimer=setTimeout(showWin,500)`），至 11592 = 失败 toast 分支——确为 step 内联胜负判定段 | ✅ |
| 034 | layout 11077、buildPic 11123、render 13102-13195 | 三处函数定义行全部命中（13102 = `function render(now)`） | ✅ |
| 060 | openLevel 13521 / openMenu 13522 | 13522 = `function openMenu(){ trackQuit(); ...` ✓ | ✅ |

---

## 五、残留问题清单

### 5.1 [阻塞 frozen · 修正成本低] playOutG/rewindG「已不存在」为误判登记（3 处）

上一轮遗留判断「playOutG/rewindG/ANT SPRITE 三个符号在迁入源码中不存在」经本次实测**不成立**：

```
grep -n "playOutG|rewindG" source/index.html →
  12909: function* playOutG(lv,keep,pol,from=null){
  12957: function* rewindG(lv,taps,states,snaps,prog={}){
  12977 / 12989: rewindG 内 yield* untilG(playOutG(...))
  13361 / 13377: 屏上 RESCUE 调用 rewindG
grep -n "ANT SPRITE" → 10734: /* ==== ANT SPRITE ==== */（段 10734-10795）
```

矛盾证据：MOD-008 SDD:22 与 SDD_ARCHITECTURE:36 引用的正是 12909/12957（实测吻合），而以下 3 处却标注「已不存在于迁入源码，033.3 实现形态待复核」，包内自相矛盾：

1. `02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md:40`（源码证据列）
2. `10-traceability/REQUIREMENT_TRACEABILITY.md:49`（033 行证据列）
3. `10-traceability/SOURCE_EVIDENCE.md:27`

影响：033.3（playOutG 真实引擎回放校验）实际**有实现、有行号、可回填 B 级证据**，「待复核」前提已消失。冻结带着「符号不存在」的错误索引，违反「冻结一个真正可信的 GAME_SPEC」的裁决目标。**建议冻结前修正 3 行**：删除「已不存在」标注，回填 `playOutG 12909、rewindG 12957-13019`。ANT SPRITE 本身无错误标注（MOD-004 SDD 与 SDD_ARCHITECTURE 引用正确），无需处理。

### 5.2 [非阻塞] FM-0xx 残留（3 处）

| 位置 | 内容 | 性质 |
| --- | --- | --- |
| `MOD-001-start-menu/MODULE_SPEC.md:31` | 「FM-002（每日卡内容）、FM-007（totalStars）、FM-003（输入切换）」 | 旧编号引用（交互描述），对应现 MOD-002/MOD-007/MOD-001 |
| `08-audio-animation/AUDIO_SPEC.md:5` | 「触发表：见 FM-009 音频系统」 | 指向不存在的 FM 文档，死链性质；建议改指 AUDIO_SPEC 本文档或 MOD-009 |
| `11-traceability/REQUIREMENT_ATOMICITY_AUDIT.md:24` | 证据列「FM-011；GTA-2/5 离线验证」 | 旧编号提及 |

### 5.3 [非阻塞] 旧目录名残留（4 处）

| 位置 | 内容 |
| --- | --- |
| `05-game-rules/GAME_RULES.md:73` | 「完整行为见 06-game-rules 配套各机制教学卡文案」——正式文档活残留（本文档自身就在 05-game-rules），建议改为指向 MOD-003/006/008 或本目录 |
| `DOCUMENT_AUDIT.md:27,30,32` | 「04-sdd/SDD-CORE-ALGORITHMS」「05-game-rules」——属该文档旧口径整体（见 5.5） |

### 5.4 [非阻塞 · 轻微] ATOMICITY_AUDIT 两处格式瑕疵

1. 第 36 行 022 证据列「11576-11592（step 内联）-10988」：尾部 `-10988` 为残留碎片/笔误。
2. 全文 33 处使用缩写路径（`02-modules/MOD-005/MODULE_SPEC.md`，无 `-core-loop` 等后缀），与实际目录名（`MOD-005-core-loop`）不一致；文档内部风格自洽，但按路径无法直链，建议后续统一为实际目录路径（TRACEABILITY 已用全路径）。

### 5.5 [登记现状] DOCUMENT_AUDIT.md 仍为旧口径（H10，裁决允许后续处理）

现状（未重写）：头部仍是「初稿：生成方自评，待独立复核」；§2 矩阵仍写「85 条 REQ-BASE」「49 条显式编号」并保留 012-013 行；§2 引用 `04-sdd/SDD-CORE-ALGORITHMS`。按 H10 裁决「重写 DOCUMENT_AUDIT」为非阻塞后续修订；风险点是 Agent 误把旧自评当事实源——建议在文档顶部加显著「口径已过时」横幅（现仅有「待独立复核」字样，无过时声明）。

### 5.6 其他核验通过项（无残留）

- `WX_NAME` 旧行号 12985：全包零残留（S4 完成）✓
- FOODS 行号版本：全包 9 处全部统一 673-9084（H9 完成）✓
- `01-overview`/`05-ui`/`07-levels`/`08-art-assets` 等其余旧目录名：零残留 ✓
- `_audit/` 已被指纹排除（template.json frozenNote 明示排除 `_audit/**` 与 DOCUMENT_AUDIT.md），内部旧口径（053.2 等）不污染正式包 ✓
- template.json status 仍为 `provisional`（正确，待 Batch D 重算指纹后升级）✓

---

## 六、结论：frozen 前置条件判定

### 裁决阻塞项（H1-H9、H12、S1-S4）落地状态

| 项 | 状态 |
| --- | --- |
| H1/H2/H3/H4/H6/H7/H8/H12（Batch A 八项） | ✅ 全部落地（8/8） |
| H5（13 SDD 扩写）+ H9（权威行号）+ S1-S4（Batch B） | ✅ 全部落地（13/13，锚点 100% 命中；FOODS 673-9084 九处统一；053 只剩 053.1；WX_NAME 13587 统一） |

### 不满足项清单

| 问题 | 级别 | 工作量 |
| --- | --- | --- |
| playOutG/rewindG「已不存在」误判标注 3 处（第五节 5.1） | **阻塞**：033.3 证据链与源码事实矛盾，包内自相矛盾（SDD 引用 12909/12957 vs MODULE_SPEC/TRACEABILITY/SOURCE_EVIDENCE 标注不存在）；裁决目标为冻结可信规格，不应带已知错误索引冻结 | 低：改 3 行文字，回填真实行号 |
| FM-0xx 残留 3 处（5.2） | 非阻塞（旧编号提及，不影响口径与证据） | 低 |
| GAME_RULES:73 旧目录名（5.3） | 非阻塞（但建议顺手修，1 行） | 极低 |
| ATOMICITY_AUDIT `-10988` 笔误 + 缩写路径风格（5.4） | 非阻塞 | 低 |
| DOCUMENT_AUDIT 旧口径未重写（5.5） | 非阻塞（H10 裁决明确），建议先加「口径已过时」横幅防误读 | 中（重写）/ 极低（横幅） |
| H11 原子需求↔测试绑定 | 非阻塞（裁决延期至 Batch 3） | — |

### 最终判定

**frozen 前置条件：基本满足，差 1 项低成本修正。**

数量口径 45/117 成立；Batch A 八项与 Batch B 十三项全部落地且经源码实测验证；H9 权威行号全部属实。唯一阻塞项为 5.1 的 3 处「已不存在」误判标注（上一轮背景信息错误，本次实测推翻）——修正后即可进入 Batch D（重算指纹，指纹文件清单本身无需因此变更，受影响 3 个文件的 SHA 会自然更新）。
