// 交付打包：从 git 跟踪的文件里挑「源码 + 测试 + 必要数据」，输出干净目录。
//
// 用法：node scripts/deliver.mjs [目标目录]
//   默认目标：../xc-spec-clarify/preview（与本仓库同级）
//
// 只交付：
//   apps/  packages/（含 rulebook 资产）  tests/
//   package.json  package-lock.json  tsconfig.json  vitest.config.ts
//   NOTICES.md（chat-widget 派生代码的许可声明）
//   README-START.md（由本脚本生成的最小启动说明）
// 另带一份最小运行时数据集 documents/<variant>/（页面启动即读它；gitignore 了所以单独拷）
// 不交付：docs/ dev-docs/ dev-examples/ thirdparties/ vendor/ node_modules/ 以及其余运行产物。
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(process.argv[2] ?? join(REPO, "..", "xc-spec-clarify", "preview"));

const DIR_PREFIXES = ["apps/", "packages/", "tests/"];
/** 生成/下载型资产，不是源码：字体（11.5MB，dev-examples/fetch-fonts.mjs 可重建）、运行产物 */
const EXCLUDE_PREFIXES = ["apps/web/src/fonts/", "documents/", ".rule-studio/"];
const ROOT_FILES = ["package.json", "package-lock.json", "tsconfig.json", "vitest.config.ts", "NOTICES.md"];

const START_DOC = `# 启动说明

## 环境

- Node.js **>= 22.18**（或 >= 23.6）：直接运行 \`.ts\`，无需构建步骤
- 首次运行前安装依赖：\`npm install\`（仅 \`yaml\`、\`zod\` 两个运行时依赖）

## 首次启动

\`documents/\` 是页面要读的运行时数据，已随交付提供。若被删除或需重建：

\`\`\`bash
node packages/studio-runtime/src/pipeline/run-p0b.ts   # 杭州全文
node packages/studio-runtime/src/pipeline/run-p1.ts    # 萧山变体全文
\`\`\`

## 启动本地工作台

\`\`\`bash
node apps/web/src/index.ts
# 打开 http://127.0.0.1:4173/
# 换端口：PORT=4311 node apps/web/src/index.ts
\`\`\`

页面默认展示萧山玩法，左上角可切换杭州；\`/gallery\` 是内容卡片形态总览。
深链接：\`/?variant=hangzhou&sec=gameplay\`（variant = hangzhou|xiaoshan，sec = 章节 id）。

## 规则校验与编译

\`\`\`bash
node apps/cli/src/validate.ts                                    # 校验杭州（默认基础规则集）
node apps/cli/src/validate.ts packages/rulebook/specs/variants/xiaoshan   # 校验萧山
node apps/cli/src/compile.ts                                     # 重新生成 packages/rulebook/compiled/
\`\`\`

## 测试

\`\`\`bash
npm test          # vitest，705 个用例
npm run typecheck # tsc --noEmit
\`\`\`

## 目录

- \`apps/web/src/\`：HTTP 服务与页面渲染
- \`apps/cli/src/\`：校验 / 编译命令行入口（唯一允许磁盘写入的编译侧代码）
- \`packages/schema|calculator|compiler\`：纯函数层（不得读写磁盘）
- \`packages/kb-domain\`：领域契约、路径、图、身份
- \`packages/studio-runtime\`：生成流水线、变更、编辑、助手
- \`packages/rulebook/\`：规则资产（\`specs/\` 事实源、\`sources/\` 原文证据、\`compiled/\` 编译产物）
- \`tests/\`：测试与 \`tests/contract/layer-guard.test.ts\`（分层守卫）

> 字体文件未随交付提供（11.5MB 生成产物）：缺失时页面自动走 Google Fonts CDN；如需离线，自行补 \`apps/web/src/fonts/fonts.css + *.woff2\`。
> \`apps/web/src/chat-widget/\` 是从上游参考项目派生的预构建产物，许可与来源见 \`NOTICES.md\`。
> 删除该目录后页面自动回退到内置聊天渲染，不影响其它功能。
`;

/** documents/ 里随交付的运行时文件（其余产物、AI 稿、渲染稿不带） */
const RUNTIME_DATA = [
  "document.json",
  "quality-report.json",
  "diff-warnings.json",
  "changes.json",
  "editorial-overrides.yaml",
  "需求全文.md",
];
const RUNTIME_VARIANTS = ["hangzhou", "xiaoshan"];

function trackedFiles() {
  const out = execSync("git ls-files -z", { cwd: REPO, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

const files = trackedFiles().filter(
  (f) =>
    (DIR_PREFIXES.some((p) => f.startsWith(p)) || ROOT_FILES.includes(f)) &&
    !EXCLUDE_PREFIXES.some((p) => f.startsWith(p)),
);

if (files.length === 0) {
  console.error("没有可交付的文件（git ls-files 为空？）");
  process.exit(1);
}

// 目标目录必须干净重建：先确认它不是仓库本身或仓库的父目录
if (resolve(target) === REPO || REPO.startsWith(resolve(target) + "/") || REPO.startsWith(resolve(target) + "\\")) {
  console.error(`拒绝写入：目标目录 ${target} 覆盖了仓库或其父目录`);
  process.exit(1);
}
if (existsSync(target)) rmSync(target, { recursive: true, force: true });

let copied = 0;
for (const rel of files) {
  const dest = join(target, rel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(REPO, rel), dest);
  copied += 1;
}
// 运行时数据集：页面一启动就要读 documents/<variant>/document.json
let runtimeCopied = 0;
for (const variant of RUNTIME_VARIANTS) {
  for (const name of RUNTIME_DATA) {
    const src = join(REPO, "documents", variant, name);
    if (!existsSync(src)) continue;
    const dest = join(target, "documents", variant, name);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    runtimeCopied += 1;
  }
}

writeFileSync(join(target, "README-START.md"), START_DOC, "utf8");

const bytes = execSync(`du -sk "${target.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).split("\t")[0].trim();
console.log(`[deliver] 目标：${target}`);
console.log(
  `[deliver] 文件：${copied} 个源码 + ${runtimeCopied} 个运行时数据（+ README-START.md），合计约 ${bytes} KB`,
);
console.log("[deliver] 顶层：", execSync(`ls "${target.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim().split("\n").join(" "));
