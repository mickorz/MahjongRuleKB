// Bun 单文件打包 stage：把静态资源与内嵌知识库摆到 apps/desktop/assets/，并打一个 kb-default.zip。
// - 静态资源直接从 apps/web/src/{chat-widget,settings-widget} 拷（预构建产物）
// - 内嵌知识库从 <工作区> 取 workspace.json + documents/ + rulebook/，排除 .rule-studio
//   （打进 zip 而不是逐个 file import：291 个文件逐个 import 会让入口代码爆炸）
// 产物：apps/desktop/assets/**（gitignore）
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { createZip } from "../../../../apps/web/src/zip.ts";

const here = dirname(fileURLToPath(import.meta.url));
// scripts → build-desktop → skills → .pi → 仓库根
const repoRoot = join(here, "..", "..", "..", "..");
const assets = join(repoRoot, "apps/desktop/assets");

export function stageBunAssets(workspace) {
  if (!existsSync(join(workspace, "workspace.json"))) {
    throw new Error(`工作区无效（缺少 workspace.json）：${workspace}`);
  }
  rmSync(assets, { recursive: true, force: true });

  // 1) 静态资源
  for (const dir of ["chat-widget", "settings-widget"]) {
    const src = join(repoRoot, "apps/web/src", dir);
    if (!existsSync(src)) throw new Error(`缺少预构建产物：${src}（先跑 node vendor/xc-chat/build.mjs）`);
    cpSync(src, join(assets, dir), { recursive: true });
  }

  // 2) 内嵌知识库 → zip（不带 .rule-studio 运行痕迹）
  const entries = [];
  const walk = (rel) => {
    for (const entry of readdirSync(join(workspace, rel), { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (!rel && entry.name === ".rule-studio") continue;
      if (entry.isDirectory()) walk(childRel);
      else if (entry.isFile()) entries.push({ path: childRel, data: readFileSync(join(workspace, childRel)) });
    }
  };
  walk("");
  if (!entries.some((e) => e.path === "workspace.json")) throw new Error("内嵌知识库缺少 workspace.json");
  const zip = createZip(entries);
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, "kb-default.zip"), zip);

  return { files: entries.length, kbBytes: zip.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const workspace = process.env.RULE_STUDIO_WORKSPACE;
  if (!workspace) {
    console.error("需要 RULE_STUDIO_WORKSPACE 指向工作区");
    process.exit(2);
  }
  const result = stageBunAssets(workspace);
  console.log(`[bun-exe] stage 就绪：kb-default.zip ${(result.kbBytes / 1024).toFixed(0)} KB / ${result.files} 个文件`);
}
