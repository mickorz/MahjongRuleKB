# OpenGame 游戏模板管理分析 & workspace/game-template 管理借鉴

> 调研日期：2026-12-11
> 分析对象：`thirdparties/opengame`（nexu-io/opengame，submodule 锁定 `0394c78`，Apache 2.0）
> 目标：为 `workspace/game-template/`（蚂蚁搬画基座策划案 + Ocean Puzzle 变体）引入类似的模板管理方式
> 结论先行：opengame 的核心是「**目录即目录册 + 双元数据（展示/溯源）+ 基线差异覆盖变体 + 独立解析器回归**」。本仓库的 game-template 已有其中一半的雏形（variant.json ≈ remix 声明、build-meta.json ≈ edits 元数据、solution.json + replay ≈ resolve.mjs + replays.json），最大断点是**基座源码不自包含**。

> **修订记录（2026-12-11，第 2 版）**：按《2026-12-11-opengame模板管理分析与game-template管理借鉴评审意见》修订：
> 1. 修正 provenance 字段设计：origin 枚举与逆向标注不一致问题，拆分为 origin / rights / evidence / sha256 四字段（§1.2）。
> 2. 实施方案重排：原三阶段改为 P0~P3 四阶段；源码物理迁入降级为可选项（改为 sourceRef + 可配置 baseDir 的逻辑自包含）；game-edits 重定位为「实现产物管理」而非需求模型；build-meta 不再承载需求语义（只记构建事实）；mechanics 明确暂缓（两款游戏复用同一机制后再抽）（§四）。
> 3. 风险条目措辞与四字段模型对齐（§五.1）。
> 4. 事实核对：评审指出的六项事实引用全部实测属实（GAME_SPEC/README.md:37 单文件重定位说明、game-template-analysis/SKILL.md:173,183 与 game-variant-requirements/SKILL.md:8,30,79 仍以单文件为产物/输入、样本路径 dev-docs/research/game-template/ 在本仓库不存在——位于 webbuild-kb 侧）。事实源统一与架构设计转入新文档《Game Template Factory 架构设计与 MVP 执行计划 v1.0》（dev-docs/design/）。

## 一、OpenGame 模板管理体系全景

### 1.1 物理布局：目录即目录册

```
templates/
├── games/            # 475 个完整可玩游戏模板，一模板一目录
│   └── 3d-mahjong/
│       ├── game.json         # 展示层元数据（模板卡）
│       ├── provenance.json   # 审计层元数据（文件级溯源）
│       ├── index.html        # 入口（game.json.entry 指向）
│       ├── cover.webp        # 封面（game.json.cover 指向）
│       ├── src/ + style.css  # 游戏源码
│       ├── assets/           # 素材
│       └── vendor/           # 第三方库（带 LICENSE）
├── mechanics/        # 14 个「玩法机制」抽象规格包（见 1.4）
├── game-kits/        # 素材包（arcade-2d / characters / props / vendor）
├── game-edits/       # 变体：基线差异覆盖（见 1.5）
├── compositions/     # 组合示例
├── game-sdk-baseline.json    # SDK 基线契约（兼容模板 ID 清单）
├── game-downloads.json       # 分发清单（每游戏 sha256 + bytes）
└── index.html                # 模板目录页
```

关键原则：**每个模板目录自包含**（元数据 + 源码 + 素材 + 封面 + 溯源齐备），目录名即模板 ID（kebab-case 语义命名，如 `3d-mahjong`、`gold-miner`）。上层只需要知道 `templates/games/<id>/` 这一条规律就能定位任何模板。

### 1.2 双元数据：展示层 game.json 与审计层 provenance.json 分离

**game.json（模板卡）**——机器可读，驱动目录页/搜索/Agent 选型：

| 字段组 | 内容 |
|---|---|
| 身份 | `id` / `title` / `description` / `controls`（操作说明） |
| 分类 | `genre` / `genreId` / `style` / `setting` / `orientation` / `tagIds[]`（受控词表：`platform-wechat`、`genre-puzzle`、`mechanic-match-merge`、`format-3d`…） |
| 状态 | `status`（published）、`badges[]`（top-earning 等） |
| 入口 | `entry` / `cover` / `multiplayer` / `maxPlayers` |
| i18n | 10 语言 `{title, description, controls}` 内嵌 |
| remix 声明 | 见 1.6 |

