# GAME_SPEC 基座完整性审计报告（REQ-BASE 需求基座）

> 审计对象：`workspace/game-template/antpixelpuzzle/GAME_SPEC/`（59 个 .md）
> 审计角色：独立第三方主审计 Agent（未参与文档生成，只读分析，未修改任何 GAME_SPEC 现有文档）
> 审计方法：全包 `grep` 逐编号定位（文件+行号）→ 以独立清单为基准，对 11-traceability/REQUIREMENT_ATOMICITY_AUDIT（下称 AUDIT）、10-traceability/REQUIREMENT_TRACEABILITY（下称 TRACE）、各 02-modules/MOD-*/MODULE_SPEC 头部「来源：」行与 §4A 清单做三源对照 → 逐条核对归属与范围
> 审计日期：2026-12（本报告落盘于 `_audit/`，属审计工作区）

---

## 零、口径速览（先读这里）

| 口径 | 数值 | 说明 |
|------|------|------|
| 全包唯一母编号（REQ-BASE-XXX 顶层） | **46** | 含 10-/11-traceability 中的全部出现 |
| 其中仅在 AUDIT 文档自身出现的编号 | **2**（086、087） | AUDIT 自称「本轮补编」，包内无定义处 |
| 排除补编后的编号（= 有包内引用支撑） | **44** | 与 AUDIT 自述「显式编号 44 条」一致 |
| 有编号定义处（非追溯目录中存在定义行/拆分行/约束节标题） | **32** | 见第一节分类 |
| 无编号定义处的编号 | **14** | 004/040/041/042/060/061/062/081/082/083/084/085/086/087 |
| 其中完全孤立（除追溯文档外包内零引用） | **7** | 004/042/060/061/085/086/087 |
| 原子子项（`XXX.n`）唯一编号 | **116** | 与 AUDIT「拆分后原子行为总数 116」一致 |
| 唯一 ID 总计（母+子项） | **162** | |

> 「45/46」之争见第三节。结论先行：数量口径是伪争议，真正缺陷是 **14 个编号悬空（无定义处）+ 4 个死锚点 + 1 个幽灵行（012/013）**。

---

## 一、独立清单总表（46 个母编号）

上下文类型：**定义**=非追溯文档中带编号的需求定义/拆分行/约束节标题；**引用**=模块头部来源行或正文交叉引用；**仅审计**=只出现在 10-/11-traceability。

