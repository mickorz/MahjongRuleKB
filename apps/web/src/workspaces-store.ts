// 工作区库管理：多个知识库工作区的列表 / 新建 / 切换 / 导入 / 删除。
// 库目录（RULE_STUDIO_WORKSPACES_DIR，桌面端为 userData/workspaces）下的子目录都是库内工作区；
// 外部目录通过 config.json 的 workspaces 登记表引用（不拷贝）。
// 当前工作区指针写在同一 config.json 的 kbDir（与 Electron main.mjs 共用一份配置）。
// 分层：本文件属 apps/web（允许磁盘 I/O）；纯推导逻辑不留在此。
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { WORKSPACE_META } from "../../../packages/compiler/src/paths.ts";

export interface WorkspaceEntry {
  /** 绝对路径 */
  dir: string;
  name: string;
  variants: string[];
  createdAt?: string;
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

/** 读 config.json 里的当前工作区（热切换用）；无效或未设置返回 undefined */
export function readConfigKbDir(): string | undefined {
  const config = readConfig(resolveUserDataDir());
  const kbDir = typeof config.kbDir === "string" ? config.kbDir : "";
  return kbDir && isWorkspaceDir(kbDir) ? resolve(kbDir) : undefined;
}

export function isWorkspaceDir(dir: string): boolean {
  return existsSync(join(dir, WORKSPACE_META));
}

/** 列出全部已知工作区：库目录扫描 + config 登记的外部目录，标记当前 */
export function listWorkspaces(env: WorkspacesEnv): WorkspaceEntry[] {
  const config = readConfig(env.userDataDir);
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
      managed,
      current: abs === resolve(env.currentKb),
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
export function createWorkspace(env: WorkspacesEnv, name: string): WorkspaceEntry {
  if (!env.workspacesDir) throw new Error("未配置工作区库目录");
  if (!env.templateDir || !isWorkspaceDir(env.templateDir)) throw new Error("内置模板缺失，无法新建工作区");
  const slug = `ws-${Date.now().toString(36)}`;
  const dir = resolve(join(env.workspacesDir, slug));
  mkdirSync(env.workspacesDir, { recursive: true });
  cpSync(env.templateDir, dir, { recursive: true });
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
  return { dir, name, variants: (meta.variants as string[]) ?? [], createdAt: meta.createdAt as string, managed: true, current: true };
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
  return { dir, name: meta.name, variants: meta.variants, ...(meta.createdAt ? { createdAt: meta.createdAt } : {}), managed: false, current: dir === env.currentKb };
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
export function deleteWorkspace(env: WorkspacesEnv, dir: string): { ok: true; removedFiles: boolean } {
  dir = resolve(dir);
  if (dir === resolve(env.currentKb)) throw new Error("不能删除当前使用中的工作区，请先切换到其他工作区");
  const config = readConfig(env.userDataDir);
  const registered = registeredMap(config);
  const inLibrary = Boolean(env.workspacesDir && dir.startsWith(resolve(env.workspacesDir)));
  if (inLibrary) rmSync(dir, { recursive: true, force: true });
  delete registered[dir];
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { ok: true, removedFiles: inLibrary };
}
