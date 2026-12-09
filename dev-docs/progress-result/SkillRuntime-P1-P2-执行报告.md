# Skill Runtime P1/P2 执行报告

- 日期：2026-12-02（接 `SkillRuntime-P0-执行报告.md`）
- 范围：`dev-docs/design/skill-workflow-requirements/` 中 P1-12 ～ P2-16 以及 P0-04/P0-08 的补全
- 工程结果：**16 个需求实现完成**；优化后全量 `npx vitest run` → 62 文件通过 / 3 跳过，**859 passed / 35 skipped**；`npx tsc --noEmit` 无错
- 真实环境验收：**待执行**；当前会话没有 `RULE_STUDIO_WORKSPACE` 与已配置真实模型，不能对外声称已发布
- 参考：`thirdparties/openworkbuddy` 仅提炼方法论（PolyForm Noncommercial，未复制代码）

## 一、本轮新增能力

| 需求 | 交付 |
| --- | --- |
| P0-04 补全 | `llm_request_started/completed` 事件；记录器自动补 `run_started` / `run_completed` / `run_failed`；`GET /api/assistant/runs/<id>/events?after=N` 按 sequence 续读 |
| P0-08 补全 | 事件全集落盘 + `/runs` 页面（run 列表、时间线、Skill 步骤、工具耗时、产物）+ 聊天内 Skill 条目 + `checkpoint_saved` |
| P1-12 | `skills/variant-intake-interview/SKILL.md`（6 步、requires 与 Intake 工具对齐）+ 能力对齐测试 |
| P1-13 | `/runs` 详情面板与 `GET /api/assistant/artifact?path=` 受控预览（只读 `workspace-files/output/**`、64KB） |
| P0-10 | `tests/studio/skills/security.test.ts`（9 条，覆盖 T7.2 九项） |
| P1-14 | 三个通用包的 `package.json` / `README.md` / 独立 `tsconfig.json`；边界与外部消费者端到端测试 |
| P2-15 | 最小 OPC ZIP 读取器 + DOCX/XLSX/PPTX + PDF 解析；扫描版给 OCR 提示；`read_workspace_document` 接入 bytes 通道 |
| P2-16 | `apps/web/src/workflow/agent-cli.ts`：一次性 staging（授权输入/Skill 复制）、环境白名单（密钥类永不外传）、超时/取消真杀进程、产物只从 staging/output 发布回授权输出目录 |

## 二、关键设计与边界

1. **Skill 正文只进请求副本的 system**：`withSkillContext()` 每轮把目录与已加载正文拼到 system 的临时副本上，历史与快照保持干净，所以暂停恢复能重放同一份上下文。
2. **恢复不静默换版本**：快照只存 `loaded_skills`（名称/版本/Hash），恢复时重载比对；不一致抛 `SkillResumeError`，Web 侧把 PendingQuestion 标 `stale` 并返回 409。
3. **工具与权限分离**：`use_skill` / `report_skill_progress` / `read_skill_resource` 都是 Runtime 控制工具，不进业务注册表；`requires` 只做预检，缺工具直接拒绝加载。
4. **写边界只有一条**：`workspace-files/output/**`。`rulebook/specs`、`.rule-studio/transaction`、工作区根一律拒绝，正式规则仍走 Proposal → Approval → Transaction。
5. **可观测性不记录模型推理**：事件只存结构化字段，参数/结果摘要截断 400 字符；events JSONL 逐条落盘，run.json 汇总按 300ms 节流，finish 强制立即落盘。
6. **解析保真度显式化**：`ParsedDocument.metadata.fidelity` 区分 `structured` / `text-only` / `partial`，Office/PDF 的部分提取不能当完整事实源。

## 三、已知限制与偏差

