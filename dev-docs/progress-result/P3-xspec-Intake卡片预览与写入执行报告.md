# xspec Intake 适配 P3 执行报告

- 日期：2026-12-01
- 阶段：P3（候选基线卡 · 卡片预览 · 二次确认写入 · 权威检查）
- 状态：**已完成并通过验收**
- 计划：`dev-docs/planning/2026-12-01-xspec-intake适配与Bun交付执行计划.md` §7
- 前置：`dev-docs/progress-result/P2-xspec-Intake原子点与问答执行报告.md`

---

## 1. 阶段目标与达成

P3 要解决的是「**把内容写进 `knowledge/`**」这件事的安全性问题：写之前必须校验、必须看到 diff、必须二次确认、写完必须跑权威检查。

| 目标 | 结果 |
| --- | --- |
| 候选基线卡由目标脚本产生（不自己判） | 达成（`baseline-candidates.js`，按阶段懒加载） |
| 写前校验卡片格式 | 达成（槽位表与 check-cards.js 一致，有防漂移测试） |
| 预览不写文件，展示 diff | 达成 |
| 二次确认：指纹绑定，中途变化就拒 | 达成（`preview_stale`） |
| 写入原子（不留半新半旧） | 达成（全部 tmp 写完再统一 rename） |
| 写完跑 `check-cards.js` 并显示真实结果 | 达成（失败就是失败，不美化） |
| 旧卡不被静默删除 | 达成（存在但未提交 → 阻断） |

---

## 2. 交付清单

| 文件 | 改动 |
| --- | --- |
| `apps/web/src/xspec-intake/cards.ts` | 新增：候选解析、卡片校验、行级 diff、`planCommit`、`commitCards`、旧卡清单 |
| `apps/web/src/xspec-intake/check.ts` | 新增：脚本执行（参数数组、超时、输出截断）、候选与检查两个调用、报告读取 |
| `apps/web/src/xspec-intake/page.ts` | 新增 `cardsBody` / `commitBody`；前端接预览、写入、候选懒加载、运行检查 |
| `apps/web/src/xspec-intake/xspec-app.ts` | 新增 `GET candidates`、`POST cards/preview`、`POST cards/commit`、`GET/POST check`；handler 改 async 并统一兜 500 |
| `apps/web/src/xspec-intake/progress.ts` | 第 4/5 步门禁接入（已有阶段卡 / 已跑过检查） |
| `tests/server/xspec-cards.test.ts` | 新增 20 条（校验、diff、写入、指纹、旧卡阻断、槽位表防漂移） |
| `tests/server/xspec-app.test.ts` | 补 5 条 HTTP（预览不写、缺 confirm 拒、指纹失效、非法卡、无脚本时报错） |
| `dev-docs/experience/flaky-http-tests-under-parallel-full-run.md` | 记录既有 flake（非本阶段引入） |

---

## 3. 关键设计决定

1. **槽位表是唯一可能漂移的地方，所以用测试锁住。**
   本地 `CARD_SLOTS` 与目标工程 `check-cards.js` 的 `SLOTS` 必须一致；测试直接解析对方脚本文件比对（脚本不存在时跳过）。
   漂移的后果是「预览通过 → 权威检查失败」，最难解释，必须提前拦住。
2. **二次确认的落点在服务端，不是前端弹窗。**
   `previewId = sha256(各文件 before/after 的 hash)`；commit 时用同一份草稿重算计划，指纹不一致直接拒绝。
   这样「预览完有人在 CLI 改了文件」也拦得住。
3. **候选脚本按阶段懒加载。**
   页面渲染时跑 11 个阶段各 ~1.5s → 首屏十几秒。改成按钮触发后 `/intake/cards` 437ms。
4. **不生成卡正文。**
   P2 已定不接模型；P3 的编辑器让人/Skill 提供正文，工作台负责校验、diff、写入、检查。
5. **检查失败不美化。**
   `check-cards.js` 退出码非 0 或报问题，页面就显示「未通过」并原样给出输出；没有 try/catch 吞掉。
6. **绝对路径不下发浏览器。**
   `slimPlan()` 去掉 `target` 字段，前端只拿到逻辑路径 `knowledge/<玩法>/xxx.md`。

