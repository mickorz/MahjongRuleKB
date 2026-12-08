# MahjongRuleKB

麻将规则结构化知识库：以杭州麻将为基础规则，通过差异化规则描述派生萧山、桐庐、绍兴等地方玩法，供 AI Agent 查询与游戏规则、结算逻辑生成使用。

## 概述

- **定位**：结构化规则知识库（规则/判定/时序/状态/算分/界面九类），而非普通文档存储。
- **基础规则**：杭州麻将好友房核心流程，作为所有地方玩法的派生基准。
- **派生方式**：地方玩法只描述「相对杭州麻将的差异」，由知识库组合出完整可验证的新玩法规则。
- **服务对象**：AI Agent 规则查询、PrdGameSkill 生成游戏 PRD、规则判定代码、结算逻辑与测试用例。
- **现有内容**：`rulebook/sources/` 下的杭州/萧山原始规则文档（只读）、`dev-docs/design/` 下的需求与执行方案。
- **程序与数据分离**（2026-11-30 起）：规则资产与文档产物在**工作区**目录（`workspace.json` + `documents/` + `rulebook/`），不在本仓库；用 `RULE_STUDIO_WORKSPACE` 指向它。

## 快速开始

克隆仓库后按顺序阅读：

- `dev-docs/design/2025-11-24-项目需求.md` —— 知识库建设方案（原始建议书）
- `dev-docs/design/需求分析.md` —— 对建议书的实测分析与修正路线
- `<工作区>/rulebook/sources/hangzhou/hangzhou-core-flow.md` —— 基础规则（杭州麻将原始 PRD，只读）
- `<工作区>/rulebook/sources/xiaoshan/xiaoshan-rules.md` —— 差异化派生示例（萧山麻将结构化规则，只读）

工作区准备（首次）：

```bash
node apps/cli/src/init-workspace.ts --from <旧仓库根> --to E:\KBWorkspaces\mahjong
export RULE_STUDIO_WORKSPACE="E:\KBWorkspaces\mahjong"
```

## 目录结构

```text
<工作区>/                   知识库工作区（程序与数据分离，不在本仓库）
  workspace.json    工作区元数据
  documents/        生成产物与表达层编辑（hangzhou/ xiaoshan/）
  rulebook/         规则知识资产（按生命周期分层）
    sources/       01 原始证据，只读
    specs/         02 正式规范，唯一事实源
      base/hangzhou/
      variants/xiaoshan/
    changes/       03 已归档变更（审计留痕）
    compiled/      04 编译产物，禁手改
  .rule-studio/     运行时数据（事务/会话/审计/providers）
packages/compiler/src/      校验与编译
packages/calculator/src/   确定性计算纯函数
packages/schema/src/       Zod 数据结构定义
tests/         compiler / regression / gold-set
docs/          读者向文档
dev-docs/      开发过程文档（随仓库入库）
packages/dev-tools/  开发工具与冒烟脚本（纯函数工具纳入类型检查；冒烟需真实模型，手动跑）
thirdparties/  第三方参考项目
```