| 编号 | 需求名称 | 出现位置（文件:行） | 上下文 |
|------|---------|--------------------|--------|
| REQ-BASE-001 | 玩法定位与核心体验 | 00-overview/GAME_OVERVIEW.md:7（定义）；10-traceability/REQUIREMENT_TRACEABILITY.md:5；11-traceability/REQUIREMENT_ATOMICITY_AUDIT.md:21 | 定义 |
| REQ-BASE-002 | 引擎形态（原生 Canvas 单文件） | GAME_OVERVIEW.md:35（定义）；AUDIT:22 | 定义 |
| REQ-BASE-003 | 运行环境（静态 HTTP/离线静默） | GAME_OVERVIEW.md:36（定义）；AUDIT:23/72/74/75 | 定义 |
| REQ-BASE-004 | 品牌名（蚂蚁搬画/Crumb Colony） | AUDIT:24（**仅此一处**） | 仅审计 |
| REQ-BASE-005 | 菜单与关卡选择 | MOD-001/MODULE_SPEC.md:3（来源行）+ §4A 005.1-005.9（L63-71，定义）；TRACE:14；AUDIT:25/77-87 | 定义（MOD-001） |
| REQ-BASE-006 | 关卡进入与流程 | MOD-001 §4A 006.1-006.6（L72-77，定义）；MOD-002/MODULE_SPEC.md:3（来源行引用）；AUDIT:26/89-96 | 定义（MOD-001） |
| REQ-BASE-007 | HUD 与结算界面 | MOD-007/MODULE_SPEC.md:3 + §4A 007.1-007.4（L60-63）；AUDIT:27/98-103 | 定义（MOD-007） |
| REQ-BASE-008 | 存档系统 | MOD-007:3 + §4A 008.1-008.5（L64-68）；AUDIT:28/105-111 | 定义（MOD-007） |
| REQ-BASE-009 | 教学引导系统 | MOD-008/MODULE_SPEC.md:3 + §4A 009.1-009.4（L63-66）；AUDIT:29/113-118 | 定义（MOD-008） |
| REQ-BASE-010 | 每日一关调度 | MOD-002:3 + §4A 010.1-010.5（L60-64）；AUDIT:30/120-126 | 定义（MOD-002） |
| REQ-BASE-011 | 攻略与帮助系统 | MOD-008:3 + §4A 011.1-011.3（L67-69）；AUDIT:31/128-132 | 定义（MOD-008） |
| REQ-BASE-020 | 取盒规则（判定链） | MOD-003/MODULE_SPEC.md:3 + §4A 020.1-020.9（L67-75）；TRACE:31；AUDIT:34/134-144 | 定义（MOD-003） |
| REQ-BASE-021 | 蚂蚁行军与啃食 | MOD-005/MODULE_SPEC.md:3 + §4A 021.1-021.7（L62-68）；TRACE:32；AUDIT:35/146-154 | 定义（MOD-005） |
| REQ-BASE-022 | 胜负判定 | MOD-005:3 + §4A 022.1-022.3（L69-71）；TRACE:33；AUDIT:36/156-160 | 定义（MOD-005） |
| REQ-BASE-023 | 确定性引擎（TICK 整格时钟） | GAME_OVERVIEW.md:11（引用）；MOD-005:3 + §4A 023.1（L72）；AUDIT:37/162-164 | 定义（MOD-005） |
| REQ-BASE-024 | 玩法机制目录（40 机制） | MOD-006/MODULE_SPEC.md §4A 024.1-024.2（L66-67）；AUDIT:38/166-169；DOCUMENT_AUDIT.md:71 | 定义（MOD-006；注意 MOD-006 头部来源行**未列** 024） |
| REQ-BASE-030 | 关卡定义六要素 | MOD-006:3（缩写引用 030/...）+ §4A 030.1-030.3（L68-70）；TRACE:41；AUDIT:39/171-175 | 定义（MOD-006） |
| REQ-BASE-031 | 关卡生成算法 | MOD-006 §4A 031.1-031.6（L71-76）；AUDIT:40/177-184 | 定义（MOD-006） |
| REQ-BASE-032 | 指纹与验证纪律 | MOD-006 §4A 032.1-032.2（L77-78）；AUDIT:41/186-189 | 定义（MOD-006） |
| REQ-BASE-033 | 求解器与回放原语 | MOD-005 §4A 033.1-033.4（L73-76，定义）；MOD-006:3（缩写引用）；AUDIT:42/191-196 | 定义（MOD-005；033.4 实为 MOD-008 RESCUE，见第二节） |
| REQ-BASE-034 | 渲染系统（三层合成管线） | MOD-004/MODULE_SPEC.md:3 + §4A 034.1-034.4（L57-60）；AUDIT:47/214-219 | 定义（MOD-004） |
| REQ-BASE-035 | 输入系统（DOM+托盘双链） | MOD-003:3 + §4A 035.1-035.3（L76-78）；AUDIT:48/221-225 | 定义（MOD-003） |
| REQ-BASE-036 | 音频触发系统 | MOD-009/MODULE_SPEC.md:3 + §4A 036.1-036.3（L55-57）；AUDIT:49/227-231 | 定义（MOD-009） |
| REQ-BASE-040 | LV 运行时数据模型 | AUDIT:43/198/200（**仅此三处**）；MOD-006:3 缩写引用「040」 | 仅审计（+缩写引用） |
| REQ-BASE-041 | FOODS/CHAPTERS/save/SOLVED 数据结构 | AUDIT:44/202/204（仅）；MOD-006:3 缩写引用 | 仅审计（+缩写引用） |
| REQ-BASE-042 | 全局局内状态变量集 | AUDIT:45/206/208（**仅此三处**） | 仅审计 |
| REQ-BASE-043 | 每日调度数据 | MOD-002 §4A 043.1（L65，定义）；MOD-006:3 缩写引用；AUDIT:46/210-212 | 定义（MOD-002） |
| REQ-BASE-050 | 程序化像素画 | MOD-006 §4A 050.1-050.3（L79-81）；TRACE:47；AUDIT:50/233-237 | 定义（MOD-006） |
| REQ-BASE-051 | 字体三槽位本地化 | MOD-004 §4A 051.1（L61）；AUDIT:51/239-241 | 定义（MOD-004） |
| REQ-BASE-052 | 程序化精灵 | MOD-004 §4A 052.1-052.3（L62-64）；AUDIT:52/243-247 | 定义（MOD-004） |
| REQ-BASE-053 | 地面配色（buildGround 11 色） | MOD-004 §4A 053.1（L65）；AUDIT:53/249-251 | 定义（MOD-004） |
| REQ-BASE-060 | 双屏 SPA 与浮层体系 | TRACE:49（段标题）；AUDIT:54/253-256（**无其它出现**） | 仅审计 |
| REQ-BASE-061 | 主题 CSS 变量（:root 13 项） | AUDIT:55/258-260（**仅此**） | 仅审计 |
| REQ-BASE-062 | 弹性布局与移动端适配 | MOD-001:3（来源行引用）；AUDIT:56/262-266（无定义行） | 仅审计（+MOD-001 引用） |
| REQ-BASE-070 | 统计上报（可选层） | MOD-010/MODULE_SPEC.md:3（缩写引用）+ §4A 070.1-070.5（L53-57）；TRACE:61；AUDIT:57/268-274 | 定义（MOD-010） |
| REQ-BASE-071 | 广告系统（可选层） | MOD-010 §4A 071.1-071.5（L58-62）；AUDIT:58/276-282 | 定义（MOD-010） |
| REQ-BASE-072 | 微信入口（可选层） | MOD-010 §4A 072.1-072.2（L63-64）；AUDIT:59/284-287 | 定义（MOD-010） |
| REQ-BASE-073 | 旧域存档迁移 | MOD-007 §4A 073.1（L69，定义）；MOD-010:3 缩写引用；AUDIT:60/289-291 | 定义（MOD-007；MOD-010 标题虚位认领，见第二节） |
| REQ-BASE-080 | 确定性引擎不可变 | MOD-005:3（来源行）+ L22（§4 节标题「确定性保证（不可变约束 REQ-BASE-080）」，定义）；TRACE:66（段标题）；AUDIT:37/61 | 定义（MOD-005） |
| REQ-BASE-081 | 主链不可随意重构 | MOD-008:3（来源行引用）；AUDIT:62（无定义行） | 仅审计（+MOD-008 引用） |
| REQ-BASE-082 | 可解性自验纪律 | MOD-006:3 缩写引用；AUDIT:63（无定义行；内容承载于 MOD-006 状态行/§3/031.4） | 仅审计（+缩写引用） |
| REQ-BASE-083 | 存档键隔离 | MOD-007:3（来源行引用）；AUDIT:64（内容承载于 MOD-007 状态行/§3/008.5） | 仅审计（+引用） |
| REQ-BASE-084 | pal 字符集约束 | MOD-006 §4A 030.3 行内引用「REQ-BASE-084 落地点」（L70）；AUDIT:65/175 | 仅审计（+行内引用） |
| REQ-BASE-085 | 机制钩子串改动需全回归 | AUDIT:66（**仅此**；内容承载于 MOD-005 §5 钩子锚点描述） | 仅审计 |
| REQ-BASE-086 | 关卡攻略页静态内容 | AUDIT:32（**仅此**） | 仅审计（与 011.1 重复，见第五节） |
| REQ-BASE-087 | 难度弧 HUD | AUDIT:33（**仅此**） | 仅审计（与 006.5/007.1 重叠，见第五节） |

说明：
- MOD-006 头部来源行与 MOD-010 头部来源行使用缩写形式（`REQ-BASE-030/031/032/033/040/041/043/082`、`REQ-BASE-070/071/072/073`），字面量只有 `REQ-BASE-030`/`REQ-BASE-070` 一个，斜杠后为短编号。上表已按展开语义计入引用。
- 所有源码行号（如 takeBox 11291）均为 GTA-1~5 逆向的**转录证据**（B 级），GAME_SPEC 包内无源码文件，本审计未对源码本地复核，下同。

---

## 二、三源对照差异表

