#!/usr/bin/env node
// 桌面端打包（两种形态，默认 Bun 单文件）：
//
//   bun   单文件 exe（默认）   起本地服务 + 打开默认浏览器，无原生窗口，~88MB 一个文件，免安装
//   electron  安装版 NSIS     原生窗口 + 菜单，~99MB 安装包（装完 ~308MB）
//
// 用法：
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs                # 默认：Bun 单文件 exe
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --electron     # Electron 安装版
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --both         # 两种都出
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --dir          # Electron：只出 win-unpacked（快）
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --dry-run      # 只预检，不构建
//
// 环境：
//   RULE_STUDIO_WORKSPACE  必需，内嵌知识库来源（含 workspace.json）
//   ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR  仅 Electron 模式，未设时默认 npmmirror
//
// 设计：任一步失败立刻中止并打印该步的修法，不做降级兜底（空工作区打空包是最坏的失败方式）。
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const desktop = join(repo, "apps/desktop");
/** 两种形态的产物统一放仓库根 build/（已 gitignore）；分目录避免同名 exe 互相覆盖 */
const buildRoot = join(repo, "build");
const args = process.argv.slice(2);
const dirOnly = args.includes("--dir");
const dryRun = args.includes("--dry-run");
const skipInstallCheck = args.includes("--skip-install");
// 形态选择：默认 bun；--electron / --both 显式切换
const wantElectron = args.includes("--electron") || args.includes("--both");
const wantBun = !args.includes("--electron") || args.includes("--both");

const MIRROR_ELECTRON = "https://npmmirror.com/mirrors/electron/";
const MIRROR_BUILDER = "https://npmmirror.com/mirrors/electron-builder-binaries/";

const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR ?? MIRROR_ELECTRON,
  ELECTRON_BUILDER_BINARIES_MIRROR: process.env.ELECTRON_BUILDER_BINARIES_MIRROR ?? MIRROR_BUILDER,
};

const fail = (msg, fix) => {
  console.error(`\n[失败] ${msg}`);
  if (fix) console.error(`[修法] ${fix}`);
  process.exit(1);
};

/* ---------- 预检（两种形态共用） ---------- */

console.log("[1] 预检");

const workspace = process.env.RULE_STUDIO_WORKSPACE;
if (!workspace || !existsSync(join(workspace, "workspace.json"))) {
  fail(
    `RULE_STUDIO_WORKSPACE 未指向有效工作区（当前：${workspace || "未设置"}）`,
    "export RULE_STUDIO_WORKSPACE=<工作区目录>；没有工作区先跑 node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>",
  );
}
const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
console.log(`    工作区：${workspace}`);
console.log(`    版本：v${pkg.version}（文件名由 apps/desktop/package.json 决定）`);
console.log(`    形态：${[wantBun ? "bun 单文件" : null, wantElectron ? "electron 安装版" : null].filter(Boolean).join(" + ")}`);

// 静态资源是两种形态的共同前提
for (const dir of ["chat-widget", "settings-widget"]) {
  if (!existsSync(join(repo, "apps/web/src", dir))) {
    fail(`缺少预构建产物 apps/web/src/${dir}`, "node vendor/xc-chat/build.mjs");
  }
}

if (wantBun) {
  const bunVersion = (() => {
    try {
      return execFileSync("bun", ["--version"], { encoding: "utf8" }).trim();
    } catch {
      return "";
    }
  })();
  if (!bunVersion) fail("未找到 bun", "安装 Bun（https://bun.sh），或改用 --electron");
  console.log(`    bun：${bunVersion}`);
}

if (wantElectron && !skipInstallCheck) {
  const electronBin = join(desktop, "node_modules/electron/dist/electron.exe");
  if (!existsSync(join(desktop, "node_modules"))) {
    fail("apps/desktop 未安装依赖", "cd apps/desktop && ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install");
  }
  if (!existsSync(electronBin)) {
    fail(
      "Electron 二进制缺失（只装了 npm wrapper，没下 dist）",
      "cd apps/desktop && ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js",
    );
  }
}

