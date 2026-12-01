// xspec flavor 不需要 stage 静态资源
//
// 为什么是空的（保留文件是为了让两个 flavor 的构建流程形状一致，便于以后排查）：
// - xspec Intake 页面是服务端渲染 + 内联脚本，没有 React widget bundle；
// - knowledge/ 绝不能打进 exe：它是目标工程的 Git 事实源，必须运行时直读。
// 如果将来 xspec 页面要用预构建 bundle，在这里加拷贝，并同步 build-desktop 的冒烟检查。
console.log("[xspec-bun] 无需 stage：页面零构建，knowledge/ 运行时直读");
