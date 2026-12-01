// 规则知识库工作台 - Electron 主进程（纯 JS，Electron 直接执行）
// 职责：挑空闲端口启动内嵌工作台服务（ELECTRON_RUN_AS_NODE），就绪后开窗口加载；
// 管理知识库目录（默认内嵌副本，可切换到本地仓库目录）；窗口关闭时收掉服务进程。
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdirSync, cpSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { get } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, dialog, shell } from "electron";

const here = dirname(fileURLToPath(import.meta.url));
const isPackaged = app.isPackaged;
const repoRoot = join(here, "..", "..");

/**
 * 绿色版（便携模式）：数据放 exe 同目录的 data/，不写 %APPDATA%。
 * 触发方式（任一即可）：exe 旁边有 portable.txt；或命令行带 --portable。
 * 必须在任何 app.getPath("userData") 调用之前设置。
 * 打包产物默认在 win-unpacked/ 里带 portable.txt（安装版不含该文件 → 仍用 %APPDATA%）。
 */
const exeDir = dirname(process.execPath);
const portableMarker = join(exeDir, "portable.txt");
const portableMode = process.argv.includes("--portable") || existsSync(portableMarker);
if (portableMode) {
  const dataDir = join(exeDir, "data");
  try {
    mkdirSync(dataDir, { recursive: true });
    app.setPath("userData", dataDir);
    console.log(`[desktop] 绿色版模式：数据目录 = ${dataDir}`);
  } catch (error) {
    // 目录不可写（例如放在只读盘符）就退回默认位置，但要明说
    console.warn(`[desktop] 绿色版模式不可用（${error.message}），退回 %APPDATA%`);
  }
}

let serverProcess = null;
let currentPort = 0;
let mainWindow = null;
let kbRoot = "";

/* ---------- 配置 ---------- */

// config.json：{ kbDir?: "自定义知识库目录"，缺省用内置副本 }
const configPath = () => join(app.getPath("userData"), "config.json");

function loadConfig() {
  try {
    return JSON.parse(readFileSync(configPath(), "utf8"));
  } catch {
    return {};
  }
}

function saveConfig(config) {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(config, null, 2), "utf8");
}

/**
 * 目录是不是一个知识库工作区：判据是 workspace.json（工作区契约），不是 documents。
 * 用 documents 当判据会把「工作区分离前的旧数据目录」误认成可用工作区，导致服务启动即退出。
 */
function looksLikeKb(dir) {
  return existsSync(join(dir, "workspace.json"));
}

/**
 * 旧数据目录升级：分离前留下的 userData/kb 只有 documents/ + packages/，没有 workspace.json。
 * 原地补齐工作区契约并搬正 rulebook（packages/rulebook → rulebook），不删用户数据。
 * 返回 true 表示这是一个可用的旧工作区（已升级）。
 */
function upgradeLegacyKb(dir) {
  const hasDocs = existsSync(join(dir, "documents"));
  const legacyRulebook = join(dir, "packages", "rulebook");
  const hasLegacyRulebook = existsSync(legacyRulebook);
  if (!hasDocs && !hasLegacyRulebook) return false;
  try {
    if (hasLegacyRulebook && !existsSync(join(dir, "rulebook"))) {
      cpSync(legacyRulebook, join(dir, "rulebook"), { recursive: true });
      rmSync(join(dir, "packages"), { recursive: true, force: true });
    }
    if (!hasDocs) mkdirSync(join(dir, "documents"), { recursive: true });
    // 变体清单从 compiled 目录推断，拿不到就留空（读数时才校验）
    let variants = [];
    try {
      variants = readdirSync(join(dir, "rulebook", "compiled"), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name);
    } catch {}
    writeFileSync(
      join(dir, "workspace.json"),
      JSON.stringify({ version: 1, name: "内置麻将库（旧数据升级）", createdAt: new Date().toISOString(), variants }, null, 2) + "\n",
      "utf8",
    );
    console.log(`[desktop] 已把旧数据目录升级为工作区：${dir}`);
    return true;
  } catch (error) {
    console.error(`[desktop] 旧数据目录升级失败：${error.message}`);
    return false;
  }
}

function resolveKbRoot() {
  const config = loadConfig();
  if (config.kbDir && looksLikeKb(config.kbDir)) return config.kbDir;
  if (!isPackaged) {
    // 开发模式：RULE_STUDIO_WORKSPACE 指向开发工作区；没有则报错指引
    const env = process.env.RULE_STUDIO_WORKSPACE;
    if (env && looksLikeKb(env)) return env;
    dialog.showErrorBox(
      "缺少工作区",
      "开发模式下需要 RULE_STUDIO_WORKSPACE 环境变量指向工作区目录（含 workspace.json）。" +
        "初始化：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>\n当前值：" + (env ?? "（未设置）"),
    );
    app.quit();
    return "";
  }
  // 打包模式：首次启动把内嵌知识库拷到用户数据目录（可读写），之后一直在副本上工作
  const embedded = join(process.resourcesPath, "kb-default");
  const userKb = join(app.getPath("userData"), "kb");
  if (looksLikeKb(userKb)) return userKb;

  // 旧版本留下的数据目录：原地升级（保留用户已有文档），不要直接覆盖掉
  if (existsSync(userKb) && upgradeLegacyKb(userKb)) return userKb;

  if (!looksLikeKb(embedded)) {
    dialog.showErrorBox(
      "内置知识库缺失",
      "安装包内缺少 resources/kb-default/workspace.json，无法初始化数据。" +
        "\n请重新打包：node .pi/skills/build-desktop/scripts/build-desktop.mjs",
    );
    app.quit();
    return "";
  }
  mkdirSync(dirname(userKb), { recursive: true });
  rmSync(userKb, { recursive: true, force: true });
  cpSync(embedded, userKb, { recursive: true });
  return userKb;
}

