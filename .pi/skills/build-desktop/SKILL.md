---
name: build-desktop
version: 1.0.0
display_name: 桌面端打包
display_name_en: Desktop Build and Packaging
description: >
  Build and package the Electron desktop app (apps/desktop) into a Windows NSIS installer, then verify the packaged payload actually serves the workbench. Use when the user asks to rebuild the desktop exe, ship a desktop build, refresh dist, or check whether a code change has landed in the packaged app.
description_zh: >-
  把 apps/desktop 的 Electron 桌面端构建并打包成 Windows NSIS 安装包，再验证打包产物真的能跑起工作台。适用场景：用户要求重新打包 exe、出桌面版、刷新 dist、或确认某个改动有没有进到安装包里。
description_en: >-
  Build and package the Electron desktop app under apps/desktop into a Windows NSIS installer, then verify the packaged payload serves the workbench. Use when the user asks to rebuild the desktop exe, produce a desktop build, refresh dist, or verify a change landed in the packaged app.
---

# 桌面端打包

## Capability

这个 Skill 提供「把仓库里的桌面端构建成可分发安装包并证明它能跑」的能力，当用户要求打包、重打 exe、刷新 dist 时触发。

产出三样东西：Fresh 的服务端 bundle + 内嵌知识库、`apps/desktop/dist/` 下的安装包、一份实际跑过的验证结论。**只跑通 build 没验证产物的，不算打包完成。**

## When to Use

- 用户说「打包桌面端」「重打 exe」「出个安装包」「刷新 dist」
- 代码改了 `apps/` 或 `packages/` 之后，需要让桌面端带上新功能
- 怀疑 dist 里的 exe 是旧版本（改了代码但安装包没更新）
- 首次在新机器/新克隆上打包

## Capability Boundary

负责：

- 预检：工作区可用、桌面端依赖已装、Electron 二进制就位
- 构建内嵌服务 bundle 与内嵌知识库（`apps/desktop/out/`）
- 调 electron-builder 出 Windows 安装包与免安装目录
- 验证产物：文件存在、体积合理、打包内的服务能启动并响应请求
- 报告：产物路径、体积、版本、验证结论

不负责：

- 修改业务代码（发现打包失败源于代码问题就停下报给用户）
- 代码签名、公证、自动更新发布（本项目当前不做）
- macOS / Linux 打包（当前只做 Windows NSIS）
- 工作区数据的创建与迁移（那是 `init-workspace` 与工作区管理页的事）

## Inputs

| 输入 | 必需 | 说明 |
| --- | --- | --- |
| 工作区根 | 是 | `RULE_STUDIO_WORKSPACE`，含 `workspace.json`；内嵌知识库从这里拷 |
| 打包模式 | 否 | 默认出 NSIS 安装包；要快速验证结构用 `--dir`（只出免安装目录） |
| 版本号 | 否 | 取自 `apps/desktop/package.json` 的 `version`，决定产物文件名 |

## Outputs

| 产物 | 位置 |
| --- | --- |
| 安装包 | `apps/desktop/dist/RuleStudio-<version>-win-x64.exe` |
| 免安装目录 | `apps/desktop/dist/win-unpacked/` |
| 内嵌服务 bundle | `apps/desktop/out/server/index.mjs`（+ 静态目录） |
| 内嵌知识库 | `apps/desktop/out/kb-default/`（`workspace.json` + `documents/` + `rulebook/`） |

产物目录已在 `.gitignore` 中，不进仓库。

## Routing

| 意图 | 去向 |
| --- | --- |
| 打包 / 重打 exe / 刷新 dist | 跑 `scripts/build-desktop.mjs`，按 `references/build-flow.md` 处理失败 |
| 只想快速验证打包结构对不对 | `node scripts/build-desktop.mjs --dir --smoke` |
| 打包失败要定位原因 | `references/build-flow.md` 的「失败诊断」表 |
| 确认某个改动是否已进包 | 「验证改动是否进包」小节 |

## 主流程

```bash
# 1. 设工作区（没设会直接报错并给初始化指引）
export RULE_STUDIO_WORKSPACE="E:/KBWorkspaces/mahjong"

# 2. 一条命令完成：预检 → 构建 bundle → 打安装包 → 验证产物
node .pi/skills/build-desktop/scripts/build-desktop.mjs
```

脚本按固定顺序执行五步，任一步失败即中止并给出该步的修法（细节见 `references/build-flow.md`）：

1. 预检（工作区、`apps/desktop`、依赖、Electron 二进制）
2. 构建内嵌服务 bundle + 内嵌知识库
3. electron-builder 出安装包
4. 校验产物文件与体积
5. 冒烟：用**打包后**的 `resources/server/index.mjs` 起服务，请求 `/api/onboarding` 与 `/workbench`

## 硬性规则

1. **必须验证打包产物，不能只信 build 成功**。第 5 步冒烟跑的是 `dist/win-unpacked/resources/` 里的那份 bundle，不是源码——这是唯一能证明「装出来的东西能用」的证据。
2. **打包前必须设 `RULE_STUDIO_WORKSPACE`**。仓库里没有 `documents/` 与 `rulebook/`（2026-11-30 物理分离），没工作区直接失败，不要用空目录糊过去。
3. **Electron 二进制与 NSIS 走镜像**。`ELECTRON_MIRROR` 与 `ELECTRON_BUILDER_BINARIES_MIRROR` 未被脚本覆盖时会默认指向 npmmirror；直接 `npm install` 不走镜像会卡在 GitHub 下载。
4. **不要手工改 `apps/desktop/out/` 或 `dist/`**。它们是构建产物，改代码后重跑脚本。
5. **版本号只在 `apps/desktop/package.json` 改**。安装包文件名由它决定；要出「已更新」的包却不改版本，用户无法区分新旧。

## 验证改动是否进包

打包后若想确认某个代码改动真的进了安装包：

```bash
grep -c "<改动里的特征字符串>" apps/desktop/out/server/index.mjs      # 内嵌服务 bundle
grep -c "<改动里的特征字符串>" apps/desktop/dist/win-unpacked/resources/server/index.mjs  # 最终产物内那份
```

两处都要命中才算进包；只有第一处命中说明 electron-builder 没重跑或产物被缓存。

## References

- [打包流程与失败诊断](references/build-flow.md) — 五步细节、每一步的失败症状与修法、产物结构说明。
