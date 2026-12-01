#!/usr/bin/env node
// 交付：把 web bun 单文件 exe 打到目标 skill 的 tools/ 目录，并从目标位置实跑验证。
//
// 用法：
//   node .pi/skills/release-delivery/scripts/deliver-exe.mjs                     # 打包 + 交付 + 验证
//   node .pi/skills/release-delivery/scripts/deliver-exe.mjs --skip-build        # 复用 build/bun 里已有的 exe
//   node .pi/skills/release-delivery/scripts/deliver-exe.mjs --target <目录>      # 换目标
//   node .pi/skills/release-delivery/scripts/deliver-exe.mjs --flavor xspec      # 交付 xspec 差异结构化 Intake
//
// 环境：
//   mahjong（默认）：RULE_STUDIO_WORKSPACE 必需（内嵌知识库来源；--skip-build 时可省）
//   xspec：XSPEC_PROJECT_ROOT 必需（项目根；构建与冒烟都用它）
//
// 产物：<target>/rule-studio.exe（稳定名，供 skill 直接调用）+ <target>/VERSION.txt
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const targetArg = (() => {
  const i = args.indexOf("--target");
  return i >= 0 ? args[i + 1] : undefined;
})();

/** 默认目标：xspec-structure-diff 这个 skill 的 tools 目录 */
const DEFAULT_TARGET = "E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff/tools";
const target = resolve(targetArg ?? DEFAULT_TARGET);
const TOOL_NAME = "rule-studio.exe";

/**
 * flavor：mahjong（默认，麻将工作台）| xspec（差异结构化 Intake）
 * 两者产物目录、启动参数、冒烟断言、VERSION.txt 契约都不同。
 */
const flavor = (() => {
  const i = args.indexOf("--flavor");
  const value = i >= 0 ? String(args[i + 1] ?? "") : "mahjong";
  if (!["mahjong", "xspec"].includes(value)) {
    console.error(`[失败] 未知 --flavor：${value}（可选 mahjong / xspec）`);
    process.exit(2);
  }
  return value;
})();
const isXspec = flavor === "xspec";
const buildDir = join(repo, "build", isXspec ? "xspec-bun" : "bun");
/** xspec 项目根：构建、交付冒烟、VERSION.txt 都用同一个值 */
const projectRoot = process.env.XSPEC_PROJECT_ROOT ?? "";

const fail = (msg, fix) => {
  console.error(`\n[失败] ${msg}`);
  if (fix) console.error(`[修法] ${fix}`);
  process.exit(1);
};

/* ---------- 1. 目标目录检查 ---------- */

