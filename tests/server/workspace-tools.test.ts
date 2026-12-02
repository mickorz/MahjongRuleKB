// P0-05 验收：工作区文件工具的读、写、搜索、自检与越权拒绝
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createWorkspaceTools } from "../../apps/web/src/workspace-tools.ts";
import { makeDocx } from "../helpers/office-fixtures.ts";
import { writeFileSync as writeBinary } from "node:fs";
import type { ToolSpec } from "../../packages/studio-runtime/src/assistant/tools.ts";

let kbRoot: string;
let tools: ToolSpec[];

const tool = (name: string): ToolSpec => {
  const found = tools.find((item) => item.name === name);
  if (!found) throw new Error(`没注册工具 ${name}`);
  return found;
};

const run = (name: string, input: unknown) => tool(name).run(input) as { ok: boolean; data?: any; error?: { code: string; message: string } };

beforeEach(() => {
  kbRoot = resolve(tmpdir(), `ws-tools-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(kbRoot, "workspace-files", "input", "xiaoshan"), { recursive: true });
  mkdirSync(join(kbRoot, "workspace-files", "output"), { recursive: true });
  mkdirSync(join(kbRoot, "rulebook", "specs"), { recursive: true });
  writeFileSync(join(kbRoot, "workspace-files", "input", "xiaoshan", "rules.md"), "# 萧山规则\n拖底阈值 −200\n", "utf8");
  writeFileSync(join(kbRoot, ".env"), "SECRET=1", "utf8");
  tools = createWorkspaceTools(kbRoot);
});

afterEach(() => rmSync(kbRoot, { recursive: true, force: true }));

describe("读取与搜索", () => {
  it("列目录只返回相对路径", () => {
    const result = run("list_workspace_files", { dir: "workspace-files/input", depth: 2 });
    expect(result.ok).toBe(true);
    expect(result.data.entries.map((e: { path: string }) => e.path)).toEqual([
      "workspace-files/input/xiaoshan",
      "workspace-files/input/xiaoshan/rules.md",
    ]);
  });

  it("读文本与按类型解析", () => {
    const raw = run("read_workspace_file", { path: "workspace-files/input/xiaoshan/rules.md" });
    expect(raw.ok).toBe(true);
    expect(raw.data.text).toContain("拖底阈值");

    const parsed = run("read_workspace_document", { path: "workspace-files/input/xiaoshan/rules.md" });
    expect(parsed.ok).toBe(true);
    expect(parsed.data.metadata.format).toBe("markdown");
    expect(parsed.data.content.sections[0].title).toBe("萧山规则");
  });

  it("搜索按内容命中", () => {
    const result = run("search_workspace_files", { query: "拖底", dir: "workspace-files" });
    expect(result.ok).toBe(true);
    expect(result.data.entries.map((e: { path: string }) => e.path)).toEqual(["workspace-files/input/xiaoshan/rules.md"]);
  });

  it("敏感文件与路径穿越被拒", () => {
    expect(run("read_workspace_file", { path: ".env" }).error?.message).toMatch(/敏感文件/);
    expect(run("read_workspace_file", { path: "../outside.md" }).ok).toBe(false);
  });
});

describe("Office 文档", () => {
  it("read_workspace_document 能吃 docx（bytes 通道）", () => {
    writeBinary(join(kbRoot, "workspace-files", "input", "xiaoshan", "rules.docx"), Buffer.from(makeDocx([{ text: "萧山规则", heading: 1 }, { text: "拖底 −200" }])));
    const parsed = run("read_workspace_document", { path: "workspace-files/input/xiaoshan/rules.docx" });
    expect(parsed.ok).toBe(true);
    expect(parsed.data.metadata.format).toBe("docx");
    expect(parsed.data.content.sections[0].title).toBe("萧山规则");
  });

  it("损坏的 docx 明确报错，不返回空成功", () => {
    writeBinary(join(kbRoot, "workspace-files", "input", "bad.docx"), Buffer.from("not a zip"));
    const parsed = run("read_workspace_document", { path: "workspace-files/input/bad.docx" });
    expect(parsed.ok).toBe(false);
  });
});

describe("写入与自检", () => {
  it("写入产出目录后可自检", () => {
    const written = run("write_workspace_file", {
      path: "workspace-files/output/xiaoshan-analysis/需求清单.md",
      content: "# 需求清单\n1. 拖底阈值\n",
    });
    expect(written.ok).toBe(true);
    expect(written.data.bytes).toBe(Buffer.byteLength("# 需求清单\n1. 拖底阈值\n", "utf8"));

    const verified = run("verify_workspace_artifact", { path: "workspace-files/output/xiaoshan-analysis/需求清单.md" });
    expect(verified.ok).toBe(true);
    expect(verified.data.head).toContain("需求清单");
  });

  it("不覆盖已有文件；显式 overwrite 才替换", () => {
    run("write_workspace_file", { path: "workspace-files/output/a.md", content: "v1" });
    expect(run("write_workspace_file", { path: "workspace-files/output/a.md", content: "v2" }).error?.message).toMatch(/不允许静默覆盖/);
    expect(run("write_workspace_file", { path: "workspace-files/output/a.md", content: "v2", overwrite: true }).ok).toBe(true);
    expect(run("read_workspace_file", { path: "workspace-files/output/a.md" }).data.text).toBe("v2");
  });

  it("不能写正式规则目录，也不能写产出目录之外", () => {
    const rulebook = run("write_workspace_file", { path: "rulebook/specs/base/hangzhou/x.md", content: "x" });
    expect(rulebook.ok).toBe(false);
    expect(rulebook.error?.message).toMatch(/没有写入权限/);
    expect((rulebook.error as { hint?: string }).hint).toMatch(/workspace-files\/output/);
    expect(run("write_workspace_file", { path: "notes.md", content: "x" }).ok).toBe(false);
  });

  it("参数缺失与超大内容明确报错", () => {
    expect(run("read_workspace_file", {})).toMatchObject({ ok: false, error: { code: "invalid_params" } });
    expect(run("write_workspace_file", { path: "workspace-files/output/big.md", content: "x".repeat(200 * 1024 + 1) }).ok).toBe(false);
  });
});
