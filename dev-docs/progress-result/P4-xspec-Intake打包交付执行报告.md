# xspec Intake 适配 P4 执行报告（Bun flavor 与 tools 交付）

- 日期：2026-12-01
- 阶段：P4（xspec 专用 Bun 打包与交付）
- 状态：**已完成并通过验收** —— 目标 `tools/rule-studio.exe` 已是 xspec 版
- 计划：`dev-docs/planning/2026-12-01-xspec-intake适配与Bun交付执行计划.md` §8
- 前置：`dev-docs/progress-result/P3-xspec-Intake卡片预览与写入执行报告.md`

---

## 1. 阶段目标与达成

P4 只做一件事：把已经跑通的 xspec Intake 装进一个 exe，交付到目标 `tools/`，并证明它跑的是**目标工程当前的 `knowledge/`**，不是打包时的快照。

| 目标 | 结果 |
| --- | --- |
| xspec 专用 Bun 入口，不要求 `workspace.json` | 达成（三项标志判据 + 三级根发现） |
| 不内嵌 `knowledge/`，不造副本 | 达成（LocalAppData 下无 `kb/`） |
| 产物与麻将版隔离 | 达成（`build/xspec-bun/`） |
| 交付到目标 tools 并从该处冒烟 | 达成（三项 200） |
| 麻将 flavor 不回归 | 达成（重打包四项冒烟全绿） |
| 失败不静默降级 | 达成（`--flavor xspec --electron` 直接报错） |

---

## 2. 交付清单

| 文件 | 改动 |
| --- | --- |
| `apps/desktop/xspec-bun-entry.ts` | 新增：根发现、不内嵌知识库、`xspec` 用户数据目录、启动打印与开浏览器 |
| `.pi/skills/build-desktop/scripts/build-desktop.mjs` | 新增 `--flavor`；xspec 预检、产物目录、冒烟断言、完成提示 |
| `.pi/skills/build-desktop/scripts/stage-xspec-assets.mjs` | 新增（显式空 stage + 说明） |
| `.pi/skills/release-delivery/scripts/deliver-exe.mjs` | 新增 `--flavor`；启动参数、就绪探针、冒烟断言、`VERSION.txt` 契约 |
| `.pi/skills/{build-desktop,release-delivery}/SKILL.md` | 补 flavor 对照表与两条硬约束 |
| 目标工程 `tools/rule-studio.exe` + `VERSION.txt` | 替换为 xspec 版（85.8 MB，sha256 `030151a5…`） |

---

## 3. 产物契约

### 3.1 启动与数据位置

```bash
# 双击即可：exe 位于 <项目>/.opencode/skills/xspec-structure-diff/tools/，自动向上找到项目根
rule-studio.exe

rule-studio.exe --project-root E:/WorkProjects/xc-spec-clarify
rule-studio.exe --no-open --port 4410           # 冒烟/调试
```

| 数据 | 位置 |
| --- | --- |
| `knowledge/`、`xtemp/`、xspec skill | 目标工程（直读直写，不复制） |
| providers.json、UI 偏好等用户数据 | `%LOCALAPPDATA%/RuleStudio/xspec` |

### 3.2 VERSION.txt（xspec 版）

```
product: xspec-intake-workbench
knowledge_mode: direct-project-read
project_root_contract: knowledge + .opencode/skills/xspec-structure-diff
project_root: E:/WorkProjects/xc-spec-clarify
skill_revision: 854ad00
```

`skill_revision` 记录交付当时目标工程 skill 的提交，排查「UI 与 Skill 不同步」时需要它。

### 3.3 两条硬约束（已写进 SKILL.md）

1. **绝不打包 `knowledge/`**：它是 Git 事实源，打进包就成快照。
2. **冒烟必须读真实知识库**：`/api/xspec/intake/atoms?game=通用基座` 返回 200 才算证据；只断言 `/intake` 200 证明不了没在读副本。

---

## 4. 验收实测

| 检查 | 结果 |
| --- | --- |
| `--flavor xspec` 预检 | 项目根、知识库、版本、形态、bun 版本均正确打印 |
| 编译 | `build/xspec-bun/XSpecIntake-0.2.0-win-x64.exe` **85.8 MB**（无内嵌知识库，比麻将版 87.2 MB 略小） |
| 构建冒烟 | `/intake` 200、`/api/xspec/intake/library` 200、`atoms?game=通用基座` 200 |
| 交付 | 复制到目标 `tools/rule-studio.exe`；交付前按路径停掉了一个残留实例 |
| 交付冒烟（从 tools 启动） | 三条同上，全 200 |
| 自动发现（不带 `--project-root`） | 日志：`项目根：E:\WorkProjects\xc-spec-clarify` / `知识库：…\knowledge（直接读写，不做副本）` |
| 副本检查 | `%LOCALAPPDATA%/RuleStudio/xspec` 下无 `kb/`（确认不解压知识库） |
| 麻将回归 | `build/bun/RuleStudio-0.2.0-win-x64.exe` 重打包，四项冒烟全绿 |
| `--flavor xspec --electron` | 立即报错并给出修法，不产出任何包 |

测试与类型检查：`npx tsc --noEmit` 无错误；全量两次连跑 **1154 / 1154**
（期间出现一次既有 HTTP flake，见 `dev-docs/experience/flaky-http-tests-under-parallel-full-run.md`）。

---

## 5. 实施中踩到的三个坑（已修）

| 现象 | 根因 | 修法 |
| --- | --- | --- |
| 构建报「需要 `RULE_STUDIO_WORKSPACE`」 | `buildBun()` 头部整段替换没命中，仍在调 `stage-bun-assets.mjs` | 用精确片段重写，`isXspec` 分支独立 |
| 冒烟 404 `/chat-widget/chat-lib.js`、`/fonts.css` | xspec 服务不提供 widget 与字体，页面也不需要 | 删掉 xspec 的 widget 打包与解压，冒烟表换成知识库读取断言 |
| 交付冒烟一直等到超时 | 就绪探针写死 `/api/onboarding`（xspec 没有） | 探针按 flavor 区分 |

顺带修了 `versionTxt` 段落替换未命中导致的「VERSION.txt 仍是旧格式」，最终字段已核对（见 §3.2）。

---

## 6. 计划中的 P0–P4 已全部完成

| 阶段 | 产物 | 状态 |
| --- | --- | --- |
| P0 | 项目根发现、knowledge 只读、session 与五步门禁 | 完成 |
| P1 | 基线推荐与确认 Gate（兼容 `baseline-candidates.js`） | 完成 |
| P2 | 原子点/模块稿校验与问答 Gate（不接 AI） | 完成 |
| P3 | 候选、diff 预览、二次确认写入、`check-cards.js` 检查 | 完成 |
| P4 | xspec Bun flavor 与 tools 交付 | 完成 |

---

## 7. 遗留（不在本计划内，按需再排）

1. **AI 生成**：第 2 步仍靠人/Skill 提供 `atoms.md` 与模块稿。接模型需要单独设计提示词与输出校验（计划 §10 的 D2）。
2. **问题卡片视觉层级**：类别/位置/编号都用同一种灰胶囊，可用但不够好读。
3. **`check.md` 只能读不能编辑**：xspec 要求这一步是人写逐条结论，目前 UI 只展示。
4. **版本升级通道**：计划外的旧议题（`dev-docs/design/2026-11-30-桌面端版本升级方案-参考cc-switch.md`）仍未实施，xspec 版同样沿用「手动替换 exe」。
5. **xspec 版没有 Electron 形态**：目前只做 Bun 单文件；如果将来需要原生窗口，需要另建 Electron 入口（不建议，成本高收益低）。