基准 = 第一节独立清单。对照对象：AUDIT §2 表（46 行）、TRACE 表、MODULE_SPEC 头部来源行 + §4A。

### 2.1 缺失（独立清单有，TRACE 无对应表行）——共 13 行

| 编号 | AUDIT 有行？ | MODULE_SPEC 有定义？ | 差异说明 |
|------|------------|--------------------|---------|
| REQ-BASE-040 | 有（→03-system-design） | 无（MOD-006 仅缩写引用） | TRACE 040-043 合并为一行「040-043 数据结构 | 04-sdd/SDD-DATA-MODEL」，明细缺失 |
| REQ-BASE-041 | 有 | 无（同上） | 同上 |
| REQ-BASE-042 | 有 | 无（包内零模块引用） | 同上 |
| REQ-BASE-050 | 有（→MOD-006） | 有（MOD-006 §4A） | TRACE 该段只有标题「→ 08-art-assets」，无表行 |
| REQ-BASE-051 | 有（→MOD-004） | 有（MOD-004 §4A） | 同上 |
| REQ-BASE-052 | 有（→MOD-004） | 有（MOD-004 §4A） | 同上 |
| REQ-BASE-053 | 有（→MOD-004） | 有（MOD-004 §4A） | 同上 |
| REQ-BASE-080 | 有（→MOD-005） | 有（MOD-005 §4 节标题） | TRACE 该段只有标题，无表行 |
| REQ-BASE-081 | 有（→MOD-005） | 无定义行（MOD-008 头部引用） | 同上 |
| REQ-BASE-082 | 有（→MOD-006） | 无定义行（MOD-006 缩写引用） | 同上 |
| REQ-BASE-083 | 有（→MOD-007） | 无定义行（MOD-007 头部引用） | 同上 |
| REQ-BASE-084 | 有（→MOD-006） | 行内引用（030.3） | 同上 |
| REQ-BASE-085 | 有（→MOD-005） | 无定义行 | 同上 |

### 2.2 重复 / 冲突定义——共 6 组

| 组 | 冲突内容 | 各源立场 | 审计判读 |
|----|---------|---------|---------|
| R1 | 086 关卡攻略页 vs 011.1 关卡攻略页 | AUDIT §2 两行并存；MOD-008 §4A 只有 011.1 | 同一对象双编号，见第五节，判合并 |
| R2 | 087 难度弧 HUD vs 006.5（HUD 初始化含难度弧）vs 007.1（HUD 更新含难度弧） | AUDIT 三行并存 | 部分重叠，见第五节，判保留拆分但需补定义、改归属 |
| R3 | 033.4 RESCUE 时间回溯 vs 011.3 时间回溯 | AUDIT §3 两行内容几乎逐字相同（快照链+fastSim 粗筛+playOutG 真实校验）；033.4 定义行在 MOD-005 §4A、011.3 在 MOD-008 §4A | **AUDIT 内部同内容双编号**；建议 033 收窄为 033.1-033.3（求解器原语），033.4 并入 011.3（RESCUE 归 MOD-008） |
| R4 | 006 归属 | AUDIT→MOD-001；MOD-002 头部来源行列 006；TRACE 写 FM-001/FM-002/FM-003 | §4A 拆分行全在 MOD-001 → 主责 MOD-001；MOD-002 为依赖引用（?daily 分流），应在依赖节声明而非来源行认领 |
| R5 | 033 归属 | AUDIT→MOD-005；MOD-006 头部来源行列 033（自验用 fastSim）；TRACE 写 FM-008 | 主责 MOD-005（原语定义处）；MOD-006 为消费方依赖；033.4 归 MOD-008（R3） |
| R6 | 073 归属 | AUDIT+TRACE（FM-007）→MOD-007；MOD-010 目录标题「统计/广告/微信/迁移」+ 头部来源行认领 073 | importMoved 10358 在 STATE 段（10348-10390）=MOD-007 源码段，且 §4A 073.1 在 MOD-007 → 主责 MOD-007；MOD-010 正文**无迁移节**（标题虚位），建议 MOD-010 标题去掉「迁移」或在正文补「迁移见 MOD-007」指路 |

另有两处归属口径分歧（非严格重复，列此备考）：
- 062：AUDIT→04-ui-design；MOD-001 头部来源行列 062。062 内容（layout/ResizeObserver/dpr/375×667）实现载体是 MOD-004 的 layout()（10475-10489）与 UI 全局规范；MOD-001（boot/菜单）不是布局实现方。判 MOD-001 的来源行认领错误，应改为依赖引用或删除。
- 081：AUDIT→MOD-005；MOD-008 头部来源行列 081。主链（takeBox→step→findTarget→bite）是 MOD-005 的实现；MOD-008 RESCUE 是消费方。判主责 MOD-005，MOD-008 应降级为依赖引用。

### 2.3 孤立（只在单一来源出现）——完全孤立 7 个 + 半孤立 7 个

**完全孤立**（除追溯文档外包内零引用、零定义）：

| 编号 | 只出现在 | 内容实际承载处（无编号） |
|------|---------|------------------------|
| REQ-BASE-004 | AUDIT:24 | MOD-001 §1「品牌展示」+ §4A 005.1；UI_PAGE_INVENTORY §2 UI-MENU 品牌段；README 标题。**AUDIT 锚 GAME_OVERVIEW 是死锚——该文件无品牌内容** |
| REQ-BASE-042 | AUDIT:45/206/208 | 01-core-flows/GAME_STATE_FLOW（局内子状态，部分）；无变量集全文 |
| REQ-BASE-060 | AUDIT:54 段+TRACE:49 标题 | UI_PAGE_INVENTORY §1（双屏+浮层清单）；GAME_CORE_FLOW §2.1 状态机 |
| REQ-BASE-061 | AUDIT:55 | UI_GLOBAL_STANDARDS 首要点行（:root 13 变量） |
| REQ-BASE-085 | AUDIT:66 | MOD-005 §5（机制钩子锚点串行触发） |
| REQ-BASE-086 | AUDIT:32 | MOD-008 §4A 011.1（同一对象） |
| REQ-BASE-087 | AUDIT:33 | UI_PAGE_INVENTORY §3（#arcCv 难度曲线 HUD）+ LEVEL_SPEC §3（ARCS 五型）+ 006.5/007.1 |

