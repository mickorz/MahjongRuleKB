# Game Template Factory 架构设计与 MVP 执行计划 v1.0

> 定稿日期：2026-12-11
> 依据：《2026-12-11-opengame模板管理分析与game-template管理借鉴评审意见》（已实测核实全部事实引用）
> 前置调研：`dev-docs/research/2026-12-11-opengame模板管理分析与game-template管理借鉴.md`（第 2 版，已按评审修订）
> **修订记录（v1.1，2026-12-11）**：按《2026-12-11-P0-1执行结果评审意见》：P0-1 主体通过（commit dfa85f3）；两个修正项（双目录语义查找兼容、MOD-* 通配路径）已完成；新增 **P0-1.5 GAME_SPEC 基座完整性审计**阶段（在 P0-1 与 P0-2 之间），理由：P0-2 要冻结 GAME_SPEC fingerprint，先稳定内容质量再登记正式版本，避免版本指纹反复变更。
>
> **修订记录（v1.2，2026-12-11）**：按 Owner P0-2 批准与裁决：① **fingerprint 排除规则固化为长期规范**——排除 `_audit/**` 与 `DOCUMENT_AUDIT.md`（生成方自评），其余全部纳入（含 REQUIREMENT_ATOMICITY_AUDIT.md，名含 Audit 但属正式需求编号资产）；修改审计报告不改变基座版本。② 算法定义 **game-spec-fingerprint-v1**（实现 `.pi/game-spec/.../scripts/spec-fingerprint.mjs`），三项测试全部通过，含 `--verify` 校验模式。③ **源码物理迁入提前落地**（Owner 裁决「源码可以复制过来」）：webbuild-kb standalone/antpixelpuzzle → 本仓库 `antpixelpuzzle/source/`（246 文件逐件 SHA256 一致）。④ 状态区分：P0-2 已执行，指纹标 **provisional**（H1~H9、H12 未裁决）；H10 后续修订不影响指纹；H11 纳入 Batch 3 留待办。

## 一、定位：这不是模板管理平台

本项目的核心验证目标是**一条变体生产链**：

```
原始游戏源码 + 游戏运行表现
        │  输入：已有游戏及其代码
        ▼
  game-template-analysis（逆向分析 Skill）
        ▼
  需求基座 GAME_SPEC（核心资产：模块/机制/交互/资源/规则/实现约束）
        │  基座需求 + 产品原始需求（variant-brief）
        ▼
  game-variant-requirements（变体需求推导 Skill）
        ▼
  变体需求 VARIANT_REQUIREMENTS + 追踪矩阵 TRACEABILITY（桥梁）
        ▼
  game-variant-implementation（变体代码生成 Skill，待建）
        ▼
  新的可运行游戏
```

三句话定位：

1. **需求基座是核心资产**，源码是实现载体，变体需求是连接两者的桥梁；
2. OpenGame 只提供模板管理的方法论参考，其文件 Remix（game-edits）模式**不**作为本项目的需求模型——文件级差异是实现的审计结果，不是需求的表达方式；
3. 核心竞争力在需求理解、需求继承、变体推导、代码实现四个环节，不在目录管理。

## 二、四层架构

```
┌─────────────────────────────────────────────────────┐
│ L1 Template Registry（模板管理层）                     │
│    template.json / catalog.json / provenance.json    │
│    职责：登记与定位，不理解游戏                          │
├─────────────────────────────────────────────────────┤
│ L2 Requirement Knowledge（知识资产层，最核心）          │
│    GAME_SPEC / VARIANT_REQUIREMENTS / TRACEABILITY   │
│    职责：描述游戏是什么、变体改什么，不执行代码           │
├─────────────────────────────────────────────────────┤
│ L3 Agent Skills（生产能力）                            │
│    game-template-analysis /                          │
│    game-variant-requirements /                       │
│    game-variant-implementation（待建）                │
│    职责：把知识转化为生产行为                            │
├─────────────────────────────────────────────────────┤
│ L4 Build & Verification（交付能力）                    │
│    build-variant / validate-variant / replay-solved  │
│    职责：证明最终程序符合需求                            │
└─────────────────────────────────────────────────────┘
```

层间只通过**引用与指纹**耦合（L2 引用 L1 的路径与版本；L4 输出指纹回填 L1），保持可迁移——未来换一款游戏，只换 L2 内容与 L3 的输入，四层结构不动。

