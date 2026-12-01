---
name: release-delivery
version: 2.0.0
display_name: 工作台 exe 交付
display_name_en: Workbench EXE Delivery
description: >
  Build the workbench as a single-file Bun exe and deliver it into a target skill's tools directory, then prove it runs from that location. Use when shipping the workbench as a callable tool, refreshing the delivered exe, or verifying a delivery landed.
description_zh: >-
  把工作台打成 Bun 单文件 exe 交付到目标 skill 的 tools 目录，并从交付位置实跑验证它能用。适用场景：把工作台当工具交付给别人、刷新已交付的 exe、确认改动有没有进到交付物里。
description_en: >-
  Build the workbench as a single-file Bun exe, place it in a target skill's tools directory, and verify it runs from that location. Use when shipping the workbench as a callable tool, refreshing a delivered exe, or confirming a change landed in the delivered artifact.
---

# 工作台 exe 交付

## Capability

这个 Skill 提供「把工作台打包成单文件 exe 并交付到目标 skill 的 tools 目录，再证明交付物能跑」的能力。

产出三样：目标目录里的 `rule-studio.exe` + `VERSION.txt`、一份**从目标位置实跑**的验证结论、目标工程里待提交/已推送的记录。**没有从交付位置跑过、或没进目标工程版本库，就不算交付完成。**

## When to Use

- 把工作台交给别的 skill / 别的项目当工具用
- 刷新已交付的 `rule-studio.exe`（代码改完要让对方拿到新版）
- 怀疑对方那边的 exe 是旧版本
- 说「交付 exe」「更新 tools 里的工具」「打一版给对方」

**不再用于**：交付源码目录到 `preview/`。源码交付脚本 `scripts/deliver.mjs` 仍存在，但不属于本 Skill 的产出路径。

## Capability Boundary

负责：

- 调 `build-desktop` 打出 Bun 单文件 exe（不做重复实现）
- 停掉目标目录里正在运行的旧 exe（按可执行文件路径核实，不按端口/名字猜）
- 复制到目标 `tools/rule-studio.exe`（稳定名）+ 写 `VERSION.txt`（版本/源提交/sha256）
- **在目标目录启动该 exe** 并验证关键路由
- 在目标工程里 add / commit（推送按用户意愿）

不负责：

- 改业务代码、修测试（发现失败只报告）
- 在本仓库提交（那是开发流程）
- 决定目标目录（默认值写死在本 Skill，换目标用 `--target`）
- 代码签名、发版公告、打 tag

## Inputs

| 输入 | 必需 | 说明 |
| --- | --- | --- |
| 工作区根 | 是 | `RULE_STUDIO_WORKSPACE`，内嵌知识库来源；`--skip-build` 时可省 |
| 目标目录 | 否 | 默认 `E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/tools` |
| 是否重新打包 | 否 | 默认重新打；`--skip-build` 复用 `build/bun/` 里最新的 exe |

## Outputs

| 产物 | 位置 |
| --- | --- |
| 交付工具 | `<目标目录>/rule-studio.exe`（稳定名，供 skill 调用） |
| 版本说明 | `<目标目录>/VERSION.txt`（version / source_commit / built_at / sha256 / 启动方式） |
| 打包产物 | `build/bun/RuleStudio-<ver>-win-x64.exe`（本仓库，已 gitignore） |

## 主流程

```bash
export RULE_STUDIO_WORKSPACE="E:/KBWorkspaces/mahjong"

# 一条命令：打包 → 停旧进程 → 复制 → 从目标位置冒烟验证
node .pi/skills/release-delivery/scripts/deliver-exe.mjs

# 复用上次产物（只换交付，不重新打包）
node .pi/skills/release-delivery/scripts/deliver-exe.mjs --skip-build

# 换目标目录
node .pi/skills/release-delivery/scripts/deliver-exe.mjs --target <目录>
```

脚本五步：

1. **检查目标**：目录存在（缺则创建，父目录必须在）、在 git 工程内、未被 gitignore
2. **打包**：调 `.pi/skills/build-desktop/scripts/build-desktop.mjs`（默认 Bun 形态）→ 取 `build/bun/` 最新 exe
3. **停旧进程**：只停「`ExecutablePath` 落在目标目录内」的进程——不按端口号或进程名猜（同构工作台会占相邻端口）
4. **复制 + 版本说明**：`rule-studio.exe` + `VERSION.txt`
5. **从目标位置冒烟**：起 `rule-studio.exe --no-open --port <随机>`（数据用目标内临时目录），验证
   `/api/onboarding`、`/workbench`、`/chat-widget/chat-lib.js`、`/api/doc/hangzhou` 全 200，然后杀掉进程并清临时数据