**半孤立**（有引用无定义行，内容有承载）：040、041（MOD-006 缩写引用；锚 SDD_DATA_MODEL 为 3 行存根死链）、062（MOD-001 引用）、081（MOD-008 引用）、082（MOD-006 缩写引用；MOD-006 状态行「含可解性自验纪律」+031.4/032.2 承载）、083（MOD-007 引用；状态行「键名须变体隔离」+§3+008.5 承载）、084（MOD-006 030.3 行内引用+050.2 承载）。

### 2.4 错误归属 / 死锚 / 陈旧引用——共 11 项

| # | 位置 | 问题 | 正确指向 |
|---|------|------|---------|
| E1 | TRACE:25「012/013（战术层/关卡攻略页）」 | **幽灵编号**：012/013 在 001-087 编号空间不存在（AUDIT 亦不列；DOCUMENT_AUDIT:23 还为它记了 2 条） | 内容已并入 011.1（WALKTHROUGH）。行应删除，012/013 应在编号登记中标注废弃 |
| E2 | TRACE:11「003 → 01-overview / FM-011」 | 旧目录名 01-overview（现 00-overview）+ FM-011 死编号 | 全局 00-overview/GAME_OVERVIEW §1.5（见第四节 FM-011 专项） |
| E3 | TRACE:23「023 → 04-sdd/SDD-CORE-ALGORITHMS」 | 旧目录名 04-sdd（现 03-system-design）；**SDD_CORE_ALGORITHMS 文件不存在**（03-system-design 仅 4 个文件） | MOD-005 MODULE_SPEC §4（023.1 定义处）+ 03-system-design/SDD_OVERVIEW §4 |
| E4 | TRACE:41「030 → FM-006/07-levels」 | 旧目录名 07-levels（现 06-level-design） | MOD-006 + 06-level-design/LEVEL_CONFIGURATION |
| E5 | TRACE:54「061 → 08-art-assets / FM-004」 | 旧目录名 08-art-assets（现 07-art-assets）；且 061 内容实际在 04-ui-design/UI_GLOBAL_STANDARDS | 全局 04-ui-design/UI_GLOBAL_STANDARDS |
| E6 | TRACE:49 段标题「REQ-BASE-060~062 → 05-ui」 | 旧目录名 05-ui（现 04-ui-design） | 04-ui-design |
| E7 | TRACE:66 段标题「→ 06-game-rules」 | 旧目录名（现 05-game-rules） | 05-game-rules/GAME_RULES §7 + 各模块不可变约束标注 |
| E8 | AUDIT:24（004 行）Document Anchor=GAME_OVERVIEW.md | **死锚**：GAME_OVERVIEW 无 004 编号、无品牌内容段落 | MOD-001 §1/§4A 005.1 + UI_PAGE_INVENTORY §2（归属主责建议 MOD-001 或 00-overview 补写品牌节后锚回） |
| E9 | AUDIT:43/44/45（040/041/042 行）Anchor=SDD_DATA_MODEL.md | **死锚**：该文件是 3 行存根（仅一句「见 SDD_OVERVIEW 与 MOD-003 SDD」），无 §1/§2/§4-§7 可供 AUDIT Evidence 引用；各 MOD SDD.md 亦全部为 6 行存根 | 需扩写 SDD_DATA_MODEL 或改锚真实承载（MOD-006 §2 / MOD-007 §2 / MOD-002 §2 / GAME_STATE_FLOW） |
| E10 | AUDIT:32/33（086/087 行）Anchor=MOD-008/MOD-001 MODULE_SPEC | **死锚**：两文件正文均无对应节（MOD-008 无攻略页节；MOD-001 无难度弧实现节） | 086→并回 011.1；087→补定义后锚 UI_PAGE_INVENTORY §3 + LEVEL_SPEC §3 |
| E11 | AUDIT:50（050 行）Evidence「FOODS build 71-8481」 vs MOD-006:3「FOODS 673-9083」 vs TRACE:41「673-8481」 | 同一 FOODS 数组**三处行号不一致**（71-8481 / 673-9083 / 673-8481） | 行号无法本地复核（无源码），需以一次权威重测统一；暂以 MOD-006 头部（673-9083）为准 |

---

## 三、45/46 差异逐条解释

**先摆事实（本次实测，方法可复现）：**

1. `grep -rhoE "REQ-BASE-[0-9]{3}"` 全包去重 = **46 个**顶层编号：001-011（11）+ 020-024（5）+ 030-036（7）+ 040-043（4）+ 050-053（4）+ 060-062（3）+ 070-073（4）+ 080-087（8）。
2. 其中 086、087 各仅出现 1 次，位置均为 `11-traceability/REQUIREMENT_ATOMICITY_AUDIT.md` §2 表行（L32/L33）。**包内任何其它文档（含其自称的锚点 MOD-008/MOD-001 MODULE_SPEC）都没有这两个编号。**
3. AUDIT 头部自述口径：「显式编号 44 条 + 本轮补编 086/087 = 46 条」。44 = 46 − 2，**与实测完全吻合**——AUDIT 的计数本身没有错。
4. 含子项口径：唯一 ID 总数 162（46 母 + 116 子项），其中 040.1/041.1/042.1 三个子项也只存在于 AUDIT §3。

**对「45」的判定：无法在当前文件状态复现。** 逐条排除：

| 假设 | 验证结果 |
|------|---------|
| 「45 = 46 − 1，某个编号不该算」 | 排除 086/087 中任一个都只能得 45，但两者地位完全对称（同为自己表内补编、同为全包单次出现），没有客观理由只排除其一 |
| 「45 = 排除 11-traceability 后再数」 | 排除后是 44（086/087 同时消失），不是 45 |
| 「45 = 某次测量时包内有 1 个后来被删改的编号」 | 无法验证（无版本历史可查此工作区文件演变），无法证实也无法证伪 |
| 「45 = grep 正则误伤」 | 例如用 `REQ-BASE-\d{3}\b` 类词边界在 CJK 紧邻字符上行为不确定，可能吞掉 1 个匹配；无法复现具体哪一个 |

**结论（一句话）：46 是当前真实唯一编号数，44 是「有包内引用支撑」的编号数，二者都成立且与 AUDIT 自洽；「45」是口径噪声/历史快照残留，不应作为整改基准。真正要修的不是数字，而是：2 个补编（086/087）悬空无定义、12 个既有编号（004/040/041/042/060/061/062/081/082/083/084/085）无定义行、1 个幽灵行（012/013）、4 个死锚。**

