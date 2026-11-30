// 把工作台 HTTP 服务打成单文件 bundle，供 Electron main 以 ELECTRON_RUN_AS_NODE 启动。
// 产物：out/server/index.js（CJS，node: 内置模块 external）+ 旁边的静态资源目录。
// 服务端按 import.meta.url 相对定位 chat-widget/settings-widget/fonts，所以静态目录必须拷到 index.js 旁边。
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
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
// 结构与仓库根一致（服务端按 <kbRoot>/documents 与 <kbRoot>/packages/rulebook/{compiled,specs} 读写），
// 只带两个玩法工作区（杭州 + 萧山）；首次启动拷到 userData/kb。
const kbStaging = join(here, "out", "kb-default");
rmSync(kbStaging, { recursive: true, force: true });
for (const rel of ["documents", join("packages/rulebook/compiled"), join("packages/rulebook/specs")]) {
  const src = join(repoRoot, rel);
  if (!existsSync(src)) throw new Error(`内嵌知识库缺少 ${rel}，先在仓库根生成产物再打包`);
  cpSync(src, join(kbStaging, rel), { recursive: true });
}
console.log("[desktop] 内嵌知识库就绪 → out/kb-default/（documents + compiled + specs）");
console.log("[desktop] server bundle 就绪 → out/server/");
