# @mahjong-kb/xspec-assets

定义「哪些文件算 intake 口径资产」以及它们的**内容哈希**，导入端（CLI）与分析端（web）共用一份，
保证两边日志里的哈希对得上。

## 口径资产

| 路径（相对工作区根） | 内容 |
| --- | --- |
| `.opencode/skills/**/SKILL.md` | 技能正文 |
| `.opencode/skills/xspec-structure-diff/references/rules.md` | 差异口径 |
| `knowledge/**/*.md` | 知识库（全文基线 + 差异库） |

## 用法

```ts
import { xspecAssetFiles, hashXspecAssets, missingXspecAssets } from "@mahjong-kb/xspec-assets";

const { contentHash, files } = hashXspecAssets(workspaceRoot);
const missing = missingXspecAssets(workspaceRoot); // 缺什么，直接用于报错提示
```

纯读取，不写入；导入（复制进工作区）在 `apps/cli/src/xspec-assets.ts`。