| 项 | 说明 |
| --- | --- |
| SSE 续播 | 事件已全量落盘，断线续读用 `?after=` 轮询实现；SSE 仍负责实时推送（未做 SSE 的 Last-Event-ID 续播） |
| P1-12 真实资料端到端 | Skill 与工具集对齐、步骤齐全，但用真实萧山资料跑完整对话需要 `RULE_STUDIO_WORKSPACE` 与已配置模型，属人工验收，本会话未执行；验收步骤见 `dev-docs/guides/2026-12-02-变体导入Skill真实环境验收.md` |
| P2-16 隔离边界 | CLI 已改为一次性 staging：只复制授权输入/Skill，真实 workspace 不再作为 cwd；仍非 OS 级沙箱，不可信二进制应在容器或隔离账号运行 |
| P2-16 MCP/HTTP | 只完成 CLI 适配（需求要求「至少一种」）；MCP/HTTP 等确认外部服务后按同一接口扩 |
| PDF | 只提取文本层（未压缩与 FlateDecode）；扫描件、加密件明确报错/告警，无 OCR |
| Skill 目录缓存 | 每轮对话重新扫盘，Skill 数量上来后再加签名缓存 |

## 三之二、intake AI 分析口径接入（2026-12-02 追加）

`/intake` 第 2 步的 AI 拆解原先用仓库内置提示词。现在口径（技能 + 差异规则 + 知识库）**住在工作区里**：
新建工作区时从 `xc-spec-clarify` 导入一次，之后分析只读工作区，`xtemp` 也生成在库内。

| 项 | 工作区位置 | 上限 |
| --- | --- | --- |
| 执行技能 | `.opencode/skills/**/SKILL.md`（第 2 步用 `2-diff-atom-skill`） | 8KB，去 front matter |
| 差异口径 | `.opencode/skills/xspec-structure-diff/references/rules.md` | 6KB |
| 基线已有卡片 | `knowledge/<基线链>` 的 `#### ID 名称` | 6KB / 每库 40 条 |
| 工作产物 | `xtemp/<玩法>/{source,diff}/…` | — |

导入命令（工作区创建时）：

```bash
node apps/cli/src/init-workspace.ts --from <旧仓库> --to <工作区> --xspec-source E:\WorkProjects\xc-spec-clarify
node apps/cli/src/import-xspec.ts --to <工作区> --from E:\WorkProjects\xc-spec-clarify [--force]
```

- 导入把 `.opencode/skills` 与 `knowledge` 复制进工作区，文本统一 CRLF→LF；已存在的目录默认跳过，`--force` 才覆盖（避免冲掉工作区里改过的知识库）。
- 导入写 `.rule-studio/xspec-source.json`：来源、时间、内容哈希；分析前再算一次哈希，只用于说明「这次用的是哪一版口径」。
- 口径资产定义与哈希只有一份实现：`packages/xspec-assets`，导入端与分析端共用，日志哈希可对账。
- 工作区缺口径资产时，分析直接报错并指路导入命令（不降级、不假装已按技能执行）。
- 外部口径放在提示词前段，**JSON 输出格式要求固定在后段并声明优先级**。
- 真实核对（`packages/dev-tools/smoke/real-workspace.ts`）：导入 39 文件、hash 一致；技能 865 字 / 阶段 10 个 / 提示词约 5.0KB。
- 测试：`tests/server/xspec-clarify.test.ts`（19 条）、`tests/packages/xspec-assets.test.ts`（3 条）。

### 模型配置解析修正（同日追加）

`/intake` 第 2 步原先把 provider 配置只按「用户级」找（`RULE_STUDIO_USER_DATA` / `~/.rule-studio`），
库里明明配了 bianfeng 也读不到，最终静默落到 `~/.pi/agent/models.json` 的全局兜底模型（实测 glm-5.3-flash）。
现改为与工作台同一顺序，并在完全没有配置时直接报错：

1. `<库根>/.rule-studio/providers.json`（工作台设置实际写入的位置）
2. `RULE_STUDIO_USER_DATA/providers.json` / `~/.rule-studio/providers.json`
3. 都没有 → `providers_missing` 报错，提示去「设置 → 服务商与模型」配置，并说明会退到不可信的全局兜底模型

核对脚本：`packages/dev-tools/smoke/check-providers.ts`（实测解析到 bianfeng/deepseek-v4.1-flash-official）。

同一类问题在另外三处也修了（都曾静默落到全局兜底模型）：

