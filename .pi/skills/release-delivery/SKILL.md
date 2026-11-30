---
name: release-delivery
version: 1.1.0
display_name: 版本交付打包
display_name_en: Release Delivery Packaging
description: >
  Package one project version into a clean delivery directory containing only source, tests and required runtime data, then prove it runs standalone. Use when handing a build to a third party, refreshing a preview directory, or re-checking a delivery folder before shipping.
description_zh: >-
  把一个项目版本打包成只含源码、测试与必要运行时数据的干净交付目录，验证它能独立跑起来，再在目标工程里提交并推送。适用场景：交付给第三方前、刷新预览目录、发布前复核交付物。
description_en: >-
  Package one project version into a clean delivery directory containing only source, tests and required runtime data, then commit and push it inside the target project. Use before handing a build to a third party, when refreshing a preview directory, or when re-checking a delivery folder before shipping.
---

# 版本交付打包

## Capability

这个 Skill 提供「把一个版本打包成第三方可直接运行的干净目录」的能力，当用户要求交付、刷新预览目录、或复核交付物时触发。

产出三样东西：干净的交付目录、一份实际跑过的验证结论、目标工程里已推送的提交。**没有跑过验证、或没推进目标工程就不算交付完成。**

## When to Use

- 交付给第三方 / 客户 / 外部评审之前
- 刷新一个已存在的交付或预览目录
- 不确定交付目录是否干净、是否还能独立运行
- 想确认某个功能改动是否已经进到交付物里
- 说「交付到 preview」「刷新 preview」「打一版给外面」

## Capability Boundary

负责：

- 按清单从当前仓库产出干净交付目录
- 排除文档、开发沙盒、第三方参考、构建与运行产物
- 在**交付目录里**实跑安装、测试、启动、CLI 校验
- 在**目标工程**里提交交付物并 push
- 报告交付清单、验证结果、提交与推送结果

不负责：

- 改业务代码、修测试（发现失败只报告，不顺手改）
- 在本仓库（被交付的源码工程）做 git 提交——那是开发流程的事，本 Skill 只写目标工程
- 打 tag、发版公告
- 删除仓库内任何文件
- 决定交付范围（范围由项目清单定义，模糊时必须问用户）

## Inputs

| 输入 | 必需 | 说明 |
| --- | --- | --- |
| 目标目录 | 是 | 用户指定的交付路径；未指定时读项目清单里的默认值 |
| 交付范围 | 否 | 默认由项目清单（`scripts/deliver.mjs` 或等价 manifest）定义 |
| 是否含派生代码 | 否 | 如含第三方派生 bundle，必须同时交许可声明（NOTICES） |
| 提交信息 | 否 | 目标工程 commit message；未指定时用 `chore(delivery): 同步 <项目名> 交付 <YYYY-MM-DD>` |

## Main Workflow

1. **确认目标目录。** 目标必须是**专用**目录（如 `<其他项目>/preview`）。若目标是仓库本身、仓库父目录、或任何包含 `.git` 的现有工程，停止并回报，不得写入。

2. **定位清单。** 优先使用项目现有的交付脚本（本仓库：`scripts/deliver.mjs`，清单由其中的 `DIR_PREFIXES` / `ROOT_FILES` / `EXCLUDE_PREFIXES` / `RUNTIME_DATA` 定义）。
   没有脚本时，从 `git ls-files` 派生清单，**不要把工作区整目录 rsync**（会把日志、缓存、临时产物带进交付）。

3. **执行打包。** 打包前先**停掉跑在目标目录上的服务进程**：用
   `netstat -ano | grep <端口>` 找到监听进程，再用
   `Get-CimInstance Win32_Process -Filter 'ProcessId=<pid>'` 核实命令行归属——入口文件或
   工作目录落在目标目录里的才停。清空重建会让运行中服务的文件失效；且用户浏览器连着
   旧进程时，会把「已修复」继续看成「未修复」。注意：多个项目的同构工作台可能占相邻端口
   （默认 4173，被占顺延 4174/4181…），**不要按端口号想当然杀进程**，按命令行确认。验证
   阶段拉起的 smoke 服务也要在结束后停掉，不留残留进程。清空并重建目标目录，逐个复制清单内文件。范围有歧义（含不含测试、含不含资产、含不含派生 bundle）时先问，不猜。

4. **补齐交付必需的「非源码」项。** 常见三类，缺一个交付就跑不起来：
   - 运行时数据（被 gitignore 的生成产物，如 `documents/`）
   - 启动说明（唯一允许的 md，写 Node 版本、安装、启动、常用命令）
   - 第三方许可声明（只要有派生代码就必须有）