---

## 四、FM→MOD 映射核对表

FM-0xx 在全包**无定义表**（仅残留引用：TRACE 22 处、MOD-001:31 交互节 3 处、AUDIO_SPEC:5 一处、AUDIT:23 一处）。按各 FM 被引用时所挂的需求内容对照现行 MOD 职责逐一判定（非同号机械替换）：

| FM | 出现处（引用的需求） | 判定映射 | 依据 |
|----|--------------------|---------|------|
| FM-001 | TRACE: 005 菜单、006 关卡进入 | **MOD-001**（006 由 MOD-002 依赖） | 005/006 定义处均在 MOD-001 §4A；MOD-001 职责「游戏入口：品牌/章节/每日卡/boot 渲染」 |
| FM-002 | TRACE: 010 每日一关；MOD-001:31「每日卡内容」 | **MOD-002** | 010/043.1 定义处 MOD-002 §4A；交互节语义直指每日卡 |
| FM-003 | TRACE: 020 取盒；MOD-001:31「进关后输入切换」 | **MOD-003** | 020/035 定义处 MOD-003 §4A |
| FM-004 | TRACE: 061 主题变量、062 布局适配 | **拆分**：061→全局 04-ui-design/UI_GLOBAL_STANDARDS；062→全局 04-ui-design（规范）+ MOD-004（layout 实现 10475-10489） | FM-004 一个旧号横跨「UI 规范」与「布局实现」两个现行归属，不能单映射 |
| FM-005 | TRACE: 021 行军、022 胜负；080~085 段标题 | **MOD-005** | 021/022/023/080 定义处 MOD-005；080~085 中 081/085 主责 MOD-005，082/084 归 MOD-006、083 归 MOD-007（段标题的 FM-005 覆盖面过宽，需按行拆） |
| FM-006 | TRACE: 024 机制目录、030 FOODS、031 生成、032 指纹 | **MOD-006** | 四者定义处均在 MOD-006 §4A |
| FM-007 | TRACE: 007 HUD 结算、008 存档、073 迁移、004 品牌名（KEY 证据） | **MOD-007** | 007/008/073 定义处 MOD-007 §4A；004 的 KEY 10348 落在 STATE 段，但 004 作为需求主责是全局（品牌名），MOD-007 只是常量承载之一（另见 MOD-010 WX_NAME） |
| FM-008 | TRACE: 009 教学、011 攻略、033 求解器 | **MOD-008**（033 主责 MOD-005，033.4 RESCUE 归 MOD-008） | 009/011 定义处 MOD-008；033.1-033.3 是求解器原语，定义行在 MOD-005 §4A，FM-008 对 033 的挂靠只对 033.4 成立 |
| FM-009 | AUDIO_SPEC:5「触发表：见 FM-009 音频系统」 | **MOD-009** | 音频系统=MOD-009，唯一直接对应 |
| FM-010 | TRACE: 070 统计、071 广告、072 微信（段标题） | **MOD-010** | 三者定义处 MOD-010 §4A |
| FM-011 | TRACE:11「003 运行环境 → 01-overview / FM-011」；AUDIT:23 Evidence「FM-011」 | **全局 00-overview（非任何 MOD）** | 见下方专项 |

### FM-011 专项结论

**判定：REQ-BASE-003 归全局文档（00-overview），FM-011 应替换为「全局」标记，不归 MOD-010。** 依据四条：

1. **定义处唯一且在全局文档**：003 的编号定义行只有 `00-overview/GAME_OVERVIEW.md:36`（§1.5 运行环境与引擎）。AUDIT 自己的 Module 列也判 00-overview。
2. **MOD-010 不认领 003**：MOD-010 头部来源行明确声明 `来源：REQ-BASE-070/071/072/073`，不含 003。若 003 属 MOD-010，这是模块自述与审计基准的直接冲突——而两处证据都指向相反方向。
3. **内容拆解**：003 拆为两条原子行为（AUDIT §3）——003.1「静态 HTTP 运行」是部署形态属性，天然全局，无模块可归属；003.2「外联失败静默不影响游玩」的实现载体是 boot 前置 inline 小脚本（GAME_CORE_FLOW §2.2「均失败静默」）+ MOD-010 的域名门禁/无广告降级（070.1/071.5）。这是**依赖关系**，应写在依赖列，不构成归属。
4. **旧引用双重失真**：TRACE 该行还挂着旧目录名「01-overview」（现 00-overview），说明此行是重组前的残片，本就未随目录/MOD 体系更新。

TRACE 目标行：`| 003 运行环境（静态 HTTP/离线静默） | 全局 00-overview/GAME_OVERVIEW §1.5（003.2 依赖 MOD-010 域名门禁与降级） | boot inline 脚本（GAME_CORE_FLOW §2.2）；STAT 门禁 MOD-010 §1 |`

---

## 五、范围重叠判定

### 5.1 REQ-BASE-086（关卡攻略页静态内容）vs REQ-BASE-011.1（关卡攻略页）

定义原文对照：

- **011.1**（MOD-008 §4A L67 + AUDIT §3）：「关卡攻略页（WALKTHROUGH：每关附 SOLVED 验证解序列可视化）」
- **086**（仅 AUDIT §2 L32）：「关卡攻略页静态内容 | ATOMIC | MOD-008 | 02-modules/MOD-008/MODULE_SPEC.md | WALKTHROUGH ON SCREEN 13223（每关附验证过的通关顺序）… | 保留（随 SOLVED 数据替换）」

比对结论：两者描述**同一对象**（攻略页静态内容：每关附验证过的通关顺序），证据同源（WALKTHROUGH 13223），锚点同为 MOD-008。差异仅在于 086 多一句变体视角备注（「随 SOLVED 数据替换」）。且 086 无独立定义处（MOD-008 正文无攻略页节，两条的实际载体都是 §4A 的 011.1 一行）。

**判定：应合并。** 撤销 086，保留 011.1，并在 011.1 行内补注「静态内容随变体 SOLVED 数据整体替换」（把 086 唯一的增量信息吸收掉）。保留双编号只会制造双源漂移——本次审计发现的 FOODS 行号三处不一致就是前车之鉴。

