// 交付打包：从 git 跟踪的文件里挑「源码 + 测试」，另附一份工作区数据，输出干净目录。
//
// 用法：node scripts/deliver.mjs [目标目录]
//   默认目标：../xc-spec-clarify/preview（与本仓库同级）
//   工作区来源：RULE_STUDIO_WORKSPACE（2026-11-30 物理分离后数据不在仓库里，必须指定）
//
// 交付物 = 程序包 + 工作区数据：
//   apps/  packages/（不含 rulebook：已在工作区）  tests/
//   package.json  package-lock.json  tsconfig.json  vitest.config.ts
//   NOTICES.md（chat-widget 派生代码的许可声明）
//   README-START.md（由本脚本生成的最小启动说明）
//   workspace/  ← 工作区数据副本（workspace.json + documents/ + rulebook/）
// 不交付：docs/ dev-docs/ dev-examples/ thirdparties/ vendor/ node_modules/ .rule-studio/ 其余运行产物。
import { execSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(process.argv[2] ?? join(REPO, "..", "xc-spec-clarify", "preview"));
// 工作区（数据）：物理分离后仓库不含 documents/ 与 rulebook/，必须显式指定
const WORKSPACE = process.env.RULE_STUDIO_WORKSPACE ? resolve(process.env.RULE_STUDIO_WORKSPACE) : "";
if (!WORKSPACE || !existsSync(join(WORKSPACE, "workspace.json"))) {
  console.error(
    "[deliver] 需要 RULE_STUDIO_WORKSPACE 指向工作区（含 workspace.json）。" +
      "\n  初始化：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>" +
      "\n  当前值：" + (WORKSPACE || "（未设置）"),
  );
  process.exit(2);
}

const DIR_PREFIXES = ["apps/", "packages/", "tests/"];
/** 生成/下载型资产，不是源码：字体（11.5MB，npm run fetch-fonts 可重建，见 packages/dev-tools）、运行产物 */
const EXCLUDE_PREFIXES = ["apps/web/src/fonts/", "documents/", ".rule-studio/"];
/** 工作区内随交付的数据（不是全部：排除 history/编辑历史等运行产物） */
const WORKSPACE_ENTRIES = ["workspace.json", "documents", "rulebook"];
const ROOT_FILES = ["package.json", "package-lock.json", "tsconfig.json", "vitest.config.ts", "NOTICES.md"];

const START_DOC = `# 启动说明

## 环境

- Node.js **>= 22.18**（或 >= 23.6）：直接运行 \`.ts\`，无需构建步骤
- 首次运行前安装依赖：\`npm install\`（仅 \`yaml\`、\`zod\` 两个运行时依赖）

## 目录结构：程序 + 工作区

本交付是**程序与数据分离**的两块：

- 本目录 = 程序（apps / packages / tests）
- \`workspace/\` = 知识库工作区（\`workspace.json\` + \`documents/\` 文档产物 + \`rulebook/\` 规则资产）

所有读写数据的命令都需要环境变量指向工作区：

\`\`\`bash
export RULE_STUDIO_WORKSPACE="$PWD/workspace"     # Windows PowerShell: $env:RULE_STUDIO_WORKSPACE="$PWD/workspace"
\`\`\`

未设置时命令会直接报错并提示如何设置（不会静默读到空目录）。

## 启动本地工作台

\`\`\`bash
RULE_STUDIO_WORKSPACE="$PWD/workspace" node apps/web/src/index.ts
# 打开 http://127.0.0.1:4273/
# 换端口：PORT=4311 node apps/web/src/index.ts
\`\`\`

页面默认展示萧山玩法，左上角可切换杭州；顶栏「工作区」进入工作区管理（新建/导入/切换）；
\`/gallery\` 是内容卡片形态总览。
深链接：\`/?variant=hangzhou&sec=gameplay\`（variant = hangzhou|xiaoshan，sec = 章节 id）。

## 规则校验与编译

\`\`\`bash
node apps/cli/src/validate.ts                                  # 校验杭州（默认基础规则集）
node apps/cli/src/validate.ts rulebook/specs/variants/xiaoshan  # 校验萧山（路径相对工作区）
node apps/cli/src/compile.ts                                   # 重新生成 <工作区>/rulebook/compiled/
\`\`\`

## 测试

\`\`\`bash
npm test          # vitest：无工作区时跳过读真实数据的用例，设了工作区后全量运行
npm run typecheck # tsc --noEmit
\`\`\`

## 目录

- \`apps/web/src/\`：HTTP 服务与页面渲染
- \`apps/cli/src/\`：校验 / 编译 / 工作区命令行入口（唯一允许磁盘写入的编译侧代码）
- \`packages/schema|calculator|compiler\`：纯函数层（不得读写磁盘）
- \`packages/kb-domain\`：领域契约、路径、图、身份
- \`packages/studio-runtime\`：生成流水线、变更、编辑、助手
- \`workspace/rulebook/\`：规则资产（\`specs/\` 事实源、\`sources/\` 原文证据、\`compiled/\` 编译产物）
- \`workspace/documents/\`：生成产物与表达层编辑
- \`tests/\`：测试与 \`tests/contract/layer-guard.test.ts\`（分层守卫）

> 字体文件未随交付提供（11.5MB 生成产物）：缺失时页面自动走 Google Fonts CDN；如需离线，自行补 \`apps/web/src/fonts/fonts.css + *.woff2\`。
> \`apps/web/src/chat-widget/\` 与 \`apps/web/src/settings-widget/\` 是从上游参考项目派生的预构建产物，许可与来源见 \`NOTICES.md\`。
> 删除这些目录后页面自动回退（聊天回内置渲染、设置页显示构建提示），不影响其它功能。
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
// 工作区数据：整份拷贝到 workspace/（页面启动即读它，规则资产也在里面）
let runtimeCopied = 0;
for (const entry of WORKSPACE_ENTRIES) {
  const src = join(WORKSPACE, entry);
  if (!existsSync(src)) {
    console.error(`[deliver] 工作区缺少 ${entry}：${src}`);
    process.exit(2);
  }
  cpSync(src, join(target, "workspace", entry), { recursive: true });
  runtimeCopied += 1;
}

writeFileSync(join(target, "README-START.md"), START_DOC, "utf8");

const bytes = execSync(`du -sk "${target.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).split("\t")[0].trim();
console.log(`[deliver] 目标：${target}`);
console.log(
  `[deliver] 文件：${copied} 个源码 + ${runtimeCopied} 个运行时数据（+ README-START.md），合计约 ${bytes} KB`,
);
console.log("[deliver] 顶层：", execSync(`ls "${target.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim().split("\n").join(" "));
