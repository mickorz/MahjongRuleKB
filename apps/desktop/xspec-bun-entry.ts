// xspec Intake 的 Bun 单文件入口：把差异结构化 Intake 服务 + 静态资源编进一个 exe。
//
// 与麻将版 bun-entry.ts 的关键区别（不要合并成同一个入口）：
// - 不内嵌、不解压 knowledge/：直接读写目标工程当前的 knowledge/ 与 xtemp/
// - 项目根来自 --project-root / XSPEC_PROJECT_ROOT / 从 exe 所在目录向上发现
// - 用户数据（providers.json、UI 偏好）落在 <LocalAppData>/RuleStudio/xspec，与麻将版隔离
//
// 用法：
//   XSpecIntake-<ver>-win-x64.exe                              自动发现项目根并打开浏览器
//   XSpecIntake-<ver>-win-x64.exe --project-root <目录>
//   XSpecIntake-<ver>-win-x64.exe --no-open --port 4410        冒烟/调试
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { discoverProjectRoot, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

/* ---------- 参数 ---------- */

const argv = process.argv.slice(2);
const noOpen = argv.includes("--no-open");
const portArg = (() => {
  const i = argv.indexOf("--port");
  return i >= 0 ? Number(argv[i + 1]) : undefined;
})();
const projectRootArg = (() => {
  const i = argv.indexOf("--project-root");
  if (i < 0) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith("--")) {
    console.error("[xspec] --project-root 缺少目录参数");
    process.exit(2);
  }
  return value;
})();

/* ---------- 项目根 ---------- */

let projectRoot;
try {
  // 从 exe 所在目录向上找：exe 通常位于 <项目>/.opencode/skills/xspec-structure-diff/tools/
  projectRoot = discoverProjectRoot({ explicit: projectRootArg ?? process.env.XSPEC_PROJECT_ROOT, from: dirname(process.execPath) }).root;
} catch (e) {
  console.error(`[xspec] ${e instanceof XspecPathError ? e.message : String(e)}`);
  process.exit(2);
}

/* ---------- 用户数据（与麻将版隔离） ---------- */

function userDataRoot() {
  if (process.env.RULE_STUDIO_DATA) return process.env.RULE_STUDIO_DATA;
  const base =
    process.platform === "win32"
      ? join(process.env.LOCALAPPDATA ?? homedir(), "RuleStudio")
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Application Support", "RuleStudio")
        : join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "RuleStudio");
  return join(base, "xspec");
}

const dataDir = userDataRoot();
mkdirSync(dataDir, { recursive: true });

// 不打包也不解压静态资源：xspec Intake 页面是零构建的服务端渲染 + 内联脚本，
// 不需要麻将那边的 React widget bundle（那是工作台右侧聊天框用的）。

/* ---------- 端口 ---------- */

function pickFreePort() {
  if (portArg && Number.isFinite(portArg)) return Promise.resolve(portArg);
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = (probe.address() as { port: number }).port;
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}

const port = await pickFreePort();
const url = `http://127.0.0.1:${port}/intake`;

/* ---------- 交给服务端 ---------- */

process.env.PORT = String(port);
process.env.RULE_STUDIO_FLAVOR = "xspec";
process.env.XSPEC_PROJECT_ROOT = projectRoot;
process.env.RULE_STUDIO_USER_DATA = dataDir;

await import("../../apps/web/src/index.ts");

/* ---------- 打开浏览器 ---------- */

console.log(`READY ${url}`);
console.log(`[xspec] 项目根：${projectRoot}`);
console.log(`[xspec] 知识库：${join(projectRoot, "knowledge")}（直接读写，不做副本）`);

if (!noOpen) {
  const [cmd, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {
    console.log(`[xspec] 无法自动打开浏览器，请手动访问 ${url}`);
  }
}

// 明确不使用：kb-default.zip 解压、workspace.json 判据、RULE_STUDIO_KB / 工作区模板
