// P1-14 验收：通用 package 的边界（不依赖业务/应用）与「外部消费者」端到端用法
//
// 这个文件模拟「另一个项目」：只 import 三个通用 package 的公开入口，
// 完成一次「读输入目录 → 解析 → 按 Skill 落产出」的任务，不碰 MahjongRuleKB 业务源码。
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPolicy, decideAccess, normalizeRelativePath } from "../../packages/workspace-core/src/index.ts";
import { openWorkspace } from "../../packages/workspace-core/src/node.ts";
import { parseDocument } from "../../packages/document-parser/src/index.ts";
import { catalogFor, parseSkillFile, skillBlock } from "../../packages/skill-runtime/src/index.ts";

const ROOT = resolve(process.cwd());
const GENERIC_PACKAGES = ["packages/workspace-core", "packages/document-parser", "packages/skill-runtime"];

/** 业务/应用层目录：通用 package 一律不许 import */
const FORBIDDEN = [/^apps\//, /^packages\/(kb-domain|schema|compiler|calculator|studio-runtime)\//];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

describe("package 边界", () => {
  it("每个通用 package 都有 package.json / README / 独立 tsconfig", () => {
    for (const pkg of GENERIC_PACKAGES) {
      for (const file of ["package.json", "README.md", "tsconfig.json", "src/index.ts"]) {
        expect(readFileSync(join(ROOT, pkg, file), "utf8")).toBeTruthy();
      }
      const manifest = JSON.parse(readFileSync(join(ROOT, pkg, "package.json"), "utf8")) as { name: string; exports: unknown };
      expect(manifest.name).toMatch(/^@mahjong-kb\//);
      expect(manifest.exports).toBeTruthy();
    }
  });

  it("通用 package 不 import apps/ 与麻将领域代码（无反向与业务依赖）", () => {
    for (const pkg of GENERIC_PACKAGES) {
      for (const file of walk(join(ROOT, pkg, "src"))) {
        const source = readFileSync(file, "utf8");
        const specifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]!);
        for (const spec of specifiers) {
          const rel = normalizeRelativePath(spec.replace(/^\.\.\//, ""));
          expect(FORBIDDEN.some((pattern) => pattern.test(rel)), `${file} → ${spec}`).toBe(false);
        }
      }
    }
  });
});

describe("外部消费者：一次完整的文件任务", () => {
  let root: string;

  beforeEach(() => {
    root = resolve(tmpdir(), `consumer-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    mkdirSync(join(root, "input"), { recursive: true });
    mkdirSync(join(root, "output"), { recursive: true });
    writeFileSync(
      join(root, "input", "rules.md"),
      ["# 桐庐规则", "拖底：分数低于 −200 触发。", "## 财神", "翻财神：白板为财神。"].join("\n"),
      "utf8",
    );
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("读目录 → 解析 → 按 Skill 规范写产出 → 自检", () => {
    const ws = openWorkspace({
      root,
      policy: createPolicy({ read: ["input/**", "output/**"], write: ["output/**"] }),
    });

    // 1) 列输入 + 解析
    const files = ws.listFiles({ dir: "input" }).filter((entry) => entry.type === "file");
    expect(files.map((entry) => entry.path)).toEqual(["input/rules.md"]);
    const doc = parseDocument({ fileName: files[0]!.path, text: ws.readFile(files[0]!.path) });
    expect(doc.content.sections.map((s) => s.title)).toEqual(["桐庐规则", "财神"]);

    // 2) Skill 候选与正文
    const skillText = [
      "---",
      "name: doc-outline",
      "description: 把规则文档整理成章节大纲",
      "version: 1.0.0",
      "---",
      "按章节输出大纲，保留标题层级。",
    ].join("\n");
    const parsed = parseSkillFile(skillText);
    const candidates = catalogFor(
      [{ ...parsed, requires: [], source: "builtin", steps: [] } as never],
      "整理成大纲",
    );
    expect(candidates[0]!.name).toBe("doc-outline");
    expect(skillBlock(new Map([["doc-outline", { body: parsed.body }]]))).toContain("按章节输出大纲");

    // 3) 落产出（默认不覆盖）+ 自检
    const outline = doc.content.sections.map((s) => `${"#".repeat(Math.max(s.level, 1))} ${s.title}`).join("\n");
    ws.writeFile("output/outline.md", outline);
    expect(ws.readFile("output/outline.md")).toContain("## 财神");
    expect(() => ws.writeFile("output/outline.md", "覆盖")).toThrowError(/不允许静默覆盖/);

    // 4) 越权写仍然被拒（消费者无法靠代码绕过策略）
    expect(decideAccess(ws.policy, "write", "input/rules.md").ok).toBe(false);
    expect(() => ws.writeFile("input/rules.md", "改原文")).toThrowError(/没有写入权限/);
  });
});