**provenance.json（溯源审计）**——文件级出处与完整性：

```json
{
  "schemaVersion": 1,
  "project": { "id": "3d-mahjong", "title": "..." },
  "files": [
    { "path": "src/game.js", "origin": "original-authored",
      "license": "MIT", "category": "code", "sha256": "..." },
    { "path": "vendor/three.module.min.js", "origin": "open-source-licensed", ... }
  ]
}
```

`origin` 枚举区分三类出处：`original-authored`（人写）/ `original-generated-ai`（AI 生成）/ `open-source-licensed`（第三方开源），每文件带 sha256——既满足版权合规审计，又能检测模板被意外篡改。

> 评审修正：origin 单字段混装「文件来源 / 版权状态 / 证据可信度」三个概念，且逆向产物无法归类。借鉴时拆为四字段：`origin`（original-authored / ai-generated / third-party / reverse-extracted）、`rights`（license 枚举或 unknown）、`evidence`（源码位置、代码版本、运行时验证证据）、`sha256`（完整性指纹）。

### 1.3 Remix 声明：可变点抽成配置（gold-miner 样本）

`game.json` 内嵌 `remix` 字段，把模板的**可变点声明化**：

```json
"remix": {
  "skins":   [ { "id": "original", "name": "Classic mine", "thumb": "themes/original.webp",
                 "hero": "assets/car.png", "heroes": [...] }, ... ],
  "params":  [ { "id": "time", "label": "Time per level", "unit": "s",
                 "min": 20, "max": 180, "step": 5, "default": 60 }, ... ],
  "themeAi": { "parts": [ { "asset": "bg", "role": "scene", "file": "assets/bg.png",
                            "width": 1136, "height": 640, "describe": "提示词..." } ] }
}
```

- `skins[]`：皮肤槽——同一玩法模板换主题（经典矿洞 / 深海寻宝 / 太空采矿 / 糖果乐园），每个皮肤声明缩略图 + 主角素材；
- `params[]`：参数槽——带 `min/max/step/default` 的可调参数，UI 可直接生成调节面板，agent 可安全钳制；
- `themeAi.parts[]`：AI 重绘槽——声明哪些素材可被 AI 换皮，附尺寸与重绘提示词。

变体的本质被压缩成「**声明可变点 + 填值**」，而不是复制整份源码改字面量。

### 1.4 机制抽象包 templates/mechanics/（最有方法论价值）

从具体游戏抽取「玩法机制」为独立规格包，**与实现解耦、带源码锚点、可机器验证**：

```
templates/mechanics/slime-swell/
├── SKILL.md                      # 机制元数据（frontmatter：title/category/core-loop/
│                                 #   end-condition/tunable/source-game/config）
├── references/
│   ├── rules.json                # 机制规格：state（状态变量）/ branches（规则分支文字描述）
│   │                             #   / events（事件+载荷）/ ends（终局）/ host（宿主职责）
│   │                             #   / source（源游戏 + revision + 文件 + 代码锚点 anchors）
│   ├── settings.json             # 参数定义 + 难度预设 presets（每个带 min/max/default）
│   ├── replays.json              # 录制用例（actions → expected 逐条）
│   └── playthrough.md            # 源游戏通参文档
├── scripts/resolve.mjs           # 独立纯函数解析器（零依赖）
└── RIGHTS.md                     # 复用声明
```

`resolve.mjs` 的三段验证（全部纯函数，不依赖宿主游戏代码）：

1. **replay 断言**：跑 `replays.json` 全部用例，`assert.deepEqual(actual, expected)`；
2. **preset 平衡检查**：对每个难度预设跑 `verifyWithParams(preset.parameters)`，参数先钳制到 min/max 再算（如「开局吃食路线所需时间 ≤ 时限 × 速度比」）;
3. **自检**：`verifyWithParams({破坏性参数})` 必须失败（`simulated-regression` 用例）——验证器自身对「规则改坏」敏感。