## 三、目录结构（workspace/game-template 演进形态）

在现有布局上平移，不推倒重来：

```
workspace/game-template/
├── catalog.json                          # P3：目录册（base/variant 注册表）
├── templates/
│   └── antpixelpuzzle/                   # 平移自 antpixelpuzzle/
│       ├── template.json                 # P0：模板卡（requirements 一等公民）
│       ├── GAME_SPEC/                    # 现有 57 文档（唯一事实源）
│       ├── provenance.json               # P3：文件级溯源
│       └── source/                       # P1 决定：可选，源码逻辑自包含不强求物理迁入
├── variants/
│   └── ocean-puzzle/                     # 平移自 variants/ocean-puzzle/
│       ├── variant.json                  # 现有配置 + P0 扩展版本关联字段
│       ├── variant-brief.md              # 现有（产品原始需求，输入侧）
│       ├── VARIANT_REQUIREMENTS.md       # P2 产出（完整变体需求，Self-contained）
│       ├── TRACEABILITY.md               # P2 产出（需求 ↔ 基座追踪矩阵）
│       ├── levels.variant.mjs            # 现有（实现输入：关卡定义）
│       ├── solution.json                 # 现有（实现输入：解序列/指纹）
│       └── build-meta.json               # L4 构建事实（构建时生成，见 §四.4）
└── builds/
    └── ocean-puzzle/                     # 现有构建产物（.gitignore 排除回归运行产物）
```

目录关系约束（比结构本身更重要）：

- `template.json` 知道自己对应哪个源码与需求基座；
- `VARIANT_REQUIREMENTS.md` 头部声明继承哪个基座及版本；
- `TRACEABILITY.md` 能把每条变体需求追溯到基座需求与产品原始需求；
- `build-meta.json` 能回答最终程序基于哪个源码版本 + 哪版基座需求 + 哪版变体需求生成。

## 四、数据模型定稿（v1）

### 4.1 template.json（模板卡）

```json
{
  "schemaVersion": 1,
  "id": "antpixelpuzzle",
  "title": "蚂蚁搬画",
  "version": "1.0.0",
  "status": "experimental",
  "engineProfile": "canvas-inline",
  "source": {
    "ref": "webbuild-kb:workspace/game-clone/standalone/antpixelpuzzle",
    "path": null,
    "revision": "<git commit 或快照标识>",
    "sha256": "<源码包完整性指纹>"
  },
  "requirements": {
    "path": "GAME_SPEC/",
    "version": "0.5",
    "fingerprint": "<GAME_SPEC 内容指纹>"
  },
  "variability": {
    "model": "variation-model-v0.5",
    "notes": "可变边界五级分类结论见 GAME_SPEC 各模块"
  }
}
```

设计要点（按评审问题 3）：

- `requirements` 是一等公民：path + version + fingerprint 三元组，Agent 先核对 fingerprint 再消费需求，防止读到过期版本；
- `source` 用 ref + path + revision + sha256 表达「逻辑自包含」：源码可以在任何位置（webbuild-kb / 独立仓库 / 本地目录），ref 命名保证 Agent 可找到，sha256 保证可复现；
- `engineProfile` 对齐 `.pi/game-spec/game-template-analysis/references/engines/canvas-inline.md`，决定分析与修改策略；
- 展示性字段（description/genre/cover 等）P3 接入 catalog.json 时再补，template.json v1 只保留 Agent 工作必需字段。

效果：任何 Agent 修改 GAME_SPEC，正式需求内容变则指纹变；只增审计报告或改审计结论，指纹不变。

#### Fingerprint 规范（game-spec-fingerprint-v1，长期版本管理规则）

| 规则 | 内容 |
|---|---|
| 纳入 | GAME_SPEC 下全部正式文档（MODULE_SPEC / GAME_RULES / SDD_* / 四个追踪文件 / README / SPEC_INDEX / 00~09 全部） |
| 排除 | `_audit/**`（过程审计与评审证据）、`DOCUMENT_AUDIT.md`（生成方自评，口径待裁决 H10）、临时文件 |
| 算法 | 相对路径（POSIX /）→ 字典序 → 单文件 SHA256 → 清单行（`sha256␣␣path\n`）→ 总 SHA256 |
| 清单 | `GAME_SPEC/_audit/fingerprint-manifest.json`（算法版本/纳入清单/排除规则与原因/fingerprint/source 哈希）；清单自身不参与计算 |
| 状态机 | `provisional`（H1~H9、H12 未裁决）→ `frozen`（裁决完成且重算验证后由 Owner 宣布） |
| 实现 | `.pi/game-spec/game-template-analysis/scripts/spec-fingerprint.mjs`（`--spec` / `--source` / `--out` / `--verify`） |
| 测试 | ① 改 `_audit` 指纹不变 ② 改 MODULE_SPEC 指纹变 ③ 连算两次幂等 —— 三项已全部通过（2026-12-11） |