然后按脚本末尾打印的命令在目标工程提交：

```bash
git -C <目标工程> add <tools 相对路径>
git -C <目标工程> commit -m "chore(tools): 同步 rule-studio.exe v<版本>"
git -C <目标工程> push     # 用户要求推送时才推
```


## flavor：mahjong / xspec

| | mahjong（默认） | xspec |
| --- | --- | --- |
| 环境 | `RULE_STUDIO_WORKSPACE` | `XSPEC_PROJECT_ROOT` |
| 取产物 | `build/bun/` | `build/xspec-bun/` |
| 启动附加参数 | 无 | `--project-root <项目根>` |
| 就绪探针 | `/api/onboarding` | `/api/xspec/intake/library` |
| 冒烟断言 | `/workbench`、`/chat-widget/chat-lib.js`、`/api/doc/hangzhou` | `/intake`、`/api/xspec/intake/library`、`/api/xspec/intake/atoms?game=通用基座` |
| VERSION.txt | 基础字段 | 额外 `product` / `knowledge_mode` / `project_root_contract` / `project_root` / `skill_revision` |

```bash
XSPEC_PROJECT_ROOT="E:/WorkProjects/xc-spec-clarify"   node .pi/skills/release-delivery/scripts/deliver-exe.mjs --flavor xspec
```

交付到目标 `tools/` 后仍叫 `rule-studio.exe`（稳定名），版本与契约全在 `VERSION.txt` 里，
其中 `knowledge_mode: direct-project-read` 说明知识库不在包内、运行时直读项目根。

## 硬性规则

1. **验证必须在目标位置跑**。跑 `build/bun/` 里那份不算交付验证——两处文件的差别正是本 Skill 要排除的风险。
2. **exe 用稳定名 `rule-studio.exe`**。带版本号的文件名会让调用方每次都要改路径；版本信息放 `VERSION.txt` 的 `version` / `sha256`。
3. **打包不能在本 Skill 里重写**。一律调 `build-desktop`，它带环境镜像、体积校验、冒烟。
4. **停进程只按可执行文件路径**。`netstat` 找到的端口可能是别的同构工作台；进程名可能撞名。
5. **冒烟数据用临时目录**（`RULE_STUDIO_DATA`），绝不写用户真实数据 `%LOCALAPPDATA%/RuleStudio`。
6. **目标目录不能是 git 仓库根或包含 `.git` 的工程根**；被 gitignore 的目录直接判失败（提交为空等于没交付）。
7. **不 `push --force`、不替目标工程提交别人的改动**。目标工程有其它未提交改动时，只 add tools 路径。

## Verification Gate

以下视同未交付：

- 只在 `build/bun/` 跑过，没从目标目录启动交付文件
- `/chat-widget/chat-lib.js` 404（静态资源没进包——页面能开但组件全丢，只有单独请求才发现）
- `/api/doc/hangzhou` 404（内嵌知识库没解出来）
- 目标目录被 gitignore，或目标工程提交为空
- 交付后目标目录里留下 `.smoke-data` 等临时产物
- 报告「已交付」但目标工程没有对应 commit

## Error Policy

- 打包失败（含 `EPERM: failed to move executable`）：**先查是不是有旧 exe 还在运行**占着 `build/bun/`，按路径杀掉后重跑；不要改用别的输出目录绕过。
- 目标目录不存在且父目录也不存在：停止，回报疑似路径写错（不递归造目录）。
- 冒烟失败：贴出 exe 的 stderr 摘要与最小复现命令，交回用户；不改业务代码。
- 复制中途失败：删除半成品 `rule-studio.exe` 后重跑，不留半写状态。
- 不清理本仓库：禁止 `rm -rf` 仓库内路径（`build/` 由打包脚本自己管）。

## Completion

同时满足才算完成：

1. `<目标目录>/rule-studio.exe` 存在，`VERSION.txt` 的 sha256 与文件一致
2. 从目标目录启动该 exe，四项检查全 200，且进程已退出、无临时数据残留
3. 目标工程已 commit（推送与否按用户要求报告实际状态）

## References

- 打包实现：`.pi/skills/build-desktop/SKILL.md`、`references/build-flow.md`（两种形态、失败诊断）
- 交付脚本：`scripts/deliver-exe.mjs`
- 目标工程：`E:/WorkProjects/xc-spec-clarify`（branch `main`），交付路径 `.opencode/skills/xspec-structure-diff/tools`（未被 ignore，已在版本库内）
- 旧源码交付脚本（本 Skill 不再走）：`scripts/deliver.mjs`