价值：机制调参（难度/数值）后**回归验证不依赖跑起整个游戏**，一个 200 行纯函数脚本就能确认「规则没被改坏 + 平衡没被破坏」。

### 1.5 变体管理 game-edits/：基线差异覆盖

```
templates/game-edits/gold-miner/
├── edits.json    # { "base": { "sha256": "...", "bytes": 400519 }, "removed": [] }
└── files/        # 覆盖文件（index.html、game.json、skins/、themes/...）
```

语义：`base.sha256` 锁定基线包指纹，`removed` 列删除的文件，`files/` 里的路径**覆盖**基线同名文件，未覆盖的沿用基线。变体 = 基线 + 覆盖 + 删除，三者都可审计。注意 gold-miner 的覆盖 `game.json` 里带了完整 `remix` 声明——变体可以在覆盖元数据时注入新的可变点（多皮肤/参数）。

### 1.6 目录服务化与 Agent 工作流

- **统一目录服务**（`catalog-service.ts`）：`{kind, action: list/search/get}` 一个入口覆盖 templates / skills / game assets / community / workflow docs；数据来自 `web/catalog/*.json` 预构建快照（snapshot / frames / covers / metadata 四文件分离）。
- **Agent 配方生成**（`templateRecipe()`）：选中模板后自动拼装一段自然语言操作指令（模板 ID / 类型 / 工作流路由 / 验证要求），喂给 coding agent 执行——「目录数据 → prompt」的自动化。
- **Agent 工作流**（`skills-v2/game/SKILL.md`）三条硬规则值得抄：
  1. **意图三分**：模板原样用（fast-path 零改写）/ 范围内 remix（只动触碰文件）/ clean-room 重制（触发强制预读合规参考）；
  2. **确定性自测钩子**：每个新游戏必须暴露 `window.__omGame.runSelfTests()` 返回命名断言表；
  3. **验证顺序门禁**：静态校验先行 → headless playtest → 最多 1 轮视觉循环（禁止截图-改-截图循环）；纯文案/调参改动跳过玩法重测（源码指纹未变则不重验）。

## 二、本仓库 workspace/game-template 现状

```
workspace/game-template/
├── antpixelpuzzle/GAME_SPEC/    # 基座策划案文档包（57 文档，12 章）
├── variants/ocean-puzzle/       # 变体源：variant.json（主题/i18n/每日池）+
│                                #   levels.variant.mjs（60 关定义）+ solution.json + variant-brief.md
└── builds/ocean-puzzle/         # 构建产物 + build-meta.json
```

已有资产与 opengame 概念的对应关系（很多已经同构，只差规范化）：

| 本仓库已有 | opengame 对应物 | 差距 |
|---|---|---|
| `variants/ocean-puzzle/variant.json`（theme/i18n/mechSwitches/dailyPools） | `remix` 声明（skins/params） | 已是声明式变体，但无 `min/max/default` 参数钳制、无皮肤槽概念 |
| `builds/ocean-puzzle/build-meta.json`（baseSha256/outputSha256/逐关指纹/compose 统计/levelsFingerprintSource） | `edits.json` + `game-downloads.json` | 已锁包级基线哈希与输出哈希；缺 removed 清单、缺文件级溯源 |
| `variants/ocean-puzzle/solution.json` + `.pi/game-spec` 的 `replay-solved.mjs` | `replays.json` + `resolve.mjs` | 同构已存在，但脚本路径硬编码指向 webbuild-kb、基座源码不在本仓库而**跑不起来** |
| `antpixelpuzzle/GAME_SPEC/` 57 文档 | game.json + 文档混合 | 只有文档没有机器可读模板卡；GAME_SPEC 是策划案不是可运行模板 |
| 无 | `game.json` 模板卡 / `provenance.json` / `catalog.json` / `game-sdk-baseline.json` | 全缺 |

