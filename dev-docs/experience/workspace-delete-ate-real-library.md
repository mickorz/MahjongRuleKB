# 工作区「删除」把主库整个删了 + 配置路径分叉导致的 404/503 连锁

- 日期：2026-11-30
- 关键词：工作区删除、rm -rf、回收站、providers.json 路径、测试污染真实配置

## 现象

1. 打开 `/workbench` 报「文档不存在」，`/api/doc/*` 全 404
2. `E:\KBWorkspaces\mahjong`（主库）整个目录消失，只剩一份 13:11 的副本 `ws-mx3aee89`
3. 聊天报「无法解析 provider baseUrl / apiKey」（被当成回答正文渲染出来）

## 根因（三个叠加）

**A. 删除是物理删除，判据过宽**
`deleteWorkspace` 只在「是当前服务中的工作区」时拒绝，其余一律 `rmSync(recursive)`。
而 `workspacesDir` 配的是 `E:\KBWorkspaces`，主库 `mahjong` 正好住在里面 → 一旦把当前指针切到别的库，
主库就变成"可删除的库内副本"，一次确认框就整库蒸发。

**B. providers.json 位置与工作区耦合**
配置原放在 `<工作区>/.rule-studio/providers.json`。主库没了 → 配置没了 → 聊天 503；
且这条错误消息被前端当模型回答渲染，看起来像"AI 胡说"。

**C. 两条读取路径分叉**
`providersPath()`（apps/web，用户级）与 `loadProvidersConfig()`（studio-runtime，工作区级）各读各的，
配置存用户级时后者读不到 → `/api/assistant/models` 退化成从 `~/.pi/agent/models.json` 兜底。

## 解决

1. 删除改为**移入回收站**：`<workspacesDir>/.trash/<名字>-<时间戳>/`，不再物理删除；
   并新增保护——内置模板来源禁止删除；移入失败则报错且不动任何文件。
2. `providers.json` 固定用户级：桌面端 `<userData>/providers.json`，浏览器 `<主目录>/.rule-studio/providers.json`。
3. `/api/assistant/models` 改用 `loadProvidersRaw()`（同一个 providersPath），消除路径分叉。
4. 测试隔离：providers 相关测试在 `beforeEach` 设 `RULE_STUDIO_USER_DATA` 指向临时目录，
   `afterEach` 清掉，断言改用 `providersPath()`。

## 恢复过程（数据）

- 主库从 13:11 的库内副本 `ws-mx3aee89` 恢复（293 文件，与打包产物 kb-default 的 document.json 哈希一致）
- 配置从仓库 `.rule-studio/providers.json`（bianfeng）恢复

## 预防

1. **任何"删除用户数据"的操作先做成可回收**。确认框挡不住误点，只有回收站挡得住。
2. **配置与数据分离**：API key 这类属于"人"的配置不能放在"库"里，否则库的迁移/删除会连带清空配置。
3. **同一份配置只允许一个读取入口**。两处各写一套路径解析，早晚分叉。
4. **测试必须显式隔离用户级路径**（env 指向 temp），否则会写脏开发者真实配置——这次就这么把真 keys 覆盖成了测试数据。