if (dryRun) {
  console.log("\n[完成] 预检通过（--dry-run，未构建）");
  process.exit(0);
}

/* ---------- 通用小工具 ---------- */

const request = (port, path) =>
  new Promise((resolvePromise) => {
    get(`http://127.0.0.1:${port}${path}`, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolvePromise({ status: res.statusCode, body }));
    }).on("error", () => resolvePromise({ status: 0, body: "" }));
  });

/** 等端口就绪；返回 null 表示超时 */
const waitReady = async (port, path = "/api/onboarding", timeoutMs = 20000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await request(port, path);
    if (res.status && res.status < 500) return res;
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
};

/** 冒烟检查表：三种形态共用同一套断言 */
const SMOKE_CHECKS = [
  ["/api/onboarding", 200],
  ["/workbench", 200],
  ["/chat-widget/chat-lib.js", 200],
  ["/api/doc/hangzhou", 200],
];

const runSmoke = async (port) => {
  const ready = await waitReady(port);
  if (!ready) return false;
  let ok = true;
  for (const [path, expect] of SMOKE_CHECKS) {
    const r = await request(port, path);
    const pass = r.status === expect;
    console.log(`    ${pass ? "OK  " : "FAIL"} ${path} → ${r.status}`);
    if (!pass) ok = false;
  }
  return ok;
};

/* ---------- 形态一：Bun 单文件 exe ---------- */

