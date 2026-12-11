# UI_GLOBAL_STANDARDS — 全局 UI 规范

- **REQ-BASE-061（主题 CSS 变量 :root 13 项，061.1）定义处**：CSS :root 13 变量（--soil/--panel/--amber/--ink + --px/--zh/--body 三字体），全部经 var() 消费；变体经 theme.root 替换（源码 :root 53-70，A 级 9 变量替换生效 GTA-4/5）
- 组件规范：.btn（描边+硬阴影+按压位移）、.overlay（模态遮罩）、.tag（难度徽章色）
- 像素风：Silkscreen 英文数字、image-rendering pixelated、圆角+描边统一
- 状态表达：锁定（灰+锁图标）、隐藏（? 显示）、选中（高亮描边）
- **REQ-BASE-062（弹性布局与移动端适配，062.1-062.3）定义处**：#stage 弹性 + ResizeObserver 重算 geo（实现落点 MOD-004 layout 10475-10489）+ dpr 1-2 缩放；移动端 375×667 竖屏验证（A 级 GTA-5）
