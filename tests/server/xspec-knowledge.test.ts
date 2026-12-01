// xspec 知识库枚举与基线链测试（全部使用临时 fixture，不依赖真实目标工程）
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  baselineCandidates,
  listStageFiles,
  parseIndexMeta,
  readKnowledgeFile,
  resolveBaselineChain,
  scanKnowledge,
} from "../../apps/web/src/xspec-intake/knowledge.ts";
import { XSPEC_FLOW_FILE, XSPEC_RULES_FILE, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

let tmp: string;
beforeEach(() => {
  tmp = join(tmpdir(), `xspec-kb-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

/** 建一个 xspec 根 + 若干知识库 */
function makeProject(libs: Array<{ name: string; index: string; stages?: string[] }>): string {
  const root = join(tmp, `proj-${Math.random().toString(16).slice(2)}`);
  mkdirSync(join(root, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(root, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(root, XSPEC_RULES_FILE), "# 差异规则\n", "utf8");
  for (const lib of libs) {
    const dir = join(root, "knowledge", lib.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.md"), lib.index, "utf8");
    for (const stage of lib.stages ?? []) {
      writeFileSync(join(dir, stage), `# ${stage.replace(/\.md$/, "")}\n`, "utf8");
    }
  }
  return root;
}

const FULL_BASE = ["# 通用基座", "", "## 类型", "", "全文。", ""].join("\n");
const HANGZHOU = ["# 杭州麻将", "", "## 基线", "", "- 目录：`knowledge/通用基座/`", "- 短名：基座", ""].join("\n");
const XIAOSHAN = ["# 萧山麻将", "", "## 基线", "", "- 目录：`knowledge/杭州麻将/`", ""].join("\n");

describe("parseIndexMeta", () => {
  it("识别全文基线", () => {
    expect(parseIndexMeta(FULL_BASE)).toEqual({ title: "通用基座", full: true });
  });

  it("识别基线目录与标题", () => {
    const meta = parseIndexMeta(HANGZHOU);
    expect(meta.title).toBe("杭州麻将");
    expect(meta.basePath).toBe("knowledge/通用基座/");
    expect(meta.full).toBe(false);
  });

  it("没有类型节时不算全文", () => {
    expect(parseIndexMeta("# 某库\n").full).toBe(false);
  });
});

describe("scanKnowledge", () => {
  it("扫出库、标题、基线与阶段文件", () => {
    const root = makeProject([
      { name: "通用基座", index: FULL_BASE, stages: ["ST-001-对局开始.md", "ST-002-开局前准备.md"] },
      { name: "杭州麻将", index: HANGZHOU },
    ]);
    const scan = scanKnowledge(root);
    expect(scan.problems).toEqual([]);
    expect(scan.libraries.map((l) => l.name)).toEqual(["杭州麻将", "通用基座"]);
    const base = scan.libraries.find((l) => l.name === "通用基座")!;
    expect(base.full).toBe(true);
    expect(base.stages).toEqual(["ST-001-对局开始.md", "ST-002-开局前准备.md"]);
  });

  it("缺 index.md 记为该库问题而不是崩溃", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    mkdirSync(join(root, "knowledge/散装库"), { recursive: true });
    const scan = scanKnowledge(root);
    const broken = scan.libraries.find((l) => l.name === "散装库")!;
    expect(broken.problems).toContain("缺少 index.md");
  });

  it("基线目录不存在时记问题", () => {
    const root = makeProject([{ name: "杭州麻将", index: HANGZHOU }]);
    const scan = scanKnowledge(root);
    const hz = scan.libraries.find((l) => l.name === "杭州麻将")!;
    expect(hz.problems.join()).toContain("基线库不存在");
  });

  it("index.md 既无全文标记也无基线时不可用", () => {
    const root = makeProject([{ name: "空库", index: "# 空库\n" }]);
    const scan = scanKnowledge(root);
    expect(scan.libraries[0]!.problems.join()).toContain("既没标");
  });

  it("缺 knowledge 目录时返回问题而不是抛错", () => {
    const scan = scanKnowledge(join(tmp, "nothing-here"));
    expect(scan.libraries).toEqual([]);
    expect(scan.problems.join()).toContain("knowledge");
  });
});