> 区分：`REQUIREMENT_ATOMICITY_AUDIT.md` 名含 Audit 但属正式需求编号与原子性定义，**纳入指纹**；`_audit/` 下的过程审计报告才是排除对象。

### 4.2 变体版本关联（variant.json 扩展）

```json
{
  "id": "ocean-puzzle",
  "baseTemplateId": "antpixelpuzzle",
  "baseRequirementsVersion": "0.5",
  "variantRequirementsVersion": "1.0",
  "theme": { "...": "现有字段保留" },
  "i18n": { "...": "现有字段保留" },
  "mechSwitches": {},
  "dailyPools": { "...": "现有字段保留" }
}
```

规则（按评审问题 4）：基座 `requirements.version` 或 `fingerprint` 变化时，构建/验收工具必须报出「变体基于过期基座需求」，禁止旧变体不知情地使用新基座。

### 4.3 六类变化语义（需求层统一词汇）

| 变化类型 | 语义 | 记录位置 |
|---|---|---|
| 保留 | 基座行为不变，变体明确继承 | VARIANT_REQUIREMENTS 继承节 |
| 配置化 | 数值/参数调整（时间、速度、难度），不改变规则结构 | VARIANT_REQUIREMENTS + variant.json params |
| 替换 | 同能力不同实现（美术/文案/主题/素材） | VARIANT_REQUIREMENTS + variant.json |
| 扩展 | 新增基座没有的模块/道具/规则 | VARIANT_REQUIREMENTS 新增节 |
| 修改 | 改变基座已有规则/逻辑的行为 | VARIANT_REQUIREMENTS 修改节（必须带基座需求引用） |
| 删除 | 移除基座已有模块/功能 | VARIANT_REQUIREMENTS 删除节（必须带影响面分析） |

与 skill 现有 variation-model 五级（保留/配置化/替换/扩展/重构）的关系：五级是**基座可变边界分析**的分类法（描述「哪里可变」），六类是**变体需求语义**（描述「变了什么」）；五级中的「重构」属实现手段，在需求层归入修改或删除。两者并存，映射关系写进 game-variant-requirements 的 SKILL 说明。

### 4.4 build-meta.json：只记构建事实

```json
{
  "baseSourceFingerprint": "<源码包 sha256>",
  "baseRequirementsFingerprint": "<GAME_SPEC 指纹>",
  "variantRequirementsFingerprint": "<VARIANT_REQUIREMENTS 指纹>",
  "variantJsonSource": "<variant.json 短指纹>",
  "outputFingerprint": "<产物 sha256>",
  "buildTimestamp": "<ISO 时间>",
  "levelsFingerprintSource": "<关卡定义来源指纹>",
  "compose": { "...": "现有替换统计保留" }
}
```

三层删除分离（按评审问题 5）：需求层删除 → VARIANT_REQUIREMENTS；实现层删除 → 实现变更清单（P2 的 implementation report）；构建层文件差异 → 由 output 与基座的文件级 diff 工具按需生成，**不进 build-meta**。现 build-meta 中的 `baseDir` 字段废弃（被 template.json 的 source 取代）。

### 4.5 provenance.json 四字段（P3，先定契约）

```json
{
  "schemaVersion": 1,
  "files": [
    {
      "path": "src/game.js",
      "origin": "reverse-extracted",
      "rights": "unknown",
      "evidence": { "sourceRef": "...", "revision": "...", "verifiedBy": "runtime-observation" },
      "sha256": "..."
    }
  ]
}
```

`origin` 枚举：`original-authored` / `ai-generated` / `third-party` / `reverse-extracted`；`rights` 记 license 或 unknown；`evidence` 记可信度证据。三个概念不再混装一个字段。

### 4.6 事实源规则（按评审问题 6，实测已确认分裂）

