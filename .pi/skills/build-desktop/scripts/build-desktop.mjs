#!/usr/bin/env node
// 桌面端打包：预检 → 构建 bundle → electron-builder → 校验产物 → 冒烟（跑打包后那份 bundle）。
//
// 用法：
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs              # 出 NSIS 安装包并冒烟
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --dir        # 只出 win-unpacked（快，结构验证）
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --dry-run    # 只预检，不构建
//   node .pi/skills/build-desktop/scripts/build-desktop.mjs --skip-install  # 跳过依赖检查失败即中止的宽松模式
//
// 环境：
//   RULE_STUDIO_WORKSPACE  必需，内嵌知识库来源（含 workspace.json）
//   ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR  未设时默认 npmmirror
//
// 设计：任一步失败立刻中止并打印该步的修法，不做降级兜底（空工作区打空包是最坏的失败方式）。
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const desktop = join(repo, "apps/desktop");
const args = process.argv.slice(2);
const dirOnly = args.includes("--dir");
const dryRun = args.includes("--dry-run");
const skipInstallCheck = args.includes("--skip-install");

const MIRROR_ELECTRON = "https://npmmirror.com/mirrors/electron/";
const MIRROR_BUILDER = "https://npmmirror.com/mirrors/electron-builder-binaries/";

const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR ?? MIRROR_ELECTRON,
  ELECTRON_BUILDER_BINARIES_MIRROR: process.env.ELECTRON_BUILDER_BINARIES_MIRROR ?? MIRROR_BUILDER,
};

let step = 0;
const total = 5;
const say = (msg) => console.log(`[${step}/${total}] ${msg}`);
const fail = (msg, fix) => {
  console.error(`\n[失败] ${msg}`);
  if (fix) console.error(`[修法] ${fix}`);
  process.exit(1);
};
const run = (cmd, cmdArgs, opts = {}) => {
  console.log(`    $ ${cmd} ${cmdArgs.join(" ")}`);
  return execFileSync(cmd, cmdArgs, { stdio: "inherit", ...opts });
};

/* ---------- 1. 预检 ---------- */

step = 1;
say("预检");

const workspace = process.env.RULE_STUDIO_WORKSPACE;
if (!workspace || !existsSync(join(workspace, "workspace.json"))) {
  fail(
    `RULE_STUDIO_WORKSPACE 未指向有效工作区（当前：${workspace || "未设置"}）`,
    "export RULE_STUDIO_WORKSPACE=<工作区目录>；没有工作区先跑 node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>",
  );
}
if (!existsSync(join(desktop, "build-server.mjs"))) fail(`找不到 ${desktop}/build-server.mjs`, "检查仓库结构是否完整");

const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
const electronBin = join(desktop, "node_modules/electron/dist/electron.exe");
if (!skipInstallCheck) {
  if (!existsSync(join(desktop, "node_modules"))) {
    fail("apps/desktop 未安装依赖", "cd apps/desktop && npm install（Electron 二进制需要 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/）");
  }
  if (!existsSync(electronBin)) {
    fail(
      "Electron 二进制缺失（只装了 npm wrapper，没下 dist）",
      "cd apps/desktop && ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js",
    );
  }
  if (!existsSync(join(desktop, "node_modules/electron-builder"))) {
    fail("electron-builder 未安装", "cd apps/desktop && npm install");
  }
}
console.log(`    工作区：${workspace}`);
console.log(`    版本：v${pkg.version}（文件名由 apps/desktop/package.json 决定）`);

if (dryRun) {
  console.log("\n[完成] 预检通过（--dry-run，未构建）");
  process.exit(0);
}

/* ---------- 2. 构建内嵌服务 bundle + 内嵌知识库 ---------- */

step = 2;
say("构建内嵌服务 bundle + 内嵌知识库");
run(process.execPath, [join(desktop, "build-server.mjs")], { cwd: desktop, env });

const serverBundle = join(desktop, "out/server/index.mjs");
const kbStaging = join(desktop, "out/kb-default/workspace.json");
if (!existsSync(serverBundle)) fail("未产出 apps/desktop/out/server/index.mjs", "重跑本脚本；持续失败检查 build-server.mjs 的 esbuild 配置");
if (!existsSync(kbStaging)) fail("未产出 apps/desktop/out/kb-default/workspace.json", "检查 RULE_STUDIO_WORKSPACE 是否指向真正的工作区根");

