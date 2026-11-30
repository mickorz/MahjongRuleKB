# 打包流程与失败诊断

五步固定顺序。脚本 `scripts/build-desktop.mjs` 已实现前五步；本文件说明每一步在做什么、失败时是什么症状、该改哪里。

## 前置条件

| 条件 | 检查方式 | 不满足时的修法 |
| --- | --- | --- |
| 工作区可用 | `RULE_STUDIO_WORKSPACE` 指向含 `workspace.json` 的目录 | `node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>` |
| 桌面端依赖已装 | `apps/desktop/node_modules/electron` 存在 | `cd apps/desktop && ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install` |
| Electron 二进制就位 | `apps/desktop/node_modules/electron/dist/electron.exe` 存在 | 同上；只装 wrapper 没下二进制时会缺 dist |

## 第 1 步 — 预检

脚本检查上面三项，并报告 `apps/desktop/package.json` 的版本号。任一项缺失即中止，**不做降级兜底**（没工作区就打空包是最坏的失败方式）。

## 第 2 步 — 构建内嵌服务 bundle 与内嵌知识库

执行 `node apps/desktop/build-server.mjs`，产出：

```
apps/desktop/out/
├── server/
│   ├── index.mjs          # esbuild 打的单文件 ESM bundle（apps/web 全链）
│   ├── chat-widget/       # 预构建产物，服务端按 import.meta.url 相对定位
│   ├── settings-widget/
│   └── fonts/
└── kb-default/            # 内嵌知识库：workspace.json + documents/ + rulebook/
```

要点：

- **必须是 ESM**：服务端代码用 `import.meta.url` 定位静态目录，打成 CJS 时该值是 undefined，启动即 `ERR_INVALID_ARG_TYPE`。
- **需要 createRequire banner**：bundle 里的 CJS 依赖（`yaml` 等）会动态 `require` 内置模块，ESM 下必须注入 `const require = createRequire(import.meta.url)`，否则 `Dynamic require of "process" is not supported`。
- 内嵌知识库只带 `workspace.json` / `documents` / `rulebook`，**不带 `.rule-studio`**（会话、审计、快照是本机运行痕迹，打进安装包既臃肿又泄漏历史）。

失败症状对照：

| 症状 | 原因 |
| --- | --- |
| `内嵌知识库缺少 ...` | `RULE_STUDIO_WORKSPACE` 没设或指向的目录不完整 |
| `Cannot find module 'esbuild'` | `apps/desktop/node_modules` 未安装 |

## 第 3 步 — electron-builder 出安装包

```bash
cd apps/desktop
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npx electron-builder --win nsis
```

- 配置读 `apps/desktop/electron-builder.yml`：`files` 只收 `main.mjs` + `package.json`（代码在 asar 里），`extraResources` 带 `out/server` 与 `out/kb-default`。
- 打包模式：默认 `--win nsis` 出安装包；`--dir` 只出 `win-unpacked/`（结构验证用，快很多）。
- 首次打包会下载 NSIS 工具链（约 2MB），走上面的 binaries 镜像。

失败症状对照：

| 症状 | 原因 / 修法 |
| --- | --- |
| 卡在 `downloading url=https://github.com/...` | 没走镜像，设 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` |
| `default Electron icon is used` | 无害警告：当前未配应用图标，用 Electron 默认图标 |
| `signing with signtool.exe` 报错 | `electron-builder.yml` 已设 `signAndEditExecutable: false`，若仍报错检查该项是否被改动 |

## 第 4 步 — 校验产物

| 检查 | 期望 |
| --- | --- |
| `dist/RuleStudio-<version>-win-x64.exe` 存在 | 是（`--dir` 模式不产安装包） |
| 安装包体积 | 90–120 MB（含 Electron 运行时；明显偏小说明 extraResources 没带进去） |
| `dist/win-unpacked/resources/kb-default/workspace.json` | 存在 |
| `dist/win-unpacked/resources/server/index.mjs` | 存在 |

体积明显偏小是最典型的静默失败：安装包能生成但打开后没有数据。

## 第 5 步 — 冒烟（关键证据）

用**打包后**的那份 bundle 起服务，而不是源码：

```bash
ELECTRON_RUN_AS_NODE=1 PORT=4321 RULE_STUDIO_KB=<打包内的 kb-default> \
  node apps/desktop/dist/win-unpacked/resources/server/index.mjs
```

然后请求：

| 请求 | 期望 |
| --- | --- |
| `GET /api/onboarding` | 200，JSON 含 `status` |
| `GET /workbench` | 200 |
| `GET /api/doc/hangzhou` 或 `/api/doc/xiaoshan` | 200（证明内嵌知识库被正确读） |

任一失败说明打包内容有问题——最常见是 `extraResources` 路径与 `main.mjs` 里 `join(process.resourcesPath, "server", "index.mjs")` 不一致。

## 装完后要提醒用户的两件事

1. **数据在用户目录**：安装版首次启动把内嵌知识库拷到 `%APPDATA%/mahjong-rule-studio-desktop/kb`，之后编辑都作用在副本上，不写回仓库。想改真实仓库走菜单「知识库 → 切换到本地目录」。
2. **版本号要升**：`apps/desktop/package.json` 的 `version` 不变时，新包装出来还是同名，用户无法区分新旧。
