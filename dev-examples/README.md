# dev-examples —— 开发期沙盒

验证脚本与联调配置放这里，**不对读者负责**，可随时失效或删除。

| 目录/文件 | 用途 |
|---|---|
| `real-extract.test.ts` | 真实模型提取验证：需 `.rule-studio/providers.json` 配好可用模型，手动 `cp` 到 `tests/server/` 下执行（约 25s），**不进常规测试套件** |

## 为什么要手动跑

`real-extract.test.ts` 依赖真实模型与网络，进 CI 会不稳定，所以留在沙盒。
它验证的是：分块 → prompt → 模型 → 解析 → 装配 → 问题生成 整条链路能跑通。

跑法：

```bash
cp dev-examples/real-extract.test.ts tests/server/zz-real.test.ts
npx vitest run tests/server/zz-real.test.ts
rm tests/server/zz-real.test.ts
```