**GAME_SPEC 多文档（57 文档）是需求基座唯一事实源。**

实测确认的现状（2026-12-11）：

| 位置 | 现状 |
|---|---|
| `workspace/game-template/antpixelpuzzle/GAME_SPEC/README.md:37` | 已声明单文件 `GAME_TEMPLATE_REQUIREMENTS.md`「重定位为本包总索引与概述来源（内容已分布至各文档）」 |
| `.pi/game-spec/game-template-analysis/SKILL.md:173,183` | 仍把单文件作为需求基座**产物**（12 章固定结构） |
| `.pi/game-spec/game-variant-requirements/SKILL.md:8,30,79` | 仍把单文件作为**输入** |
| `dev-docs/research/game-template/` | 两个 SKILL 引用的样本路径在本仓库**不存在**（位于 webbuild-kb 侧） |

处置规则：

1. 两个 SKILL 的产物/输入定义改为 GAME_SPEC 目录（P0 执行项）；
2. 单文件 `GAME_TEMPLATE_REQUIREMENTS.md` 降级为**编译视图**：如有消费方需要，由 GAME_SPEC 自动生成（生成器属 P0 可选项），禁止手写维护；
3. SKILL 中的样本引用改为指向 `workspace/game-template/templates/antpixelpuzzle/GAME_SPEC/`，不再引用外部 research 路径。

## 五、MVP 执行计划（P0 → P1 → P2）

### P0：统一模板需求模型（最高优先级，纯文档 + skill 修订，不写构建代码）

| # | 任务 | 产出 | 验收 |
|---|---|---|---|
| P0-1 | GAME_SPEC 确立唯一事实源 | 修订两个 SKILL.md 的产物/输入定义与样本引用 | grep 两个 skill 无「以 GAME_TEMPLATE_REQUIREMENTS.md 为产物/输入」表述；样本路径指向本仓库 GAME_SPEC |
| P0-1.5 | GAME_SPEC 基座完整性审计（评审后新增，详见下方专节） | 独立审计报告 + 补齐后的 REQUIREMENT_TRACEABILITY + FM→MOD 映射统一 | 每条母需求有唯一定义位置与追踪关系；45/46 差异逐条解释；独立 Agent 复核通过 |
| P0-2 | template.json 定稿并落盘 | `templates/antpixelpuzzle/template.json`（§4.1 结构，source 先填 webbuild-kb ref 与实测 sha256） | fingerprint 用脚本对 GAME_SPEC 实算，重复执行结果稳定 |
| P0-3 | variant.json 扩展版本关联 | ocean-puzzle/variant.json 加 `baseTemplateId / baseRequirementsVersion / variantRequirementsVersion` | 与 template.json 的 requirements.version 一致 |
| P0-4 | 六类变化语义写入 skill | game-variant-requirements SKILL 增补语义定义与 variation-model 映射 | 语义表与 §4.3 一致 |
| P0-5 | 目录平移 | antpixelpuzzle → templates/；variants/ 内部结构按 §三（builds/ 不动） | 平移后 GAME_SPEC 路径引用（skill/文档）同步更新 |

P0 完成标志：Agent 从 `catalog`（暂为 template.json + variant.json 两个文件）出发，能回答「基座源码在哪、哪版、需求基座在哪、哪版、变体继承谁」五个问题。

