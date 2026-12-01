# 服务端模板字符串里的内联脚本转义事故（脚本静默失效）

- 日期：2026-12-01
- 现象：页面渲染出来正常，但某些交互完全不响应（拖拽上传、勾选状态不更新），控制台没有明显报错

## 问题现象

xspec Intake 第 1 步改成「三项条件打勾」后：

- 页面结构、样式都对
- 但 `updateChecks()` 从未执行，勾选图标永远空、右下「下一步」永远 disabled
- 浏览器控制台看不到报错（字体 404 刷屏把 buffer 冲掉，真正的 SyntaxError 被挤掉）

## 排查过程

1. 以为变量顺序问题（`var` 提升导致 `undefined`）→ 把逻辑块挪到 IIFE 末尾，仍不执行
2. 加 `window.__stage` 打点，发现脚本执行到中途就停 → 说明有异常
3. `node --check` 校验「从服务端 HTML 里抠出来的内联脚本」→ 立刻暴露：

```
var hit = document.querySelector(".list [data-path="" + picked.replace(/"/g, ...) + ""]");
SyntaxError: missing ) after argument list
```

## 根因

这段 JS 是写在 TS 的模板字符串里的。原本想输出：

```js
document.querySelector('[data-path="' + picked + '"]')
```

但在模板字符串里同时要处理：
- 模板字符串自己的反引号/插值
- TS 字符串的 `\"`
- 生成 JS 里的引号与转义

三层叠加后写成了 `"..."" + ...`（双引号未转义），生成的 JS 直接语法错误。**TypeScript 不检查模板字符串里的 JS**，所以 `tsc --noEmit` 是干净的。

## 解决方案

不要在这种场景拼选择器字符串——改成逐一比对，彻底绕开转义：

```js
var all = document.querySelectorAll(".list [data-path]");
[].forEach.call(all, function (el) {
  if (el.getAttribute("data-path") === picked) el.classList.add("on");
});
```

## 预防/注意事项

1. **页面内联脚本改完后，一定把服务端 HTML 里的 `<script>` 抠出来跑 `node --check`**。仓库里没有前端构建（零构建 vanilla），`tsc` 管不到内联 JS。
2. 模板字符串里避免生成「带引号的选择器」；能用属性比对就别拼字符串。
3. 排查「页面正常但交互全无」时，先怀疑脚本语法错误，而不是逻辑/时序——尤其控制台被无关错误刷屏时。
4. 调试打点（`window.__stage = n`）比反复读代码快：能立刻定位脚本在哪一段停住。
