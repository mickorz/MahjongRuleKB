# xc-chat：参考项目聊天框与设置面板的预构建封装

把 `thirdparties/xc-ui-flow`（game-workbench，Apache-2.0）的会话时间线打成一份**预构建 ESM +
CSS**，供本仓库的无构建工作台直接挂载（方案 D，见
`dev-docs/research/2026-11-28-xc-ui-flow聊天框复刻方案.md` §5.8）；
另含自写的「服务商与模型」设置面板（settings-lib，交互参考 xc-ui-flow，代码为本仓库自写）。

## 为什么这样做

- 直接 import 源码 = 把 181 个模块 / 3.9 万行 / 49 个依赖拖进来，还要给工作台加 Vite+React
- 预构建后：React 关在 bundle 里，我们这边 **0 依赖、0 构建**
- 样式注入 Shadow DOM，参考项目的深色令牌不会污染工作台的纸色主题

## 用法

```bash
# 前置：thirdparties/xc-ui-flow 存在（junction 到本地工程），且其 node_modules 已安装
node vendor/xc-chat/build.mjs          # 同时产出 chat-lib.{js,css} 与 settings-lib.{js,css}
XC_CHAT_FULL_MARKDOWN=1 node vendor/xc-chat/build.mjs   # 保留完整 markdown（含表格），体积 +45KB gz
```

服务端检测到产物文件就在页面里启用对应 widget：

- `apps/web/src/chat-widget/chat-lib.js` → 首页聊天框（`server/app.ts` 的 `chatWidget` 开关）
- `apps/web/src/settings-widget/settings-lib.js` → `/settings` 设置页（`settingsWidget` 开关）

## 目录

| 路径 | 说明 |
|---|---|
`src/chat-lib.tsx` | 挂载入口：Shadow DOM + React root + `applyTurns()`；含 composer 模型下拉（支持 option 置灰） |
`src/settings-lib.tsx` | 设置面板：provider 列表/表单/启停/删除 + 测试连接 + 模型发现（调 `{baseUrl}/models`）+ 默认模型选择；自写组件，不 import 上游 renderer 代码 |
`src/settings-subset.css` | 设置面板样式（手写，色值与 chat TOKENS 同一套纸色主题） |
`src/stub-en.ts` | 英文文案空实现（界面全中文，省 ~25KB gz） |
`src/stub-model-preview.tsx` | 3D 预览空实现（避免带进 model-viewer 1.2MB） |
`src/stub-markdown.tsx` | 轻量 markdown（默认；`XC_CHAT_FULL_MARKDOWN=1` 切回完整实现） |
`src/chat-subset.css` | 由 `patches/extract-css.mjs` 从 383KB 全量样式抽出的聊天子集（生成物，不入库） |
`patches/agent-timeline.mjs` | 唯一需要打到上游的 patch（注入式资源加载 + 内联 hook） |
`patches/extract-css.mjs` | 样式子集抽取（不改上游文件） |
`fork/` | `git worktree`（不入库）；patch 与构建都在这里发生，`thirdparties/` 保持只读 |

## 体积现状

| 产物 | raw | gzip |
|---|---|---|
| `chat-lib.js`（轻量 markdown） | ~667KB | **~176KB** |
| `chat-lib.css`（聊天子集） | 48KB | 9KB |
| `settings-lib.js`（设置面板，含 React） | ~320KB | ~76KB |
| `settings-lib.css` | 5KB | 1.6KB |

## 同步上游

```bash
git -C thirdparties/xc-ui-flow pull
git -C vendor/xc-chat/fork checkout -B spike/chat-lib origin/master   # 或对应上游分支
node vendor/xc-chat/build.mjs     # patch 幂等，重复执行安全
```

若上游 `ThreadItem` 字段变更，需要同步 `studio/assistant/chat-turns.ts` 的映射。

## 覆盖层（纸色主题 + 输入框）

产物自带 `mountComposer()`，用参考项目的 `.composer` / `.prompt-box` 外壳，
回调交给宿主（工作台的发送/改稿逻辑不变）。

纸色主题写在 `src/chat-lib.tsx` 的 `TOKENS` 里，按参考项目的变量名重写：
`--canvas / --surface / --border / --text / --accent / --composer-*`。
**必须排在 `<link>` 之后注入**（`ensureShadow` 里 appendChild 到末尾），
否则同优先级下会被参考项目样式盖回去。

参考项目把部分颜色写死（`.markdown-content h1..h4`、`code`、`a`、`.user-message`），
这些在 TOKENS 里按需覆盖。

## 样式子集抽取

`patches/extract-css.mjs` 用前缀 allow-list 抽聊天相关规则。
漏掉一个前缀的症状很隐蔽：类名存在但规则没抽到 → 元素吃 UA 默认样式
（复制按钮会变成灰底描边的空方块）。加前缀后记得看一眼 `chat-lib.css` 体积变化
（30KB → 48KB 就是补齐 16 个消息类前缀的结果）。

## 产物入库

`apps/web/src/{chat-widget,settings-widget}/` 随仓库入库（开箱可用，重建约需 15s）。
重建用 `node vendor/xc-chat/build.mjs`；页面用产物 mtime 当版本号，
重建后浏览器不会命中旧缓存。

## settings-lib 的数据面约定

- 数据文件：`<kb>/.rule-studio/providers.json`（不入库，已 gitignore）
- API：`GET/POST /api/providers`（POST 需 CSRF 头）、`POST /api/providers/test`（测试连接 + 模型发现）
- apiKey 永不回显完整值（脱敏为末 4 位）；前端编辑时留空 = 服务端沿用已存 key
- 保存成功会自动把 `<kb>/.rule-studio/onboarding.json` 置为 `completed`（首次引导完成）

## 两处本地修正（2026-11-30）

| 问题 | 根因 | 修法 |
|---|---|---|
| 聊天框不能滚动，消息多了被裁 | 上游把滚动交给外层内容区（`.chat-host` 只 `overflow: visible`），bundle 里没有那一层，宿主的 `.asst-widget{overflow:hidden}` 直接把溢出内容裁掉 | TOKENS 里给 `.chat-host` 加 `overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain`（它自己当滚动容器） |
| 有序列表不渲染，`1. 2. 3.` 变成一堆普通段落 | `stub-markdown.tsx` 只认无序列表（`-`/`*`），漏了有序列表（`\d+.`） | 加 `orderedOf()`，`toHtml` 的列表状态从 `listOpen: boolean` 改成 `listTag: "ul" \| "ol" \| null`（类型切换时先关上一个） |

改完必须重跑 `node vendor/xc-chat/build.mjs` 才生效——bundle 是产物，源码改动不会自动反映。