5. **在交付目录里验证。** 必须在目标目录执行，不能在仓库里执行后声称通过：

   | 检查 | 命令 | 通过条件 |
   | --- | --- | --- |
   | 干净性 | `ls -a` + `find . -maxdepth 2 -type d` | 只有清单内目录；无 `.git` `node_modules` `dev-*` `docs` 等 |
   | 依赖安装 | `npm install` | 无错误；依赖数量与预期一致 |
   | 测试 | `npm test` | 全绿 |
   | 类型检查 | `npm run typecheck`（若有） | 无错误 |
   | 启动 | 起服务 + `curl` 关键路由 | 全部 2xx |
   | CLI | 项目自带校验命令 | 输出通过 |

6. **在目标工程提交并推送。** 交付物必须落到目标工程的 git 里，否则第三方拿到的目录随时可能丢。

   ```bash
   git -C <目标目录> rev-parse --show-toplevel     # 必须成功，否则不是 git 工程
   git -C <目标工程> check-ignore -q <目标目录>     # 被 ignore 则提交为空，直接判失败
   git -C <目标工程> add <交付目录相对路径>          # 只 add 交付目录，不 add -A
   git -C <目标工程> commit -m "chore(delivery): 同步 <项目名> 交付 <YYYY-MM-DD>"
   git -C <目标工程> push                            # 无 upstream 时用 push -u origin HEAD
   ```

   提交前若目标工程存在**其他**未提交改动，先报告并只提交交付路径，不连带提交别人的改动。

7. **报告。** 交付路径、文件数与体积、排除项、每项检查的实际结果、目标工程 commit hash 与推送结果。任何一项未通过，明确写「未通过 + 原因」，不得用「应该没问题」代替。

## Verification Gate

以下视同交付未完成，禁止宣称成功：

- 只在仓库里跑测试、没在交付目录里跑
- 页面路由返回 404（常见原因：运行时数据没打进去）
- 交付目录里出现 `.git`、`node_modules`、日志、缓存、`dev-docs`、`docs`、`thirdparties`
- 含第三方派生代码却没有许可声明
- 交付目录被目标工程 `.gitignore` 忽略（提交为空、目录不会进远端）
- 目标工程 commit 成功但 push 失败，却报告「已交付」

## Error Policy

- 验证失败：报告失败项与最小复现命令，交回用户决定，**不自行修改业务代码或删除测试**。
- 清单与需求冲突（用户要的没在清单里）：先问，不临时扩大复制范围。
- 复制中途失败：删除半成品目标目录后重跑，不留半写状态。
- 不清理仓库：本流程只读仓库、只写目标目录。禁止 `rm -rf` 任何仓库内路径。
- git 相关：不 `push --force`、不 `commit --amend` 目标工程已有提交、不在本仓库提交；push 失败（鉴权/网络/保护分支）只报告原始错误，不反复重试。

## 本仓库清单（交付清单的唯一真相源）

```bash
node scripts/deliver.mjs                     # 默认输出 ../xc-spec-clarify/preview
node scripts/deliver.mjs <目标目录>
```

清单要点：交付 `apps/ packages/ tests/ documents/<variant>/{document,quality-report,diff-warnings,changes,editorial-overrides}` + `package.json` `package-lock.json` `tsconfig.json` `vitest.config.ts` `NOTICES.md` `README-START.md`；排除 `docs/ dev-docs/ dev-examples/ thirdparties/ vendor/ .git .pi .rule-studio/ node_modules/ apps/web/src/fonts/`。

验证命令：`npm install` → `npm test`（用例全绿，数量随版本变化）→ `npm run typecheck` → `PORT=4313 node apps/web/src/index.ts` 后 `curl /`、`/api/doc/hangzhou`、`/api/doc/xiaoshan`、`/gallery` → `node apps/cli/src/validate.ts`。

目标工程：`E:/WorkProjects/xc-spec-clarify`（remote `origin/main`），交付目录 `preview/` 不被 ignore。提交推送：

```bash
git -C ../xc-spec-clarify add preview
git -C ../xc-spec-clarify commit -m "chore(delivery): 同步 MahjongRuleKB 交付 <YYYY-MM-DD>"
git -C ../xc-spec-clarify push
```

## 清单维护

交付范围变化时**改 `scripts/deliver.mjs`，不改本 Skill**：四处分别是 `DIR_PREFIXES`（源码目录）、`ROOT_FILES`（根文件）、`EXCLUDE_PREFIXES`（生成资产）、`RUNTIME_DATA` + `START_DOC`（运行时数据与启动说明）。脚本基于 `git ls-files`，天然排除 gitignore 的运行产物；新增依赖子目录时不需要动本文件。

## Completion

同时满足才算完成：

1. 目标目录存在且只含清单内条目
2. 交付目录内 `npm install` / `npm test` / 启动 smoke 的实际输出都通过
3. 目标工程里已有本次交付的提交，且 `git status -sb` 显示与远端同步（无 ahead）

## References

- 交付实现（清单）：`scripts/deliver.mjs`
- 交付说明文档：`README-START.md`（由脚本生成，唯一随交付的 md）
- 许可声明：`NOTICES.md`、`thirdparties/REFERENCES.md`（`thirdparties/` 本身不进交付）
