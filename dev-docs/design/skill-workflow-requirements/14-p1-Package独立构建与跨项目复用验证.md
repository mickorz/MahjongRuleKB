# P1-14 Package 独立构建与跨项目复用验证


## 状态（2026-12-02）：完成

- 三个通用包都有 `package.json`（`@mahjong-kb/*`、exports）、`README.md`、独立 `tsconfig.json`，`npx tsc --noEmit -p tsconfig.json` 各自通过
- 边界检查 + 外部消费者端到端样例：`tests/packages/package-boundary.test.ts`
- 未做：发布 npm / 拆独立仓库（需求明确不在本阶段）

## 目标

证明已稳定的通用能力不仅位于 `packages/` 目录，而且能在其他项目按公开 API 独立构建和使用。

## 需求

- 为实际抽取出的通用 package 提供独立 `package.json`、exports、类型声明、构建脚本、README 和测试；package 名称与包管理策略以 P0-01 决议为准。
- 禁止 package import `apps/*` 或麻将领域业务实现；建立依赖检查，防止循环依赖。
- 建立最小外部消费者样例：创建工作区、注册文本解析器、加载 Markdown Skill、注入授权工具并写入输出目录。
- 在不引入 MahjongRuleKB 业务源码的条件下完成构建与运行验证；发布 npm 或拆仓不属于本需求。

## 验收

- 每个已抽取 package 可以单独类型检查、测试和构建。
- 外部消费者样例仅通过公开 exports 完成受控 Skill 文件任务。

## 不包含

- 不预先拆成多个 Git 仓库，也不建设 package Marketplace。
