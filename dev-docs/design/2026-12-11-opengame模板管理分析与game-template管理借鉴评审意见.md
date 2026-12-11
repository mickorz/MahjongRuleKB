# 评审意见：《OpenGame 游戏模板管理分析 & workspace/game-template 管理借鉴》

> 评审日期：2026-12-11
> 被评审文档：`dev-docs/research/2026-12-11-opengame模板管理分析与game-template管理借鉴.md`（commit `26ac023`）
> 评审性质：架构方向评审 + 实施计划重排

---

我看完了这份《OpenGame 模板管理分析与 game-template 管理借鉴》。

先说结论：这份调研质量不错，OpenGame 的分析也有价值，但我认为目前提出的改造方案还没有完全抓住你真正想验证的核心问题。

它主要解决的是：
- 游戏模板如何组织和管理。
- 基座源码如何自包含。
- 游戏变体如何通过配置和文件覆盖生成。
- 如何管理模板元数据、版权溯源和回归测试。

但结合你之前明确调整过的方向，你真正想验证的是一条更重要的生产链：

## 你要验证的游戏变体生产链

```
原始游戏源码 + 游戏运行表现
        │
        │  输入：已有游戏及其代码
        ▼
游戏逆向分析 Skill
        │
        ▼
游戏模板需求基座文档
（描述游戏模块、机制、交互、资源、规则及实现约束）
        │
        │  基座需求 + 变体需求分析
        ▼
变体需求文档
（明确保留、替换、新增、删除和调整的内容）
        │
        ▼
变体代码生成 Skill
        │
        ▼
新的可运行游戏
（基于原始源码和变体需求完成修改）
```

这里最重要的是：**游戏模板需求基座是核心资产，源码是实现载体，变体需求文档是连接两者的桥梁。**

OpenGame 的模板管理方式可以借鉴，但不能直接把它的游戏文件 Remix 模式当成你的核心架构。

## 一、这份调研哪些地方值得保留？

我认为有四个设计值得借鉴。

| OpenGame 设计 | 我的评价 | 建议 |
|---|---|---|
| 目录即目录册 | 很好 | 保留 |
| game.json 模板卡 | 很好 | 裁剪后采用 |
| provenance.json 文件溯源 | 有价值 | 保留，但调整字段 |
| game-edits 基线覆盖 | 有价值，但用途不同 | 作为实现产物管理，不作为需求模型 |
| mechanics 机制抽象包 | 有长期价值 | 暂缓 |
| catalog-service 目录服务 | 当前没有必要 | 暂缓 |
| resolve.mjs 独立解析器 | 适合确定性机制测试 | 不作为当前主线 |

### 1. 目录即目录册：值得借鉴

OpenGame 的思路是一个游戏对应一个独立目录。

这个思路很适合你的场景，因为以后可能会有：
- 一个基础游戏模板。
- 多个不同主题的变体。
- 多套变体需求文档。
- 多个不同版本的源码。
- 每个变体独立的构建和验收记录。

但我建议不要照搬 OpenGame 的目录字段，而是让目录首先表达**模板与需求之间的关系**。

例如：

```
game-template/
├── catalog.json
│
├── templates/
│   └── antpixelpuzzle/
│       ├── template.json
│       ├── GAME_SPEC/
│       ├── provenance.json
│       └── source/
│
└── variants/
    └── ocean-puzzle/
        ├── variant-brief.md
        ├── VARIANT_REQUIREMENTS.md
        ├── TRACEABILITY.md
        ├── implementation/
        └── build-meta.json
```

这里最重要的不是目录结构，而是：
- template.json 知道自己对应哪个源码和需求基座。
- VARIANT_REQUIREMENTS.md 知道自己继承哪个基座。
- TRACEABILITY.md 能追踪变体需求来自哪里。
- build-meta.json 能知道最终程序是基于哪个源码版本生成的。

这比单纯管理游戏文件更重要。

### 2. provenance.json：值得保留，但要修改

文件级 SHA256 和版权来源记录是有价值的。

不过文档中有一个设计问题：

它定义的 origin 枚举是：
- original-authored
- original-generated-ai
- open-source-licensed

后面又提出把逆向分析产物标记为 reverse-engineered。

这两个定义不一致。

而且，**文件来源、版权状态和分析证据可信度是三个不同概念**。

我建议拆成：

| 字段 | 表达内容 |
|---|---|
| origin | 原创、AI 生成、第三方、逆向提取 |
| rights | MIT、Apache、未知、授权等 |
| evidence | 源码位置、代码版本、运行时验证证据 |
| sha256 | 文件完整性指纹 |

这样既能管理源码，也能管理 AI 生成资产和逆向分析文档。

### 3. mechanics 机制包：先不做

OpenGame 把具体游戏的玩法抽象为独立机制包，这个设计很有价值。

但它解决的是：同一种玩法机制能否脱离原游戏，在其他游戏中独立复用和验证。

你当前要解决的却是：能否把一款现有游戏理解清楚，形成需求基座，再根据新的产品需求生成另一款游戏。

两者不是同一个问题。

