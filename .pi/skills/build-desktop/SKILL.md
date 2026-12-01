---
name: build-desktop
version: 2.0.0
display_name: 桌面端打包
display_name_en: Desktop Build and Packaging
description: >
  Package the workbench as a desktop deliverable in two forms, defaulting to a single-file Bun exe (local server + default browser, no install), with Electron NSIS installer kept as an alternative. Use when the user asks to rebuild the desktop app, ship an exe, refresh dist, or verify a code change landed in the packaged build.
description_zh: >-
  把工作台打成桌面交付物，默认出 Bun 单文件 exe（本地服务 + 默认浏览器打开，免安装），同时保留 Electron NSIS 安装版。适用场景：重新打包、出 exe、刷新 dist、确认改动有没有进包。
description_en: >-
  Package the workbench into desktop deliverables, defaulting to a single-file Bun exe (local server opened in the default browser, no install) with the Electron NSIS installer kept as an alternative. Use when asked to rebuild the desktop app, produce an exe, refresh dist, or verify a change landed in the packaged build.
---

# 桌面端打包

## Capability

这个 Skill 提供「把仓库里的工作台打成可分发桌面产物并证明它能跑」的能力，当用户要求打包、出 exe、重打、刷新 dist 时触发。

**默认形态是 Bun 单文件 exe**（一个 87MB 文件，双击即用，无需安装）。Electron 安装版作为备选形态保留（需要原生窗口与菜单时才用）。

产出：编译产物 + 一份实际跑过的冒烟结论。**只跑通 build 没验证产物的，不算打包完成。**

## When to Use

- 用户说「打包」「出个 exe」「重打客户端」「刷新 dist」
- 改了 `apps/` 或 `packages/` 之后，要让桌面端带上新功能
- 怀疑 dist 里的 exe 是旧版本
- 首次在新机器/新克隆上打包

## 两种形态怎么选

| | **Bun 单文件（默认）** | Electron 安装版（`--electron`） |
| --- | --- | --- |
| 产物 | `build/bun/RuleStudio-<ver>-win-x64.exe` | `build/electron/RuleStudio-<ver>-win-x64.exe` |
| 体积 | **~87 MB（单文件）** | ~95 MB 安装包（装完 ~308 MB） |
| 安装 | 不需要 | 需要（NSIS，可选目录/快捷方式） |
| 界面 | 默认浏览器标签页 | 原生窗口 1440×900 + 菜单 |
| 数据目录 | `%LOCALAPPDATA%/RuleStudio` | `%APPDATA%/mahjong-rule-studio-desktop` |
| 适用 | 分发、给同事试用、零环境要求 | 需要窗口/菜单/绿色版数据随目录 |

两者数据**互不共享**，可并存。切换形态不改业务代码。

## Inputs

| 输入 | 必需 | 说明 |
| --- | --- | --- |
| 工作区根 | 是 | `RULE_STUDIO_WORKSPACE`，含 `workspace.json`；内嵌知识库从这里取 |
| 形态 | 否 | 默认 bun；`--electron` 出安装版；`--both` 两种都出 |
| 版本号 | 否 | 取自 `apps/desktop/package.json` 的 `version`，决定产物文件名 |

## Outputs

| 产物 | 位置 |
| --- | --- |
| Bun 单文件 exe | `build/bun/RuleStudio-<version>-win-x64.exe` |
| Electron 安装包 | `build/electron/RuleStudio-<version>-win-x64.exe` |
| Electron 免安装目录 | `build/electron/win-unpacked/`（含 `portable.txt` 绿色版标记） |
| 打包中间产物 | `apps/desktop/assets/`（Bun 用）、`apps/desktop/out/`（Electron 用） |

> 两种形态的**最终产物统一放仓库根 `build/`**（`build/bun/`、`build/electron/`，已 gitignore）。分目录是为了避免两种形态同名 `RuleStudio-<ver>-win-x64.exe` 互相覆盖。

以上目录均在 `.gitignore` 中，不进仓库。

## Routing

| 意图 | 命令 |
| --- | --- |
| 打包（默认 Bun 单文件） | `node .pi/skills/build-desktop/scripts/build-desktop.mjs` |
| 出 Electron 安装版 | 追加 `--electron` |
| 两种都出 | 追加 `--both` |
| Electron 只出免安装目录（快速验结构） | 追加 `--dir` |
| 只预检不构建 | 追加 `--dry-run` |
| 打包失败要定位原因 | `references/build-flow.md` 的「失败诊断」表 |
| 确认改动是否进包 | 「验证改动是否进包」小节 |

## 主流程

```bash
export RULE_STUDIO_WORKSPACE="E:/KBWorkspaces/mahjong"
node .pi/skills/build-desktop/scripts/build-desktop.mjs            # 默认：Bun 单文件
node .pi/skills/build-desktop/scripts/build-desktop.mjs --both     # 再加 Electron 安装版
```

脚本固定顺序，任一步失败即中止并给出该步修法（细节见 `references/build-flow.md`）：