### 5.2 REQ-BASE-087（难度弧 HUD）vs REQ-BASE-006.5（HUD 初始化，含难度弧）

定义原文对照：

- **006.5**（MOD-001 §4A L76 + AUDIT §3）：「HUD 初始化（剩余/关名/道具栏/难度弧）」——进关时点的初始化行为，难度弧是四项之一。
- **007.1**（MOD-007 §4A L60，关联项）：「HUD 实时更新（剩余格数/关名 tier 色/难度弧/道具计数/速度显示）」——运行时更新行为。
- **087**（仅 AUDIT §2 L33）：「难度弧 HUD | ATOMIC | MOD-001 | 02-modules/MOD-001/MODULE_SPEC.md | ARCS 表（open/mid/end/wave/all 五型）+ drawAr… | 保留」

比对结论：087 与 006.5 **不构成整行重复**——006.5 是「初始化时点」行为，087 的实质是「难度弧组件本身」：ARCS 数据契约（五型、hot 区间，定义在 06-level-design/LEVEL_SPEC §3）+ #arcCv 画布绘制（UI_PAGE_INVENTORY §3，hidden 默认）。006.5/007.1 只覆盖「该组件在两个时点被初始化/更新」，不覆盖「组件渲染是否正确、ARCS 五型是否齐全」这一验收对象。因此组件契约与时点行为是两个验收维度。

**判定：应保留拆分，但附带三个前置条件**（不满足则降级为「并入 006.5/007.1 加注」）：
1. **补定义处**：087 当前无任何定义行（MOD-001 正文无难度弧节）。需在 MOD-001 MODULE_SPEC 增补小节（或锚 UI_PAGE_INVENTORY §3 + LEVEL_SPEC §3），否则 087 仍是悬空编号。
2. **修正归属**：AUDIT 判 MOD-001 不准确——ARCS 数据契约属 06-level-design/LEVEL_SPEC，#arcCv 绘制属 UI 层（UI_PAGE_INVENTORY），MOD-001 只是挂载时点。建议主责标「全局 06-level-design（ARCS 契约）+ 04-ui-design（#arcCv 绘制）」或落 MOD-004（render 层），由规则方裁决。
3. **收窄表述**：087 定义为「难度弧 HUD 组件（ARCS 五型数据 → #arcCv 绘制与显隐）」，明确不重复 006.5/007.1 的时点行为。

---

## 六、TRACEABILITY 补齐目标形态

以下为 `10-traceability/REQUIREMENT_TRACEABILITY.md` 的完整替换稿。规则：040-043 拆四行、050-053 补四行、080-085 补六行、FM 全部替换为 MOD/全局、旧目录名全部替换为现行目录、012/013 幽灵行删除。源码行号均转录自包内文档（MOD 头部/AUDIT/SOURCE_EVIDENCE），未对源码本地复核；无法给出转录出处的一律写「证据待补」。

````markdown
# 需求追踪矩阵（Requirement Traceability）

> REQ-BASE 全量编号 → 责任模块 → 定义文档 → 源码证据。口径与 11-traceability/REQUIREMENT_ATOMICITY_AUDIT.md 对齐：
> 显式编号 44 条（001-085 空号保留段）+ 审计补编 086/087（无独立定义处，处置见 _audit 报告第五节，正式裁决前不入表）。
> 源码行号为 GTA-1~5 转录（B 级），以 10-traceability/SOURCE_EVIDENCE.md 为索引。

## REQ-BASE-001~004（游戏概述）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 001 玩法定位与核心体验 | 全局 | 00-overview/GAME_OVERVIEW.md §1.1 | 全局（玩法描述，无单点） |
| 002 引擎形态（原生 Canvas 单文件） | 全局 | 00-overview/GAME_OVERVIEW.md §1.5 + 03-system-design/SDD_OVERVIEW.md §1-2 | index.html 主脚本 604-13887 |
| 003 运行环境（静态 HTTP/离线静默） | 全局 | 00-overview/GAME_OVERVIEW.md §1.5（003.2 依赖 MOD-010 域名门禁与降级） | boot inline 脚本（01-core-flows/GAME_CORE_FLOW.md §2.2）；MOD-010 §1 STAT 门禁 |
| 004 品牌名（蚂蚁搬画/Crumb Colony） | 全局（常量落点：MOD-001 品牌区 / MOD-007 KEY / MOD-010 WX_NAME） | 02-modules/MOD-001-start-menu/MODULE_SPEC.md §1 + §4A 005.1；04-ui-design/UI_PAGE_INVENTORY.md §2 | KEY 10348 附近、WX_NAME 13581-13645（证据待复核：GAME_OVERVIEW 现无品牌节） |

## REQ-BASE-005~011（游戏功能）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 005 菜单与关卡选择（005.1-005.9） | MOD-001 | 02-modules/MOD-001-start-menu/MODULE_SPEC.md §4A | renderMenu 12851、CHAPTERS 12852、hereLevel 12893、boot 13871 |
| 006 关卡进入与流程（006.1-006.6；MOD-002 依赖 ?daily 分流） | MOD-001 | 02-modules/MOD-001-start-menu/MODULE_SPEC.md §4A | openLevel 12919、loadLevel 10435、boot 13871-13884 |
| 007 HUD 与结算界面（007.1-007.4） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §4A | showWin 12733、showLose 12748、updateHud 10500 |
| 008 存档系统（008.1-008.5） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §2 + §4A | STATE 10348-10390 |
| 009 教学引导系统（009.1-009.4） | MOD-008 | 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §1-2 + §4A | maybeIntro 13116、coachStart 10212、coachBlocks 10244 |
| 010 每日一关调度（010.1-010.5） | MOD-002 | 02-modules/MOD-002-daily-level/MODULE_SPEC.md §2 + §4A | DAILY 10281-10315、dailyLevel |
| 011 攻略与帮助系统（011.1-011.3；011.1 静态内容随变体 SOLVED 数据替换） | MOD-008 | 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §3-4 + §4A | WALKTHROUGH 13223、tapHint、RESCUE 12233-12496 |

> 原「012/013（战术层/关卡攻略页）」行删除：编号空间无 012/013，内容已并入 011（WALKTHROUGH 13223）。

