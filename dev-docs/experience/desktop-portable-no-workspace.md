# 便携版/安装版启动即退出：旧数据目录被误判为有效工作区

- 日期：2026-11-30
- 关键词：Electron 打包、用户数据目录、工作区迁移、误判

## 现象

打包后的桌面端（`dist/win-unpacked/规则知识库工作台.exe`）双击后窗口一闪即退，日志：

```
[server] [W3] 未找到工作区：设置 RULE_STUDIO_WORKSPACE 指向工作区目录（含 workspace.json）
[server] 意外退出（code=2）
```

## 根因

两层问题叠加：

1. `apps/desktop/main.mjs` 的 `looksLikeKb(dir)` 判据是「有 `documents/` 目录」——
   这是**工作区分离前**的旧判据；工作区契约现在是 `workspace.json`。
2. 用户数据目录 `%APPDATA%/mahjong-rule-studio-desktop/kb` 是旧版本留下的（只有
   `documents/` + `packages/rulebook/`）。`looksLikeKb` 返回 true → 不去拷内嵌知识库 →
   直接把这个非工作区目录交给服务 → 服务校验 `workspace.json` 失败退出。

即：判据比真实契约宽松，旧数据把升级路径挡住了。

## 解决

- 判据改为 `existsSync(join(dir, "workspace.json"))`（与工作区契约一致）
- 新增 `upgradeLegacyKb(dir)`：旧目录**原地升级**而不是覆盖
  - `packages/rulebook/` → `rulebook/`（搬正后删 `packages/`）
  - 补 `documents/`（若缺）
  - 写 `workspace.json`（variants 从 `rulebook/compiled/` 目录推断）
- 内嵌知识库本身缺失时弹错误框并退出（不再静默）

## 预防

1. **「像不像」判据必须用契约文件，不要用内容目录**。内容目录（documents）在迁移过程中会先于契约文件存在。
2. 打包类应用要有一条「旧用户数据 + 新版本」的启动路径，并在其中保留用户数据。
3. 冒烟测试应覆盖两种情形：**空用户目录首启** 与 **旧版用户目录首启**。
   只测前者会漏掉本次这个 bug。