---

## 4. 验收实测（真实目标工程）

### 4.1 候选与校验

| 检查 | 结果 |
| --- | --- |
| `GET candidates?stage=ST-007` | `基线链 2 层，展平基线卡 97 张`；候选 10 张（`A-ACT-01` 0.13 …） |
| `GET candidates?stage=ST-002` | 候选 10 张（`T-SYNC-01` 0.03 …） |
| 非法卡 preview | 3 项问题：槽数 6 应为 7、第 7 槽缺「验收」、标「修改」但不在候选清单内 |
| 合法卡 preview | `problems: []`、`changed: 1`、`isNew: true`、diff 12 行；**文件系统无变化** |

### 4.2 二次确认与写入

| 场景 | 结果 |
| --- | --- |
| 错误 `preview_id` | 400 `preview_stale`「预览已过期…请重新预览再确认」 |
| 正确 `preview_id` + `confirm: true` | 200，写入 `knowledge/P3自检/ST-007-吃碰杠胡.md` |
| 缺 `confirm` | 400 `not_confirmed` |
| 写入内容 | 与草稿逐字一致（卡头 + 7 槽） |

### 4.3 权威检查

| 场景 | 结果 |
| --- | --- |
| 缺 `index.md` 时跑检查 | 未通过，输出原样回报 `ENOENT … knowledge/P3自检/index.md`（不假装通过） |
| 补齐 `index.md` 后跑检查 | 通过：`覆盖矩阵 97 张基线卡，本玩法新增卡 0 张` / `确定性问题 0 条，引文告警 325 条，低分原子点 660 条` |
| 报告文件 | `check-mechanical.md` 59KB、`base-coverage.md` 4.2KB 均读回页面 |

> 660 条低分原子点是真实的：只有 1 张卡对 664 条原子点。这正是第 4 步该暴露的问题，UI 不替它遮掩。

### 4.4 页面

| 页面 | 结果 |
| --- | --- |
| `/intake/cards` | 10 个阶段块（`超出范围.md` 不写卡）、每块有候选按钮 + 编辑器；437ms |
| 点「生成候选基线卡」 | 10 张候选渲染成表，提示「已生成（10 张）」 |
| `/intake/commit` | 显示检查结论 + 原始输出 + 三份报告折叠块，448ms |
| 五步状态 | 全部 `done`（自检流程走通） |

### 4.5 清理

`knowledge/P3自检/`、`xtemp/P3自检/`、临时请求体全部删除；目标工程 `git status` 无我方文件。

---

## 5. 质量门禁

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 无错误 |
| 全量测试（有工作区） | **1154 / 1154**（P3 前 1129，新增 25） |
| CI 形态（无工作区） | 718 通过 + 34 跳过 |
| 默认麻将工作台 | 未受影响 |

### 已知既有问题（非本阶段引入）

全量并行跑时，`tests/server/{app,ask-endpoint,workspaces}.test.ts` 少数 HTTP 用例约 1/3 概率挂一条，单跑必绿。
用 `git stash` 回到 P2 提交可复现同样现象 → 既有 flake，已记录到
`dev-docs/experience/flaky-http-tests-under-parallel-full-run.md`。不通过 retry 掩盖。

---

## 6. 遗留与下一阶段（P4）

P3 之后 Intake 五步已经全部可用（不接 AI 的前提下）。剩下的是**交付**：

1. `apps/desktop/xspec-bun-entry.ts`：`--project-root` / 自动发现、不打包 `knowledge/`、不写 LocalAppData 知识库副本；
2. `build-desktop --flavor xspec` → `build/xspec-bun/XSpecIntake-<version>-win-x64.exe`；
3. `release-delivery --flavor xspec` → 交付到 `E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/tools/rule-studio.exe` 并从该位置冒烟；
4. `VERSION.txt` 增加 xspec 产品契约字段。

另外两件可以顺手做但不在计划内的事：
- 问题卡片视觉层级（类别/位置/编号同一种灰胶囊）可以区分一下；
- `check.md` 的逐条结论（xspec 要求人写）目前只在页面只读展示，没有编辑入口。