> **P0-1 执行记录（2026-12-11，已评审：主体通过 + 两个修正项，见《2026-12-11-P0-1执行结果评审意见》）**：按评审拆为四个子任务完成。
> - P0-1a：game-template-analysis/SKILL.md —— 产物改为 GAME_SPEC 多文档包（frontmatter/输出约定/阶段一工作流 v0.5），单文件定位为「可编译视图，禁止手写维护」
> - P0-1b：game-variant-requirements/SKILL.md —— 重写为 0.5.0：输入 = GAME_SPEC 包 + variant-brief；新增「基座语义索引」（旧 12 章 → 多文档映射表）；八步推导逐条标注信息来源；遍历基准改为 TRACEABILITY 全量映射与 MODULE_SPEC 头部编号双向核对，对不上记待确认问题不跳过
> - P0-1c：template-requirements-template.md —— 重写为多文档生产规范（目录骨架/MODULE_SPEC 状态标记与章节约定/双 traceability 目录引用规则），文末保留 12 章历史对照
> - P0-1d：README/SPEC_INDEX/模块文档错引修正 —— README 三处 11-/10- 错引与旧命名（functional-modules/FM 文档）、SPEC_INDEX 补 11-traceability 行、10 个 MODULE_SPEC 的 ATOMICITY_AUDIT 错引（10→11）、TRACEABILITY 标题残留编号、SDD/LEVEL_CONFIGURATION 两处旧目录名
> - 路径策略：Skill 与修正均引用当前真实路径 `workspace/game-template/antpixelpuzzle/GAME_SPEC/`（P0-5 迁移时统一更新）
> - 四项验收（含评审后新增的动态验证 3/4）：1/2 通过（grep 语境过滤 + 样本路径实测）；**验收 3 通过（21/21）**：语义索引 15 路径全存在、MOD-* 通配展开 10 模块、ATOMICITY_AUDIT 语义查找在历史样本正确命中 11-traceability（兼容规则生效）、双向核对两源可提取（TRACEABILITY 44 编号 = 显式口径）、不可变约束可定位、variant-brief 存在；**验收 4 通过**：最小推导样本（`_audit/ACCEPTANCE-4-derivation-sample.md`）以 MOD-005 为例产出 10 条继承需求全部落到 REQ-BASE 原子编号（非章节引用），并产出 3 条待确认问题（brief 第 7 条 070/071 是否一并删除、033.4 挂靠、004 三模块联动）
> - 遗留项：TRACEABILITY 归属列与模块内关联的 FM-0xx → MOD-0xx 语义映射（已升级为 P0-1.5 处理）；ATOMICITY_AUDIT 条数口径差 1（同上）（同上）
>
> **P0-1 修正项执行记录（2026-12-11，评审意见问题 1/2）**：
> - 双目录统一标准：四个追踪文件（TRACEABILITY / SOURCE_EVIDENCE / UNRESOLVED_ISSUES / ATOMICITY_AUDIT）新基座一律放 `10-traceability/`；历史样本蚂蚁搬画保留 `11-traceability/` 不迁移；三个文件（analysis SKILL / variant SKILL / 生产规范）改为按文件名语义查找，先查 10 再兼容 11，禁止硬编码目录号
> - 模块路径：variant SKILL 语义索引与推导步骤改用 `02-modules/MOD-*/MODULE_SPEC.md` 通配（从目录名提取 MOD 编号与 slug）

#### P0-1.5：GAME_SPEC 基座完整性审计（评审后新增）

执行方式：**独立审计**——不由原生成流程自我确认；审计 Agent 与复核 Agent 分离，均未参与 GAME_SPEC 生成。

| # | 任务 | 验收 |
|---|---|---|
| A-1 | 建立全部 REQ-BASE 母需求独立清单 | 三源交叉：ATOMICITY_AUDIT / REQUIREMENT_TRACEABILITY / 全部 MODULE_SPEC |
| A-2 | 查缺失、重复、孤立、错误归属 | 每条差异有记录；086 与 011.1、087 与 006.5 的范围重叠给出明确拆分依据或合并建议 |
| A-3 | 对 45/46 差异逐条解释 | 不预设哪个正确；每条差异定位到具体文档与行 |
| A-4 | 补齐 REQUIREMENT_TRACEABILITY | 040~043 拆独立条目；050~053 补四条；080~085 补六条；每行含需求名称、责任模块、实际文档路径、源码证据；全局需求可归全局文档不强制塞进 MOD |
| A-5 | 统一 FM→MOD 映射 | 核对真实职责后替换或标全局需求，禁止机械替换；FM-011→MOD-010 需专项判断（REQ-BASE-003 运行环境 vs 外联平台能力归属） |
| A-6 | 第二个独立 Agent 复核 | 复核结论与主审计分歧点逐条列出，由 Owner 裁决 |

验收门槛：每条母需求都有唯一、明确的定义位置和追踪关系；合并或删除必须有理由，不能静默丢弃。