## REQ-BASE-020~024（核心玩法）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 020 取盒规则（020.1-020.9） | MOD-003 | 02-modules/MOD-003-tray-input/MODULE_SPEC.md §4A + 05-game-rules/GAME_RULES.md §2 | takeBox 11291-11360 |
| 021 蚂蚁行军与啃食（021.1-021.7） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §2 + §4A + 05-game-rules/GAME_RULES.md §3 | advance 10920、step 10925、bite 11081 |
| 022 胜负判定（022.1-022.3） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §3 + §4A + 05-game-rules/GAME_RULES.md §5 | 10974/10978 |
| 023 确定性引擎（023.1） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4 + §4A（概述引用：00-overview/GAME_OVERVIEW.md §1.2） | TICK 10911；A 级 speed3/30 逐位一致（SOURCE_EVIDENCE A 级表） |
| 024 玩法机制目录 40 机制（024.1-024.2） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4A + 05-game-rules/GAME_RULES.md §4 | DAILY_MECHS 10321、levelMechs 10325 |

## REQ-BASE-030~036（关卡与引擎支撑）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 030 关卡定义六要素（030.1-030.3） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §2 + §4A + 06-level-design/LEVEL_CONFIGURATION.md | FOODS 673-9083（三源行号不一致，见 _audit E11，待统一） |
| 031 关卡生成算法（031.1-031.6） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §3 + §4A + 06-level-design/LEVEL_SPEC.md | tryBuild 10106-10225 |
| 032 指纹与验证纪律（032.1-032.2） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4 + §4A | levelPrint 10031、SOLVED 消费 10422 |
| 033 求解器与回放原语（033.1-033.3；033.4 RESCUE 与 011.3 同对象，建议并入 011.3） | MOD-005（033.4：MOD-008） | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4A + 02-modules/MOD-008-tutorial-rescue/MODULE_SPEC.md §4 | fastSim 9767、smartPlay 9890、playOutG 12307、rewindG 12359 |
| 034 渲染系统三层管线（034.1-034.4） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §2 + §4A | layout 10475、buildPic 10521、render 12500-12603 |
| 035 输入系统双链（035.1-035.3） | MOD-003 | 02-modules/MOD-003-tray-input/MODULE_SPEC.md §4A | CONTROLS 13648、renderTray 10580 |
| 036 音频触发系统（036.1-036.3） | MOD-009 | 02-modules/MOD-009-audio/MODULE_SPEC.md §4A + 08-audio-animation/AUDIO_SPEC.md | SOUND 10393-10722 |

## REQ-BASE-040~043（数据结构）——原合并行拆分

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 040 LV 运行时数据模型（040.1 字段集） | 全局 | 03-system-design/SDD_DATA_MODEL.md（**现存根需扩写**；过渡承载：02-modules/MOD-006-level-system/MODULE_SPEC.md §2、01-core-flows/GAME_STATE_FLOW.md） | 证据待补（loadLevel 10435 段字段直读，需扩写后回填） |
| 041 FOODS/CHAPTERS/save/SOLVED 数据结构（041.1） | 全局 | 03-system-design/SDD_DATA_MODEL.md（现存根需扩写；过渡承载：MOD-006 §4 / MOD-007 §2 / MOD-002 §2） | FOODS 673-9083；STATE 10348-10390 |
| 042 全局局内状态变量集（042.1） | 全局 | 03-system-design/SDD_DATA_MODEL.md（现存根需扩写；过渡承载：01-core-flows/GAME_STATE_FLOW.md 局内子状态节） | STATE 9784-9787（转录自 AUDIT，证据待复核） |
| 043 每日调度数据（043.1） | MOD-002 | 02-modules/MOD-002-daily-level/MODULE_SPEC.md §2 + §4A | DAILY 10281-10315 |

## REQ-BASE-050~053（美术资源）→ 07-art-assets

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 050 程序化像素画（050.1-050.3） | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md | FOODS build 673-9083、drawArt 12731 |
| 051 字体三槽位本地化（051.1） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md（字体三槽位）+ 04-ui-design/UI_GLOBAL_STANDARDS.md | fonts.css + 193 woff2（包外资产，证据待补） |
| 052 程序化精灵（052.1-052.3） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §4A + 07-art-assets/ASSET_SPEC.md | ANT SPRITE 10432、KEY_PX 8486 |
| 053 地面配色 11 色（053.1） | MOD-004 | 02-modules/MOD-004-board-render/MODULE_SPEC.md §2 + §4A + 07-art-assets/ASSET_SPEC.md | buildGround 10521 段 |

## REQ-BASE-060~062（UI 体系）→ 04-ui-design

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 060 双屏 SPA 与浮层体系（060.1-060.2） | 全局 | 04-ui-design/UI_PAGE_INVENTORY.md §1 + 01-core-flows/GAME_CORE_FLOW.md §2.1（编号定义行待补入 UI_PAGE_INVENTORY） | #menu/#game 切换 openLevel 12919/openMenu 12920 |
| 061 主题 CSS 变量 :root 13 项（061.1） | 全局 | 04-ui-design/UI_GLOBAL_STANDARDS.md（编号定义行待补） | :root 53-70 |
| 062 弹性布局与移动端适配（062.1-062.3） | 全局（实现：MOD-004 layout） | 04-ui-design/UI_GLOBAL_STANDARDS.md（编号定义行待补；MOD-001 头部来源行应改为依赖引用） | layout 10475-10489、ResizeObserver |

## REQ-BASE-070~073（外部依赖）→ MOD-010

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 070 统计上报可选层（070.1-070.5） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §1 + §4A | LEVEL FLOW 10388-10430 |
| 071 广告系统可选层（071.1-071.5） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §2 + §4A | CONTROLS 13648-13824 |
| 072 微信入口可选层（072.1-072.2） | MOD-010 | 02-modules/MOD-010-external/MODULE_SPEC.md §3 + §4A | WECHAT 13581-13645 |
| 073 旧域存档迁移（073.1；MOD-010 标题含「迁移」但正文无迁移节，应指路 MOD-007） | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §2 + §4A | importMoved 10358 |

## REQ-BASE-080~085（不可变约束）

