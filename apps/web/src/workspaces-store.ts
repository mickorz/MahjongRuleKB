// 工作区库管理：多个知识库工作区的列表 / 新建 / 切换 / 导入 / 删除。
// 库目录（RULE_STUDIO_WORKSPACES_DIR，桌面端为 userData/workspaces）下的子目录都是库内工作区；
// 外部目录通过 config.json 的 workspaces 登记表引用（不拷贝）。
// 当前工作区指针写在同一 config.json 的 kbDir（与 Electron main.mjs 共用一份配置）。
// 分层：本文件属 apps/web（允许磁盘 I/O）；纯推导逻辑不留在此。
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { createZip, readZip, type ZipEntryInput } from "./zip.ts";

import { WORKSPACE_META } from "../../../packages/compiler/src/paths.ts";

export interface WorkspaceEntry {
  /** 绝对路径 */
  dir: string;
  name: string;
  variants: string[];
  createdAt?: string;
  /** 最近活动时间（ISO）：看几处关键目录/文件的 mtime，不递归扫全库 */
  updatedAt?: string;
  /** 稳定标识（目录路径的哈希）：界面只用它，不暴露绝对路径 */
  key: string;
  /** 库内副本（可删除）还是外部登记（仅解除登记） */
  managed: boolean;
  current: boolean;
}

export interface WorkspacesEnv {
  /** 工作区库目录（桌面端 userData/workspaces；缺省 <当前工作区>/../workspaces） */
  workspacesDir?: string;
  /** 用户数据目录（config.json 所在，桌面端为 userData） */
  userDataDir?: string;
  /** 当前工作区根 */
  currentKb: string;
  /** 新建工作区用的模板目录（桌面端内置 kb-default） */
  templateDir?: string;
}