**最大断点**：`build-meta.json` 的 `baseDir` 指向 `workspace\game-clone\standalone\antpixelpuzzle`（webbuild-kb 路径）。本仓库只有基座**策划案**，没有基座**源码**，导致：
- 三个移植脚本（build-variant / validate-variant / replay-solved）在本仓库无法运行（交付文件 §5.1 待适配的根因）；
- 变体链条断在中间：variant.json（有）→ 基座源码（无）→ build（跑不了）→ validate（跑不了）。

## 三、逐维度差距对照

| 维度 | OpenGame 做法 | 本仓库现状 | 差距评级 |
|---|---|---|---|
| 模板自包含 | 一目录含源码+素材+元数据+溯源 | 基座只有文档包，源码留在 webbuild-kb | **高（阻断性）** |
| 模板卡 | game.json 结构化元数据 | 无（README 承担导航） | 中 |
| 文件级溯源 | provenance.json（origin/license/sha256） | 包级哈希（build-meta） | 中 |
| 变体模型 | 基线哈希 + removed + files 覆盖 | variant.json 全量声明 + build-meta 来源指纹 | 低（雏形已在，补 removed/状态即可） |
| 参数化 | remix.params + settings.json presets（min/max/default） | mechSwitches 空置，参数无钳制定义 | 中 |
| 机制抽象 | mechanics/ 包（规则+锚点+回放+独立解析器） | 无独立机制包（05-game-rules 是文档） | 低（缓做，见 §四） |
| 回归验证 | resolve.mjs 三段验证（replay/preset 平衡/自检） | solution.json + replay-solved.mjs（同构，待适配） | 低（接上基座源码即通） |
| 目录册 | catalog-service + 预构建快照 + agent 配方 | 无 | 中（先做静态 catalog.json，服务化缓做） |
| 基线契约/分发清单 | game-sdk-baseline / game-downloads | 无 | 低 |
| Agent 工作流门禁 | 意图三分 + 自测钩子 + 验证顺序 | .pi/game-spec 两个 skill，无验证门禁层 | 中 |

## 四、借鉴方案（P0~P3 四阶段，按评审意见重排）

> 评审核心修正：本项目的核心验证目标不是「模板管理平台」，而是**变体生产链闭环**（源码 → 需求基座 → 变体需求 → 新程序）。模板管理是配套基础设施，优先级后置；自包含指**逻辑可复现**（sourceRef + 指纹），不要求物理复制源码。

### P0：统一模板需求模型（最高优先级）

1. **确立 GAME_SPEC 多文档为唯一事实源**：`.pi/game-spec` 两个 skill 中单文件 `GAME_TEMPLATE_REQUIREMENTS.md` 的产物/输入定位改为「由 GAME_SPEC 编译生成的视图（如仍需要）」，消除双事实源。
2. **定义 template.json 数据结构**：requirements 为一等公民（path + version + fingerprint），含 engineProfile 与可变边界声明（详见《架构设计与 MVP 执行计划 v1.0》§P0）。
3. **定义变体需求文档与基座的版本关联**：`baseTemplateId / baseRequirementsVersion / variantRequirementsVersion`，基座需求升级时能定位受影响变体。
4. **统一变化类型语义**：保留/配置化/替换/扩展/修改/删除 六类，需求层描述语义变化，与 game-edits 的文件级差异区分开。

### P1：打通源码访问（逻辑自包含，不强制迁移）

1. 三个脚本（build-variant / validate-variant / replay-solved）的硬编码路径改为 CLI 参数（`--base-dir` / `--variant` / `--output`）。
2. 支持通过模板 ID 从 template.json 解析 sourceRef（源码可在 webbuild-kb、独立仓库或本地目录）。
3. template.json 记录源码 revision + sha256，保证「无论源码在哪里，同一套 Skill 可复现」。
4. 仅在需要独立交付/归档/离线构建时，再把源码打包进模板目录（source/ 子目录）。

### P2：验证完整变体生产链（核心验证目标）