> **P0-1.5 执行记录（2026-12-11，待 Owner 裁决遗留项）**：
> - 主审计：`GAME_SPEC/_audit/REQUIREMENT_AUDIT_REPORT.md`（独立 Agent 1，383 行）。独立清单 46 个唯一母编号；差异四类：缺失 13 行（040-043 合并行 + 050-053/080-085 空段）、重复/冲突 6 组、孤立 7 完全 + 7 半孤立（含 4 死锚）、错误归属/陈旧引用 11 项
> - **45/46 最终口径**：显式编号 44 条（001-085）+ 审计补编 086/087 = 全包 46；「45」为口径噪声弃用，后续文档不得再出现
> - 独立复核：`GAME_SPEC/_audit/REQUIREMENT_AUDIT_REVIEW.md`（独立 Agent 2，独立重建清单与主审计差集为空）。五项关键结论全部成立；分歧 4 项已采纳修正（073 三处承载主责 MOD-007、DOCUMENT_AUDIT 表内合计 46 非 47、022 挂 GAME_RULES §1/§7、FM 残留 28 次）
> - A-4 已落实：REQUIREMENT_TRACEABILITY.md 按目标形态补齐（040-043 拆四行/050-053 补四行/080-085 补六行/012-013 幽灵行删除并标注/FM 全部消除/旧目录名全部替换），086/087 暂不入表待裁决
> - A-5 已落实：FM-001~010 → MOD-001~010（FM-004 拆分：061 归 04-ui-design 全局、062 归全局+MOD-004）；FM-011 专项：REQ-BASE-003 归全局 00-overview 不归 MOD-010（定义处唯一在 GAME_OVERVIEW，MOD-010 头部仅声明 070-073）
> - **待 Owner 裁决（H1~H12，见审计报告第七节）**，关键五项：①086 撤销并入 011.1；②087 归属主责三选一+补定义；③033.4 并入 011.3；④SDD_DATA_MODEL 等 13 存根文件扩写（040-042 死锚根治）；⑤FOODS 行号三源不一致需源码权威重测
> - P0-2 前置条件已满足：TRACEABILITY 内容稳定后即可冻结 GAME_SPEC fingerprint（fingerprint 计算范围含 _audit 与否需 Owner 确认，建议排除 _audit 工作区）
>
> **P0-2 执行记录（2026-12-11，已按 Owner 裁决执行）**：
> - Owner 裁决：fingerprint 排除 `_audit/`，并固化为长期规范；源码物理迁入提前落地
> - 指纹算法 game-spec-fingerprint-v1 实现完成（spec-fingerprint.mjs），三项测试全过 + --verify 校验
> - GAME_SPEC fingerprint = `8f0ae5e4…`（58 文件纳入 / 4 排除：_audit 3 个 + DOCUMENT_AUDIT.md）；manifest 写入 `_audit/fingerprint-manifest.json`，status=provisional
> - 源码迁入：`antpixelpuzzle/source/`（246 文件 / 9.8MB，与 webbuild-kb 源逐件 SHA256 一致），source 哈希 `559a94ca…` 已登记
> - `template.json` 已创建（provisional，requirements.version=0.5，provisionalReasons 列 H1~H9/H12 十项）；裁决完成后重算指纹并升 frozen
> - 路径说明：template.json 建在当前真实路径 `antpixelpuzzle/template.json`，P0-5 目录平移时随目录整体迁移

### P1：打通源码访问（脚本参数化，源码不迁移）

| # | 任务 | 产出 | 验收 |
|---|---|---|---|
| P1-1 | 三脚本参数化 | build-variant / validate-variant / replay-solved 支持 `--base-dir / --variant / --output`，REPO 推导改为从 template.json 解析 | 用 `--base-dir` 指向 webbuild-kb 源码目录，replay-solved 在本仓库跑通（60 关解回放全过） |
| P1-2 | SERVE 依赖降级 | 浏览器验证层改为可选（无 playwright 时静态校验 + 解回放，警告降级） | 无 playwright 环境下 validate-variant 退出码语义正确（静态项过=0，硬失败≠0） |
| P1-3 | build-meta 重构 | 按 §4.4 字段生成，废弃 baseDir | 新 build-meta 含三类指纹；不含需求语义内容 |

P1 完成标志：`node .pi/game-spec/game-template-analysis/scripts/validate-variant.mjs --base-dir <webbuild-kb 路径> --variant ocean-puzzle` 在本仓库可执行并出验收报告。

### P2：验证完整变体生产链（核心）

前置：补齐第三个 skill `game-variant-implementation`（SKILL.md + 工作流：读 VARIANT_REQUIREMENTS + TRACEABILITY → 按模块改源码 → 输出实现报告与文件级 diff）。

