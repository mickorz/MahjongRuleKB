// 内联 ID 渲染守卫（2026-11-30 卡片显示裸 ID 的回归防护）。
//
// 背景：正文里的 `XS-R-ZHUANGJIA-03` 这类内联引用依赖两层才能显示成中文名——
//   1) 数据层：ID 必须在 ref-names 名字表里能翻到（编译产物 / 文档片段）
//   2) 渲染层：viewer.ts 的渲染路径必须走 renderRich / mountEditableRich，
//      不得把文档文本直接 textContent 直写（可编辑槽位曾因此显示裸 ID）
// 本测试分别守住这两层，任何一层破坏都会在这里失败。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameIndex } from "../../apps/web/src/ref-names.ts";
import { PATHS } from "../../packages/compiler/src/paths.ts";
import { devWorkspaceRoot } from "../helpers/workspace.ts";

// 工作区物理分离后仓库不含数据：未设置 RULE_STUDIO_WORKSPACE 时跳过
// 数据（documents/compiled）在工作区；代码（viewer.ts）在仓库根
const ROOT = devWorkspaceRoot() ?? process.cwd();
const REPO_ROOT = process.cwd();
const hasWorkspace = devWorkspaceRoot() !== undefined;
const INLINE_ID = /(?:HJ|XS)-[A-Z0-9]+(?:-[A-Z0-9]+)*/g;

interface Miss {
  file: string;
  id: string;
}

/** 递归收集 .md 文件 */
function collectMd(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectMd(full, out);
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** 翻不到名字的 ID 列表（翻不到 = 数据层会让渲染层显示裸 ID） */
function untranslated(ids: Iterable<string>, variant: string): string[] {
  const index = nameIndex(ROOT, variant);
  const miss: string[] = [];
  for (const id of ids) {
    const key = id.toUpperCase();
    const name = index.rules.get(key) ?? index.configs.get(key);
    if (!name) miss.push(id);
  }
  return miss;
}

describe.skipIf(!hasWorkspace)("内联 ID 数据层：名字表必须覆盖所有内联引用", () => {
  it("documents/*/document.json 片段文本里的内联 ID 全部可翻名", () => {
    const docsDir = join(ROOT, "documents");
    if (!existsSync(docsDir)) return;
    const misses: Miss[] = [];
    for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = join(docsDir, entry.name, "document.json");
      if (!existsSync(file)) continue;
      const doc = JSON.parse(readFileSync(file, "utf8")) as { blocks: Array<{ content: Array<{ text?: string }> }> };
      const ids = new Set<string>();
      for (const block of doc.blocks) {
        for (const seg of block.content) {
          for (const m of (seg.text ?? "").matchAll(INLINE_ID)) ids.add(m[0]);
        }
      }
      for (const id of untranslated(ids, entry.name)) misses.push({ file: `documents/${entry.name}/document.json`, id });
    }
    expect(misses, misses.map((m) => `${m.file}: ${m.id} 翻不到中文名`).join("\n")).toEqual([]);
  });

  it("compiled/*/ 规则卡正文里的内联 ID 全部可翻名（排除 compile-report.md）", () => {
    const compiledDir = join(ROOT, PATHS.compiledDir);
    if (!existsSync(compiledDir)) return;
    const misses: Miss[] = [];
    for (const entry of readdirSync(compiledDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      for (const file of collectMd(join(compiledDir, entry.name))) {
        if (file.endsWith("compile-report.md")) continue; // 报告文件本身就是 ID 对照表，不是正文
        const ids = new Set<string>();
        for (const m of readFileSync(file, "utf8").matchAll(INLINE_ID)) ids.add(m[0]);
        for (const id of untranslated(ids, entry.name)) misses.push({ file: file.replace(ROOT + "/", ""), id });
      }
    }
    expect(misses, misses.map((m) => `${m.file}: ${m.id} 翻不到中文名`).join("\n")).toEqual([]);
  });
});

describe.skipIf(!hasWorkspace)("内联 ID 渲染层：viewer.ts 不得绕过翻名直写文档文本", () => {
  const viewerSrc = readFileSync(join(REPO_ROOT, "apps", "web", "src", "viewer.ts"), "utf8");

  it("不允许 textContent = slot.text / seg.text 直写（必须走 renderRich 或 mountEditableRich）", () => {
    const direct = viewerSrc.match(/\.textContent\s*=\s*(?:slot|seg)\.text\b/g);
    expect(direct === null, direct ? `发现裸文本直写：${direct.join("、")}（文档文本一律经翻名渲染）` : "").toBe(true);
  });

  it("可编辑槽位翻名入口 mountEditableRich 必须挂在两条渲染路径上（规则卡 + solo）", () => {
    const calls = viewerSrc.match(/mountEditableRich\(/g) ?? [];
    // 1 处定义 + 2 处调用
    expect(calls.length).toBeGreaterThanOrEqual(3);
  });
});
