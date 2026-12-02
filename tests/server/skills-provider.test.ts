// SkillProvider（apps/web 适配层）验收：目录扫描 / 解析失败隔离 / 同名冲突 / 资源边界
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSkillProvider } from "../../apps/web/src/skills/provider.ts";

let root: string;
let builtin: string;
let kbRoot: string;
const warnings: string[] = [];

const skillFile = (name: string, extra = "requires: []"): string =>
  ["---", `name: ${name}`, `description: ${name} 的说明`, "version: 1.0.0", extra, "---", `# ${name}`, "正文"].join("\n");

const writeSkill = (base: string, dir: string, name: string, text = skillFile(name)): void => {
  mkdirSync(join(base, dir), { recursive: true });
  writeFileSync(join(base, dir, "SKILL.md"), text, "utf8");
};

beforeEach(() => {
  const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  root = resolve(tmpdir(), `skill-provider-${stamp}`);
  builtin = join(root, "skills");
  kbRoot = join(root, "kb");
  mkdirSync(join(kbRoot, ".rule-studio"), { recursive: true });
  warnings.length = 0;
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const provider = () =>
  createSkillProvider({
    kbRoot,
    builtinDir: builtin,
    warn: (message) => warnings.push(message),
  });

describe("目录扫描", () => {
  it("同时扫内置与工作区目录，按名称排序", () => {
    writeSkill(builtin, "rule-copilot", "rule-copilot");
    writeSkill(join(kbRoot, ".rule-studio"), "skills/my-skill", "my-skill");
    const list = provider().list();
    expect(list.map((s) => s.name)).toEqual(["my-skill", "rule-copilot"]);
    expect(list.map((s) => s.source)).toEqual(["workspace", "builtin"]);
  });

  it("坏 SKILL.md 只跳过并告警，不影响其它 Skill", () => {
    writeSkill(builtin, "good", "good");
    writeSkill(builtin, "bad", "bad", "没有 front matter");
    const list = provider().list();
    expect(list.map((s) => s.name)).toEqual(["good"]);
    expect(warnings.some((w) => w.includes("解析失败"))).toBe(true);
  });

  it("同名冲突两份都不可用（不静默覆盖）", () => {
    writeSkill(builtin, "dup", "dup");
    writeSkill(join(kbRoot, ".rule-studio"), "skills/dup", "dup");
    expect(provider().list()).toEqual([]);
    expect(warnings.some((w) => w.includes("名称冲突"))).toBe(true);
    expect(provider().load("dup")).toBeNull();
  });

  it("不存在的目录不报错", () => {
    expect(provider().list()).toEqual([]);
  });
});

describe("加载与资源", () => {
  it("加载正文、版本与资源清单", () => {
    writeSkill(builtin, "rule-copilot", "rule-copilot");
    mkdirSync(join(builtin, "rule-copilot", "references"), { recursive: true });
    writeFileSync(join(builtin, "rule-copilot", "references", "checklist.md"), "清单", "utf8");
    writeFileSync(join(builtin, "rule-copilot", "references", "blob.bin"), "x", "utf8");
    const loaded = provider().load("rule-copilot");
    expect(loaded?.descriptor.version).toBe("1.0.0");
    expect(loaded?.body).toContain("# rule-copilot");
    expect(loaded?.resources).toEqual(["references/checklist.md"]);
  });

  it("资源读取只允许 Skill 目录内的相对路径与文本类型", () => {
    writeSkill(builtin, "s", "s");
    mkdirSync(join(builtin, "s", "references"), { recursive: true });
    writeFileSync(join(builtin, "s", "references", "a.md"), "内容", "utf8");
    writeFileSync(join(builtin, "s", "bin.bin"), "x", "utf8");
    const p = provider();
    expect(p.readResource?.("s", "references/a.md")).toEqual({ path: "references/a.md", text: "内容" });
    expect(() => p.readResource?.("s", "../s/SKILL.md")).toThrowError(/相对路径/);
    expect(() => p.readResource?.("s", "/etc/passwd")).toThrowError(/相对路径/);
    expect(() => p.readResource?.("s", "bin.bin")).toThrowError(/不支持/);
    expect(() => p.readResource?.("nope", "a.md")).toThrowError(/不存在/);
  });
});
