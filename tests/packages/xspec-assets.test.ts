// 口径资产定义与哈希：导入端与分析端必须用同一套文件与算法
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hashXspecAssets, missingXspecAssets, xspecAssetFiles } from "../../packages/xspec-assets/src/index.ts";

let root: string;
const write = (logical: string, text: string): void => {
  mkdirSync(resolve(join(root, logical), ".."), { recursive: true });
  writeFileSync(join(root, logical), text, "utf8");
};

beforeEach(() => {
  root = resolve(tmpdir(), `xspec-assets-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  write(".opencode/skills/a/SKILL.md", "---\nname: a\n---\n正文");
  write(".opencode/skills/xspec-structure-diff/references/rules.md", "# 规则");
  write("knowledge/杭州麻将/index.md", "# 杭州麻将");
  write("knowledge/杭州麻将/ST-001-对局开始.md", "# ST-001");
  write("knowledge/notes.txt", "不算口径");
  write(".opencode/skills/a/scripts/run.sh", "echo hi");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("口径资产", () => {
  it("只收 SKILL.md / rules.md / knowledge 下的 Markdown", () => {
    expect(xspecAssetFiles(root)).toEqual([
      ".opencode/skills/a/SKILL.md",
      ".opencode/skills/xspec-structure-diff/references/rules.md",
      "knowledge/杭州麻将/ST-001-对局开始.md",
      "knowledge/杭州麻将/index.md",
    ]);
  });

  it("哈希随内容变化、与文件顺序无关", () => {
    const first = hashXspecAssets(root).contentHash;
    expect(hashXspecAssets(root).contentHash).toBe(first);
    write("knowledge/杭州麻将/index.md", "# 杭州麻将（改）");
    expect(hashXspecAssets(root).contentHash).not.toBe(first);
    // 非口径文件变化不影响哈希
    const second = hashXspecAssets(root).contentHash;
    write(".opencode/skills/a/scripts/run.sh", "echo changed");
    expect(hashXspecAssets(root).contentHash).toBe(second);
  });

  it("缺资产时列出缺项", () => {
    rmSync(join(root, "knowledge"), { recursive: true, force: true });
    expect(missingXspecAssets(root)).toEqual(["knowledge"]);
    expect(missingXspecAssets(join(root, "empty"))).toEqual([
      ".opencode/skills",
      ".opencode/skills/xspec-structure-diff/references/rules.md",
      "knowledge",
    ]);
  });
});