| REQ | 责任模块 | 定义文档路径 | 源码证据 |
|-----|---------|-------------|---------|
| 080 确定性引擎不可变 | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §4（节标题即定义） | TICK 10911/advance 10920；A 级 speed3/30 逐位一致 |
| 081 主链不可随意重构（MOD-008 RESCUE 为依赖消费方） | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §2 + 头部「不可变约束」状态行（独立定义行待补） | takeBox 11291→step 10925→findTarget 10876→bite 11081→胜负 10974 |
| 082 可解性自验纪律 | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §3 第 4 步 + §4A 031.4/032.2（独立定义行待补） | deal fastSim 留一槽（tryBuild 10106 段）、SOLVED 10422 |
| 083 存档键隔离 | MOD-007 | 02-modules/MOD-007-settlement-save/MODULE_SPEC.md §3 + §4A 008.5（独立定义行待补） | STATE 10348-10390 键族；GTA-5 键族替换 21 处（A 级） |
| 084 pal 字符集约束 | MOD-006 | 02-modules/MOD-006-level-system/MODULE_SPEC.md §3 第 1 步 + §4A 030.3/050.2（独立定义行待补） | keys.indexOf（tryBuild 10106 段） |
| 085 机制钩子串改动需全回归 | MOD-005 | 02-modules/MOD-005-core-loop/MODULE_SPEC.md §5（独立定义行待补） | step/takeBox 钩子锚点（frost/web/mold/gate/scale/tide/snow） |

## SOURCE_EVIDENCE（源码证据索引）

（本节维持原表不变——该表本身无编号/归属问题。）
````

> 注：086/087 未列入上表（按第五节判定：086 撤销并入 011.1；087 待补定义与归属裁决后入表）。上表中标注「待补/待复核/需扩写」的单元格对应第七节遗留项。

---

## 七、遗留问题与需人工裁决项

| # | 事项 | 建议 | 为什么需要人工 |
|---|------|------|--------------|
| H1 | **086 处置**：撤销并入 011.1（含「随 SOLVED 替换」注记），AUDIT §2 删行 | 按第五节执行合并 | 涉及编号空间收缩与 AUDIT 文档修订，超出 TRACEABILITY 补齐范围 |
| H2 | **087 处置**：保留拆分，但需先裁决归属主责（06-level-design 数据契约 vs 04-ui-design 绘制 vs MOD-004/001 落点）并补定义处 | 采纳拆分三前提 | 归属选择是产品/架构判断 |
| H3 | **033.4 与 011.3 双编号**：建议 033 收窄为 033.1-033.3，033.4 并入 011.3 | 同 H1 性质 | 编号收缩需规则方确认 RESCUE 的主口径挂靠（攻略系统 vs 求解器原语） |
| H4 | **012/013 幽灵编号**：确认正式废弃并在编号登记标注（TRACE 删行、DOCUMENT_AUDIT:23 的「2 条」同步修正） | 废弃 | DOCUMENT_AUDIT 口径（其自称 49 条/表内 47 条）需一并校正，涉及该文档修订 |
| H5 | **040/041/042 死锚**：SDD_DATA_MODEL.md（3 行存根）需扩写为真实数据模型文档，或裁决改锚模块文档（MOD-006 §2/MOD-007 §2/MOD-002 §2/GAME_STATE_FLOW） | 扩写存根（成本可控、归属最干净） | 三份 3 行存根（ARCHITECTURE/DATA_MODEL/EXTERNAL_INTERFACES）+ 10 份 6 行 MOD SDD 是否补齐是文档工程量决策 |
| H6 | **060/061/062 与 004 的定义行回填**：在 UI_GLOBAL_STANDARDS（060/061/062）、UI_PAGE_INVENTORY（060）、GAME_OVERVIEW 或 MOD-001（004）补带编号的定义行，消除「内容有承载、编号悬空」 | 回填 | 定义行落点选择（全局文档 vs 模块文档）影响后续变体继承口径 |
| H7 | **081/082/083/085 独立定义行**：在 MOD-005（081/085）、MOD-006（082/084）、MOD-007（083）正文补「不可变约束」小节并挂编号；同时把 MOD-008 头部来源行的 081 改为依赖引用 | 补行 | 模块头部「来源：」行的语义（认领 vs 依赖）需团队约定后统一改 |
| H8 | **073 与 MOD-010 标题虚位**：MOD-010 目录名/标题含「迁移」但正文无迁移节；裁决改标题（去「迁移」）或正文补指路 | 补一句指路（最小改动） | 涉及模块边界表述 |
| H9 | **FOODS 行号三源不一致**（71-8481 / 673-9083 / 673-8481）：需对源码一次权威重测后统一（AUDIT:50、MOD-006:3、TRACE:41 三处） | 重测统一 | 行号验证需要源码访问，包内无法闭环 |
| H10 | **DOCUMENT_AUDIT 口径链**：其 §2 表内合计 47 条 vs 自称 49 条 vs AUDIT 46 vs 实测 46/44；且含旧目录名与 012-013 行。建议在 H1-H4 裁决后整体重写该文档 §2 | 裁决后重写 | 属另一文档的整改，本报告仅登记 |
| H11 | **09-acceptance 与 REQ-BASE 无耦合**：ACCEPTANCE_TEST_PLAN/REGRESSION_MATRIX 不引用任何 REQ-BASE 编号，AUDIT 自评中「原子级 TC 编号待 Batch 3 绑定」的欠账仍在 | 列入 Batch 3 计划 | 排期决策 |
| H12 | **模块头部缩写来源行格式**（`REQ-BASE-030/031/...`）：机读不友好且 grep 不可见（本次审计需人工展开）。建议规范为完整 `REQ-BASE-030、REQ-BASE-031、...` 顿号形式 | 统一格式 | 涉及写作规范约定 |

---

## 附：本次审计方法与可复现命令

```bash
# 1. 全包编号清点（顶层）
grep -rhoE "REQ-BASE-[0-9]{3}" GAME_SPEC --include="*.md" | sort | uniq -c | sort -k2
# 2. 单编号定位（含行号；注意排除子项误匹配）
grep -rn "REQ-BASE-040" GAME_SPEC --include="*.md" | grep -vE "REQ-BASE-040[0-9]"
# 3. FM 残留引用
grep -rn "FM-0[0-9][0-9]" GAME_SPEC --include="*.md"
# 4. 缩写来源行（机读盲区）
grep -rn "来源：REQ-BASE-[0-9]" GAME_SPEC/02-modules
```

（本报告为审计工作区产物；GAME_SPEC 现有文档未做任何修改。）
