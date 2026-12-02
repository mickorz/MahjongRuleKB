// Skill 目录扫描与加载（apps/web 适配层：磁盘访问只在这里）
//
// 目录（只扫这两个根，别处一律不认）：
// - 内置：<repo>/skills/<name>/SKILL.md
// - 工作区：<kbRoot>/.rule-studio/skills/<name>/SKILL.md
//
// 边界：
// - 单个 SKILL.md 坏了只跳过（记一条 warn），不能让整个助手起不来；
// - 同名冲突不静默覆盖：两份都从目录里剔除并报错，只能靠改名解决；
// - 不执行 Skill 里的 scripts，也不提供任意文件读取。
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseSkillFile,
  type LoadedSkill,
  type SkillDescriptor,
  type SkillProvider,
  type SkillSource,
} from "../../../../packages/skill-runtime/src/index.ts";

const MAX_SKILL_FILE_BYTES = 64 * 1024;
const MAX_RESOURCE_BYTES = 20 * 1024;
const RESOURCE_EXTENSIONS = [".md", ".txt", ".json", ".yaml", ".yml", ".csv"];

export interface SkillProviderOptions {
  /** 工作区根（含 workspace.json） */
  kbRoot: string;
  /** 内置 Skill 根目录（默认 <repo>/skills） */
  builtinDir?: string;
  /** 测试注入用 */
  warn?: (message: string) => void;
}

interface Entry {
  descriptor: SkillDescriptor;
  dir: string;
  file: string;
}

function findSkillFile(dir: string): string | undefined {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return undefined;
  }
  const hit = names.find((name) => name.toLowerCase() === "skill.md");
  return hit ? join(dir, hit) : undefined;
}

function listResources(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string, prefix: string, depth: number): void => {
    if (depth > 2) return;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(current, entry.name), rel, depth + 1);
      else if (entry.name.toLowerCase() === "skill.md") continue;
      else if (entry.isFile() && RESOURCE_EXTENSIONS.includes(rel.slice(rel.lastIndexOf(".")).toLowerCase())) out.push(rel);
    }
  };
  walk(dir, "", 0);
  return out.sort();
}

/** 扫一个根目录下的所有 <name>/SKILL.md */
function scanRoot(root: string, source: SkillSource, warn: (message: string) => void, entries: Map<string, Entry>): void {
  if (!existsSync(root)) return;
  let names: string[];
  try {
    names = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name);
  } catch (error) {
    warn(`扫描 Skill 目录失败：${root}（${(error as Error).message}）`);
    return;
  }

  for (const name of names) {
    const dir = join(root, name);
    const file = findSkillFile(dir);
    if (!file) continue;
    try {
      if (statSync(file).size > MAX_SKILL_FILE_BYTES) {
        warn(`Skill 文件过大，已跳过：${name}（上限 ${MAX_SKILL_FILE_BYTES} 字节）`);
        continue;
      }
      const parsed = parseSkillFile(readFileSync(file, "utf8"));
      if (parsed.name !== name) warn(`Skill 目录名与 name 不一致：${name} → ${parsed.name}（按 name 记录）`);
      const descriptor: SkillDescriptor = {
        name: parsed.name,
        description: parsed.description,
        version: parsed.version,
        requires: parsed.requires,
        source,
        contentHash: parsed.contentHash,
        steps: parsed.steps,
        path: `${source === "builtin" ? "skills" : ".rule-studio/skills"}/${name}`,
      };
      const existing = entries.get(parsed.name);
      if (existing) {
        warn(`Skill 名称冲突：${parsed.name}（${existing.dir} 与 ${dir}），两份都不可用，请改名`);
        entries.delete(parsed.name);
        continue;
      }
      entries.set(parsed.name, { descriptor, dir, file });
    } catch (error) {
      warn(`Skill 解析失败，已跳过：${file}（${(error as Error).message}）`);
    }
  }
}

/** 磁盘实现是同步的：调用方（Runtime/测试）直接拿到结果，不需要处理 Promise 分支 */
export interface DiskSkillProvider extends SkillProvider {
  list(): SkillDescriptor[];
  load(name: string): LoadedSkill | null;
  readResource(name: string, relativePath: string): { path: string; text: string };
}

export function createSkillProvider(options: SkillProviderOptions): DiskSkillProvider {
  const warn = options.warn ?? ((message: string) => console.warn(`[skills] ${message}`));
  // 默认内置目录固定在仓库根的 skills/（与启动时的 cwd 无关）
  const builtinDir = resolve(options.builtinDir ?? join(dirname(fileURLToPath(import.meta.url)), "../../../..", "skills"));
  const workspaceDir = join(resolve(options.kbRoot), ".rule-studio", "skills");

  const scan = (): Map<string, Entry> => {
    const entries = new Map<string, Entry>();
    scanRoot(builtinDir, "builtin", warn, entries);
    scanRoot(workspaceDir, "workspace", warn, entries);
    return entries;
  };

  const impl = {
    list(): SkillDescriptor[] {
      return [...scan().values()].map((entry) => entry.descriptor).sort((a, b) => a.name.localeCompare(b.name));
    },

    load(name: string): LoadedSkill | null {
      const entry = scan().get(name);
      if (!entry) return null;
      const parsed = parseSkillFile(readFileSync(entry.file, "utf8"));
      return {
        descriptor: entry.descriptor,
        body: parsed.body,
        resources: listResources(entry.dir),
        loadedAt: new Date().toISOString(),
      };
    },

    readResource(name: string, relativePath: string) {
      const entry = scan().get(name);
      if (!entry) throw new Error(`Skill 不存在：${name}`);
      const normalized = String(relativePath ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
      if (!normalized || normalized.split("/").includes("..") || normalized.startsWith("/")) {
        throw new Error(`只允许读取 Skill 目录内的相对路径：${relativePath}`);
      }
      const ext = normalized.slice(normalized.lastIndexOf(".")).toLowerCase();
      if (!RESOURCE_EXTENSIONS.includes(ext)) throw new Error(`不支持读取该文件类型：${normalized}`);
      const abs = resolve(entry.dir, normalized);
      const rootDir = resolve(entry.dir);
      if (abs !== rootDir && !abs.startsWith(rootDir.endsWith(sep) ? rootDir : rootDir + sep)) {
        throw new Error(`路径越出 Skill 目录：${relativePath}`);
      }
      if (!existsSync(abs) || !statSync(abs).isFile()) throw new Error(`资源不存在：${normalized}`);
      if (statSync(abs).size > MAX_RESOURCE_BYTES) throw new Error(`资源超过 ${MAX_RESOURCE_BYTES} 字节：${normalized}`);
      return { path: normalized, text: readFileSync(abs, "utf8") };
    },
  };
  return impl;
}