console.log("[1/5] 检查目标目录");
if (!existsSync(target)) {
  // 目标是 skill 的 tools 目录，缺失时创建（父目录必须存在，避免打错路径造出一串空目录）
  if (!existsSync(dirname(target))) fail(`目标父目录不存在：${dirname(target)}`, "确认 --target 路径是否正确");
  mkdirSync(target, { recursive: true });
  console.log(`    已创建：${target}`);
}
const targetRoot = (() => {
  try {
    return execFileSync("git", ["-C", target, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
})();
if (!targetRoot) fail(`目标不在 git 工程内：${target}`, "交付物必须能进目标工程版本库，否则随时会丢");
// 用 path.relative 算相对路径并统一成 git 期望的正斜杠（直接按字符串切会因为 \ 与 / 混用算错）
const relToRoot = relative(resolve(targetRoot), target).replaceAll("\\", "/");
try {
  execFileSync("git", ["-C", targetRoot, "check-ignore", "-q", relToRoot], { stdio: "ignore" });
  fail(`目标目录被目标工程 gitignore：${relToRoot}`, "换个未被 ignore 的目录，或先调整目标工程的 .gitignore");
} catch (e) {
  if (e.status === 0) throw e; // 交给上面的 fail 已处理
}
console.log(`    目标：${target}`);
console.log(`    所属工程：${targetRoot}（路径 ${relToRoot || "."}）`);

/* ---------- 2. 打包 ---------- */

console.log("[2/5] 打包 Bun 单文件 exe");
let exe = "";
if (skipBuild) {
  const candidates = existsSync(buildDir) ? readdirSync(buildDir).filter((f) => f.endsWith(".exe")) : [];
  if (candidates.length === 0) fail(`${buildDir} 下没有 exe`, "去掉 --skip-build 重新打包");
  // 取最新产出的那个
  exe = join(buildDir, candidates.sort((a, b) => statSync(join(buildDir, b)).mtimeMs - statSync(join(buildDir, a)).mtimeMs)[0]);
  console.log(`    复用已有产物：${exe}`);
} else {
  if (isXspec) {
    if (!process.env.XSPEC_PROJECT_ROOT) {
      fail("未设置 XSPEC_PROJECT_ROOT", "export XSPEC_PROJECT_ROOT=<含 knowledge/ 与 xspec skill 的项目根>");
    }
  } else if (!process.env.RULE_STUDIO_WORKSPACE) {
    fail("未设置 RULE_STUDIO_WORKSPACE", "export RULE_STUDIO_WORKSPACE=<工作区目录>（内嵌知识库从这里取）");
  }
  execFileSync(
    process.execPath,
    [join(repo, ".pi/skills/build-desktop/scripts/build-desktop.mjs"), ...(isXspec ? ["--flavor", "xspec"] : [])],
    { cwd: repo, env: process.env, stdio: "inherit" },
  );
  const candidates = existsSync(buildDir) ? readdirSync(buildDir).filter((f) => f.endsWith(".exe")) : [];
  if (candidates.length === 0) fail("打包脚本没有产出 exe", "看上方 build-desktop 输出");
  exe = join(buildDir, candidates.sort((a, b) => statSync(join(buildDir, b)).mtimeMs - statSync(join(buildDir, a)).mtimeMs)[0]);
}
/** 目标工程 skill 的当前提交（记录交付时的规则版本，便于排查「UI 与 Skill 不同步」） */
function skillCommit(root) {
  if (!root) return undefined;
  try {
    return execFileSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

const version = (() => {
  try {
    return JSON.parse(readFileSync(join(repo, "apps/desktop/package.json"), "utf8")).version;
  } catch {
    return "unknown";
  }
})();
const commit = (() => {
  try {
    return execFileSync("git", ["-C", repo, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
})();
console.log(`    产物：${exe}（${(statSync(exe).size / 1024 / 1024).toFixed(1)} MB，v${version}）`);

/* ---------- 3. 停掉目标目录里正在运行的旧 exe ---------- */

console.log("[3/5] 停掉目标目录里正在运行的旧进程");
const runningInTarget = (() => {
  try {
    const out = execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*${TOOL_NAME.replace(/[\\/]/g, "")}*' } | Select-Object -Property ProcessId,ExecutablePath | ConvertTo-Json -Compress`,
      ],
      { encoding: "utf8" },
    );
    return out.trim() ? JSON.parse(out) : [];
  } catch {
    return [];
  }
})();
const list = Array.isArray(runningInTarget) ? runningInTarget : [runningInTarget];
// 只停「可执行文件就在目标目录里」的进程，不按名字或端口猜
const victims = list.filter((p) => p && p.ExecutablePath && resolve(p.ExecutablePath).startsWith(resolve(target)));
for (const p of victims) {
  try {
    execFileSync("powershell", ["-NoProfile", "-Command", `Stop-Process -Id ${p.ProcessId} -Force`], { stdio: "ignore" });
    console.log(`    已停止 PID ${p.ProcessId}（${p.ExecutablePath}）`);
  } catch {
    console.log(`    PID ${p.ProcessId} 停止失败（可能已退出）`);
  }
}
if (victims.length === 0) console.log("    没有旧进程在跑");

/* ---------- 4. 复制 + 写 VERSION.txt ---------- */

console.log("[4/5] 复制到目标并写版本说明");
const destExe = join(target, TOOL_NAME);
copyFileSync(exe, destExe);
const sha = createHash("sha256").update(readFileSync(destExe)).digest("hex");
const product = isXspec ? "xspec-intake-workbench" : "mahjong-rule-studio";
const versionTxt = [
  `tool: ${TOOL_NAME}`,
  `product: ${product}`,
  `version: ${version}`,
  `source_repo: MahjongRuleKB`,
  `source_commit: ${commit}`,
  `built_at: ${new Date().toISOString()}`,
  `sha256: ${sha}`,
  `size_bytes: ${statSync(destExe).size}`,
  ...(isXspec
    ? [
        "knowledge_mode: direct-project-read",
        "project_root_contract: knowledge + .opencode/skills/xspec-structure-diff",
        `project_root: ${projectRoot}`,
        `skill_revision: ${skillCommit(projectRoot) ?? "unknown"}`,
      ]
    : []),
  "",
  isXspec
    ? "启动：rule-studio.exe [--project-root <目录>] [--no-open] [--port <N>]；知识库直读项目根，包内不含副本"
    : "启动：双击，或 rule-studio.exe --no-open --port <N>（只起服务不开浏览器）",
  `数据目录：${isXspec ? "%LOCALAPPDATA%/RuleStudio/xspec" : "%LOCALAPPDATA%/RuleStudio"}（可用 RULE_STUDIO_DATA 覆盖）`,
  `重新生成：node .pi/skills/release-delivery/scripts/deliver-exe.mjs${isXspec ? " --flavor xspec" : ""}`,
  "",
].join("\n");
writeFileSync(join(target, "VERSION.txt"), versionTxt, "utf8");
console.log(`    ${destExe}（${(statSync(destExe).size / 1024 / 1024).toFixed(1)} MB）`);
console.log(`    sha256 ${sha.slice(0, 16)}…`);

/* ---------- 5. 从目标位置实跑验证 ---------- */

console.log("[5/5] 从目标位置启动并验证（跑的就是交付文件）");
const port = 4400 + Math.floor(Math.random() * 300);
const smokeData = join(target, ".smoke-data");
rmSync(smokeData, { recursive: true, force: true });
const child = spawn(destExe, isXspec ? ["--no-open", "--port", String(port), "--project-root", projectRoot] : ["--no-open", "--port", String(port)], {
  env: { ...process.env, RULE_STUDIO_DATA: smokeData },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (c) => (log += c));
child.stderr.on("data", (c) => (log += c));

const request = (path) =>
  new Promise((res) => {
    get(`http://127.0.0.1:${port}${path}`, (r) => {
      r.resume();
      r.on("end", () => res(r.statusCode ?? 0));
    }).on("error", () => res(0));
  });

const waitReady = async (timeoutMs = 25000) => {
  // 两个 flavor 的就绪探针不同：麻将版有 /api/onboarding，xspec 版没有
  const probe = isXspec ? "/api/xspec/intake/library" : "/api/onboarding";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await request(probe)) === 200) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
};

/** xspec 的冒烟断言：必须证明读到的是「目标工程当前的 knowledge/」 */
const XSPEC_PATHS = [
  "/intake",
  "/api/xspec/intake/library",
  `/api/xspec/intake/atoms?game=${encodeURIComponent("通用基座")}`,
];
const MAHJONG_PATHS = ["/workbench", "/chat-widget/chat-lib.js", "/api/doc/hangzhou"];

let ok = true;
try {
  if (!(await waitReady())) {
    console.error(log.slice(-600));
    ok = false;
  } else {
    for (const path of isXspec ? XSPEC_PATHS : MAHJONG_PATHS) {
      const status = await request(path);
      const pass = status === 200;
      console.log(`    ${pass ? "OK  " : "FAIL"} ${path} → ${status}`);
      if (!pass) ok = false;
    }
  }
} finally {
  child.removeAllListeners("exit");
  child.kill();
  rmSync(smokeData, { recursive: true, force: true });
}

if (!ok) fail("从目标位置启动验证失败", "看上面日志；常见原因：知识库解压失败、静态资源缺失");

console.log("\n[完成] 交付通过");
console.log(`  工具：${destExe}`);
console.log(`  版本：v${version}（源 ${commit}）`);
console.log(`  目标工程待提交：git -C ${targetRoot} add ${relToRoot} && git -C ${targetRoot} commit -m "chore(tools): 同步 rule-studio.exe v${version}"`);