1. game-template-analysis：源码 → 需求基座（GAME_SPEC）。
2. game-variant-requirements：基座 + 原始需求（variant-brief）→ 完整变体需求（VARIANT_REQUIREMENTS + TRACEABILITY）。
3. **补齐第三个 Skill：game-variant-implementation**（变体需求 + 原始源码 → 新程序），当前缺失——这是评审指出的最大能力缺口。
4. 自动生成需求追踪与实现报告；文件级 diff 作为实现结果审计，不反向决定需求。
5. 两轮实验：实验 A（Ocean Puzzle，验证继承与替换）→ 实验 B（增加一项玩法逻辑变化，验证需求推导与代码修改，mechSwitches 非空的真变体）。

### P3：完善模板管理（闭环验证通过后再做）

1. provenance.json（四字段：origin / rights / evidence / sha256）。
2. catalog.json（静态目录册）。
3. 文件级差异记录（实现层变更清单，区别于需求层语义变化）。
4. mechanics 机制抽象包：**暂缓**——等至少两款游戏真正复用同一机制再抽取。
5. 目录服务化：**暂缓**——静态 JSON 够用。

> 不借鉴清单不变：catalog 服务化、10 语言 i18n 内嵌、发布/广告网络集成、themeAi 重绘槽。

### 同构映射速查（本仓库 ↔ opengame）

| 本仓库概念 | opengame 对应 |
|---|---|
| 基座（antpixelpuzzle 源码+GAME_SPEC） | `templates/games/<id>/`（源码+game.json） |
| 变体（variants/ocean-puzzle） | `templates/game-edits/<id>/`（基线+覆盖） |
| variant.json | game.json 的 `remix` 声明 |
| solution.json + replay-solved.mjs | replays.json + resolve.mjs |
| build-meta.json | edits.json + game-downloads.json |
| （缺） | provenance.json / catalog / game-sdk-baseline |
| .pi/game-spec skill | skills-v2/game |

## 五、风险与约束

1. **License 边界**：opengame 为 Apache 2.0（thirdparties/REFERENCES.md REF-017 已登记），**只读参考**；借鉴 schema 字段设计与目录结构属于方法论提炼，不复制其代码文件。蚂蚁搬画基座自身的素材版权状态需在 provenance.json 里如实标注（按四字段模型：origin 标逆向提取、rights 按实际判定、evidence 记源码位置与代码版本，沿用 GAME_SPEC 的证据分级）。
2. **只读第三方**：`thirdparties/opengame` 不做任何修改；所有借鉴实现落在 `workspace/game-template/` 与 `.pi/game-spec/`。
3. **不与麻将知识库流程耦合**：game-template 是游戏域实验场；杭州/萧山规则域的对应物仍是编译器（packages/compiler），本方案不改动 rulebook 侧任何内容。
4. **规模控制**：本仓库 game-template 当前 1 基座 + 1 变体，阶段一的 catalog.json 一张扁平表足够；等变体数 >5 再考虑分层索引或服务化（对应 ponytail 原则：不为未来需求提前增加复杂度）。

## 六、引用

- 分析对象：`thirdparties/opengame`（nexu-io/opengame @ `0394c78`，Apache 2.0；登记见 `thirdparties/REFERENCES.md` REF-017）
  - 模板样例：`templates/games/3d-mahjong/`（game.json + provenance.json）、`templates/games/gold-miner/` 经 `templates/game-edits/gold-miner/` 覆盖（remix 声明）
  - 机制包：`templates/mechanics/slime-swell/`（SKILL.md / rules.json / settings.json / replays.json / resolve.mjs）
  - 目录服务：`catalog-service.ts`、`template-catalog.ts`（templateRecipe）
  - Agent 工作流：`skills-v2/game/SKILL.md`
- 本仓库现状：`workspace/game-template/`（antpixelpuzzle GAME_SPEC / variants/ocean-puzzle / builds/ocean-puzzle）
- 移植背景：`dev-docs/progress-result/2026-12-10-GameSpec-Skill交付文件.md`（§5.1 路径待适配、§5.2 领域映射）
- skill 位置变更：`.pi/game-spec/`（2026-12-11 移入，commit `94ef1f6`）
