// workspace-core 验收：路径规范化 / glob 权限 / 敏感文件 / 真实读写与逃逸防护
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createPolicy,
  decideAccess,
  isSensitivePath,
  matchesGlob,
  normalizeRelativePath,
  WorkspacePathError,
} from "../../packages/workspace-core/src/index.ts";
import { canWrite, openWorkspace, WorkspaceError } from "../../packages/workspace-core/src/node.ts";

let root: string;

beforeEach(() => {
  root = resolve(tmpdir(), `ws-core-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(root, "input"), { recursive: true });
  mkdirSync(join(root, "output"), { recursive: true });
  writeFileSync(join(root, "input", "rules.md"), "# 规则\n", "utf8");
  writeFileSync(join(root, ".env"), "SECRET=1", "utf8");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("路径规范化", () => {
  it("统一分隔符并压掉冗余段", () => {
    expect(normalizeRelativePath("./input//rules.md")).toBe("input/rules.md");
    expect(normalizeRelativePath("input\\rules.md")).toBe("input/rules.md");
  });

  it.each(["/etc/passwd", "C:/Windows/win.ini", "..\\..\\secret", "input/../../x", "", "a\0b"])(
    "拒绝逃逸写法：%s",
    (bad) => {
      expect(() => normalizeRelativePath(bad)).toThrow(WorkspacePathError);
    },
  );
});

describe("glob 权限", () => {
  it("** 跨目录、* 只在本段", () => {
    expect(matchesGlob("output/**", "output/a/b/c.md")).toBe(true);
    expect(matchesGlob("output/*", "output/a/b/c.md")).toBe(false);
    expect(matchesGlob("**/*.md", "input/rules.md")).toBe(true);
    expect(matchesGlob("input/?.md", "input/a.md")).toBe(true);
  });

  it("读写分离 + 敏感文件默认拒绝", () => {
    const policy = createPolicy({ read: ["input/**"], write: ["output/**"] });
    expect(decideAccess(policy, "read", "input/rules.md").ok).toBe(true);
    expect(decideAccess(policy, "write", "input/rules.md").ok).toBe(false);
    expect(decideAccess(policy, "write", "output/x.md").ok).toBe(true);
    expect(decideAccess(createPolicy(), "write", "output/x.md").ok).toBe(false);
    expect(isSensitivePath(".env")).toBe(true);
    expect(decideAccess(createPolicy(), "read", ".env")).toEqual({ ok: false, reason: "sensitive" });
  });
});

describe("真实文件读写", () => {
  const open = () =>
    openWorkspace({ root, policy: createPolicy({ read: ["input/**", "output/**"], write: ["output/**"] }) });

  it("列出与读取授权目录", () => {
    const ws = open();
    expect(ws.listFiles({ dir: "input" }).map((e) => e.path)).toEqual(["input/rules.md"]);
    expect(ws.readFile("input/rules.md")).toContain("规则");
  });

  it("越权读取、敏感文件、逃逸路径均被拒", () => {
    const ws = open();
    expect(() => ws.readFile(".env")).toThrowError(/敏感文件/);
    expect(() => ws.readFile("../secret.md")).toThrowError(/路径不能包含/);
    writeFileSync(join(root, "outside.txt"), "x", "utf8");
    expect(() => ws.readFile("outside.txt")).toThrowError(/没有读取权限/);
  });

  it("写入：不可静默覆盖，允许时原子替换", () => {
    const ws = open();
    const first = ws.writeFile("output/result.md", "v1");
    expect(first.bytes).toBe(2);
    expect(() => ws.writeFile("output/result.md", "v2")).toThrowError(/不允许静默覆盖/);
    ws.writeFile("output/result.md", "v2", { overwrite: true });
    expect(ws.readFile("output/result.md")).toBe("v2");
    expect(ws.verifyFile("output/result.md").bytes).toBe(2);
  });

  it("写入白名单之外（含 rulebook/specs）一律拒绝", () => {
    const ws = open();
    expect(() => ws.writeFile("rulebook/specs/base/x.md", "x")).toThrowError(/没有写入权限/);
    expect(canWrite(ws.policy, "output/a.md")).toBe(true);
    expect(canWrite(ws.policy, "rulebook/specs/a.md")).toBe(false);
  });

  it("符号链接逃逸被拒", () => {
    const outside = resolve(tmpdir(), `ws-outside-${process.pid}-${Date.now()}`);
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, "secret.md"), "secret", "utf8");
    // Windows 普通账号可能没有符号链接权限，退化为 junction
    symlinkSync(outside, join(root, "output", "link"), process.platform === "win32" ? "junction" : "dir");
    const ws = open();
    try {
      expect(() => ws.readFile("output/link/secret.md")).toThrowError(WorkspaceError);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("搜索按文件名与内容命中", () => {
    writeFileSync(join(root, "input", "other.md"), "里面有拖底阈值", "utf8");
    const ws = open();
    expect(ws.searchFiles("拖底").map((e) => e.path)).toEqual(["input/other.md"]);
    expect(ws.searchFiles("rules").map((e) => e.path)).toEqual(["input/rules.md"]);
  });
});