function readConfig(userDataDir?: string): Record<string, unknown> {
  if (!userDataDir) return {};
  try {
    return JSON.parse(readFileSync(join(userDataDir, "config.json"), "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function writeConfig(userDataDir: string | undefined, config: Record<string, unknown>): void {
  if (!userDataDir) throw new Error("无用户数据目录，无法保存配置");
  mkdirSync(userDataDir, { recursive: true });
  writeFileSync(join(userDataDir, "config.json"), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

interface RegisteredWorkspace {
  name?: string;
  addedAt?: string;
}

function registeredMap(config: Record<string, unknown>): Record<string, RegisteredWorkspace> {
  const raw = config.workspaces as Record<string, RegisteredWorkspace> | undefined;
  return raw && typeof raw === "object" ? raw : {};
}

function readMeta(dir: string): { name: string; variants: string[]; createdAt?: string } {
  try {
    const meta = JSON.parse(readFileSync(join(dir, WORKSPACE_META), "utf8")) as {
      name?: string;
      variants?: string[];
      createdAt?: string;
    };
    return { name: meta.name ?? dir.split(/[\\/]/).pop() ?? dir, variants: meta.variants ?? [], createdAt: meta.createdAt };
  } catch {
    return { name: dir.split(/[\\/]/).pop() ?? dir, variants: [] };
  }
}

/** userData 目录（config.json 所在）：桌面端由 main.mjs 传；浏览器直启落到仓库 .rule-studio */
export function resolveUserDataDir(): string {
  return process.env.RULE_STUDIO_USER_DATA ?? join(process.cwd(), ".rule-studio");
}

/**
 * 当前工作区状态：区分「从没配过」和「明确设成空」。
 * - configured=false：启动默认的根有效，可以当工作区用；
 * - configured=true 且 dir=undefined：用户把当前库删了，服务端应挡住工作台，只放开 /workspaces。
 */
export function readWorkspaceState(): { configured: boolean; dir?: string } {
  const config = readConfig(resolveUserDataDir());
  const configured = Object.prototype.hasOwnProperty.call(config, "kbDir");
  const dir = readConfigKbDir();
  return { configured, ...(dir ? { dir } : {}) };
}
/** 读 config.json 里的当前工作区（热切换用）；无效或未设置返回 undefined */
export function readConfigKbDir(): string | undefined {
  const config = readConfig(resolveUserDataDir());
  const kbDir = typeof config.kbDir === "string" ? config.kbDir : "";
  return kbDir && isWorkspaceDir(kbDir) ? resolve(kbDir) : undefined;
}

/**
 * 工作区库目录与内置模板的配置（浏览器直启时没有 Electron 传环境变量，必须能配）。
 *
 * 优先级：环境变量 > config.json > 默认推导
 * - 库目录默认 ~/KBWorkspaces（多工作区放一起）
 * - 模板默认取「当前工作区」：从已有工作区新建最符合直觉，
 *   仓库里不一定有 kb-default（那是桌面端打包产物）
 */
export interface WorkspacesSettings {
  workspacesDir: string;
  templateDir: string;
  /** 各项来源，便于设置面板显示"来自环境变量/配置/默认" */
  sources: { workspacesDir: "env" | "config" | "default"; templateDir: "env" | "config" | "default" };
}

export function resolveWorkspacesSettings(currentKb?: string): WorkspacesSettings {
  const config = readConfig(resolveUserDataDir());

  const envDir = process.env.RULE_STUDIO_WORKSPACES_DIR;
  const cfgDir = typeof config.workspacesDir === "string" && config.workspacesDir ? config.workspacesDir : "";
  // 默认库目录：当前工作区的父目录（用户的工作区通常就放在库目录下，
  // 这样能直接看到已有工作区，而不是落到 C 盘一个空目录）
  const fallbackDir =
    currentKb && isWorkspaceDir(currentKb) ? dirname(resolve(currentKb)) : join(homedir(), "KBWorkspaces");
  const workspacesDir = envDir || cfgDir || fallbackDir;

  const envTpl = process.env.RULE_STUDIO_TEMPLATE;
  const cfgTpl = typeof config.templateDir === "string" && config.templateDir ? config.templateDir : "";
  // 默认模板是 userData 下的**独立快照**，不能指向用户工作区——
  // 否则用户删掉那个工作区，新建就报「内置模板缺失」（真实踩过两次）。
  const fallbackTpl = join(resolveUserDataDir(), "kb-default");
  const templateDir = envTpl || cfgTpl || fallbackTpl;

  return {
    workspacesDir: resolve(workspacesDir),
    templateDir: templateDir ? resolve(templateDir) : "",
    sources: {
      workspacesDir: envDir ? "env" : cfgDir ? "config" : "default",
      templateDir: envTpl ? "env" : cfgTpl ? "config" : "default",
    },
  };
}

/** 保存工作区设置到 userData/config.json（只写这两项，其它键保留） */
export function saveWorkspacesSettings(input: { workspacesDir?: string; templateDir?: string }): WorkspacesSettings {
  const userData = resolveUserDataDir();
  const config = readConfig(userData);
  if (typeof input.workspacesDir === "string" && input.workspacesDir.trim()) {
    config.workspacesDir = resolve(input.workspacesDir.trim());
  }
  if (typeof input.templateDir === "string") {
    // 允许清空（回到默认推导）
    if (input.templateDir.trim()) config.templateDir = resolve(input.templateDir.trim());
    else delete config.templateDir;
  }
  writeConfig(userData, config);
  return resolveWorkspacesSettings();
}

export function isWorkspaceDir(dir: string): boolean {
  return existsSync(join(dir, WORKSPACE_META));
}

/** 列出全部已知工作区：库目录扫描 + config 登记的外部目录，标记当前 */
/**
 * 最近活动时间：取几处关键位置的 mtime 最大值。
 * 递归扫全库在大工作区上太慢，这里只看「一改就会变」的那几层：
 * workspace.json、intake 进度、运行记录目录、documents/ 与 rulebook/specs/。
 */
/** 工作区稳定标识：目录路径的 sha256 前 16 位（界面用它代替绝对路径） */
export function workspaceKey(dir: string): string {
  return createHash("sha256").update(resolve(dir), "utf8").digest("hex").slice(0, 16);
}

/** 由 key 反查目录：只在已知工作区里找，找不到就报错（不接受任意路径） */
export function resolveWorkspaceKey(env: WorkspacesEnv, key: string): string {
  const wanted = String(key ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(wanted)) throw new Error("工作区标识不合法");
  const hit = listWorkspaces(env).find((entry) => entry.key === wanted);
  if (!hit) throw new Error(`没有这个工作区：${wanted}`);
  return hit.dir;
}
export function workspaceActivity(dir: string): string | undefined {
  const probes = [
    join(dir, WORKSPACE_META),
    join(dir, ".rule-studio", "intake.json"),
    join(dir, ".rule-studio", "assistant", "runs"),
    join(dir, ".rule-studio"),
    join(dir, "documents"),
    join(dir, "rulebook", "specs"),
    join(dir, "rulebook", "sources"),
  ];
  let newest = 0;
  for (const probe of probes) {
    try {
      const stat = statSync(probe);
      if (stat.mtimeMs > newest) newest = stat.mtimeMs;
    } catch {
      /* 不存在就跳过：新库可能还没有这些目录 */
    }
  }
  return newest > 0 ? new Date(newest).toISOString() : undefined;
}
export function listWorkspaces(env: WorkspacesEnv): WorkspaceEntry[] {
  const config = readConfig(env.userDataDir);
  // 「当前工作区」只认 config 指向：kbDir 显式置空（删光工作区）时不该把服务启动的 fallback 根当成当前
  const kbDirConfigured = Object.prototype.hasOwnProperty.call(config, "kbDir");
  const configuredCurrent = kbDirConfigured
    ? (typeof config.kbDir === "string" && config.kbDir ? resolve(config.kbDir) : undefined)
    : resolve(env.currentKb);
  const registered = registeredMap(config);
  const seen = new Set<string>();
  const entries: WorkspaceEntry[] = [];

  const push = (dir: string, managed: boolean) => {
    // resolve 统一分隔符与相对段，避免同一目录出现两条记录
    const abs = resolve(dir);
    if (seen.has(abs) || !isWorkspaceDir(abs)) return;
    seen.add(abs);
    const meta = readMeta(abs);
    entries.push({
      dir: abs,
      name: registered[abs]?.name ?? meta.name,
      variants: meta.variants,
      ...(meta.createdAt ? { createdAt: meta.createdAt } : {}),
      ...(workspaceActivity(abs) ? { updatedAt: workspaceActivity(abs) } : {}),
      key: workspaceKey(abs),
      managed,
      current: configuredCurrent === abs,
    });
  };

  if (env.workspacesDir && existsSync(env.workspacesDir)) {
    for (const entry of readdirSync(env.workspacesDir, { withFileTypes: true })) {
      if (entry.isDirectory()) push(join(env.workspacesDir, entry.name), true);
    }
  }
  for (const dir of Object.keys(registered)) push(dir, false);
  if (isWorkspaceDir(env.currentKb)) push(env.currentKb, managedGuess(env, env.currentKb));

  // 当前工作区排最前，其余按名字
  entries.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name, "zh"));
  return entries;
}

function managedGuess(env: WorkspacesEnv, dir: string): boolean {
  return Boolean(env.workspacesDir && resolve(dir).startsWith(resolve(env.workspacesDir)));
}

/** 新建工作区：从模板拷贝到库目录，写 workspace.json.name，登记并设为当前 */
/**
 * 确保内置模板快照存在。
 *
 * 为什么需要：模板如果直接指向用户工作区，用户删掉它就再也新建不了
 * （真实踩过两次）。所以在 userData 下维护一份**独立快照**：
 * - 已有快照 → 直接用
 * - 没有且给了 sourceKb（合法工作区）→ 从它拷贝一份
 * - 都没有 → 返回 undefined，调用方给「请到设置页指定模板」的提示
 *
 * 快照只含规则资产，不含 .rule-studio（运行时数据）。
 */
export function ensureTemplateSnapshot(userDataDir: string, sourceKb?: string): string | undefined {
  const tpl = join(userDataDir, "kb-default");
  if (isWorkspaceDir(tpl)) return tpl;
  if (!sourceKb || !isWorkspaceDir(sourceKb)) return undefined;

  mkdirSync(tpl, { recursive: true });
  for (const entry of readdirSync(sourceKb, { withFileTypes: true })) {
    if (entry.name === ".rule-studio") continue;
    // 快照要保留完整数据（含 sources/documents），它是新建工作区的原料
    cpSync(join(sourceKb, entry.name), join(tpl, entry.name), { recursive: true });
  }
  const metaPath = join(tpl, WORKSPACE_META);
  if (!existsSync(metaPath)) {
    writeFileSync(
      metaPath,
      `${JSON.stringify({ version: 1, name: "内置模板", createdAt: new Date().toISOString(), variants: ["hangzhou", "xiaoshan"] }, null, 2)}
`,
      "utf8",
    );
  }
  return isWorkspaceDir(tpl) ? tpl : undefined;
}

export interface CreateWorkspaceOptions {
  /**
   * 是否继承模板里的原始资料与生成文档（默认 false）。
   *
   * 为什么默认不继承：需求分析的第一步是「导入资料」，
   * 如果新库直接带着模板的 sources，向导会判定第 1 步已完成、
   * 直接落到第 2 步——用户会觉得"新建怎么跳过了导入"。
   * 规则卡（rulebook/specs）仍会继承，那是可用的结构化起点。
   */
  includeSources?: boolean;
}

export function createWorkspace(env: WorkspacesEnv, name: string, options: CreateWorkspaceOptions = {}): WorkspaceEntry {
  if (!env.workspacesDir) throw new Error("未配置工作区库目录");
  // 模板缺失时先尝试从当前工作区生成独立快照（而不是直接报错）
  let templateDir: string | undefined = env.templateDir;
  if (!templateDir || !isWorkspaceDir(templateDir)) {
    templateDir = ensureTemplateSnapshot(env.userDataDir ?? resolveUserDataDir(), env.currentKb);
  }
  if (!templateDir || !isWorkspaceDir(templateDir)) {
    throw new Error(
      "内置模板缺失，无法新建工作区。请到「工作区设置」指定一个合法工作区目录作为模板，" +
        "或先把任一工作区放在库目录下让它生成模板快照",
    );
  }
  const includeSources = options.includeSources === true;
  const slug = `ws-${Date.now().toString(36)}`;
  const dir = resolve(join(env.workspacesDir, slug));
  mkdirSync(env.workspacesDir, { recursive: true });
  // 只拷数据，不继承模板来源的 .rule-studio（快照 blobs / 会话 / 审计）
  // —— 那些是本机运行痕迹，带上会让新建慢十几秒且语义错误（新库不该有旧库历史）
  for (const entry of readdirSync(templateDir, { withFileTypes: true })) {
    if (entry.name === ".rule-studio") {
      // .rule-studio 里的快照 / 会话 / 审计不继承，但**模型配置必须带过来**：
      // 不带的话 resolveChatModel 会静默回退到 ~/.pi/agent/models.json，
      // 用上一个用户根本没配过的模型（真实踩过：解析跑成了 glm-5.3-flash）。
      // 从「当前工作区」取而不是模板——那才是用户正在用的配置。
      const providerSrc = env.currentKb ? join(env.currentKb, ".rule-studio", "providers.json") : "";
      if (providerSrc && existsSync(providerSrc)) {
        mkdirSync(join(dir, ".rule-studio"), { recursive: true });
        cpSync(providerSrc, join(dir, ".rule-studio", "providers.json"));
      }
      continue;
    }
    // 不含资料时：文档（documents）也跳过——它是按模板资料生成的，
    // 留着会出现"文档引用了不存在的原始证据"
    if (!includeSources && entry.name === "documents") continue;
    if (entry.name === "rulebook") {
      mkdirSync(join(dir, "rulebook"), { recursive: true });
      for (const sub of readdirSync(join(templateDir, "rulebook"), { withFileTypes: true })) {
        if (!includeSources && sub.name === "sources") continue;
        cpSync(join(templateDir, "rulebook", sub.name), join(dir, "rulebook", sub.name), { recursive: true });
      }
      continue;
    }
    cpSync(join(templateDir, entry.name), join(dir, entry.name), { recursive: true });
  }
  // 改元数据名字（模板里的 workspace.json 保持结构）
  const metaPath = join(dir, WORKSPACE_META);
  const meta = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
  meta.name = name;
  meta.createdAt = new Date().toISOString();
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");

  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  registered[dir] = { name, addedAt: new Date().toISOString() };
  config.workspaces = registered;
  config.kbDir = dir; // 新建即切换
  writeConfig(env.userDataDir, config);
  return { dir, name, variants: (meta.variants as string[]) ?? [], createdAt: meta.createdAt as string, managed: true, current: true, key: workspaceKey(dir) };
}

/**
 * 拖入需求文档新建工作区：
 * 1. 用文档名（去扩展名）作为工作区名；
 * 2. 新建工作区（不继承模板原始资料），把文档写进 rulebook/sources/<玩法>/；
 * 3. 自动切换成当前工作区，返回落点相对路径供界面提示。
 * 玩法选择：优先工作区里第一个非 hangzhou 变体（模板自带 xiaoshan），否则 hangzhou。
 */
export function createWorkspaceFromDoc(
  env: WorkspacesEnv,
  input: { fileName: string; bytes: Buffer },
): { workspace: WorkspaceEntry; relativePath: string } {
  const fileName = sanitizeDocName(input.fileName);
  if (!/\.(md|txt)$/i.test(fileName)) throw new Error(`只支持 .md / .txt 需求文档，收到：${fileName}`);
  if (input.bytes.length === 0) throw new Error("文档是空的");
  if (input.bytes.length > MAX_DOC_BYTES) {
    throw new Error(`文档超过 ${Math.round(MAX_DOC_BYTES / 1024)} KB，请先拆分或压缩`);
  }

  // 工作区名等第 1 步「判定基线」时由用户给；这里只占位，不拿文件名当名字
  const workspace = createWorkspace(env, "未命名玩法", { includeSources: false });
  // 落 _inbox：玩法与基线由「判定基线」那一步决定，这里不预设变体
  const dir = join(workspace.dir, "rulebook", "sources", "_inbox");
  mkdirSync(dir, { recursive: true });
  const target = join(dir, fileName);
  writeFileSync(target, input.bytes.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return { workspace, relativePath: `rulebook/sources/_inbox/${fileName}` };
}
/** 需求文档大小上限：单篇 2MB，超了让人先拆 */
const MAX_DOC_BYTES = 2 * 1024 * 1024;

/** 文件名消毒：只留 basename，去掉路径与非法字符 */
function sanitizeDocName(raw: string): string {
  const base = String(raw ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim();
  if (!cleaned) throw new Error("文件名是空的");
  return cleaned;
}
/**
 * 改名：写 workspace.json 的 name，并同步登记表里的名字。
 * 界面上的工作区名应该由用户在「判定基线」那一步给出，而不是文件名/目录名。
 */
export function renameWorkspace(env: WorkspacesEnv, dir: string, name: string): { dir: string; name: string } {
  const target = resolve(dir);
  const next = String(name ?? "").trim().slice(0, 60);
  if (!next) throw new Error("工作区名称不能为空");
  const metaFile = join(target, WORKSPACE_META);
  if (!existsSync(metaFile)) throw new Error(`不是工作区：${target}`);
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(readFileSync(metaFile, "utf8")) as Record<string, unknown>;
  } catch {
    meta = {};
  }
  meta.name = next;
  writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}
`, "utf8");
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  if (registered[target]) registered[target] = { ...registered[target], name: next };
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { dir: target, name: next };
}
/** 导入外部工作区目录（只登记，不拷贝） */
export function importWorkspace(env: WorkspacesEnv, dir: string): WorkspaceEntry {
  dir = resolve(dir);
  if (!isWorkspaceDir(dir)) throw new Error(`所选目录缺少 ${WORKSPACE_META}，不是工作区`);
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  registered[dir] = { addedAt: new Date().toISOString() };
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  const meta = readMeta(dir);
  return { dir, name: meta.name, variants: meta.variants, ...(meta.createdAt ? { createdAt: meta.createdAt } : {}), key: workspaceKey(dir), managed: false, current: dir === env.currentKb };
}

/** 切换当前工作区：写 config.kbDir，服务端每请求读它 → 立即生效（无需重启） */
export function switchWorkspace(env: WorkspacesEnv, dir: string): { ok: true; needsRestart: false } {
  dir = resolve(dir);
  if (!isWorkspaceDir(dir)) throw new Error(`所选目录缺少 ${WORKSPACE_META}，不是工作区`);
  const config = readConfig(env.userDataDir);
  config.kbDir = dir;
  const registered = registeredMap(config);
  if (!registered[dir]) registered[dir] = { addedAt: new Date().toISOString() };
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { ok: true, needsRestart: false };
}

/**
 * 删除工作区：库内副本连文件一起删；外部登记目录只解除登记（不动磁盘文件）。
 * 当前正在服务的工作区不允许删（先切走）。
 */
/**
 * 删除工作区。**不物理删除**：库内副本移到 <workspacesDir>/.trash/<名字>-<时间戳>/，
 * 误删可手工找回。历史上这里直接 rmSync，把用户主库当普通库删掉过一次（2026-11-30），
 * 所以改成可回收 + 多重保护。
 */
export function deleteWorkspace(
  env: WorkspacesEnv,
  dir: string,
): { ok: true; removedFiles: boolean; trashPath?: string; clearedCurrent?: boolean } {
  dir = resolve(dir);
  // 当前工作区也允许删（用户明确要求）：删完把 kbDir 清空，而不是偷偷切到别的库。
  // 之后能不能用工作台由服务端守卫决定：没有工作区时只放开 /workspaces。
  const deletingCurrent = resolve(env.currentKb) === dir;
  if (env.templateDir && resolve(env.templateDir) === dir) {
    throw new Error("这是新建工作区使用的内置模板来源，不能删除（换模板后再试）");
  }
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  const libraryDir = env.workspacesDir ? resolve(env.workspacesDir) : undefined;
  const inLibrary = Boolean(libraryDir && dir.startsWith(libraryDir));
  let trashPath: string | undefined;
  if (inLibrary && libraryDir) {
    // 移入回收站而不是删除：目录名带时间戳，避免同名覆盖
    const trashRoot = join(libraryDir, ".trash");
    mkdirSync(trashRoot, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const baseName = basename(dir);
    const target = join(trashRoot, baseName + "-" + stamp);
    try {
      renameSync(dir, target);
      trashPath = target;
      console.log(`[workspaces] 已移入回收站：${dir} → ${target}`);
    } catch (e) {
      throw new Error(`移入回收站失败（${(e as Error).message}）；未删除任何文件`);
    }
  }
  delete registered[dir];
  config.workspaces = registered;
  // 删的是当前库：清掉 kbDir，让 readConfigKbDir() 返回 undefined（服务端据此挡住工作台）
  if (deletingCurrent) config.kbDir = "";
  writeConfig(env.userDataDir, config);
  return {
    ok: true,
    removedFiles: inLibrary,
    ...(trashPath ? { trashPath } : {}),
    ...(deletingCurrent ? { clearedCurrent: true } : {}),
  };
}

/* ---------- 导出 / 导入（整包 zip） ---------- */

/** 导出包内不带的运行时数据（会话、审计、快照都是本机痕迹，发给别人没意义） */
const EXPORT_EXCLUDE_DIRS = [".rule-studio"];

/** 递归收集工作区文件为 zip 条目 */
function collectForExport(root: string, rel = "", out: ZipEntryInput[] = []): ZipEntryInput[] {
  const dir = rel ? join(root, rel) : root;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (!rel && EXPORT_EXCLUDE_DIRS.includes(entry.name)) continue;
    if (entry.isDirectory()) {
      collectForExport(root, childRel, out);
      continue;
    }
    if (!entry.isFile()) continue;
    out.push({ path: childRel, data: readFileSync(join(root, childRel)) });
  }
  return out;
}

/** 导出文件名时间戳：20261130-172530（本地时间，秒级足够区分） */
function stamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

/**
 * 导出落盘：直接写到 outDir（调用方给「下载/RuleStudio」，自己一眼能找到；
 * 浏览器 blob 下载在 Windows 上会留 .tmp 半成品，本地应用没必要绕那一圈）
 */
export function exportWorkspaceToFile(
  dir: string,
  outDir: string,
  now = new Date(),
): { path: string; fileName: string; bytes: number; fileCount: number } {
  const { zip, fileName, fileCount } = exportWorkspace(dir, now);
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, fileName);
  writeFileSync(path, zip);
  return { path, fileName, bytes: zip.length, fileCount };
}

/** 打包当前工作区（含 workspace.json / documents / rulebook），返回 zip 与建议文件名（带时间戳） */
export function exportWorkspace(dir: string, now = new Date()): { zip: Buffer; fileName: string; fileCount: number } {
  if (!isWorkspaceDir(dir)) throw new Error(`不是工作区（缺少 ${WORKSPACE_META}）：${dir}`);
  const entries = collectForExport(dir);
  const meta = readMeta(dir);
  const safeName = meta.name.replace(/[\/:*?"<>|]/g, "_") || "workspace";
  return { zip: createZip(entries), fileName: `${safeName}-${stamp(now)}.zip`, fileCount: entries.length };
}

/** 从 zip Buffer 解出到库内新目录；返回新工作区条目。要求包内有 workspace.json */
export function importZipToLibrary(env: WorkspacesEnv, zipBuffer: Buffer, nameOverride?: string): WorkspaceEntry {
  if (!env.workspacesDir) throw new Error("未配置工作区库目录");
  let entries: ZipEntryInput[];
  try {
    entries = readZip(zipBuffer);
  } catch (e) {
    throw new Error(`解压失败：${(e as Error).message}`);
  }
  // 兼容两种包：根目录直接是工作区，或外面套了一层目录（压缩文件夹时常见）
  const hasRootMeta = entries.some((e) => e.path === WORKSPACE_META);
  const prefix = hasRootMeta ? "" : (() => {
    const first = entries.find((e) => e.path.endsWith(`/${WORKSPACE_META}`));
    return first ? first.path.slice(0, first.path.length - WORKSPACE_META.length) : "";
  })();
  if (!hasRootMeta && !prefix) throw new Error(`压缩包里没有 ${WORKSPACE_META}，不是工作区导出包`);

  const dir = resolve(join(env.workspacesDir, `ws-${Date.now().toString(36)}`));
  mkdirSync(dir, { recursive: true });
  for (const entry of entries) {
    if (prefix && !entry.path.startsWith(prefix)) continue;
    const rel = prefix ? entry.path.slice(prefix.length) : entry.path;
    if (!rel || rel.startsWith("__MACOSX/") || rel.endsWith("/")) continue;
    if (rel === ".rule-studio" || rel.startsWith(".rule-studio/")) continue; // 运行时痕迹不导入
    // 逃逸防护：解出的路径必须仍在目标目录内
    const abs = resolve(join(dir, rel));
    if (!abs.startsWith(resolve(dir))) throw new Error(`压缩包内含非法路径：${entry.path}`);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, entry.data);
  }
  if (!isWorkspaceDir(dir)) throw new Error("解压后没有 workspace.json，包结构不完整");

  // 命名：显式传入 > 包内 workspace.json > 目录名
  const meta = readMeta(dir);
  const finalName = nameOverride?.trim() || meta.name;
  if (finalName !== meta.name) {
    const metaPath = join(dir, WORKSPACE_META);
    const raw = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
    raw.name = finalName;
    writeFileSync(metaPath, `${JSON.stringify(raw, null, 2)}
`, "utf8");
  }
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  registered[dir] = { name: finalName, addedAt: new Date().toISOString() };
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { dir, name: finalName, variants: meta.variants, ...(meta.createdAt ? { createdAt: meta.createdAt } : {}), key: workspaceKey(dir), managed: true, current: dir === env.currentKb };
}

/** 把磁盘上的文件夹复制进库（自包含），返回新条目 */
export function importFolderToLibrary(env: WorkspacesEnv, srcDir: string, nameOverride?: string): WorkspaceEntry {
  if (!env.workspacesDir) throw new Error("未配置工作区库目录");
  const src = resolve(srcDir);
  if (!isWorkspaceDir(src)) throw new Error(`所选目录缺少 ${WORKSPACE_META}，不是工作区`);
  const dir = resolve(join(env.workspacesDir, `ws-${Date.now().toString(36)}`));
  // 不复制 .rule-studio：运行时痕迹（快照/会话/审计）不随工作区搬家
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name === ".rule-studio") continue;
    cpSync(join(src, entry.name), join(dir, entry.name), { recursive: true });
  }
  const meta = readMeta(dir);
  const finalName = nameOverride?.trim() || meta.name;
  const metaPath = join(dir, WORKSPACE_META);
  const raw = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
  raw.name = finalName;
  writeFileSync(metaPath, `${JSON.stringify(raw, null, 2)}
`, "utf8");
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  registered[dir] = { name: finalName, addedAt: new Date().toISOString() };
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { dir, name: finalName, variants: meta.variants, ...(meta.createdAt ? { createdAt: meta.createdAt } : {}), key: workspaceKey(dir), managed: true, current: false };
}