| 入口 | 原来 | 现在 |
| --- | --- | --- |
| `/intake/analyze`（`extraction-runner.ts`） | `resolveChatModel(model, { kbRoot })` 只认库根，缺了就兜底 | 先 `requireProvidersConfig(kbRoot)`，缺配置直接报错 |
| 工作台助手三个入口（`/api/assistant*`） | 只传用户级 `providersPath(kbRoot)` | 与设置页同顺序：库根 > 用户级 > 报错 |
| 改稿提案（`proposeEdit`） | `resolveChatModel()` 无 kbRoot，必然走全局兜底 | 传入库根 + 解析后的 provider 文件 |

解析逻辑只有一份：`apps/web/src/providers-store.ts` 的 `resolveProvidersConfigFile` / `requireProvidersConfig`；
测试：`tests/server/providers-resolution.test.ts`。

## 三之三、工作区删除与「无工作区」守卫（2026-12-02 追加）

原本「当前使用中的工作区」不给删除按钮，后端也拒绝；只有一个工作区时用户无路可走。现在：

| 行为 | 说明 |
| --- | --- |
| 删除当前工作区 | 允许。库内副本移入 `<workspacesDir>/.trash/<名字>-<时间戳>`（可找回）；外部登记目录只解除登记、文件保留 |
| 删除之后 | `config.kbDir` 清空（不偷偷切到别的库）；服务端守卫：页面 303 → `/workspaces?need=workspace`，接口 409 `no_workspace` |
| 仍可用 | `/workspaces`（含新建/导入/切换）、`/settings`、字体与 widget 静态资源 |
| 启动 | 没有工作区也能起服务（不再 exit(2)），进 `/workspaces` 新建或导入即恢复 |

实现：`workspaces-store.deleteWorkspace`（新增 `clearedCurrent`）、`readWorkspaceState`、`app.ts` 的 `hasWorkspace` 守卫 + `workspaceStateResolver` 选项（只有入口 `index.ts` 传，测试与嵌入式调用不受影响）。
测试：`tests/server/workspaces.test.ts`（删除当前库、删光后 303/409、`/workspaces`+`/settings` 仍 200）。

## 三之四、工作区页改为「拖入需求文档」（2026-12-02 追加）

去掉了「导入压缩包」「导入文件夹」两张卡，换成一个整宽拖放区：

| 拖入 | 行为 |
| --- | --- |
| `.md` / `.txt` | `POST /api/workspaces/from-doc`：新建工作区（名取文档名去扩展名，不继承模板原始资料）→ 写入 `rulebook/sources/<玩法>/`（优先非 hangzhou 变体）→ 自动切换 → 跳 `/intake` |
| `.zip` | 仍走原 `import-zip`（能力保留，只是没有卡片入口） |

服务端：`createWorkspaceFromDoc`（文件名消毒、只收 md/txt、2MB 上限、CRLF→LF）。
测试：`tests/server/workspaces.test.ts`（新建并落盘、非法类型/空文档被拒、页面不再出现旧入口）。

## 三之五、intake 第 1 步只上传 + 「判定基线」独立步骤（2026-12-02 追加）

按 xc-spec-clarify 的 `1-diff-baseline-skill` 重新分工：第 1 步只上传原文；集成哪个基线由下一步按知识库判定。

| 环节 | 行为 |
| --- | --- |
| 第 1 步上传 | `POST /api/intake/inbox` → `rulebook/sources/_inbox/<file>.md`（不绑定玩法）；页面给「下一步：判定基线」入口 |
| 第 1 步页内「判定基线」 | 选原文 → 点「让模型判定」→ `POST /api/intake/baseline/recommend`：提示词 = `1-diff-baseline-skill/SKILL.md` + `references/rules.md` + 候选库索引 + 原文前 4K；**候选由代码从 `knowledge/` 算出，模型只能在候选里选** |
| 确认 | `POST /api/intake/baseline/confirm`：校验基线在候选内 → `createVariantSkeleton` 建玩法 → 文档移进 `rulebook/sources/<玩法>/` → 写 `.rule-studio/intake/<玩法>.baseline.json` |
| 口径资产 | 建工作区（含拖入文档）时自动从 `xc-spec-clarify` 拷 `.opencode/skills` + `knowledge`（实测 219 文件）；缺时基线页有「拷一份进来」按钮（`POST /api/intake/knowledge-import`） |

