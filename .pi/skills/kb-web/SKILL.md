---
name: kb-web
description: 快速启动 MahjongRuleKB 本地工作台（apps/web，默认 4273）并用默认浏览器打开。用于在浏览器里跑工作区选择、文档工作台、Intake 分析、运行记录与设置。
---

# KB 工作台启动

`apps/web/` 是本地工作台（Node 原生 HTTP，只监听 127.0.0.1）。本 Skill 负责：找到工作区、选一个空闲端口、起进程、等它就绪、打开浏览器，以及 `status` / `stop`。

## 启动

```bash
node .pi/skills/kb-web/scripts/start-web.js                        # 启动 + 开浏览器
node .pi/skills/kb-web/scripts/start-web.js status                 # 看 pid / 端口 / 是否就绪
node .pi/skills/kb-web/scripts/start-web.js stop                   # 停止（杀进程树）
node .pi/skills/kb-web/scripts/start-web.js start --no-open        # 只起服务，不开浏览器
node .pi/skills/kb-web/scripts/start-web.js start --workspace "E:\\KBWorkspaces\\ws-xxx"
node .pi/skills/kb-web/scripts/start-web.js start --flavor xspec --port 4280
```

参数：

| 参数 | 说明 |
| --- | --- |
| `--workspace <dir>` | 工作区目录（含 `workspace.json`）。缺省按下面的顺序自动找 |
| `--port <n>` | 首选端口，默认 `4273`；被占用就向后找 4274/4275/4276 |
| `--flavor mahjong\|xspec` | `mahjong`（默认，工作区工作台）/ `xspec`（差异结构化 Intake） |
| `--no-open` | 不打开浏览器 |

工作区自动解析顺序：

1. `--workspace`
2. 环境变量 `RULE_STUDIO_WORKSPACE` / `RULE_STUDIO_KB`
3. 当前目录含 `workspace.json`
4. `RULE_STUDIO_USER_DATA/config.json`（缺省 `<仓库>/.rule-studio/config.json`）里的 `kbDir`

都找不到也会照常启动：此时只有 `/workspaces` 与 `/settings` 可用，在工作区页新建或导入一个即可，不需要重启。

## 地址

以脚本输出为准，默认：

| 用途 | 地址 |
| --- | --- |
| 工作区 | `http://127.0.0.1:4273/workspaces` |
| 文档工作台 | `http://127.0.0.1:4273/workbench` |
| Intake 分析 | `http://127.0.0.1:4273/intake/analyze` |
| 运行记录 | `http://127.0.0.1:4273/runs` |
| 服务商与模型 | `http://127.0.0.1:4273/settings` |
| 模型清单接口 | `http://127.0.0.1:4273/api/assistant/models` |

## 状态与日志

- 状态文件：`<仓库>/.rule-studio/skills/kb-web/services.json`
- 日志：`<仓库>/.rule-studio/skills/kb-web/web.log`
- 端口被占：脚本自动顺延并在输出里写明实际端口；`status` 以记录为准

## 验收

启动后脚本自己会验，全部满足才打印「已启动」：

- `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:<端口>/workspaces` 返回 200
- `curl -s http://127.0.0.1:<端口>/api/assistant/models` 返回 JSON（说明服务装配完整）
- `status` 显示进程存活

任一不满足脚本会打印日志尾巴并以非 0 退出——不要在这种情况下说「应该起来了」。

## 注意

- 停服务用 `stop`（按 pid 杀进程树），**不要**按进程名杀 node：这台机器上通常还跑着别的项目（例如 5173）。
- 默认端口 4273 是本分支（`mickorz/chat`）用的；main 分支默认 4173，两者可并存。
- 模型配置来自 `<工作区>/.rule-studio/providers.json` 或用户级 `~/.rule-studio/providers.json`；都没有时接口会直接报错，不会静默退到全局兜底模型——去 `/settings` 配一次即可。
- 改前端/服务端代码后需要重启才生效（无热重载）。