/* ---------- 服务进程 ---------- */

/** 挑一个当前空闲的 TCP 端口（监听后立刻释放，存在极小竞态，够本地工具用） */
function pickFreePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}

function startServer(kb) {
  return pickFreePort().then((port) => {
    const serverJs = isPackaged
      ? join(process.resourcesPath, "server", "index.mjs")
      : join(here, "out", "server", "index.mjs");
    serverProcess = spawn(process.execPath, [serverJs], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        PORT: String(port),
        RULE_STUDIO_KB: kb,
        // 工作区管理（/workspaces 页）需要的目录信息
        RULE_STUDIO_USER_DATA: app.getPath("userData"),
        RULE_STUDIO_WORKSPACES_DIR: join(app.getPath("userData"), "workspaces"),
        RULE_STUDIO_TEMPLATE: join(process.resourcesPath, "kb-default"),
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    serverProcess.stdout?.on("data", (chunk) => process.stdout.write(`[server] ${chunk}`));
    serverProcess.stderr?.on("data", (chunk) => process.stderr.write(`[server] ${chunk}`));
    serverProcess.on("exit", (code) => {
      if (!app.isQuitting) console.error(`[server] 意外退出（code=${code}）`);
    });
    currentPort = port;
    return port;
  });
}

function stopServer() {
  if (serverProcess) {
    serverProcess.removeAllListeners("exit");
    serverProcess.kill();
    serverProcess = null;
  }
}

/** 轮询服务就绪（最多 10 秒） */
function waitReady(port) {
  const deadline = Date.now() + 10_000;
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      get(`http://127.0.0.1:${port}/api/onboarding`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else retry();
      }).on("error", retry);
    };
    const retry = () => {
      if (Date.now() > deadline) return reject(new Error("工作台服务启动超时"));
      setTimeout(tryOnce, 300);
    };
    tryOnce();
  });
}

/* ---------- 窗口 ---------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#FEFCF8",
    webPreferences: {
      // 纯远程页面，不开 node 集成，也不用 preload（无 IPC 需求）
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // 外链交给系统浏览器，不在应用窗口里开新窗
    if (!url.startsWith(`http://127.0.0.1:${currentPort}`)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.loadURL(`http://127.0.0.1:${currentPort}/`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

/* ---------- 菜单 ---------- */

async function switchKbDir() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "选择知识库目录（需包含 workspace.json）",
    properties: ["openDirectory"],
    defaultPath: kbRoot,
  });
  if (result.canceled || result.filePaths.length === 0) return;
  const dir = result.filePaths[0];
  if (!looksLikeKb(dir)) {
    dialog.showMessageBox(mainWindow, {
      type: "warning",
      message: "所选目录不像知识库根（缺少 documents/），未切换。",
    });
    return;
  }
  saveConfig({ ...loadConfig(), kbDir: dir });
  await restartServer();
}

async function useEmbeddedKb() {
  saveConfig({ ...loadConfig(), kbDir: undefined });
  await restartServer();
}

async function restartServer() {
  mainWindow?.loadURL("about:blank");
  stopServer();
  kbRoot = resolveKbRoot();
  const port = await startServer(kbRoot);
  await waitReady(port);
  mainWindow?.loadURL(`http://127.0.0.1:${port}/`);
}

function buildMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: "知识库",
      submenu: [
        { label: "切换到本地目录…", click: () => void switchKbDir() },
        { label: "使用内置知识库", click: () => void useEmbeddedKb() },
        { type: "separator" },
        { label: "打开数据目录", click: () => shell.openPath(app.getPath("userData")) },
        { type: "separator" },
        { role: "quit", label: "退出" },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
      ],
    },
    {
      label: "视图",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "resetZoom" },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

/* ---------- 生命周期 ---------- */

app.whenReady().then(async () => {
  kbRoot = resolveKbRoot();
  buildMenu();
  try {
    const port = await startServer(kbRoot);
    await waitReady(port);
    createWindow();
  } catch (error) {
    dialog.showErrorBox("启动失败", `内嵌工作台服务未能启动：\n${error.message}`);
    app.quit();
  }
});

app.on("window-all-closed", () => {
  app.isQuitting = true;
  stopServer();
  app.quit();
});
