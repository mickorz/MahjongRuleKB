// 判定基线：候选来自工作区 knowledge/，模型只能在候选里选，确认后建玩法并移动文档
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  baselineAssetsReady,
  baselineOptions,
  recommendBaseline,
} from "../../apps/web/src/intake/step-1-upload/2-recommend-baseline/index.ts";
import { confirmBaseline } from "../../apps/web/src/intake/step-1-upload/4-confirm-baseline/index.ts";
import {
  listInbox,
  removeInboxDoc,
  saveInboxDoc,
  INBOX_DIR,
} from "../../apps/web/src/intake/step-1-upload/1-upload-doc/index.ts";

let kb: string;

const write = (logical: string, text: string): void => {
  const file = join(kb, logical);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-base-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
  // 知识库：全文基线 + 差异库
  write("knowledge/通用基座/index.md", "# 通用基座\n\n## 类型\n\n全文\n");
  write("knowledge/通用基座/ST-001-对局开始.md", "# ST-001 对局开始\n\n#### R-OPEN-01 进房\n");
  write("knowledge/杭州麻将/index.md", "# 杭州麻将\n\n## 类型\n\n差异\n\n## 基线\n\n- 目录：`knowledge/通用基座/`\n");
  write("knowledge/杭州麻将/ST-001-对局开始.md", "# ST-001 对局开始\n");
  // 技能与口径（import-xspec 拷进来的样子）
  write(".opencode/skills/xspec-structure-diff/1-diff-baseline-skill/SKILL.md", "---\nname: 1-diff-baseline-skill\ndescription: x\n---\n只推荐一个基线，不猜。");
  write(".opencode/skills/xspec-structure-diff/references/rules.md", "# 差异规则\n只写一小局打牌。");
  // 规则资产（建玩法骨架要用杭州基座 manifest）
  write("rulebook/specs/base/hangzhou/manifest.yaml", "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
});

afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("_inbox 上传", () => {
  it("只收 md/txt、非空、CRLF 归一，落在 rulebook/sources/_inbox", () => {
    const saved = saveInboxDoc(kb, { fileName: "湖州麻将.md", bytes: Buffer.from("# 湖州\r\n底分 2 分。\r\n") });
    expect(saved.path).toBe(`${INBOX_DIR}/湖州麻将.md`);
    expect(readFileSync(join(kb, saved.path), "utf8")).toBe("# 湖州\n底分 2 分。\n");
    expect(listInbox(kb).map((f) => f.name)).toEqual(["湖州麻将.md"]);
    expect(() => saveInboxDoc(kb, { fileName: "a.docx", bytes: Buffer.from("x") })).toThrowError(/只支持/);
    expect(() => saveInboxDoc(kb, { fileName: "a.md", bytes: Buffer.alloc(0) })).toThrowError(/空的/);
  });
});

describe("候选基线", () => {
  it("列出全文基线与差异库，并带上叠加关系", () => {
    const { options, ready } = baselineOptions(kb);
    expect(ready).toBe(true);
    expect(options.map((o) => `${o.name}:${o.full ? "full" : "variant"}`)).toEqual([
      "通用基座:full",
      "杭州麻将:variant",
    ]);
    expect(options[1]!.basePath).toBe("knowledge/通用基座/");
  });

  it("knowledge 下没有 index.md 的目录不算知识库，也不报问题", () => {
    write("knowledge/规则检查/ST-001-对局开始.md", "# 规则检查用的草稿\n");
    write("knowledge/规则检查/check.md", "草稿\n");
    const { options, problems } = baselineOptions(kb);
    expect(options.map((o) => o.name)).toEqual(["通用基座", "杭州麻将"]);
    expect(problems.join()).not.toMatch(/规则检查|缺少 index.md/);
  });

  it("没有 knowledge/ 时明确说缺什么", () => {
    rmSync(join(kb, "knowledge"), { recursive: true, force: true });
    const result = baselineOptions(kb);
    expect(result.ready).toBe(false);
    expect(result.problems.join()).toMatch(/import-xspec/);
  });
});

