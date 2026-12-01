# 打包流程与失败诊断

两种形态，固定顺序。脚本 `scripts/build-desktop.mjs` 已实现全部步骤；本文件说明每步在做什么、失败时是什么症状、该改哪里。

默认形态是 **Bun 单文件**；`--electron` 切到安装版；`--both` 两种都出。

---

## 前置条件

| 条件 | 检查方式 | 不满足时的修法 |
| --- | --- | --- |
| 工作区可用 | `RULE_STUDIO_WORKSPACE` 指向含 `workspace.json` 的目录 | `node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>` |
| 预构建静态资源 | `apps/web/src/{chat-widget,settings-widget}` 存在 | `node vendor/xc-chat/build.mjs` |
| bun（Bun 形态） | `bun --version` | 安装 Bun，或改用 `--electron` |
| 桌面端依赖（Electron 形态） | `apps/desktop/node_modules/electron/dist/electron.exe` 存在 | `cd apps/desktop && ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install` |

---

## 形态一：Bun 单文件 exe（默认）

### 第 2 步 — 准备 assets

`scripts/stage-bun-assets.mjs` 产出 `apps/desktop/assets/`：

```
apps/desktop/assets/
├── chat-widget/          ← 724KB，来自 apps/web/src/chat-widget
├── settings-widget/      ← 332KB
└── kb-default.zip        ← 523KB，工作区数据（291 文件，排除 .rule-studio）
```

为什么要打 zip 而不是逐个 `import with { type: "file" }`：内嵌知识库有 291 个文件，逐个 import 会让入口代码爆炸并拖慢编译。zip 复用仓库已有的 `apps/web/src/zip.ts`（零依赖），运行时用同一个实现解开。

### 第 3 步 — 编译

```bash
bun build --compile --target=bun-windows-x64 --outfile=<out> apps/desktop/bun-entry.ts
```

`bun-entry.ts` 在启动时做四件事：

1. 把嵌入的 4 个静态文件写到 `%LOCALAPPDATA%/RuleStudio/static/`（每次启动覆盖，换版本必须跟着更新）
2. 首次运行把 `kb-default.zip` 解到 `RuleStudio/kb/`（有 `workspace.json` 就跳过）
3. 设环境变量：`RULE_STUDIO_STATIC_DIR` / `RULE_STUDIO_KB` / `RULE_STUDIO_USER_DATA` / `WORKSPACES_DIR` / `TEMPLATE` / `EXPORT_DIR`
4. `await import("apps/web/src/index.ts")` 起服务，然后打开默认浏览器（`--no-open` 可关）

关键前提是服务端的静态目录支持覆盖（`apps/web/src/app.ts`）：

```ts
const staticRoot = process.env.RULE_STUDIO_STATIC_DIR ?? dirname(fileURLToPath(import.meta.url));
```

没有这个覆盖，编译产物里 `import.meta.url` 是合成路径，静态资源全部 404。

失败症状：

| 症状 | 原因 / 修法 |
| --- | --- |
| `缺少预构建产物 apps/web/src/chat-widget` | 先跑 `node vendor/xc-chat/build.mjs` |
| `内嵌知识库缺少 workspace.json` | `RULE_STUDIO_WORKSPACE` 指错了 |
| 编译报 `with { type: "file" }` 语法 | bun 版本过低（需 ≥1.1） |
| 产物 < 40MB | assets 没进去，检查 `assets/` 内容 |

### 第 4 步 — 冒烟

脚本用 `--no-open --port <随机>` 启动**编译产物**，逐个请求：

| 请求 | 期望 |
| --- | --- |
| `/api/onboarding` | 200（服务起来了） |
| `/workbench` | 200（页面可渲染） |
| `/chat-widget/chat-lib.js` | 200（嵌入的静态资源正确解出并伺服） |
| `/api/doc/hangzhou` | 200（内嵌知识库解出且可读） |

第 3 条最容易漏：静态资源解不出来时页面能开但组件全丢，只有单独请求才能发现。

数据目录用 `build/bun/.smoke-data`，不碰用户真实数据。

---

## 形态二：Electron 安装版（`--electron`）

### 第 2 步 — 服务 bundle + 内嵌知识库

`node apps/desktop/build-server.mjs` 产出：

```
apps/desktop/out/
├── server/
│   ├── index.mjs          # esbuild 单文件 ESM bundle
│   ├── chat-widget/       # 静态目录（服务端按 import.meta.url 相对定位）
│   ├── settings-widget/
│   └── fonts/
└── kb-default/            # workspace.json + documents/ + rulebook/
```

两个必须的细节：

- **必须是 ESM**：服务端用 `import.meta.url` 定位静态目录，CJS 下是 `undefined`，启动即 `ERR_INVALID_ARG_TYPE`
- **需要 createRequire banner**：bundle 里的 CJS 依赖（`yaml`）会动态 `require` 内置模块，ESM 下必须注入 `const require = createRequire(import.meta.url)`

### 第 3 步 — electron-builder

```bash
cd apps/desktop
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npx electron-builder --win nsis
```

失败症状：

| 症状 | 原因 / 修法 |
| --- | --- |
| 卡在 `downloading url=https://github.com/...` | 没走镜像，设 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` |
| `remove ... Access is denied` | **有正在运行的 exe 占着 build/electron**：`Get-CimInstance Win32_Process \| Where-Object { $_.ExecutablePath -like '*win-unpacked*' } \| ForEach-Object { Stop-Process -Id $_.ProcessId -Force }` |
| `default Electron icon is used` | 无害警告：未配应用图标 |
| 签名报错 | `electron-builder.yml` 已设 `signAndEditExecutable: false`，检查是否被改 |

### 第 4 步 — 校验产物 + 绿色版标记

除体积检查外，脚本会往 `build/electron/win-unpacked/` 写 `portable.txt`：

- 有它 → 运行时数据写 `win-unpacked/data/`（绿色版，可整目录拷走）
- 安装版不含它 → 数据写 `%APPDATA%/mahjong-rule-studio-desktop`

### 第 5 步 — 冒烟

用 `ELECTRON_RUN_AS_NODE=1` 跑 `build/electron/win-unpacked/resources/server/index.mjs`，检查表同上。

---

## 产物结构对照

| | Bun 单文件 | Electron |
| --- | --- | --- |
| 程序 | `build/bun/` 下一个 exe（内嵌 Bun 运行时 + 服务 + 静态资源 + 知识库） | `build/electron/` 下 exe + `win-unpacked/resources/{app.asar,server,kb-default}` |
| 数据 | `%LOCALAPPDATA%/RuleStudio` | `%APPDATA%/mahjong-rule-studio-desktop`（绿色版在 `data/`） |
| 首次启动 | 解出静态资源与知识库到数据目录 | 从 `resources/kb-default` 拷到 userData |
| 升级方式 | 换文件 | NSIS 安装器（见升级方案文档） |

---

## 装完后要提醒用户的两件事

1. **数据在用户目录**：安装/Bun 版首次启动都把内嵌知识库拷到自己数据目录，之后编辑作用在副本上，不写回仓库。想改真实仓库走菜单（Electron）或「工作区」页（Bun）切到本地目录。
2. **版本号要升**：`apps/desktop/package.json` 的 `version` 不变时，新包装出来还是同名，用户无法区分新旧。
