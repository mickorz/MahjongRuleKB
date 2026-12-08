// kb-web：沙盒工作台启动器（apps/web，默认 4273）
// 用法：node start-web.js [start|stop|status] [--workspace <dir>] [--port 4273] [--flavor mahjong|xspec] [--no-open]
//
// 设计取舍：
// - 只做「找到工作区 → 选空闲端口 → 起进程 → 等就绪 → 开浏览器 → 记 pid/日志」，
//   业务判断（谁能用、模型配没配）留给服务本身，这里不猜；
// - 进程用 detached + 日志文件，脚本退出后服务继续跑；stop 按记录里的 pid 杀整棵进程树；
// - 端口被占只顺延，不抢占——这台机器常同时跑别的项目（5173/4173）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const ENTRY = path.join(ROOT, "apps/web/src/index.ts");
const STATE_DIR = path.join(ROOT, ".rule-studio", "skills", "kb-web");
const STATE_FILE = path.join(STATE_DIR, "services.json");
const LOG_FILE = path.join(STATE_DIR, "web.log");
const IS_WIN = process.platform === "win32";

const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : "start";
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name) => argv.includes(`--${name}`);

const fail = (message) => {
  console.error(`[kb-web] ${message}`);
  process.exit(1);
};

const PORT_CANDIDATES = (() => {
  const wanted = Number(flag("port") ?? process.env.KB_WEB_PORT ?? 4273);
  const list = [wanted];
  for (let i = 1; i <= 3; i += 1) list.push(wanted + i);
  return [...new Set(list)].filter((n) => Number.isInteger(n) && n > 0);
})();

function readState() {
  if (!fs.existsSync(STATE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return null;
  }
}

function writeState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function clearState() {
  try {
    fs.rmSync(STATE_FILE, { force: true });
  } catch {
    /* 状态文件删不掉不影响下次启动 */
  }
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isWorkspaceDir(dir) {
  return Boolean(dir) && fs.existsSync(path.join(dir, "workspace.json"));
}

/** 工作区解析：参数 > 环境变量 > 当前目录 > userData config.json 的 kbDir */
function resolveWorkspace() {
  const explicit = flag("workspace") ?? process.env.RULE_STUDIO_WORKSPACE ?? process.env.RULE_STUDIO_KB;
  if (explicit) {
    const dir = path.resolve(explicit);
    if (!isWorkspaceDir(dir)) fail(`指定的工作区缺少 workspace.json：${dir}`);
    return { dir, via: "参数/环境变量" };
  }
  if (isWorkspaceDir(process.cwd())) return { dir: path.resolve(process.cwd()), via: "当前目录" };

  const userData = process.env.RULE_STUDIO_USER_DATA ?? path.join(ROOT, ".rule-studio");
  const configFile = path.join(userData, "config.json");
  if (fs.existsSync(configFile)) {
    try {
      const kbDir = JSON.parse(fs.readFileSync(configFile, "utf8")).kbDir;
      if (kbDir && isWorkspaceDir(kbDir)) return { dir: path.resolve(kbDir), via: `config.json（${configFile}）` };
    } catch {
      /* 配置坏了当作没配，服务端会引导去 /workspaces */
    }
  }
  return { dir: undefined, via: "未找到" };
}

function portFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const fallback = () => {
      socket.destroy();
      const server = net.createServer();
      server.once("error", () => resolve(false));
      server.once("listening", () => server.close(() => resolve(true)));
      server.listen(port, "127.0.0.1");
    };
    socket.setTimeout(600);
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", fallback);
    socket.once("timeout", fallback);
  });
}

async function pickPort() {
  for (const port of PORT_CANDIDATES) {
    if (await portFree(port)) return port;
  }
  fail(`端口都被占用：${PORT_CANDIDATES.join(" / ")}（可用 --port 指定别的）`);
}

function request(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("timeout", () => {
      req.destroy();
      resolve(0);
    });
    req.on("error", () => resolve(0));
  });
}

async function waitReady(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await request(`http://127.0.0.1:${port}/workspaces`)) === 200) {
      const models = await request(`http://127.0.0.1:${port}/api/assistant/models`);
      // 模型接口挂了说明装配不完整（例如依赖缺失），继续等没有意义
      if (models === 200) return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function tail(file, lines = 30) {
  if (!fs.existsSync(file)) return "(没有日志)";
  return fs.readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
}

function openBrowser(url) {
  if (IS_WIN) spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
  else if (process.platform === "darwin") spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  else spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}

function stopTree(pid) {
  if (!pid) return;
  if (IS_WIN) {
    const result = spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { encoding: "utf8" });
    if (result.status !== 0) console.error(`[kb-web] taskkill 失败（进程可能已退出）：${(result.stderr || "").trim()}`);
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    console.error(`[kb-web] 结束进程失败：${error.message}`);
  }
}