describe("模型判定", () => {
  const client = (reply: string) => ({ chat: async () => ({ content: reply }) });
  beforeEach(() => saveInboxDoc(kb, { fileName: "湖州麻将.md", bytes: Buffer.from("# 湖州麻将\n底分 2 分。\n") }));

  it("模型给出合法基线时返回该库与依据", async () => {
    const result = await recommendBaseline(kb, {
      fileName: "湖州麻将.md",
      client: client(JSON.stringify({ baseline: "knowledge/通用基座", short_name: "基座", why: "在全文规则上新开一局", rejected: [{ name: "杭州麻将", why: "原文未声明沿用" }] })),
    });
    expect(result.recommended?.name).toBe("通用基座");
    expect(result.why).toContain("全文规则");
    expect(result.rejected).toEqual([{ name: "杭州麻将", why: "原文未声明沿用" }]);
    expect(result.model).toBe("injected");
  });

  it("模型编了候选外的库名 → 不采用并报问题", async () => {
    const result = await recommendBaseline(kb, {
      fileName: "湖州麻将.md",
      client: client(JSON.stringify({ baseline: "knowledge/不存在的库", why: "x", rejected: [] })),
    });
    expect(result.recommended).toBeUndefined();
    expect(result.problems.join()).toMatch(/不在候选里/);
  });

  it("模型没返回 JSON → 明确失败", async () => {
    const result = await recommendBaseline(kb, { fileName: "湖州麻将.md", client: client("我觉得应该用杭州麻将") });
    expect(result.recommended).toBeUndefined();
    expect(result.problems.join()).toMatch(/没有返回 JSON/);
  });
});