真实模型实测（`packages/dev-tools/smoke/baseline-smoke.mjs`）：上传《湖州麻将》→ 推荐 `knowledge/通用基座`，依据写明「在全文规则上新开一局」并解释为何不选同名相近的《杭州麻将》。
测试：`tests/server/intake-baseline.test.ts`（9 条）、`tests/server/intake-endpoint.test.ts`（第 1 步只剩上传）。

判定基线现在就在第 1 步页面里（`/intake/baseline` 只做 303 回 `/intake/upload`），客户端脚本单独发 `/intake-baseline.js`，避免塞进页面模板的转义问题。

已知限制：玩法骨架仍固定继承杭州基座（Rule Studio 的变体模型只有 hangzhou 一个 base），基线判定结果先记录在 `.rule-studio/intake/*.baseline.json`，尚未影响编译。

## 三之六、工作区卡片：名称来自第 1 步，展示最近更新（2026-12-02 追加）

| 问题 | 处理 |
| --- | --- |
| 卡片名字是文档文件名 | 拖入文档建库只用占位名「未命名玩法」；第 1 步新增「工作区名称」输入（推荐后预填原文标题），确认时 `renameWorkspace` 改名 |
| 卡片显示 hangzhou / xiaoshan 标签 | 去掉变体标签（内部 id 对用户无意义），只保留「外部」标记 |
| 卡片显示绝对路径 | 换成「最近更新 12-08 17:39」：`workspaceActivity` 取 workspace.json / intake.json / runs / documents / rulebook 几处 mtime 的最大值，不递归扫全库 |

端到端实测（`packages/dev-tools/smoke/rename-smoke.mjs`）：建库名「未命名玩法」→ 确认基线填「曲靖飞小鸡麻将」→ 列表里名字已改、updatedAt 有值。

## 三之七、工作区卡片交互与 key（2026-12-02 追加）

| 项 | 处理 |
| --- | --- |
| 「切换」按钮 | 去掉；点整张卡片（或聚焦后按回车）= 切到该工作区并进 `/workbench`；当前库直接进 |
| `data-dir` 绝对路径 | 换成 `data-key`（目录 sha256 前 16 位）；服务端 `switch/delete/export` 支持 key，`dir` 保留给 CLI/桌面端 |
| 无当前工作区 | `/api/workspaces` 的 `current` 返回 `null`，不再显示成服务启动的 fallback 根 |

实测：点卡片后 `switch` 返回 ok，`/workbench` 200；页面无 `data-dir`、无「切换」按钮。

## 三之八、第 1 步：原文可删除，名称/目录名 AI 预填（2026-12-02 追加）

| 项 | 处理 |
| --- | --- |
| 原文列表 | 右侧加垃圾桶按钮（行内 SVG，无 emoji）；点击二次确认 → `POST /api/intake/inbox/delete` → 只刷新列表 |
| 删除安全 | `removeInboxDoc` 走 `safeDocName` 消毒，`../../workspace.json` 这类被拒（实测报「只支持 .md / .txt」） |
| 工作区名称 | 模型按提示词返回 `workspace_name`（≤20 字，去「需求/初版/文档」），清洗后预填；无则回落原文标题 |
| 玩法目录名 | 模型返回 `game_slug`（小写英文/拼音 kebab-case），清洗成 `[a-z][a-z0-9-]*` 后预填；不行就回落文件名 slug |

## 三之九、坑：页面内联脚本的换行转义（2026-12-02）

现象：第 1 步的原文列表与垃圾桶按钮都不显示。
根因：`window.confirm('删除这篇原文？
' + name)` 写在页面模板字符串里，`
` 被模板层先解析成真实换行，输出到浏览器的 JS 里就成了未闭合字符串 → 整段内联脚本 SyntaxError。
修法：源码写 `\n`；并加用例把渲染后的每个内联 `<script>` 丢给 `new Function()` 做语法检查（不执行），这类漏转义以后会当场失败。

## 三之十、dev-examples 清除与 dev-tools 包化（2026-12-02）