async function start() {
  if (!fs.existsSync(ENTRY)) fail(`找不到入口：${ENTRY}（在仓库根执行本脚本）`);

  const previous = readState();
  if (previous && pidAlive(previous.pid)) {
    const alive = (await request(`http://127.0.0.1:${previous.port}/workspaces`)) === 200;
    if (alive) {
      const url = `http://127.0.0.1:${previous.port}/workspaces`;
      console.log(`[kb-web] 已在运行：${url}（pid ${previous.pid}，工作区 ${previous.workspace ?? "(无)"}）`);
      if (!has("no-open")) openBrowser(url);
      return;
    }
    console.log(`[kb-web] 记录里的进程 ${previous.pid} 已失效，清理后重启`);
    clearState();
  } else if (previous) {
    clearState();
  }

  const workspace = resolveWorkspace();
  const flavor = flag("flavor") ?? process.env.RULE_STUDIO_FLAVOR ?? "mahjong";
  const port = await pickPort();

  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(LOG_FILE, "", "utf8"); // 每次启动清空日志，排错只看本次

  const out = fs.openSync(LOG_FILE, "a");
  const child = spawn(process.execPath, [ENTRY], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      RULE_STUDIO_FLAVOR: flavor,
      ...(workspace.dir ? { RULE_STUDIO_WORKSPACE: workspace.dir } : {}),
    },
    detached: true,
    stdio: ["ignore", out, out],
    windowsHide: true,
  });
  child.unref();
  writeState({
    pid: child.pid,
    port,
    flavor,
    ...(workspace.dir ? { workspace: workspace.dir } : {}),
    startedAt: new Date().toISOString(),
    entry: ENTRY,
    log: LOG_FILE,
  });

  console.log(`[kb-web] 启动中：pid ${child.pid}，端口 ${port}，flavor ${flavor}`);
  console.log(`[kb-web] 工作区：${workspace.dir ?? "(无，启动后在 /workspaces 新建或导入)"}（来源：${workspace.via}）`);

  if (!(await waitReady(port))) {
    console.error(`[kb-web] 30s 内没就绪，日志尾巴（${LOG_FILE}）：`);
    console.error(tail(LOG_FILE));
    stopTree(child.pid);
    clearState();
    process.exit(1);
  }

  const base = `http://127.0.0.1:${port}`;
  console.log(`[kb-web] 已启动：${base}/workspaces`);
  console.log(`  workbench   ${base}/workbench`);
  console.log(`  intake      ${base}/intake/analyze`);
  console.log(`  runs        ${base}/runs`);
  console.log(`  settings    ${base}/settings`);
  console.log(`  日志        ${LOG_FILE}`);
  if (!has("no-open")) openBrowser(`${base}/workspaces`);
}

async function status() {
  const state = readState();
  if (!state) {
    console.log("[kb-web] 没有运行记录（未启动或用的是别的启动方式）");
    return;
  }
  const alive = pidAlive(state.pid);
  const code = alive ? await request(`http://127.0.0.1:${state.port}/workspaces`) : 0;
  console.log(`[kb-web] pid ${state.pid} · 端口 ${state.port} · flavor ${state.flavor}`);
  console.log(`  进程：${alive ? "运行中" : "已退出"}`);
  console.log(`  页面：${code === 200 ? `就绪 http://127.0.0.1:${state.port}/workspaces` : `未就绪（HTTP ${code}）`}`);
  console.log(`  工作区：${state.workspace ?? "(无)"}`);
  console.log(`  日志：${state.log}`);
  if (!alive) clearState();
}

function stop() {
  const state = readState();
  if (!state) {
    console.log("[kb-web] 没有运行记录，无需停止");
    return;
  }
  if (!pidAlive(state.pid)) {
    console.log(`[kb-web] 进程 ${state.pid} 已退出，清理记录`);
    clearState();
    return;
  }
  stopTree(state.pid);
  clearState();
  console.log(`[kb-web] 已停止：pid ${state.pid}（端口 ${state.port}）`);
}

(async () => {
  if (command === "start") return start();
  if (command === "status") return status();
  if (command === "stop") return stop();
  fail(`不认识的动作：${command}（可用 start / status / stop）`);
})().catch((error) => fail(error.message));