**实验 A：Ocean Puzzle 基础闭环（验证继承与替换）**

| 环节 | 内容 |
|---|---|
| 输入 | 蚂蚁搬画源码（webbuild-kb）+ GAME_SPEC |
| 需求 | 现有 variant-brief.md（海洋主题完整化）→ 走 game-variant-requirements 产出 VARIANT_REQUIREMENTS.md + TRACEABILITY.md（当前这步是缺失的：现有变体直接从 variant-brief 跳到了实现，没有变体需求文档） |
| 实现 | 用现有 variant.json 配置经 build-variant 生成（保留既有 GTA 链路），同时按 VARIANT_REQUIREMENTS 核对 |
| 验收 | ① VARIANT_REQUIREMENTS 覆盖 brief 全部诉求且 Self-contained；② TRACEABILITY 每条变体需求可溯到基座需求；③ 构建产物过 validate-variant（解回放 60 关全过）；④ 原有玩法/交互/存档键替换正确（现有 solution.json 指纹核对） |

**实验 B：玩法逻辑变化（验证需求推导与代码修改，关键实验）**

| 环节 | 内容 |
|---|---|
| 输入 | 同一基座；一项改变原有玩法规则的需求（候选方向：连击计分 / 步数限制 / 道具系统——执行时定一项，写入 mechSwitches 使其非空） |
| 需求 | game-variant-requirements 产出含「修改」类条目（带基座需求引用 + 影响面分析）的变体需求 |
| 实现 | game-variant-implementation 按需求修改原始源码（不许直接改产物） |
| 验收 | ① 修改条目逐条落地（实现报告对照）；② 未修改模块回归通过（解回放 + 静态校验）；③ 文件级 diff 范围与需求声明的影响面一致（无越界改动） |

两实验全过 → 生产链初步可行性成立；之后再进 P3（provenance / catalog / mechanics）。

## 六、不做清单（本期明确不做）

1. 源码物理迁入模板目录（逻辑自包含优先；独立交付/离线构建需求出现再做）；
2. mechanics 机制抽象包（两款游戏复用同一机制后再抽）；
3. catalog 服务化 / 目录 API（静态 JSON 够用）；
4. game-edits 式文件覆盖作为变体表达（仅作为实现 diff 的审计参考）;
5. OpenGame 的发布/广告/i18n 多语言/主题 AI 重绘链路；
6. 不动麻将知识库域（rulebook/packages/apps 全部不涉及，本计划只在 game-template 与 .pi/game-spec 范围内）。

## 七、风险与约束

1. **License**：opengame 只读参考（REF-017，Apache 2.0），本计划全部为方法论提炼；蚂蚁搬画源码与素材的版权状态在 P3 provenance 中如实标注（reverse-extracted + rights 如实），此前 GAME_SPEC 已有证据分级（A/B/C）沿用。
2. **webbuild-kb 依赖**：P1 期间源码仍在 webbuild-kb，构建依赖该仓库存在；若 webbuild-kb 变动，template.json 的 source.sha256 校验会失败——这正是指纹机制要暴露的，不是缺陷。
3. **实验 B 的不确定性**：AI 修改游戏逻辑的正确性没有先例保证，实验 B 允许失败，失败结论（哪类需求 AI 改不动）本身就是 P2 的产出。
4. **skill 修订的兼容性**：game-template-analysis 的工作流（九步）与 game-variant-requirements 的八步推导不变，P0 只改产物/输入定义与引用，不重写方法学。

## 八、引用

- 评审意见：`dev-docs/design/2026-12-11-opengame模板管理分析与game-template管理借鉴评审意见.md`（六项事实引用已全部实测核实属实）
- 前置调研：`dev-docs/research/2026-12-11-opengame模板管理分析与game-template管理借鉴.md`（第 2 版）
- OpenGame 参考：`thirdparties/opengame`（@ `0394c78`，Apache 2.0，REF-017）——game.json / provenance.json / mechanics/ / game-edits / skills-v2/game
- 移植背景：`dev-docs/progress-result/2026-12-10-GameSpec-Skill交付文件.md`
- 现状锚点：`workspace/game-template/antpixelpuzzle/GAME_SPEC/README.md:37`（单文件重定位声明）、`builds/ocean-puzzle/build-meta.json`（baseDir 悬空）、`.pi/game-spec/`（两 skill 单文件引用）