目标：`dev-examples/` 里的逻辑改成 package 模式放 `packages/` 下，目录清掉。

| 原内容 | 处理 |
| --- | --- |
| `count-tests.mjs` `fetch-fonts.mjs` `serve-snapshot.mjs` `migrate-imports.mjs` | → `packages/dev-tools/src/`：纯函数 + CLI 双形态，纳入类型检查，`npm run count-tests / fetch-fonts / serve / migrate-imports` |
| `skill-smoke/` `xspec-clarify-check/` `real-extract.test.ts` | → `packages/dev-tools/smoke/`：7 个脚本，`npm run smoke:* / check:*`；`real-extract` 从 vitest 用例改成独立脚本（本来就手动跑） |
| `bun-exe-spike/` | 删。正式实现在 `apps/desktop/bun-entry.ts`（124 行 vs spike 34 行），含 88MB 未跟踪产物 |
| 24 个 `patch-*/s1-*/s6-*/w3-4-*/capture-*/build-*/fix-*/inject-*/record-*.mjs`、`compare-css.mjs` | 删。全部是对 `server/viewer.ts`/`server/app.ts` 做字符串替换的一次性补丁，目标文件早已迁到 `apps/web/src/` 不存在 |
| `style-capture/`（285 文件 17MB）`w1-ai-sample/` `w5-drill/` `xiaoshan-split/` | 删。抓取产物 / 历史报告产物 / 已完成的 2025-11 迁移脚本，git 历史可回溯 |

顺手修的 bug：工具的 CLI 守卫写成 `import.meta.url === `file://${argv[1]}``，Windows 下 `argv[1]` 是 `C:\…`、`import.meta.url` 是 `file:///C:/…`，**永远不相等，CLI 入口从不执行**（`serve.ts` 无参 exit 0 而不是 1）。改成 `isMain()` 用 `fileURLToPath` 比较。

同步：`.gitignore` 去掉 9 条 dev-examples 规则；`tsconfig.json` 不再 exclude；`vitest.config` 注释；`CLAUDE.md` 沙盒章节改为 dev-tools 包规范（含「不再接受一次性 patch 脚本」）；`AGENTS.md` 包表补 workspace-core / document-parser / skill-runtime / xspec-assets / dev-tools。
测试：`tests/packages/dev-tools.test.ts`（8 条：migrate 真实重写与 dry、serve 防逃逸、detectType、isMain、包结构、守卫写法不回流）。

## 三之十一、工作区卡片入口与第 1 步自动判定（2026-12-02 追加）

**问题 1**：点工作区卡片一律跳 `/workbench`，但 intake 还没走完的工作区也被带进了工作台，跳过了剩余步骤。
**根因**：卡片的「● 当前」只表示「被选中」，不表示「intake 完成」；跳转目标写死。
**修法**：`apps/web/src/workspace-entry.ts` 新增 `workspaceEntry(kbRoot, variants)`，`/api/workspaces` 给每个工作区带 `entry`：

| 判定（先命中） | 去哪 |
| --- | --- |
| `_inbox/` 有待判定原文 | `/intake/upload` |
| 没有任何非基座玩法（没确认过基线） | `/intake/upload` |
| 五步向导最后一步（提案）未完成 | `/intake/upload?v=<玩法>`（stepper 自己显示哪步可点） |
| 全部完成 | `/workbench` |

卡片按 `w.entry.url` 跳转，title 与正文显示原因（「需求分析：有原文待判定基线」等），点之前就知道会回到哪。磁盘异常一律按回 intake 处理。

**问题 2**：第 1 步要手动点「让模型判定」。
**修法**：`intake-baseline-client.ts` 在 `loadInbox()` 完成后，若 inbox 有原文且尚无结果就自动 `startRecommend()`；`autoRan` 闸保证只自动跑一次（避免重渲染/换原文时反复调模型烧钱），按钮改名「重新判定」留作手动入口。

测试：`tests/server/workspace-entry.test.ts`（5 条）、`intake-baseline.test.ts` 自动判定闸、`workspaces.test.ts` 卡片按 entry 跳转。

## 三之十二、Intake 任务状态管理 Batch 1（2026-12-02）

