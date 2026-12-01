// 基线推荐/确认（xspec 第 1 步 Gate）测试
//
// 关键契约：baseline.md 的「- 推荐目录：`knowledge/xxx/`」行必须能被目标工程现有
// scripts/baseline-candidates.js 的正则读到——因此最后一组用例会真的把该脚本复制到
// 临时工程里跑一遍（找不到源脚本时跳过，CI 不依赖外部工程）。
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

import {
  baselineView,
  confirmBaseline,
  parseBaseline,
  readBaseline,
  writeBaseline,
} from "../../apps/web/src/xspec-intake/baseline.ts";
import { scanKnowledge } from "../../apps/web/src/xspec-intake/knowledge.ts";
import { createSession } from "../../apps/web/src/xspec-intake/session.ts";
import { computeXspecSteps } from "../../apps/web/src/xspec-intake/progress.ts";
import { XSPEC_FLOW_FILE, XSPEC_RULES_FILE, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

const FULL_BASE = ["# 通用基座", "", "## 类型", "", "全文。", ""].join("\n");
const HANGZHOU = ["# 杭州麻将", "", "## 基线", "", "- 目录：`knowledge/通用基座/`", ""].join("\n");
const XIAOSHAN = ["# 萧山麻将", "", "## 基线", "", "- 目录：`knowledge/杭州麻将/`", ""].join("\n");

/** 真实目标工程的 skill 脚本（用于契约集成测试；不存在则跳过） */
const REAL_SKILL = process.env.XSPEC_SKILL_DIR ?? "E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff";
const REAL_SCRIPT = join(REAL_SKILL, "scripts/baseline-candidates.js");

let tmp: string;
let root: string;

function makeProject(libs = [
  { name: "通用基座", index: FULL_BASE },
  { name: "杭州麻将", index: HANGZHOU },
  { name: "萧山麻将", index: XIAOSHAN },
]): string {
  const proj = join(tmp, "proj");
  mkdirSync(join(proj, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(proj, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(proj, XSPEC_RULES_FILE), "# 差异规则\n", "utf8");
  for (const lib of libs) {
    mkdirSync(join(proj, "knowledge", lib.name), { recursive: true });
    writeFileSync(join(proj, "knowledge", lib.name, "index.md"), lib.index, "utf8");
    writeFileSync(join(proj, "knowledge", lib.name, "ST-002-开局前准备.md"), "# ST-002 开局前准备\n", "utf8");
  }
  return proj;
}

beforeEach(() => {
  tmp = join(tmpdir(), `xspec-baseline-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
  root = makeProject();
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const scan = () => scanKnowledge(root);
/** 造一份上传原文（原文只允许来自上传） */
function seedSource(target: string, name = "差异.md"): string {
  const rel = `xtemp/${target}/source/${name}`;
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), ["# 差异", "", "首局随机定庄。", ""].join("\n"), "utf8");
  return rel;
}

const session = (target = "新玩法") => createSession(root, { sourcePath: seedSource(target), targetGame: target });

describe("parseBaseline", () => {
  it("读现有工程真实写法的字段", () => {
    const text = [
      "# 基线推荐",
      "",
      "- 推荐目录：`knowledge/杭州麻将/`",
      "- 短名：杭州麻将",
      "- 状态：已确认",
      "",
      "## 依据",
      "",
      "- 原文按杭州麻将展开。",
      "- 可逐层展平。",
      "",
      "## 不选其他库的原因",
      "",
      "- `knowledge/通用基座/`：全文基线，缺飘财。",
      "",
    ].join("\n");
    const parsed = parseBaseline(text);
    expect(parsed.recommendedPath).toBe("knowledge/杭州麻将/");
    expect(parsed.name).toBe("杭州麻将");
    expect(parsed.status).toBe("confirmed");
    expect(parsed.basis).toHaveLength(2);
    expect(parsed.rejected[0]).toContain("通用基座");
  });

  it("待确认与未知状态区分", () => {
    expect(parseBaseline("- 状态：待确认\n").status).toBe("pending");
    expect(parseBaseline("- 状态：随便\n").status).toBe("unknown");
    expect(parseBaseline("没有这些行").recommendedPath).toBeUndefined();
  });

  it("CRLF 也能读", () => {
    const parsed = parseBaseline("- 推荐目录：`knowledge/杭州麻将/`\r\n- 状态：已确认\r\n");
    expect(parsed.recommendedPath).toBe("knowledge/杭州麻将/");
    expect(parsed.status).toBe("confirmed");
  });
});

describe("baselineView", () => {
  it("候选分含全文基线与差异库，并带完整链", () => {
    session();
    const view = baselineView(scan(), "新玩法");
    const names = view.candidates.map((c) => c.path);
    expect(names).toEqual(["knowledge/通用基座/", "knowledge/杭州麻将/", "knowledge/萧山麻将/"]);
    const xs = view.candidates.find((c) => c.path === "knowledge/萧山麻将/")!;
    expect(xs.chain.map((c) => c.name)).toEqual(["通用基座", "杭州麻将", "萧山麻将"]);
    expect(view.problems).toEqual([]);
  });

  it("原文是上传件（不属于任何库）时建议全文基线", () => {
    session();
    expect(baselineView(scan(), "新玩法").suggestion?.path).toBe("knowledge/通用基座/");
  });

  it("目标自身永远不在候选里", () => {
    session("萧山麻将");
    const view = baselineView(scan(), "萧山麻将");
    expect(view.candidates.map((c) => c.path)).not.toContain("knowledge/萧山麻将/");
  });

  it("没有目标玩法时也能列候选（页面首屏用）", () => {
    const view = baselineView(scan(), "");
    expect(view.candidates.map((c) => c.path)).toEqual([
      "knowledge/通用基座/",
      "knowledge/杭州麻将/",
      "knowledge/萧山麻将/",
    ]);
    expect(view.suggestion?.path).toBe("knowledge/通用基座/");
  });

  it("没有会话时提示先建会话", () => {
    const view = baselineView(scan(), "新玩法");
    expect(view.problems.join()).toContain("还没有会话");
  });
});

describe("writeBaseline / confirmBaseline", () => {
  it("写待确认时不解锁第 2 步，确认后才解锁", () => {
    session();
    writeBaseline({ scan: scan(), targetGame: "新玩法", path: "knowledge/杭州麻将/" });
    expect(readBaseline(root, "新玩法")?.status).toBe("pending");
    const locked = computeXspecSteps(root, "新玩法");
    expect(locked.steps[0]!.done).toBe(false);
    expect(locked.steps[1]!.kind).toBe("locked");
    expect(locked.steps[1]!.reason).toContain("基线");

    confirmBaseline(scan(), "新玩法");
    expect(readBaseline(root, "新玩法")?.status).toBe("confirmed");
    const open = computeXspecSteps(root, "新玩法");
    expect(open.steps[0]!.done).toBe(true);
    expect(open.steps[1]!.kind).toBe("current");
  });

  it("文件形状与 Skill 期望一致（含推荐目录/短名/状态三行）", () => {
    session();
    writeBaseline({ scan: scan(), targetGame: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
    const text = readFileSync(join(root, "xtemp/新玩法/diff/baseline.md"), "utf8");
    expect(text).toMatch(/^-\s*推荐目录：`knowledge\/杭州麻将\/`$/m);
    expect(text).toMatch(/^-\s*短名：杭州麻将$/m);
    expect(text).toMatch(/^-\s*状态：已确认$/m);
    expect(text).toContain("## 依据");
    expect(text).toContain("## 不选其他库的原因");
  });

  it("不能选目标自身作基线", () => {
    session("萧山麻将");
    expect(() => writeBaseline({ scan: scan(), targetGame: "萧山麻将", path: "knowledge/萧山麻将/" })).toThrow(XspecPathError);
  });

  it("不在知识库里的目录被拒", () => {
    session();
    expect(() => writeBaseline({ scan: scan(), targetGame: "新玩法", path: "knowledge/不存在/" })).toThrow(/不是知识库里的目录/);
  });

  it("基线链有问题的库被拒", () => {
    rmSync(join(root, "knowledge/通用基座"), { recursive: true, force: true });
    session();
    expect(() => writeBaseline({ scan: scanKnowledge(root), targetGame: "新玩法", path: "knowledge/杭州麻将/" })).toThrow(
      /基线链有问题/,
    );
  });

  it("没有 baseline.md 时确认会报错", () => {
    session();
    expect(() => confirmBaseline(scan(), "新玩法")).toThrow(/还没有 baseline.md/);
  });

  it("确认前基线库被删掉 → 确认失败而不是写坏文件", () => {
    session();
    writeBaseline({ scan: scan(), targetGame: "新玩法", path: "knowledge/杭州麻将/" });
    rmSync(join(root, "knowledge/杭州麻将"), { recursive: true, force: true });
    expect(() => confirmBaseline(scanKnowledge(root), "新玩法")).toThrow(XspecPathError);
    expect(readBaseline(root, "新玩法")?.status).toBe("pending");
  });
});

describe.skipIf(!existsSync(REAL_SCRIPT))("与目标工程 baseline-candidates.js 的契约", () => {
  it("UI 写出的 baseline.md 能被现有脚本读取", () => {
    // 把真实脚本复制进临时工程，让它按自己的 __dirname 规则解析 ROOT
    const scriptsDir = join(root, ".opencode/skills/xspec-structure-diff/scripts");
    mkdirSync(scriptsDir, { recursive: true });
    copyFileSync(REAL_SCRIPT, join(scriptsDir, "baseline-candidates.js"));

    session();
    writeBaseline({ scan: scan(), targetGame: "新玩法", path: "knowledge/杭州麻将/", confirm: true });

    // 脚本要求存在模块稿
    const modules = join(root, "xtemp/新玩法/diff/modules");
    mkdirSync(modules, { recursive: true });
    writeFileSync(join(modules, "ST-002-开局前准备.md"), "- **A001** 开局等 5 秒\n", "utf8");

    const out = execFileSync(process.execPath, [join(scriptsDir, "baseline-candidates.js"), "新玩法", "ST-002"], {
      cwd: root,
      encoding: "utf8",
    });
    // 读到基线 = 解析出链首与展平结果；读不到会 die 并退出非零
    expect(out).toContain("基线链");
    expect(existsSync(join(root, "xtemp/新玩法/diff/candidates/ST-002.md"))).toBe(true);
  });
});