describe("resolveBaselineChain", () => {
  it("展开三层链，全文基座在链首", () => {
    const root = makeProject([
      { name: "通用基座", index: FULL_BASE },
      { name: "杭州麻将", index: HANGZHOU },
      { name: "萧山麻将", index: XIAOSHAN },
    ]);
    const scan = scanKnowledge(root);
    const chain = resolveBaselineChain(scan, "萧山麻将");
    expect(chain.problems).toEqual([]);
    expect(chain.libraries.map((l) => l.name)).toEqual(["通用基座", "杭州麻将", "萧山麻将"]);
  });

  it("全文基线自身只有一节", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    const chain = resolveBaselineChain(scanKnowledge(root), "通用基座");
    expect(chain.libraries.map((l) => l.name)).toEqual(["通用基座"]);
    expect(chain.problems).toEqual([]);
  });

  it("成环被检测出来", () => {
    const a = ["# A", "", "## 基线", "", "- 目录：`knowledge/B/`", ""].join("\n");
    const b = ["# B", "", "## 基线", "", "- 目录：`knowledge/A/`", ""].join("\n");
    const root = makeProject([
      { name: "A", index: a },
      { name: "B", index: b },
    ]);
    const chain = resolveBaselineChain(scanKnowledge(root), "A");
    expect(chain.problems.join()).toContain("成环");
  });

  it("基线写成自己被拒", () => {
    const self = ["# 自恋库", "", "## 基线", "", "- 目录：`knowledge/自恋库/`", ""].join("\n");
    const root = makeProject([{ name: "自恋库", index: self }]);
    const scan = scanKnowledge(root);
    expect(scan.libraries[0]!.problems.join()).toContain("基线写成自己");
    expect(resolveBaselineChain(scan, "自恋库").problems.join()).toContain("基线写成自己");
  });

  it("链首不是全文基线时报问题", () => {
    const dangling = ["# 悬空库", "", "## 基线", "", "- 目录：`knowledge/非全文库/`", ""].join("\n");
    const root = makeProject([
      { name: "悬空库", index: dangling },
      { name: "非全文库", index: FULL_BASE.replace("全文。", "片段。") },
    ]);
    const chain = resolveBaselineChain(scanKnowledge(root), "悬空库");
    expect(chain.problems.join()).toContain("不是全文基线");
  });

  it("不存在的库直接报错", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    expect(resolveBaselineChain(scanKnowledge(root), "没有这个库").problems.join()).toContain("没有「没有这个库」");
  });
});

describe("baselineCandidates", () => {
  it("分出全文基线与差异库，并排除目标自身", () => {
    const root = makeProject([
      { name: "通用基座", index: FULL_BASE },
      { name: "杭州麻将", index: HANGZHOU },
      { name: "萧山麻将", index: XIAOSHAN },
    ]);
    const result = baselineCandidates(scanKnowledge(root), "萧山麻将");
    expect(result.full.map((l) => l.name)).toEqual(["通用基座"]);
    expect(result.variants.map((l) => l.name)).toEqual(["杭州麻将"]);
    expect(result.rejected.map((r) => r.name)).toContain("萧山麻将");
  });

  it("链有问题的库进 rejected 而不是候选", () => {
    const root = makeProject([{ name: "杭州麻将", index: HANGZHOU }]);
    const result = baselineCandidates(scanKnowledge(root));
    expect(result.variants).toEqual([]);
    expect(result.rejected[0]!.reasons.join()).toContain("基线库不存在");
  });
});

describe("listStageFiles / readKnowledgeFile", () => {
  it("列出库内所有 Markdown", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE, stages: ["ST-001-对局开始.md"] }]);
    const files = listStageFiles(root, "通用基座");
    // 按文件名排序：index.md 与阶段卡同层，排序结果与 readdir 顺序无关
    expect(files.map((f) => f.name)).toEqual(["index.md", "ST-001-对局开始.md"]);
    expect(files.find((f) => f.name === "ST-001-对局开始.md")!.bytes).toBeGreaterThan(0);
  });

  it("只能读 knowledge/ 下的文件", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    expect(() => readKnowledgeFile(root, "xtemp/a/diff/session.json")).toThrow(XspecPathError);
  });

  it("读不存在的文件报 file_not_found", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    try {
      readKnowledgeFile(root, "knowledge/通用基座/ST-999-没有.md");
      throw new Error("应当报错");
    } catch (e) {
      expect((e as XspecPathError).code).toBe("file_not_found");
    }
  });

  it("正常读取返回内容", () => {
    const root = makeProject([{ name: "通用基座", index: FULL_BASE }]);
    const file = readKnowledgeFile(root, "knowledge/通用基座/index.md");
    expect(file.text).toContain("通用基座");
  });
});