按 v2 需求 §7 实施，只做状态管理核心，不碰页面与路由。

| 文件 | 职责 | 关键决定 |
| --- | --- | --- |
| `status/schema.ts` | 12 状态节点键集、节点/进度/activeRun/navigation/task/file Zod | `freshTask`/`normalizeTask` 补缺键；`taskId` 必须 kebab；`changeId` 必须 `CHG-nnn` |
| `status/migration.ts` | intake.json(v1) → v2 | **身份只认 `.rule-studio/intake/<v>.baseline.json`**。不能认 `variants/<v>/manifest.yaml`——真实工作区从模板拷贝时自带 xiaoshan manifest，会误判为已确认（单测漏了、真实工作区抓到） |
| `status/store.ts` | `setSub` 唯一写入口 | 锁 `O_EXCL` + 随机 owner token，释放核对 owner 不按 pid；`revision` CAS；`rename draft→<variant>` 与 subs 同一次落盘；`resetDraft` 新上传重置；读 正式→.bak→迁移→空 |
| `status/projection.ts` | 12 个 `derive(ctx)` + `mergeSubs` + 聚合 + 摘要 | 业务产物是唯一事实源；推导覆盖记录里的完成判定，`running/failed/interrupted` 只信记录（2.2 例外：extraction 落盘即 done）。5.3 看正文「（待补）」不看 `ready`。1.1 正式任务看 `sourcePath` 不看 `_inbox`（确认后不退回） |
| `status/navigation.ts` | `touch`（记 lastVisited）/ `navigate`（算 resume 与 URL） | 两者分离：做完第 3 步回头看第 1 步，点卡片仍回第 5 步（第 4 步只读有数据即算完成） |
| `workspace-core/atomic.ts` | `writeJsonAtomic`（tmp 带 pid、旧文件转 .bak、失败还原）/ `readJsonRecover` / `sweepTempFiles` | 替换 pending-store 与 intake-progress 的 3 份副本；仓库还有 8 份同模式（xspec-intake/*、proposals-api、extraction-runner）未动，另开批次 |

**真实工作区只读验证**（不写盘）：ws-mxepzxe6 → `draft`，1.1 done，resume 第 1 步；ws-mxfhy25p → `qujing-feixiaoji`，1.4 done（manifest），1.1 pending（Batch 1 之前没记 sourcePath，Batch 2 接线后自愈）。

测试 50 条：schema 11 / store 20 / projection 19。含 CAS 首写、锁 owner 不匹配不删、持有者死接管、两次 rename 间崩溃读 .bak、手删答案回退、2.2 partial/failed 三态、多变体隔离。

## 四、测试索引

| 范围 | 文件 |
| --- | --- |
| Skill 解析/检索/prompt | `tests/packages/skill-runtime.test.ts` |
| Runtime 加载/预算/恢复/进度/资源 | `tests/studio/skills/runtime.test.ts` |
| 安全边界 | `tests/studio/skills/security.test.ts` |
| Skill 磁盘扫描 | `tests/server/skills-provider.test.ts` |
| 内置 Skill 与工具对齐 | `tests/server/builtin-skills.test.ts` |
| 工作区工具 | `tests/server/workspace-tools.test.ts` |
| 运行事件 / `/runs` / 产物预览 | `tests/server/runs.test.ts` |
| intake 分析口径（工作区资产/哈希） | `tests/server/xspec-clarify.test.ts`、`tests/packages/xspec-assets.test.ts` |
| 外部 CLI 适配 | `tests/server/agent-cli.test.ts` |
| 文档解析（文本/结构化） | `tests/packages/document-parser.test.ts` |
| 文档解析（Office/PDF） | `tests/packages/document-parser-office.test.ts` |
| workspace-core | `tests/packages/workspace-core.test.ts` |
| package 边界与消费者 | `tests/packages/package-boundary.test.ts` |
| dev-tools（工具/CLI 守卫） | `tests/packages/dev-tools.test.ts` |
| Intake 任务状态（schema/store/projection） | `tests/server/intake-status-schema.test.ts`、`intake-status-store.test.ts`、`intake-status-projection.test.ts` |
