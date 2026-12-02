# @mahjong-kb/workspace-core

工作区内的相对路径、权限与受控文件读写。**通用能力，不含任何麻将/业务知识**。

## 两个入口

| 入口 | 内容 | 是否需要磁盘 |
| --- | --- | --- |
| `@mahjong-kb/workspace-core` | `normalizeRelativePath` / `matchesGlob` / `decideAccess` / `createPolicy` / `isSensitivePath` | 否（纯函数） |
| `@mahjong-kb/workspace-core/node` | `openWorkspace` / `canWrite` / `WorkspaceError` | 是（`node:fs`） |

## 用法

```ts
import { createPolicy } from "@mahjong-kb/workspace-core";
import { openWorkspace } from "@mahjong-kb/workspace-core/node";

const ws = openWorkspace({
  root: "/path/to/workspace",
  policy: createPolicy({ read: ["**"], write: ["workspace-files/output/**"] }),
});

ws.listFiles({ dir: "workspace-files/input", depth: 2 });
const text = ws.readFile("workspace-files/input/a.md");
ws.writeFile("workspace-files/output/report.md", "# 报告\n"); // 默认不覆盖
```

## 保证

- 只接受工作区相对路径；绝对路径、盘符、`..`、空字节一律拒绝。
- 读与写权限分离，写默认全禁；glob 支持 `**`（跨层）、`*`（单段）、`?`。
- `.env` / 私钥 / `.git` / `.ssh` 默认拒绝。
- realpath 校验阻断符号链接逃逸；写入用临时文件 + rename 原子替换。
- 不提供 Shell、网络、删除、二进制写入。

## 不负责

- 正式规则资产的写入（那是 Rule Studio 的 Proposal → Approval → Transaction 流程）。
- 文档语义解析（见 `@mahjong-kb/document-parser`）。
