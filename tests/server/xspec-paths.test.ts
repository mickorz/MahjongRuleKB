// xspec 项目根发现与路径防护测试
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  assertGameName,
  assertNoSymlink,
  discoverProjectRoot,
  isXspecProjectRoot,
  normalizeLogical,
  resolveInside,
  XSPEC_FLOW_FILE,
  XSPEC_RULES_FILE,
  XspecPathError,
  xspecPaths,
} from "../../apps/web/src/xspec-intake/paths.ts";

/** 造一个最小的 xspec 项目根（三个标志齐全） */
function makeRoot(base: string): string {
  mkdirSync(join(base, "knowledge/通用基座"), { recursive: true });
  mkdirSync(join(base, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(base, "knowledge/通用基座/index.md"), "# 通用基座\n", "utf8");
  writeFileSync(join(base, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(base, XSPEC_RULES_FILE), "# 差异规则\n", "utf8");
  return base;
}

let tmp: string;
beforeEach(() => {
  tmp = join(tmpdir(), `xspec-paths-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("isXspecProjectRoot", () => {
  it("三项标志齐全才算项目根", () => {
    const root = makeRoot(join(tmp, "proj"));
    expect(isXspecProjectRoot(root)).toBe(true);
  });

  it("缺 flow.yaml 不算", () => {
    const root = makeRoot(join(tmp, "proj"));
    rmSync(join(root, XSPEC_FLOW_FILE));
    expect(isXspecProjectRoot(root)).toBe(false);
  });

  it("缺 knowledge 不算", () => {
    const root = makeRoot(join(tmp, "proj"));
    rmSync(join(root, "knowledge"), { recursive: true, force: true });
    expect(isXspecProjectRoot(root)).toBe(false);
  });

  it("相对路径不算", () => {
    expect(isXspecProjectRoot("knowledge")).toBe(false);
  });
});

describe("discoverProjectRoot", () => {
  it("显式路径优先且标记来源", () => {
    const root = makeRoot(join(tmp, "proj"));
    const found = discoverProjectRoot({ explicit: root, from: tmp });
    expect(found.root).toBe(root);
    expect(found.via).toBe("explicit");
  });

  it("显式路径无效时报错且不降级到自动发现", () => {
    makeRoot(join(tmp, "proj"));
    expect(() => discoverProjectRoot({ explicit: join(tmp, "proj/knowledge"), from: join(tmp, "proj") })).toThrow(
      /不是 xspec 项目根/,
    );
  });

  it("显式路径是相对路径时报错", () => {
    expect(() => discoverProjectRoot({ explicit: "knowledge" })).toThrow(/必须是绝对路径/);
  });

  it("从 tools 目录向上发现项目根", () => {
    const root = makeRoot(join(tmp, "proj"));
    const tools = join(root, ".opencode/skills/xspec-structure-diff/tools");
    mkdirSync(tools, { recursive: true });
    const found = discoverProjectRoot({ from: tools });
    expect(found.root).toBe(root);
    expect(found.via).toBe("auto");
  });

  it("找不到时报错并给出修法", () => {
    const lonely = join(tmp, "lonely");
    mkdirSync(lonely, { recursive: true });
    expect(() => discoverProjectRoot({ from: lonely, maxDepth: 2 })).toThrow(/xspec 项目根/);
    try {
      discoverProjectRoot({ from: lonely, maxDepth: 2 });
    } catch (e) {
      expect((e as XspecPathError).code).toBe("root_not_found");
      expect((e as Error).message).toContain("--project-root");
    }
  });
});

describe("normalizeLogical", () => {
  it("合法相对路径原样返回", () => {
    expect(normalizeLogical("knowledge/杭州麻将/index.md")).toBe("knowledge/杭州麻将/index.md");
  });

  it.each([
    ["绝对路径", "/etc/passwd", "path_absolute"],
    ["盘符", "C:/Windows/win.ini", "path_absolute"],
    ["反斜杠", "knowledge\\杭州麻将", "path_backslash"],
    ["上级目录", "knowledge/../xtemp", "path_invalid_segment"],
    ["当前目录", "knowledge/./a.md", "path_invalid_segment"],
    ["空段", "knowledge//a.md", "path_invalid_segment"],
    ["只有空串", "", "path_empty"],
  ])("拒绝 %s", (_label, input, code) => {
    try {
      normalizeLogical(input as string);
      throw new Error("应当报错");
    } catch (e) {
      expect((e as XspecPathError).code).toBe(code);
    }
  });
});

describe("resolveInside", () => {
  it("正常子路径落在根内", () => {
    const root = makeRoot(join(tmp, "proj"));
    expect(resolveInside(root, "knowledge/通用基座/index.md")).toBe(join(root, "knowledge/通用基座/index.md"));
  });

  it("逃逸路径被拒", () => {
    const root = makeRoot(join(tmp, "proj"));
    expect(() => resolveInside(root, "knowledge/../../outside.md")).toThrow(XspecPathError);
  });
});

describe("assertNoSymlink", () => {
  it("普通目录通过", () => {
    const root = makeRoot(join(tmp, "proj"));
    expect(() => assertNoSymlink(root, "knowledge")).not.toThrow();
  });

  it("符号链接被拒", () => {
    const root = makeRoot(join(tmp, "proj"));
    rmSync(join(root, "knowledge"), { recursive: true, force: true });
    const outside = join(tmp, "outside-knowledge");
    mkdirSync(outside, { recursive: true });
    try {
      symlinkSync(outside, join(root, "knowledge"), "junction");
    } catch {
      // Windows 无权限建链接时跳过（CI 常见）
      return;
    }
    expect(() => assertNoSymlink(root, "knowledge")).toThrow(/符号链接/);
  });
});

describe("assertGameName", () => {
  it("允许中文与括号", () => {
    expect(assertGameName("【萧山麻将】人工差异化")).toBe("【萧山麻将】人工差异化");
  });

  it.each([[""], ["."], [".."], ["a/b"], ["a\\b"], ["a:b"], ["a*b"]])("拒绝 %s", (name) => {
    expect(() => assertGameName(name)).toThrow(XspecPathError);
  });
});

describe("xspecPaths", () => {
  it("过程稿与知识库路径集中在同一处", () => {
    expect(xspecPaths.diffDir("杭州麻将")).toBe("xtemp/杭州麻将/diff");
    expect(xspecPaths.baseline("杭州麻将")).toBe("xtemp/杭州麻将/diff/baseline.md");
    expect(xspecPaths.knowledgeIndex("杭州麻将")).toBe("knowledge/杭州麻将/index.md");
  });

  it("非法玩法名在拼路径时就报错", () => {
    expect(() => xspecPaths.diffDir("../evil")).toThrow(XspecPathError);
  });
});
