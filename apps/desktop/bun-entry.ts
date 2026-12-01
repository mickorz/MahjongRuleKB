// Bun 单文件可执行入口：把工作台服务 + 静态资源 + 内嵌知识库编进一个 exe。
//
// 与 Electron 版的区别：没有原生窗口和菜单，启动后起本地服务并打开默认浏览器。
// 数据目录独立（%LOCALAPPDATA%/RuleStudio 或平台等价物），与 Electron 版的 %APPDATA% 互不干扰。
//
// 用法：
//   RuleStudio-<ver>-win-x64.exe              正常启动并打开浏览器
//   RuleStudio-<ver>-win-x64.exe --no-open    只起服务（冒烟/调试用），打印 READY 行
//   RuleStudio-<ver>-win-x64.exe --port 4311  指定端口（默认自动挑空闲端口）
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import chatJs from "./assets/chat-widget/chat-lib.js" with { type: "file" };
import chatCss from "./assets/chat-widget/chat-lib.css" with { type: "file" };
import settingsJs from "./assets/settings-widget/settings-lib.js" with { type: "file" };
import settingsCss from "./assets/settings-widget/settings-lib.css" with { type: "file" };
import kbArchive from "./assets/kb-default.zip" with { type: "file" };

import { readZip } from "../../apps/web/src/zip.ts";

/* ---------- 参数 ---------- */

const argv = process.argv.slice(2);
const noOpen = argv.includes("--no-open");
const portArg = (() => {
  const i = argv.indexOf("--port");
  return i >= 0 ? Number(argv[i + 1]) : undefined;
})();

/* ---------- 数据目录 ---------- */

/** 与 Electron 版分开：Electron 用 %APPDATA%/mahjong-rule-studio-desktop，这里用 %LOCALAPPDATA%/RuleStudio */
function dataRoot(): string {
  if (process.env.RULE_STUDIO_DATA) return process.env.RULE_STUDIO_DATA;
  if (process.platform === "win32") return join(process.env.LOCALAPPDATA ?? homedir(), "RuleStudio");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "RuleStudio");
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "RuleStudio");
}

const dataDir = dataRoot();
const staticRoot = join(dataDir, "static");
const kbDir = join(dataDir, "kb");
mkdirSync(dataDir, { recursive: true });

/* ---------- 解出静态资源 ---------- */

const assetTargets: Array<[string, string]> = [
  [chatJs, "chat-widget/chat-lib.js"],
  [chatCss, "chat-widget/chat-lib.css"],
  [settingsJs, "settings-widget/settings-lib.js"],
  [settingsCss, "settings-widget/settings-lib.css"],
];
for (const [src, rel] of assetTargets) {
  const target = join(staticRoot, rel);
  // 每次启动覆盖：单文件换版本后静态资源必须跟着更新
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readFileSync(src));
}

/* ---------- 首次运行：解出内嵌知识库 ---------- */

const kbMeta = join(kbDir, "workspace.json");
if (!existsSync(kbMeta)) {
  const entries = readZip(readFileSync(kbArchive));
  for (const entry of entries) {
    if (entry.path.endsWith("/")) continue;
    const target = join(kbDir, entry.path);
    // 逃逸防护：解出的路径必须仍在 kbDir 内
    if (!target.startsWith(kbDir)) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, entry.data);
  }
  console.log(`[bun-exe] 已解出内嵌知识库 → ${kbDir}（${entries.length} 个文件）`);
}

/* ---------- 端口 ---------- */

function pickFreePort(): Promise<number> {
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
const url = `http://127.0.0.1:${port}/`;

/* ---------- 交给服务端 ---------- */

process.env.PORT = String(port);
process.env.RULE_STUDIO_STATIC_DIR = staticRoot;
process.env.RULE_STUDIO_KB = kbDir;
process.env.RULE_STUDIO_USER_DATA = dataDir;
process.env.RULE_STUDIO_WORKSPACES_DIR = join(dataDir, "workspaces");
process.env.RULE_STUDIO_TEMPLATE = kbDir;
process.env.RULE_STUDIO_EXPORT_DIR = join(dataDir, "exports");

await import("../../apps/web/src/index.ts");

/* ---------- 打开浏览器（服务端已在同进程监听） ---------- */

console.log(`READY ${url}`);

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
    console.log(`[bun-exe] 无法自动打开浏览器，请手动访问 ${url}`);
  }
}
