// 把工作台 HTTP 服务打成单文件 bundle，供 Electron main 以 ELECTRON_RUN_AS_NODE 启动。
// 产物：out/server/index.js（CJS，node: 内置模块 external）+ 旁边的静态资源目录。
// 服务端按 import.meta.url 相对定位 chat-widget/settings-widget/fonts，所以静态目录必须拷到 index.js 旁边。
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const out = join(here, "out", "server");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(repoRoot, "apps/web/src/index.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  // ESM：服务端代码用了 import.meta.url 定位静态目录，CJS 输出下是 undefined
  format: "esm",
  outfile: join(out, "index.mjs"),
  // ESM 里内嵌的 CJS 依赖（yaml 等）会动态 require 内置模块，注入 createRequire 兼容
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
  // Node 内置模块保持 external（Electron 的 Node 运行时自带）
  external: ["electron"],
  minify: false,
  sourcemap: false,
  logLevel: "info",
});

// 静态资源：bundle 的 import.meta.url 指向 out/server/index.js，静态目录与之同级
for (const dir of ["chat-widget", "settings-widget", "fonts"]) {
  const src = join(repoRoot, "apps/web/src", dir);
  if (existsSync(src)) cpSync(src, join(out, dir), { recursive: true });
}

// 内嵌知识库 staging（extraResources/kb-default）：
// 结构 = 工作区契约（workspace.json + documents/ + rulebook/，见 dev-docs/design/2026-11-30-工作区物理分离设计.md）。
// 数据源优先 RULE_STUDIO_WORKSPACE 开发工作区；打包机没有工作区时报错提醒。
// 只带两个玩法工作区（杭州 + 萧山）；首次启动拷到 userData/kb。
const kbStaging = join(here, "out", "kb-default");
rmSync(kbStaging, { recursive: true, force: true });
const wsRoot = process.env.RULE_STUDIO_WORKSPACE;
const kbSrcDocs = wsRoot ? join(wsRoot, "documents") : join(repoRoot, "documents");
const kbSrcRulebook = wsRoot ? join(wsRoot, "rulebook") : join(repoRoot, "rulebook");
for (const rel of [kbSrcDocs, kbSrcRulebook]) {
  if (!existsSync(rel)) {
    throw new Error(
      `内嵌知识库缺少 ${rel}。请在打包时设置 RULE_STUDIO_WORKSPACE 指向工作区，` +
        `或先用 node apps/cli/src/init-workspace.ts 初始化工作区。`,
    );
  }
}
cpSync(kbSrcDocs, join(kbStaging, "documents"), { recursive: true });
cpSync(kbSrcRulebook, join(kbStaging, "rulebook"), { recursive: true });
writeFileSync(
  join(kbStaging, "workspace.json"),
  JSON.stringify({ version: 1, name: "内置知识库", createdAt: new Date().toISOString(), variants: ["hangzhou", "xiaoshan"] }, null, 2) + "\n",
  "utf8",
);
console.log("[desktop] 内嵌知识库就绪 → out/kb-default/（工作区结构：workspace.json + documents + rulebook）");
console.log("[desktop] server bundle 就绪 → out/server/");
