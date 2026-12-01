# 全量并行跑时 HTTP 测试偶发失败（单跑必绿）

- 日期：2026-12-01
- 影响：`tests/server/{app,ask-endpoint,workspaces}.test.ts` 里少数 HTTP 用例，在 `npx vitest run`（全量并行）时约 1/3 概率挂一条，单文件跑必绿

## 问题现象

全量跑偶发：

```
FAIL tests/server/app.test.ts > W3-4 写接口 > 缺 CSRF 头的写请求被拒
FAIL tests/server/ask-endpoint.test.ts > 提问端点 > 相同答案重复提交 → 200 duplicate
FAIL tests/server/workspaces.test.ts > 热切换：切换后同一服务进程立即从新工作区读数据
```

每次挂的用例不同，同一套代码重跑就绿；`npx vitest run tests/server`（只跑 server 组，272 条）连跑 3 次全绿。

## 排查过程

1. 先确认是不是本次改动引入：`git stash` 回到上一个提交（P2），连跑两次全量 → **同样出现** `app.test.ts` 缺 CSRF 头用例失败。结论：与本阶段改动无关，是既有 flake。
2. 单文件连跑 3 次 → 全绿；`tests/server` 整组连跑 3 次 → 全绿。
3. 检查这些用例是否共用固定端口：都是 `server.listen(0, "127.0.0.1")` 随机端口，`kb` 也各自 `mkdtemp` 风格临时目录 → 不存在端口/目录串用。

## 根因（当前判断）

全量并行时 worker 数量多、CPU 抢占重，这些用例内部用 `fetch` 打本机随机端口，偶尔在默认超时/连接建立阶段被拖慢或 reset。**是测试环境争用，不是业务逻辑错误**；单跑和只跑 server 组都稳定。

## 应对

- 不为了让全量"稳定绿"去加 `retry` 或调大全局超时——那会把真实失败也一起吞掉。
- 复跑判据：**连续两次全量通过即接受**；若某条失败在单跑时也能复现，才按真实缺陷排查。
- 若后续这些 flake 变频繁，优先给这三条用例显式拉长 `fetch` 超时或改成串行执行（`describe.sequential`），而不是全局 retry。

## 预防/注意事项

- 写 HTTP 测试别依赖固定端口；本仓库统一 `listen(0)`，保持。
- 新增会 spawn 子进程（如 xspec 的脚本调用）的测试时，注意它本身会显著加重并行争用；这类用例尽量用临时 fixture（小数据）而不是真实工程数据。
- 看到"每次挂的用例不同"时，先 `git stash` 验证是否为既有 flake，再决定是否投入排查——本例因此省掉了整轮误判。
