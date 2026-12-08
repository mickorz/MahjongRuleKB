# @mahjong-kb/dev-tools

开发期工具与冒烟脚本。**不参与运行时**，不被 `apps/*` 或其他 package 引用。

## 工具（`src/`，纯函数 + CLI，纳入类型检查）

| 命令 | 用途 |
| --- | --- |
| `node packages/dev-tools/src/count-tests.ts` | 跑一遍 vitest 并统计各文件用例数（给测试文档用） |
| `node packages/dev-tools/src/fetch-fonts.ts` | 抓 Google Fonts 到 `apps/web/src/fonts/`（约 11MB，不入库；服务端有则本地、无则 CDN） |
| `node packages/dev-tools/src/serve.ts <目录> [端口] [入口]` | 本机静态预览任意目录（只读、防逃逸） |
| `node packages/dev-tools/src/migrate-imports.ts <old> <new> … [--dry]` | 目录重构后重算相对导入 |

也可以在仓库根用 npm scripts：`npm run count-tests` / `npm run fetch-fonts`。

## 冒烟脚本（`smoke/`，需要真实模型或网络，手动跑，不进 CI，不纳入类型检查）

| 命令 | 验证什么 |
| --- | --- |
| `smoke/skill-smoke.ts` | 真实模型会走 `use_skill` 加载 Skill，正文注入 system |
| `smoke/real-extract.ts` | 真实模型跑通「分块 → prompt → 解析 → 装配」提取链路 |
| `smoke/baseline-smoke.mjs` | 临时实例：拖文档建库 → 拷口径 → 模型判定基线 |
| `smoke/rename-smoke.mjs` | 临时实例：确认基线后工作区改名、updatedAt 有值 |
| `smoke/check-xspec.ts` | 工作区口径资产（技能/rules/知识库）核对，需 `RULE_STUDIO_WORKSPACE` |
| `smoke/check-providers.ts` | 所有走模型的入口解析到的 provider（库根 > 用户级 > 报错） |
| `smoke/real-workspace.ts` | 临时目录跑一次「导入 → 读口径 → 拼提示词」，不碰真实工作区 |

前提：`.rule-studio/providers.json` 或 `~/.rule-studio/providers.json` 已配好可用模型。
