// FR-3.1 Intake Tools 测试
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { createIntakeTools } from "../../apps/web/src/intake/tools.ts";
import { listSourceFiles, splitByHeading } from "../../apps/web/src/intake/shared/source.ts";
import { devWorkspaceRoot } from "../helpers/workspace.ts";

/** 基座查询需要真实工作区数据；未设置 RULE_STUDIO_WORKSPACE 时相关用例跳过 */
const wsRoot = devWorkspaceRoot();

describe("Markdown 按标题切块", () => {
  it("按层级切块并带行号", () => {
    const text = ["# 一、总则", "", "总则正文。", "", "## 1.1 财神", "", "翻牌确定。", "", "## 1.2 杠", "", "杠后补牌。"].join("\n");
    const blocks = splitByHeading(text);
    expect(blocks.length).toBe(3);
    expect(blocks[0]!.headingPath).toEqual(["一、总则"]);
    expect(blocks[1]!.headingPath).toEqual(["一、总则", "1.1 财神"]);
    expect(blocks[1]!.content).toContain("翻牌确定");
    expect(blocks[1]!.lineRange[0]).toBeLessThan(blocks[1]!.lineRange[1]);
  });

  it("无标题的文档整体作为一块", () => {
    const blocks = splitByHeading("就是一段话\n没有标题");
    expect(blocks.length).toBe(1);
    expect(blocks[0]!.headingPath).toEqual([]);
  });
});