/* ---------- 3. electron-builder ---------- */

step = 3;
say(dirOnly ? "electron-builder（--dir，只出免安装目录）" : "electron-builder（Windows NSIS 安装包）");
const builderArgs = dirOnly ? ["electron-builder", "--win", "--dir"] : ["electron-builder", "--win", "nsis"];
try {
  execFileSync("npx", builderArgs, { cwd: desktop, env, stdio: "inherit", shell: process.platform === "win32" });
} catch {
  fail(
    "electron-builder 打包失败",
    "看上方日志：卡在 github.com 下载 → 设置 ELECTRON_MIRROR / ELECTRON_BUILDER_BINARIES_MIRROR；签名报错 → 检查 electron-builder.yml 的 signAndEditExecutable",
  );
}

/* ---------- 4. 校验产物 ---------- */

step = 4;
say("校验产物");
const dist = join(desktop, "dist");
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
  if (mb < 60) fail(`安装包体积异常偏小（${mb.toFixed(1)} MB）`, "大概率 extraResources 没带进去，检查 dist/win-unpacked/resources/ 内容");
}
const kbFiles = readdirSync(join(unpacked, "resources/kb-default"));
console.log(`    内嵌知识库条目：${kbFiles.join(", ")}`);

// 绿色版标记：win-unpacked 里放 portable.txt → 运行时数据写到 exe 同目录 data/
// 安装版不含此文件，仍用 %APPDATA%（安装到 Program Files 时那里也不可写）
writeFileSync(
  join(unpacked, "portable.txt"),
  "绿色版模式：数据保存在本目录的 data/ 下（不写 %APPDATA%）。\n删除本文件则回到安装版行为。\n",
);
console.log("    绿色版标记：portable.txt（数据将写到 win-unpacked/data/）");

/* ---------- 5. 冒烟：跑打包后那份 bundle ---------- */

step = 5;
say("冒烟：用打包后的 bundle 起服务并请求");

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
let serverLog = "";
smoke.stdout.on("data", (c) => (serverLog += c));
smoke.stderr.on("data", (c) => (serverLog += c));

const request = (path) =>
  new Promise((resolvePromise) => {
    get(`http://127.0.0.1:${port}${path}`, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolvePromise({ status: res.statusCode, body }));
    }).on("error", () => resolvePromise({ status: 0, body: "" }));
  });

const waitReady = async () => {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const res = await request("/api/onboarding");
    if (res.status && res.status < 500) return res; // 返回结果本身；返回 undefined 会被当成"从未就绪"
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
};

const cleanup = () => {
  smoke.removeAllListeners("exit");
  smoke.kill();
};

const readyTimer = setTimeout(() => {
  console.error(serverLog.slice(-800));
  cleanup();
  fail("打包后的服务 15s 内未就绪", "看上面 server 日志；常见原因是 resources 路径与 main.mjs 的 join(process.resourcesPath, ...) 不一致");
}, 17000);

await waitReady().then(async (res) => {
  clearTimeout(readyTimer);
  if (!res) {
    console.error(serverLog.slice(-800));
    cleanup();
    fail("打包后的服务未响应 /api/onboarding", "看上面 server 日志");
  }
  const checks = [
    ["/api/onboarding", 200],
    ["/workbench", 200],
    ["/api/doc/hangzhou", 200],
  ];
  let ok = true;
  for (const [path, expect] of checks) {
    const r = await request(path);
    const pass = r.status === expect;
    console.log(`    ${pass ? "OK " : "FAIL"} ${path} → ${r.status}`);
    if (!pass) ok = false;
  }
  cleanup();
  if (!ok) fail("冒烟失败：打包产物里的服务不正常", "对照 references/build-flow.md 第 5 步；多半是 extraResources 路径或内嵌知识库缺失");
  console.log(`\n[完成] 桌面端打包通过：${dirOnly ? unpacked : installer}`);
  console.log("[提醒] 免安装版（win-unpacked）已带 portable.txt → 数据在它自己的 data/ 下，可整体拷走；");
  console.log("       安装版数据在 %APPDATA%/mahjong-rule-studio-desktop/kb。版本号不变则新旧包同名。");
});