describe("确认基线", () => {
  beforeEach(() => saveInboxDoc(kb, { fileName: "湖州麻将.md", bytes: Buffer.from("# 湖州麻将\n") }));

  it("建玩法骨架 + 文档移进 sources/<玩法>/ + 记录判定", () => {
    const result = confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/通用基座" });
    expect(result.variant).toBe("huzhou");
    expect(existsSync(join(kb, "rulebook/specs/variants/huzhou/manifest.yaml"))).toBe(true);
    expect(result.sourcePath).toBe("rulebook/sources/huzhou/湖州麻将.md");
    expect(existsSync(join(kb, result.sourcePath))).toBe(true);
    expect(existsSync(join(kb, INBOX_DIR, "湖州麻将.md"))).toBe(false);
    const record = JSON.parse(readFileSync(join(kb, ".rule-studio/intake/huzhou.baseline.json"), "utf8"));
    expect(record.baseline).toBe("knowledge/通用基座");
  });

  it("幂等：产物已建、状态没写成的重试不再要求原文（评审 P1-1）", () => {
    const first = confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/通用基座" });
    // 模拟 recordConfirm 失败后的现场：玩法已建、原文已离开 _inbox
    expect(existsSync(join(kb, INBOX_DIR, "湖州麻将.md"))).toBe(false);
    const again = confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/通用基座" });
    expect(again.variant).toBe("huzhou");
    expect(again.sourcePath).toBe(first.sourcePath);
    expect(existsSync(join(kb, again.sourcePath))).toBe(true);
  });

  it("目标已有且 _inbox 也有同名 → 仍是冲突，不静默覆盖", () => {
    confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/通用基座" });
    saveInboxDoc(kb, { fileName: "湖州麻将.md", bytes: Buffer.from("# 另一篇\n") });
    expect(() => confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/通用基座" })).toThrowError(/已存在同名资料/);
  });

  it("基线不在候选里 / 玩法名非法时拒绝", () => {
    expect(() => confirmBaseline(kb, { fileName: "湖州麻将.md", game: "huzhou", baseline: "knowledge/编的" })).toThrowError(/不在候选里/);
    expect(() => confirmBaseline(kb, { fileName: "湖州麻将.md", game: "湖州", baseline: "knowledge/通用基座" })).toThrowError(/小写字母/);
  });
});

describe("依据资产就绪检查", () => {
  it("三项都在 → 就绪；删掉技能 → 报缺", () => {
    expect(baselineAssetsReady(kb)).toEqual({ knowledge: true, skill: true, rules: true });
    rmSync(join(kb, ".opencode"), { recursive: true, force: true });
    expect(baselineAssetsReady(kb)).toMatchObject({ knowledge: true, skill: false, rules: false });
  });
});

describe("判定基线属于第 1 步（路由与静态脚本）", () => {
  it("旧页面路由改成跳回第 1 步，脚本与候选接口就位", async () => {
    // 不 import app.ts（它把整个服务装配都拉进来，单测里太重）：直接看路由表源码
    const source = readFileSync(join(process.cwd(), "apps/web/src/app.ts"), "utf8");
    expect(source).toContain('if (pathname === "/intake/baseline") return { kind: "intake-baseline-redirect" }');
    expect(source).toContain('if (pathname === "/intake-baseline.js") return { kind: "intake-baseline-js" }');
    expect(source).toContain('if (pathname === "/api/intake/baseline/options") return { kind: "intake-baseline-options" }');
    expect(source).not.toContain("intake-baseline-page");

    const { BASELINE_CLIENT_JS } = await import("../../apps/web/src/intake/step-1-upload/2-recommend-baseline/client.ts");
    expect(BASELINE_CLIENT_JS).toContain("/api/intake/baseline/recommend");
    expect(BASELINE_CLIENT_JS).toContain("/api/intake/baseline/confirm");
    expect(BASELINE_CLIENT_JS).toContain("baseline-panel");
  });
});

describe("判定对象来源：直接读 inbox，不依赖页面 DOM", () => {
  it("脚本自己拉 /api/intake/inbox，有多篇才让勾选", async () => {
    const { BASELINE_CLIENT_JS } = await import("../../apps/web/src/intake/step-1-upload/2-recommend-baseline/client.ts");
    expect(BASELINE_CLIENT_JS).toContain("/api/intake/inbox");
    expect(BASELINE_CLIENT_JS).toContain("function loadInbox");
    expect(BASELINE_CLIENT_JS).toContain("baseline-doc");
    // 不再靠 #sources 里的 .n 文本（那个结构不存在，导致误报「先上传原文」）
    expect(BASELINE_CLIENT_JS).not.toContain("#sources .item .n");
    // 判定前先同步一次 inbox：刚上传没刷新也能用
    expect(BASELINE_CLIENT_JS).toContain("loadInbox().then(function () { startRecommend(); })");
  });

  it("第 1 步页面留了判定对象容器", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { computeSteps } = await import("../../apps/web/src/intake/registry.ts");
    const kb = join(tmpdir(), `kb-intake-doc-${process.pid}-${Date.now()}`);
    mkdirSync(kb, { recursive: true });
    try {
      const html = intakeHtml({ step: "upload", states: computeSteps(kb, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou", "xiaoshan"] });
      expect(html).toContain('id="baseline-doc"');
    } finally {
      rmSync(kb, { recursive: true, force: true });
    }
  });
});

describe("删除已上传原文（第 1 步列表垃圾桶）", () => {
  it("removeInboxDoc 删得掉；不存在的文件不报错", () => {
    saveInboxDoc(kb, { fileName: "待删.md", bytes: Buffer.from("# 待删\n") });
    expect(listInbox(kb).map((f) => f.name)).toEqual(["待删.md"]);
    removeInboxDoc(kb, "待删.md");
    expect(listInbox(kb)).toEqual([]);
    expect(() => removeInboxDoc(kb, "待删.md")).not.toThrow();
  });

  it("拒绝非法文件名（不能借删除删到别的目录）", () => {
    expect(() => removeInboxDoc(kb, "../../workspace.json")).toThrowError(/只支持/);
  });

  it("页面模板里有删除按钮与接口调用", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { computeSteps } = await import("../../apps/web/src/intake/registry.ts");
    const tmp = join(tmpdir(), `kb-intake-del-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    try {
      const html = intakeHtml({ step: "upload", states: computeSteps(tmp, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou"] });
      expect(html).toContain("doc-del");
      expect(html).toContain("/api/intake/inbox/delete");
      expect(html).toContain("删除这篇原文");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("工作区名清洗：只保留「xxx麻将」", () => {
  it("去掉差异/需求/玩法等尾缀", async () => {
    const { sanitizeWorkspaceName } = await import("../../apps/web/src/intake/step-1-upload/3-name-workspace/index.ts");
    expect(sanitizeWorkspaceName("曲靖飞小鸡麻将差异")).toBe("曲靖飞小鸡麻将");
    expect(sanitizeWorkspaceName("曲靖飞小鸡麻将好友房玩法开发需求（初版）")).toBe("曲靖飞小鸡麻将");
    expect(sanitizeWorkspaceName("湖州麻将规则说明")).toBe("湖州麻将");
    expect(sanitizeWorkspaceName("杭州麻将")).toBe("杭州麻将");
    expect(sanitizeWorkspaceName("萧山麻将 差异")).toBe("萧山麻将");
    expect(sanitizeWorkspaceName("  ")).toBeUndefined();
    // 没有「麻将」的，只去文档尾词
    expect(sanitizeWorkspaceName("湖州玩法")).toBe("湖州");
  });

  it("玩法目录名清洗成 kebab-case，中文给不出就放弃", async () => {
    const { sanitizeGameSlug } = await import("../../apps/web/src/intake/step-1-upload/3-name-workspace/index.ts");
    expect(sanitizeGameSlug("QuJing")).toBe("qujing");
    expect(sanitizeGameSlug("qu jing")).toBe("qu-jing");
    expect(sanitizeGameSlug("曲靖飞小鸡")).toBeUndefined();
    expect(sanitizeGameSlug("1abc")).toBeUndefined();
    expect(sanitizeGameSlug("-x-")).toBe("x");
  });
});

describe("删除原文用页面内对话框（与工作区页同款）", () => {
  it("页面里有 dialog#kb-dialog + confirmDialog，不再用 window.confirm", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { computeSteps } = await import("../../apps/web/src/intake/registry.ts");
    const tmp = join(tmpdir(), `kb-intake-dlg-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    try {
      const html = intakeHtml({ step: "upload", states: computeSteps(tmp, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou"] });
      expect(html).toContain('id="kb-dialog"');
      expect(html).toContain("dialog.kb-dialog {");
      expect(html).toContain("function confirmDialog(");
      expect(html).toContain("删除原文");
      expect(html).not.toContain("window.confirm");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("进入第 1 步自动判定基线（不用手点）", () => {
  it("inbox 加载完有原文且没结果就自动跑一次；只跑一次", async () => {
    const { BASELINE_CLIENT_JS } = await import("../../apps/web/src/intake/step-1-upload/2-recommend-baseline/client.ts");
    // 自动触发：inbox 与已存状态都加载完后，有原文且没已存结果才调 startRecommend
    expect(BASELINE_CLIENT_JS).toContain("Promise.all([loadInbox(), restoreSaved]).then(function () {");
    expect(BASELINE_CLIENT_JS).toContain("if (autoRan || restored || inbox.length === 0 || recommendedPath) return;");
    expect(BASELINE_CLIENT_JS).toMatch(/autoRan = true;\s*startRecommend\(\);/);
    // 三道闸：已跑过 / inbox 为空 / 已有结果 → 不重复调模型
    expect(BASELINE_CLIENT_JS).toContain("if (autoRan || restored || inbox.length === 0 || recommendedPath) return;");
    // 按钮仍在，文案改成「重新判定」
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { computeSteps } = await import("../../apps/web/src/intake/registry.ts");
    const tmp = join(tmpdir(), `kb-intake-auto-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    try {
      const html = intakeHtml({ step: "upload", states: computeSteps(tmp, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou"] });
      expect(html).toContain("重新判定");
      expect(html).toContain("进入页面自动判定");
      expect(html).not.toContain("让模型判定");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