建议等至少有两款游戏真正复用了相同机制，再考虑抽取 mechanics。

## 二、我认为这份方案有六个需要修正的问题

### 问题 1：把源码迁移当成了当前最大的任务

文档指出：workspace/game-template/antpixelpuzzle/ 目前只有 GAME_SPEC，没有游戏源码。

我核对了 GitHub 当前 main：antpixelpuzzle 当前目录、build-meta.json，确实如此。build-meta.json 中的 baseDir 仍然指向 `workspace\game-clone\standalone\antpixelpuzzle`。

所以，现有构建链不能在当前仓库独立运行，这个判断是正确的。

但是，我不建议马上把整个源码复制到 MahjongRuleKB。

因为这里有两个不同的问题：

| 问题 | 解决方案 |
|---|---|
| 源码是否能够被 Agent 找到 | 提供稳定的 sourceRef |
| 源码是否能够被构建工具使用 | 提供可配置的 baseDir |

例如：

```bash
node build-variant.mjs \
  --base-dir <游戏源码目录> \
  --variant ocean-puzzle \
  --output <输出目录>
```

再通过 template.json 记录源码版本和指纹。

这样无论源码位于 webbuild-kb、独立 Git 仓库，还是本地工作区，都可以复用同一套 Skill。

**自包含应该是逻辑上的可复现，不一定要求物理上复制所有源码。**

只有当你需要独立交付、归档或离线构建时，再考虑把源码打包进模板目录。

### 问题 2：game-edits 不能替代变体需求模型

这是我认为最重要的架构问题。

OpenGame 的 game-edits 核心是：

```
基座文件 + 覆盖文件 + 删除文件 = 变体文件
```

这是一个**文件级差异管理模型**。

但你的变体需求可能是：

| 变化类型 | 例子 |
|---|---|
| 保留 | 原有核心玩法不变 |
| 配置化 | 调整游戏时间、速度、难度 |
| 替换 | 原有美术替换成海洋主题 |
| 扩展 | 新增一个游戏道具 |
| 修改 | 修改原有消除规则 |
| 删除 | 删除原有某个游戏模块 |

这里存在一个本质区别：

**game-edits 知道哪些文件发生了变化，却不一定知道为什么变化、对应哪条产品需求、原有功能是否应该保留。**

AI 代码生成需要的是后者。

因此我建议：
- 变体需求文档负责描述语义变化。
- 需求追踪矩阵负责记录需求与基座的对应关系。
- 代码生成器根据需求和源码生成程序。
- 最终可以生成文件级 diff，作为实现结果的审计记录。

不要反过来，让文件覆盖结构决定变体需求。

### 问题 3：template.json 缺少最重要的信息

文档提出的字段（id/title/description/genre/status）更多是游戏目录的展示信息。

但对于 AI Agent，最重要的应该是：
1. 基座源码在哪里？
2. 当前源码对应哪个版本？
3. 需求基座在哪里？
4. 需求基座对应哪个版本？
5. 使用什么引擎分析和修改？
6. 有哪些可变边界？

我建议至少增加：

```json
{
  "schemaVersion": 1,
  "id": "antpixelpuzzle",
  "version": "1.0.0",
  "engineProfile": "canvas-inline",
  "source": { "path": "...", "revision": "...", "sha256": "..." },
  "requirements": { "path": "GAME_SPEC/", "version": "0.5", "fingerprint": "..." },
  "status": "experimental"
}
```

这里 **requirements 应该是一等公民**，而不是普通的文档路径。

### 问题 4：缺少变体需求文档的版本关联

你现在的 variant.json 已经有主题、i18n、dailyPools 等配置。

但是它不应该承担完整变体需求的职责。

Ocean Puzzle 应该明确：

```
baseTemplateId: antpixelpuzzle
baseRequirementsVersion: 0.5
variantRequirementsVersion: 1.0
```

这样基座需求发生变化时，就能知道哪些变体可能受到影响。

特别是基座的模块结构或不可变约束发生变化时，不能让旧变体不知情地继续使用新基座。

### 问题 5：build-meta.json 不应该承载所有变体差异

文档建议在 build-meta.json 中增加 removed。

我认为需要区分：
- 需求层删除：记录在变体需求文档。
- 实现层删除：记录在实现变更清单。
- 构建层文件删除：记录在构建产物清单。

build-meta.json 应该主要负责**构建事实**：

```
baseSourceFingerprint
baseRequirementsFingerprint
variantRequirementsFingerprint
implementationCommit
outputFingerprint
buildTimestamp
```

不要把需求语义、代码修改记录和构建结果全部混在一起。

### 问题 6：需求基座文档的事实源还没有统一

我额外核对了两个 Skill：game-template-analysis、game-variant-requirements。

发现一个需要优先解决的问题：

GAME_SPEC/README.md 说明，历史的单文件 GAME_TEMPLATE_REQUIREMENTS.md 已经被重新组织到多文档结构中。

但目前 game-template-analysis 仍然把 GAME_TEMPLATE_REQUIREMENTS.md 作为需求基座产物，而 game-variant-requirements 也把这个单文件作为输入。