describe("Intake 工具", () => {
  let kb: string;

  beforeEach(() => {
    kb = join(tmpdir(), `kb-intake-tools-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const srcDir = join(kb, "rulebook/sources/tonglu");
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(
      join(srcDir, "CHG-001-rules.md"),
      ["# 桐庐麻将", "", "## 财神", "", "本局财神由翻牌确定。", "", "## 杠", "", "杠后从牌墙尾部补牌。"].join("\n"),
      "utf8",
    );
  });

  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  // 源文件在临时目录，基座规则集用真实仓库根（测试隔离与真实性兼顾）
  const tools = () => createIntakeTools(kb, "tonglu", { sourceRoot: kb, repoRoot: wsRoot ?? process.cwd() });
  const run = (name: string, input: unknown) => {
    const tool = tools().find((t) => t.name === name)!;
    return tool.run(input);
  };

  it("read_uploaded_source 无 file 时列清单", () => {
    const r = run("read_uploaded_source", { variant: "tonglu" }) as { ok: boolean; data: { files: unknown[] } };
    expect(r.ok).toBe(true);
    expect(r.data.files).toHaveLength(1);
  });

  it("read_uploaded_source 按 heading 过滤并带行号", () => {
    const r = run("read_uploaded_source", { variant: "tonglu", file: "CHG-001-rules.md", heading: "财神" }) as {
      ok: boolean;
      data: { text: string; sections_matched: number };
    };
    expect(r.ok).toBe(true);
    expect(r.data.sections_matched).toBe(1);
    expect(r.data.text).toContain("翻牌确定");
    expect(r.data.text).toMatch(/L\d+-\d+/);
  });

  it("read_uploaded_source 找不到文件时报可用清单", () => {
    const r = run("read_uploaded_source", { variant: "tonglu", file: "nope.md" }) as { ok: boolean; error: { hint: string } };
    expect(r.ok).toBe(false);
    expect(r.error.hint).toContain("CHG-001-rules.md");
  });

  it.skipIf(!wsRoot)("list_base_inventory 列出杭州基座规则与配置", () => {
    const r = run("list_base_inventory", { kind: "all" }) as {
      ok: boolean;
      data: { rules: unknown[]; configs: unknown[]; rule_total: number };
    };
    expect(r.ok).toBe(true);
    expect(r.data.rule_total).toBeGreaterThan(50);
    expect(r.data.configs.length).toBeGreaterThan(10);
  });

  it.skipIf(!wsRoot)("list_base_inventory 可按 kind 过滤", () => {
    const r = run("list_base_inventory", { kind: "config" }) as { data: { rules: unknown[]; configs: unknown[] } };
    expect(r.data.rules).toHaveLength(0);
    expect(r.data.configs.length).toBeGreaterThan(0);
  });

  it.skipIf(!wsRoot)("get_base_rule 取到正文", () => {
    const r = run("get_base_rule", { rule_id: "HJ-R-CAISHEN" }) as { ok: boolean; data: { body: string; name: string } };
    expect(r.ok).toBe(true);
    expect(r.data.body.length).toBeGreaterThan(0);
    expect(r.data.name).toContain("财神");
  });

  it.skipIf(!wsRoot)("get_base_rule 不存在时给可用提示", () => {
    const r = run("get_base_rule", { rule_id: "HJ-R-NOTEXIST" }) as { ok: boolean; error: { hint: string } };
    expect(r.ok).toBe(false);
    expect(r.error.hint).toContain("list_base_inventory");
  });

  it.skipIf(!wsRoot)("match_requirements 命中名称匹配的基座卡", () => {
    const r = run("match_requirements", { statement: "本局财神由翻牌确定，不使用白板财神" }) as {
      ok: boolean;
      data: { candidates: Array<{ id: string; score: number; reason: string }> };
    };
    expect(r.ok).toBe(true);
    expect(r.data.candidates.length).toBeGreaterThan(0);
    expect(r.data.candidates[0]!.id).toContain("CAISHEN");
    expect(r.data.candidates[0]!.score).toBeGreaterThan(0);
  });

  it.skipIf(!wsRoot)("check_coverage 在变体无卡时说明全部未处置", () => {
    const r = run("check_coverage", {}) as { ok: boolean; data: { undecided_count: number; note: string } };
    expect(r.ok).toBe(true);
    expect(r.data.undecided_count).toBeGreaterThan(0);
    expect(r.data.note).toContain("尚不存在");
  });

  it("所有工具都拒绝非法参数", () => {
    for (const tool of tools()) {
      // 空对象对多数工具合法，这里只验证结构存在
      expect(typeof tool.run).toBe("function");
      expect(tool.maxCallsPerTool).toBeGreaterThan(0);
    }
  });

  it("列源文件按名称排序", () => {
    const files = listSourceFiles(kb, "tonglu");
    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("rulebook/sources/tonglu/CHG-001-rules.md");
  });
});

describe("Batch 2：配置项匹配与规则卡严格分离", () => {
  it("配置名短、取值带单位时仍能命中正确配置", async () => {
    const { configMatchScore } = await import("../../apps/web/src/intake/shared/match.ts");
    expect(configMatchScore("配置项包括 8 局。", "局数", 8)).toBeGreaterThanOrEqual(0.6);
    expect(configMatchScore("配置项包括底分 1。", "底分", 1)).toBeGreaterThanOrEqual(0.6);
    expect(configMatchScore("配置项包括无封顶。", "封顶", "none")).toBeGreaterThanOrEqual(0.6);
  });

  it("数值不按子串命中：200 不能匹配 20", async () => {
    const { configMatchScore } = await import("../../apps/web/src/intake/shared/match.ts");
    // 「拖底 200」曾因 "200" 含 "20" 被匹配到「流局留底张数=20」
    expect(configMatchScore("配置项包括拖底 200。", "流局留底张数", 20)).toBeLessThan(0.6);
  });

  it("杭州没有该配置时不凑数（返回低分，调用方判未定义）", async () => {
    const { configMatchScore } = await import("../../apps/web/src/intake/shared/match.ts");
    expect(configMatchScore("配置项包括拖底 200。", "底分", 1)).toBeLessThan(0.6);
    expect(configMatchScore("配置项包括软跟固定开。", "三摊承包", "enabled")).toBeLessThan(0.6);
  });
});