**Bun 形态（4 步）**
1. 预检（工作区、预构建静态资源、bun 可用）
2. 准备 `apps/desktop/assets/`：两张 widget 静态资源 + `kb-default.zip`（工作区数据，排除 `.rule-studio`）
3. `bun build --compile --target=bun-windows-x64` 出单文件
4. 冒烟：跑**编译产物**（`--no-open --port N`），检查 `/api/onboarding`、`/workbench`、静态组件、`/api/doc/hangzhou`

**Electron 形态（5 步）**
1. 预检（加查 `node_modules` 与 Electron 二进制）
2. `node apps/desktop/build-server.mjs`（服务 bundle + `out/kb-default`）
3. `electron-builder --win nsis`
4. 校验产物体积与 `resources/` 内容，写 `portable.txt` 绿色版标记
5. 冒烟：跑 `dist/win-unpacked/resources/server/index.mjs`

## 硬性规则

1. **必须验证打包产物，不能只信 build 成功**。冒烟跑的是 `build/bun/` 的 exe 或 `build/electron/win-unpacked/resources/` 里那份，不是源码——这是唯一能证明"发出去的东西能用"的证据。
2. **打包前必须设 `RULE_STUDIO_WORKSPACE`**。仓库里没有 `documents/` 与 `rulebook/`（2026-11-30 物理分离），没工作区直接失败，不要用空目录糊过去。
3. **Bun 形态的静态资源来自预构建产物**。缺 `apps/web/src/chat-widget` / `settings-widget` 就先跑 `node vendor/xc-chat/build.mjs`——它们不是源码，是构建物。
4. **内嵌知识库必须排除 `.rule-studio`**。会话、审计、快照是本机痕迹，打进包既臃肿又泄漏历史（曾经因为没排除导致新建工作区要 13 秒）。
5. **不要手工改 `assets/`、`out/`、`dist*/`**。它们是构建产物，改代码后重跑脚本。
6. **版本号只在 `apps/desktop/package.json` 改**。两种形态的文件名都由它决定；不升版本则新旧包同名，用户无法区分。
7. **形态不同数据目录不同**（`%LOCALAPPDATA%/RuleStudio` vs `%APPDATA%/mahjong-rule-studio-desktop`），文档里不要混着说。

## 验证改动是否进包

```bash
# Bun 单文件：bun 把源码编进二进制，用运行行为验证比 grep 可靠
RULE_STUDIO_DATA=<临时目录> build/bun/RuleStudio-<ver>-win-x64.exe --no-open --port 4402 &
curl -s http://127.0.0.1:4402/<改动相关路由>

# Electron：两处都要命中
grep -c "<改动特征串>" apps/desktop/out/server/index.mjs
grep -c "<改动特征串>" build/electron/win-unpacked/resources/server/index.mjs
```

## References

- [打包流程与失败诊断](references/build-flow.md) — 两种形态的逐步细节、失败症状对照、产物结构说明。

## flavor：mahjong / xspec

同一套 bundling 与冒烟框架支持两个产品，**必须用 `--flavor` 显式选择**（默认 `mahjong`）：

| | mahjong（默认） | xspec |
| --- | --- | --- |
| 入口 | `apps/desktop/bun-entry.ts` | `apps/desktop/xspec-bun-entry.ts` |
| 环境 | `RULE_STUDIO_WORKSPACE`（含 `workspace.json`） | `XSPEC_PROJECT_ROOT`（含 `knowledge/` 与 xspec skill） |
| 内嵌知识库 | 有（`kb-default.zip`，首启解压到数据目录） | **没有**，运行时直读项目根 |
| 产物目录 | `build/bun/RuleStudio-<ver>-win-x64.exe` | `build/xspec-bun/XSpecIntake-<ver>-win-x64.exe` |
| 冒烟断言 | `/api/onboarding`、`/workbench`、`/chat-widget/chat-lib.js`、`/api/doc/hangzhou` | `/intake`、`/api/xspec/intake/library`、`/api/xspec/intake/atoms?game=通用基座` |
| 用户数据 | `%LOCALAPPDATA%/RuleStudio` | `%LOCALAPPDATA%/RuleStudio/xspec` |
| Electron | 支持（`--electron` / `--both`） | 不支持（直接报错，不静默换成麻将包） |

```bash
# 麻将（默认）
RULE_STUDIO_WORKSPACE="E:/KBWorkspaces/mahjong" node .pi/skills/build-desktop/scripts/build-desktop.mjs

# xspec
XSPEC_PROJECT_ROOT="E:/WorkProjects/xc-spec-clarify"   node .pi/skills/build-desktop/scripts/build-desktop.mjs --flavor xspec
```

xspec 形态的两条硬约束：

1. **绝不打包 `knowledge/`**：它是目标工程的 Git 事实源，打进包就成了某个时间点的快照；用户改一行刷新要能立刻看到。
2. **冒烟必须读真实知识库**（`atoms?game=通用基座` 返回 200）：只断言页面 200 证明不了「没在读内嵌副本」。
