# 口径核对

技能与知识库**住在工作区里**（新建工作区时从 xc-spec-clarify 导入一次），分析只读工作区，`xtemp` 也写在库内。

```bash
# 1) 新建工作区时一起导入（推荐）
node apps/cli/src/init-workspace.ts --from <旧仓库> --to <工作区> --xspec-source E:\WorkProjects\xc-spec-clarify

# 2) 已有工作区补导入 / 更新（默认跳过已存在的目录，需覆盖加 --force）
node apps/cli/src/import-xspec.ts --to <工作区> --from E:\WorkProjects\xc-spec-clarify [--force]

# 3) 核对工作区里的口径
RULE_STUDIO_WORKSPACE=<工作区> node dev-examples/xspec-clarify-check/check.ts
```

`real-workspace.ts` 用临时目录跑一次「导入 → 读工作区口径 → 拼提示词」，不碰真实工作区。