这意味着现在有两种可能的事实源：
- 57 个文档组成的 GAME_SPEC。
- 单文件 GAME_TEMPLATE_REQUIREMENTS.md。

必须明确两者的关系。

我的建议是：**以多文档 GAME_SPEC 为唯一事实源，单文件需求基座如果仍有必要，就由它自动编译生成，不允许两套文档独立维护。**

否则后面 Agent 很容易读取到不同版本的需求。

另外，文档引用的 `dev-docs/research/game-template/` 样本路径，我在当前 main 中没有找到，建议确认它们究竟是外部仓库样本，还是尚未迁入的产物。

## 三、我建议重新安排实施优先级

我不建议完全推翻这份方案，而是调整它的实施顺序。

### 建议的四个实施阶段

**1. P0：统一模板需求模型（最高优先级）**
- 明确 GAME_SPEC 是唯一事实源。
- 明确 template.json 的数据结构。
- 明确基座需求、变体需求、源码之间的引用关系。
- 统一继承、修改、替换、扩展、删除的语义。

**2. P1：打通源码访问**
- 不强制迁移所有源码。
- 修改三个脚本的硬编码路径。
- 支持通过模板 ID 找到对应源码。
- 支持固定源码版本和指纹。

**3. P2：验证完整的变体生产链（核心验证目标）**
- game-template-analysis：源码 → 需求基座。
- game-variant-requirements：基座 + 原始需求 → 完整变体需求。
- game-variant-implementation：变体需求 + 原始源码 → 新程序。
- 自动生成需求追踪和实现报告。

**4. P3：完善模板管理**
- provenance.json。
- catalog.json。
- 文件级差异记录。
- mechanics 机制包。
- 目录服务化。

## 四、最值得做的事情：先验证完整闭环

我建议继续使用蚂蚁搬画 → Ocean Puzzle 作为第一组实验。

但需要注意：目前 Ocean Puzzle 的变体主要是主题、颜色、文案、素材和数据替换，mechSwitches 还是空的。

它可以验证：
- 基座需求是否完整。
- 变体需求能否正确继承。
- 主题和资源替换能否落地。
- 原有玩法是否被保留。

但它还不能充分证明 AI 能够根据需求修改原有游戏逻辑。

所以建议分两轮。

### 实验 A：Ocean Puzzle（基础验证，主要验证继承和替换）

- 输入：蚂蚁搬画源码 + GAME_SPEC。
- 输入：Ocean Puzzle 产品需求。
- 输出：完整 Ocean Puzzle 变体需求。
- 执行：生成海洋主题游戏。
- 验证：原有玩法、交互、存档等是否正确保留。

### 实验 B：增加一项玩法逻辑变化（关键验证，主要验证需求推导和代码修改）

- 输入：同一基座。
- 输入：一个改变原有玩法规则的变体需求。
- 输出：明确的修改需求及验收标准。
- 执行：AI 根据需求修改原始源码。
- 验证：修改是否准确，未修改的模块是否受到影响。

不需要重新做大量关卡生成实验，也不需要先抽象一套通用机制引擎。

这两个实验通过后，才能比较有把握地说，你的游戏模板生产链具备了初步可行性。

## 五、我建议最终采用的核心架构

可以把整个系统分成四层：

```
第一层：Template Registry（模板管理层）
        template.json / catalog.json / provenance.json

第二层：Requirement Knowledge（最核心的知识资产）
        GAME_SPEC / VARIANT_REQUIREMENTS / TRACEABILITY

第三层：Agent Skills（生产能力）
        game-template-analysis / game-variant-requirements / game-variant-implementation

第四层：Build & Verification（交付能力）
        源码修改 / 构建 / 自动测试 / 需求追踪 / 运行验证
```

这里要特别强调：
- Template Registry 不负责理解游戏。
- Requirement Knowledge 不负责执行代码。
- Agent Skills 负责把知识转化为生产行为。
- Build & Verification 负责证明最终程序符合需求。

这四层应该保持相对独立，后续才能迁移到其他游戏项目。

## 六、最终评审结论

| 评审项目 | 结论 |
|---|---|
| OpenGame 调研 | 通过 |
| 目录与元数据设计 | 建议采用 |
| 文件级溯源 | 建议采用 |
| 基线差异覆盖 | 调整定位 |
| 机制抽象包 | 暂缓 |
| 当前三阶段实施计划 | 需要调整 |
| 需求驱动的变体代码生成 | 需要补齐 |

我的核心建议：**不要让这个项目变成另一个游戏模板管理平台。**

你真正想建立的是一套：从现有游戏源码自动提取需求基座，再根据新产品需求生成完整变体规格，最后由 AI 根据规格和源码生产新游戏的工作流。

OpenGame 负责给你提供模板管理的参考方法，但你的核心竞争力应该在需求理解、需求继承、变体推导和代码实现这几个环节。

下一步我建议先修改这份调研文档，形成一份 **Game Template Factory 架构设计与 MVP 执行计划 v1.0**，把 P0～P2 的闭环验证作为第一阶段，不急着实施完整的模板管理基础设施。
