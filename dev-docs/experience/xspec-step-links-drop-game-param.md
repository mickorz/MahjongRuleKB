# xspec Intake 步骤链接丢了 game 参数 → 点「下一步」弹回第 1 步

- 日期：2026-12-01
- 现象：第 2 步（原子点）做完，点右下「下一步」又回到第 1 步（选择原文）

## 排查

服务端步骤路由的逻辑是：

```ts
const state = computeXspecSteps(root, game);      // game 来自 ?game=
const step = fallbackStep(state, wanted);          // 不可访问 → 退回最靠前的可访问步骤
if (step !== wanted) → 303 跳过去
```

而页面里所有步骤链接都写成 `/intake/${step}`，**没带 `?game=`**。于是：

1. 点「下一步」→ `/intake/confirm`（无 game）
2. 服务端 `computeXspecSteps(root, undefined)` → 等同于「没有任何会话」
3. 所有后续步骤 locked → `fallbackStep` 返回 `select`
4. 303 回第 1 步 —— 看起来就像"点击没生效/流程丢了"

## 根因

状态是**从 URL 参数推导**的（无状态路由），但链接没有把它带上。属于典型「路由参数没贯穿」问题，跟具体步骤无关，任何一步的下一步都会踩。

## 修复

1. `page.ts` 增加 `gameQuery(game)`，步骤条、上一步、下一步的所有 `href` 统一拼上 `?game=`；
2. 服务端加兜底：不带 game 访问中间步骤时，不再静默跳回第 1 步，而是返回「要继续哪个玩法？」选择页（列出 `xtemp/*/diff/session.json` 里已有的会话，按更新时间倒序）。

## 预防

- 无状态（URL 驱动）的多步流程：**每加一个链接就要问「状态参数带了吗」**。
- 新增步骤页时写一条测试：抓页面里所有 `href="/intake/<step>..."`，断言都含 `game=`（`xspec-app.test.ts` 里已有这条）。
- 不要用「静默重定向」处理缺参数：用户看到的是"回到第一步"，无法自查；给一个解释性页面（选会话）成本极低。