async function buildBun() {
  console.log("\n[bun] 2/4 准备静态资源与内嵌知识库");
  execFileSync(process.execPath, [join(here, "stage-bun-assets.mjs")], { cwd: repo, env, stdio: "inherit" });

  console.log("[bun] 3/4 编译单文件 exe");
  const outDir = join(buildRoot, "bun");
  const outFile = join(outDir, `RuleStudio-${pkg.version}-win-x64.exe`);
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    "bun",
    ["build", "--compile", "--target=bun-windows-x64", `--outfile=${outFile}`, join(desktop, "bun-entry.ts")],
    { cwd: desktop, env, stdio: "inherit" },
  );
  if (!existsSync(outFile)) fail("未产出单文件 exe", "看上方 bun build 日志");
  const mb = statSync(outFile).size / 1024 / 1024;
  console.log(`    产物：${outFile}（${mb.toFixed(1)} MB）`);
  if (mb < 40 || mb > 200) fail(`单文件体积异常（${mb.toFixed(1)} MB）`, "检查 assets/ 是否完整（静态资源 1MB + 内嵌知识库 0.5MB + Bun 运行时）");

  console.log("[bun] 4/4 冒烟：跑编译产物");
  const port = 4300 + Math.floor(Math.random() * 400);
  const dataDir = join(buildRoot, "bun/.smoke-data");
  const child = spawn(outFile, ["--no-open", "--port", String(port)], {
    env: { ...env, RULE_STUDIO_DATA: dataDir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (c) => (log += c));
  child.stderr.on("data", (c) => (log += c));
  let ok = false;
  try {
    ok = await runSmoke(port);
  } finally {
    child.removeAllListeners("exit");
    child.kill();
  }
  if (!ok) {
    console.error(log.slice(-800));
    fail("冒烟失败：单文件产物里的服务不正常", "看上面日志；常见原因是 assets/ 缺失或 kb-default.zip 结构不对");
  }
  return outFile;
}

/* ---------- 形态二：Electron 安装版 ---------- */

async function buildElectron() {
  console.log("\n[electron] 2/5 构建内嵌服务 bundle + 内嵌知识库");
  execFileSync(process.execPath, [join(desktop, "build-server.mjs")], { cwd: desktop, env, stdio: "inherit" });

  const serverBundle = join(desktop, "out/server/index.mjs");
  const kbStaging = join(desktop, "out/kb-default/workspace.json");
  if (!existsSync(serverBundle)) fail("未产出 apps/desktop/out/server/index.mjs", "重跑本脚本；持续失败检查 build-server.mjs 的 esbuild 配置");
  if (!existsSync(kbStaging)) fail("未产出 apps/desktop/out/kb-default/workspace.json", "检查 RULE_STUDIO_WORKSPACE 是否指向真正的工作区根");

  console.log(`[electron] 3/5 electron-builder${dirOnly ? "（--dir）" : "（Windows NSIS）"}`);
  const builderArgs = dirOnly ? ["electron-builder", "--win", "--dir"] : ["electron-builder", "--win", "nsis"];
  try {
    execFileSync("npx", builderArgs, { cwd: desktop, env, stdio: "inherit", shell: process.platform === "win32" });
  } catch {
    fail(
      "electron-builder 打包失败",
      "看上方日志：卡在 github.com 下载 → 设置 ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR；签名报错 → 检查 electron-builder.yml 的 signAndEditExecutable",
    );
  }

  console.log("[electron] 4/5 校验产物");
  const dist = join(buildRoot, "electron");
  const unpacked = join(dist, "win-unpacked");
  const installer = join(dist, `RuleStudio-${pkg.version}-win-x64.exe`);
  for (const [path, label] of [
    [join(unpacked, "resources/server/index.mjs"), "打包内服务 bundle"],
    [join(unpacked, "resources/kb-default/workspace.json"), "打包内知识库"],
  ]) {
    if (!existsSync(path)) fail(`产物缺少${label}：${path}`, "检查 electron-builder.yml 的 extraResources 是否包含 out/server 与 out/kb-default");
  }
  if (!dirOnly) {
    if (!existsSync(installer)) fail(`未生成安装包：${installer}`, "确认 electron-builder.yml 的 artifactName 与 package.json 的 version");
    const mb = statSync(installer).size / 1024 / 1024;
    console.log(`    安装包：${installer}（${mb.toFixed(1)} MB）`);
    if (mb < 60) fail(`安装包体积异常偏小（${mb.toFixed(1)} MB）`, "大概率 extraResources 没带进去");
  }
  // 绿色版标记：win-unpacked 里放 portable.txt → 运行时数据写到 exe 同目录 data/
  writeFileSync(
    join(unpacked, "portable.txt"),
    "绿色版模式：数据保存在本目录的 data/ 下（不写 %APPDATA%）。\n删除本文件则回到安装版行为。\n",
    "utf8",
  );
  console.log(`    内嵌知识库条目：${readdirSync(join(unpacked, "resources/kb-default")).join(", ")}`);
  console.log("    绿色版标记：portable.txt（数据将写到 win-unpacked/data/）");

  console.log("[electron] 5/5 冒烟：用打包后的 bundle 起服务");
  const port = 4300 + Math.floor(Math.random() * 400);
  const smoke = spawn(process.execPath, [join(unpacked, "resources/server/index.mjs")], {
    env: {
      ...env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(port),
      RULE_STUDIO_KB: join(unpacked, "resources/kb-default"),
      RULE_STUDIO_USER_DATA: join(desktop, "out/.smoke-userdata"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  smoke.stdout.on("data", (c) => (log += c));
  smoke.stderr.on("data", (c) => (log += c));
  let ok = false;
  try {
    ok = await runSmoke(port);
  } finally {
    smoke.removeAllListeners("exit");
    smoke.kill();
  }
  if (!ok) {
    console.error(log.slice(-800));
    fail("冒烟失败：打包产物里的服务不正常", "对照 references/build-flow.md 第 5 步；多半是 extraResources 路径或内嵌知识库缺失");
  }
  return dirOnly ? unpacked : installer;
}

/* ---------- 执行 ---------- */

const results = [];
if (wantBun) results.push(["bun 单文件", await buildBun()]);
if (wantElectron) results.push(["electron", await buildElectron()]);

console.log("\n[完成] 桌面端打包通过");
for (const [kind, path] of results) console.log(`  ${kind}：${path}`);
console.log("[提醒] Bun 单文件：数据在 %LOCALAPPDATA%/RuleStudio；Electron 安装版在 %APPDATA%/mahjong-rule-studio-desktop；");
console.log("       两者数据互不共享。版本号不变则新旧包同名。");
