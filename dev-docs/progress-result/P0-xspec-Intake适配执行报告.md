# xspec Intake 适配 P0 执行报告

- 日期：2026-12-01
- 阶段：P0（项目根发现 · 知识库只读 · 会话与五步门禁）
- 状态：**已完成并通过验收**
- 计划：`dev-docs/planning/2026-12-01-xspec-intake适配与Bun交付执行计划.md`
- 分析：`dev-docs/design/2026-12-01-xspec结构化工作台Bun单文件适配差异分析.md`

---

## 1. 阶段目标与达成情况

P0 的目标是验证最关键的产品契约：**Intake 能否直接读取目标工程当前的 `knowledge/`，并把过程数据写进 xspec 兼容的 `xtemp/`，且不产生第二套业务真相源。**

| 目标 | 结果 |
| --- | --- |
| 不依赖 `workspace.json`，改为识别 xspec 项目根 | 达成（三项标志判据 + 三重优先级） |
| 运行时直读 `knowledge/`，不做副本 | 达成（无 LocalAppData 知识库副本） |
| 第 1 步可选原文、写 `session.json` | 达成 |
| 原文变更后后续步骤失效 | 达成（SHA-256 比对，过程稿保留） |
| 后续步骤未开放时明确锁定并给出原因 | 达成（3–5 步 locked + reason） |
| 默认麻将工作台行为不变 | 达成（flavor 分派，全量回归绿） |

---

## 2. 交付清单

### 2.1 新增源码

| 文件 | 职责 |
| --- | --- |
| `apps/web/src/xspec-intake/paths.ts` | 根发现、逻辑路径规范化、`resolveInside` 前缀校验、符号链接与玩法名校验 |
| `apps/web/src/xspec-intake/knowledge.ts` | 扫库、解析 `index.md` 元数据、基线链展开、候选分类、读 Markdown |
| `apps/web/src/xspec-intake/session.ts` | `session.json` 读写、原文 hash 校验、目标=原文库的拒绝 |
| `apps/web/src/xspec-intake/progress.ts` | 五步状态与门禁唯一判定处、越级兜底 |
| `apps/web/src/xspec-intake/page.ts` | xspec Intake 页面（纸色五步条 + 第 1 步交互） |
| `apps/web/src/xspec-intake/xspec-app.ts` | xspec HTTP 服务：API、页面、静态资源、同源写保护 |

### 2.2 修改

| 文件 | 改动 |
| --- | --- |
| `apps/web/src/index.ts` | 按 `RULE_STUDIO_FLAVOR`（默认 mahjong）分派；xspec 走根发现 + xspec 服务 |

默认麻将分支逻辑逐行保持不变，仅被包进 `else`。

### 2.3 测试

| 文件 | 用例数 | 覆盖 |
| --- | --- | --- |
| `tests/server/xspec-paths.test.ts` | 31 | 根判据、显式/自动发现、逃逸、符号链接、玩法名 |
| `tests/server/xspec-knowledge.test.ts` | 20 | 元数据解析、扫库、三层链、成环、自引用、候选分类、读文件白名单 |
| `tests/server/xspec-app.test.ts` | 17 | 会话创建/覆盖/409、状态机、原文变更、CSRF、越级 303、Host 判据 |

全部使用临时 fixture，不依赖真实目标工程，CI 可跑。

---

## 3. 关键设计决定（P0 定下的，后续阶段不要推翻）

1. **根发现不放宽。** 三项标志（`knowledge/`、`flow.yaml`、`rules.md`）必须同时成立；显式指定无效时直接报错而不降级自动发现，避免「在别的项目里写知识库」。
2. **逻辑路径是唯一入口。** 浏览器永远传 `knowledge/xxx/yyy.md` 这类相对路径，绝对路径与 `..` 在解析层就被拒；真实路径由服务端拼。
3. **状态从事实文件推导。** `progress.ts` 的 done/locked 全部现算（session + hash + 文件存在性），不写 UI 自己的进度 JSON，从而与 OpenCode Skill 双向兼容。
4. **原文变了只锁不删。** 过程稿可能含人工问答，删掉无法对比；因此只把后续步骤锁住并说明原因。
5. **xspec 与麻将两个领域不共用路由。** 只在 `index.ts` 分派一次，`app.ts` 与 `xspec-app.ts` 互不 import 业务逻辑（xspec 仅复用 `hostAllowed`）。

---

## 4. 验收实测（真实目标工程）

环境：`RULE_STUDIO_FLAVOR=xspec XSPEC_PROJECT_ROOT=E:/WorkProjects/xc-spec-clarify PORT=4288`

| 检查 | 结果 |
| --- | --- |
| `GET /intake` | 200，五步条正确、项目根显示、第 1 步可选库与文件 |
| `GET /api/xspec/intake/library` | 全文基线 `通用基座`；可用差异库 3 个；`problems` 为空 |
| 建会话（`杭州麻将/index.md` → `P0自检`） | 200，`session.json` 落在 `xtemp/P0自检/diff/`，`source_path` 为相对路径 |
| `GET /api/xspec/intake/state` | `select: done`、`atoms: current`、`confirm/cards/commit: locked` |
| 越级 `GET /intake/commit` | 303 → `/intake/select?blocked=commit&game=…` |
| 无 `X-Rule-Studio` 头写入 | 403 `missing_csrf_header` |
| 重复建会话 | 409 `session_exists` 并带回现有会话 |
| 字体与静态资源 | `/fonts.css` 与 `/fonts/<hash>.woff2` 均 200 |
| 目标工程 `git status` | 仅用户自己的改动；`xtemp/` 未出现（已被目标工程 ignore） |

**外部变更的真实回归：** 测试期间用户提交把 `knowledge/杭州麻将核心需求/` 并入其他库，页面立即回到第 1 步并提示「原文已不存在：…」，第 2 步被锁，`xtemp` 过程稿留在原地未被清除——与设计一致。

清理：自检用的 `xtemp/P0自检*` 与临时请求体文件已删除。

---

## 5. 质量门禁

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 无错误 |
| 全量测试（有工作区） | **1076 / 1076**（P0 前 1008，新增 68） |
| CI 形态（无工作区） | 640 通过 + 34 跳过 |
| 默认麻将服务 | 未回归（测试与 flavor 分派均覆盖） |

---

## 6. 遗留与下一阶段

P0 未开放第 2–5 步，页面显式标注「P2/P3/P4 未开放」而非假装可用。

下一阶段 P1（基线确认 Gate）需要：

1. `baseline.ts`：写 `baseline.md`，字段与被 `baseline-candidates.js` 读取的「推荐目录」行严格对齐；
2. 候选推荐（代码确定候选集合与禁止条件）+ 用户确认/更换；
3. `progress.ts` 把「baseline 已确认」作为第 2 步的解锁前提（当前只要求会话有效）；
4. 集成测试：确认后直接跑目标工程的 `baseline-candidates.js`，验证它能读到推荐目录。

风险提示：`baseline.md` 的 `- 推荐目录：\`knowledge/xxx/\`` 行是现有脚本的唯一读取点（正则 `^-\s*推荐目录：\`([^\`]+)\``），改造时不得改格式。
