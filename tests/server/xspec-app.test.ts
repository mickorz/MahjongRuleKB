// xspec Intake 服务端装配测试（不需要打包，直接起本机服务）
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import { createXspecServer } from "../../apps/web/src/xspec-intake/xspec-app.ts";
import { computeXspecSteps } from "../../apps/web/src/xspec-intake/progress.ts";
import { createSession, readSession, checkSource } from "../../apps/web/src/xspec-intake/session.ts";
import { writeBaseline } from "../../apps/web/src/xspec-intake/baseline.ts";
import { scanKnowledge } from "../../apps/web/src/xspec-intake/knowledge.ts";
import { XSPEC_FLOW_FILE, XSPEC_RULES_FILE, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";
import { hostAllowed } from "../../apps/web/src/app.ts";

const FULL_BASE = ["# 通用基座", "", "## 类型", "", "全文。", ""].join("\n");
const HANGZHOU = ["# 杭州麻将", "", "## 基线", "", "- 目录：`knowledge/通用基座/`", "", "## 和基座不同的流程", "", "1. 开局等 5 秒。", ""].join("\n");

let tmp: string;
let root: string;
let server: Server | undefined;
let base = "";

function makeProject(): string {
  const proj = join(tmp, "proj");
  mkdirSync(join(proj, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(proj, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(proj, XSPEC_RULES_FILE), "# 差异规则\n", "utf8");
  mkdirSync(join(proj, "knowledge/通用基座"), { recursive: true });
  writeFileSync(join(proj, "knowledge/通用基座/index.md"), FULL_BASE, "utf8");
  mkdirSync(join(proj, "knowledge/杭州麻将"), { recursive: true });
  writeFileSync(join(proj, "knowledge/杭州麻将/index.md"), HANGZHOU, "utf8");
  return proj;
}

beforeEach(() => {
  tmp = join(tmpdir(), `xspec-app-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
  root = makeProject();
});
afterEach(async () => {
  if (server) {
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
  }
  rmSync(tmp, { recursive: true, force: true });
});

async function start(): Promise<void> {
  server = createXspecServer({ projectRoot: root });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

/** 在测试项目里造一份上传原文（现在原文只允许来自上传） */
function seedSource(targetGame: string, text = ["# 差异", "", "## 定庄", "", "首局随机定庄。", ""].join("\n")): string {
  const rel = `xtemp/${targetGame}/source/差异.md`;
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text, "utf8");
  return rel;
}

const post = (path: string, body: unknown, withHeader = true) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(withHeader ? { "x-rule-studio": "1" } : {}) },
    body: JSON.stringify(body),
  });

describe("会话与状态（纯函数部分）", () => {
  it("会话 + 基线确认后第 2 步解锁、第 3 步起仍锁定", () => {
    const s = createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" });
    expect(s.source_sha256).toHaveLength(64);
    // 未确认基线时第 2 步是锁的（xspec 基线 Gate）
    expect(computeXspecSteps(root, "新玩法").steps[1]!.kind).toBe("locked");
    writeBaseline({ scan: scanKnowledge(root), targetGame: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
    const state = computeXspecSteps(root, "新玩法");
    expect(state.steps.map((x) => `${x.step}:${x.kind}`)).toEqual([
      "select:done",
      "atoms:current",
      "confirm:locked",
      "cards:locked",
      "commit:locked",
    ]);
    // 第 3 步（问答）的解锁条件是第 2 步产物成立，见下方 P2 用例
    expect(state.problems).toEqual([]);
  });

  it("原文改动后后续全部锁定并说明原因", () => {
    const opened = createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" });
    writeFileSync(join(root, opened.source_path), "# 差异\n\n补充一句。\n", "utf8");
    const state = computeXspecSteps(root, "新玩法");
    expect(state.steps[1]!.kind).toBe("locked");
    expect(state.problems.join()).toContain("原文内容已变更");
  });

  it("目标玩法不能等于原文所在库", () => {
    expect(() => createSession(root, { sourcePath: "knowledge/杭州麻将/index.md", targetGame: "杭州麻将" })).toThrow(
      /只能来自上传的变体差异文档/,
    );
  });

  it("已有会话时需显式覆盖", () => {
    createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" });
    expect(() => createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" })).toThrow(/已有会话/);
    const again = createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法", overwrite: true });
    expect(again.target_game).toBe("新玩法");
  });

  it("原文只能来自上传目录", () => {
    expect(() => createSession(root, { sourcePath: "xtemp/x/diff/session.json", targetGame: "新玩法" })).toThrow(
      XspecPathError,
    );
  });

  it("会话落盘在 xtemp 且是相对路径", () => {
    createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" });
    const file = join(root, "xtemp/新玩法/diff/session.json");
    expect(existsSync(file)).toBe(true);
    const raw = JSON.parse(readFileSync(file, "utf8")) as { source_path: string };
    expect(raw.source_path).toBe("xtemp/新玩法/source/差异.md");
    expect(raw.source_path).not.toContain(root);
  });

  it("checkSource 报告原文消失", () => {
    const s = createSession(root, { sourcePath: seedSource("新玩法"), targetGame: "新玩法" });
    rmSync(join(root, s.source_path));
    const status = checkSource(root, s);
    expect(status.sourceExists).toBe(false);
    expect(status.reason).toContain("不存在");
  });

  it("没有会话时只有第 1 步可进", () => {
    const state = computeXspecSteps(root, "不存在的玩法");
    expect(state.steps[0]!.visitable).toBe(true);
    expect(state.steps[0]!.done).toBe(false);
    expect(state.steps.slice(1).every((s) => !s.visitable)).toBe(true);
    expect(state.problems.join()).toContain("还没有会话");
  });
});

describe("HTTP 接口", () => {
  it("library 返回库与基线分类", async () => {
    await start();
    const r = await fetch(`${base}/api/xspec/intake/library`);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { libraries: Array<{ name: string; full: boolean }>; baseline: { full: string[]; variants: string[] } };
    expect(body.libraries.map((l) => l.name)).toEqual(["杭州麻将", "通用基座"]);
    expect(body.baseline.full).toEqual(["通用基座"]);
    expect(body.baseline.variants).toEqual(["杭州麻将"]);
  });

  it("页面 200 并渲染五步", async () => {
    await start();
    const r = await fetch(`${base}/intake`);
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain("选择原文");
    // 原文只允许上传；knowledge 只用于选基线（无会话时页面不列候选）
    expect(text).toContain("拖拽 Markdown 到这里");
    // 第 1 步是三件条件各自打勾，不再有逐项确认按钮
    expect(text).toContain("chk-game");
    expect(text).toContain("chk-source");
    expect(text).toContain("chk-base");
    expect(text).not.toContain("确认该基线");
    expect(text).not.toContain("用这份原文开始");
    expect(text).toContain("项目根");
    expect(text).not.toContain("作为原文");
  });

  it("未带 X-Rule-Studio 头的写请求被拒", async () => {
    await start();
    const r = await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "新玩法" }, false);
    expect(r.status).toBe(403);
    const body = (await r.json()) as { error: string };
    expect(body.error).toBe("missing_csrf_header");
  });

  it("创建会话成功，并可用 state 读到", async () => {
    await start();
    const created = await post("/api/xspec/intake/session", {
      source_path: seedSource("新玩法"),
      target_game: "新玩法",
    });
    expect(created.status).toBe(200);
    // 基线 Gate 未过时第 2 步锁定
    const locked = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string }>;
    };
    expect(locked.steps[1]!.kind).toBe("locked");
    await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
    const state = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string }>;
      session?: { target_game: string };
    };
    expect(state.session?.target_game).toBe("新玩法");
    expect(state.steps[1]!.kind).toBe("current");
  });

  it("重复创建返回 409 并带回现有会话", async () => {
    await start();
    const body = { source_path: seedSource("新玩法"), target_game: "新玩法" };
    await post("/api/xspec/intake/session", body);
    const again = await post("/api/xspec/intake/session", body);
    expect(again.status).toBe(409);
    const payload = (await again.json()) as { error: string; session: { target_game: string } };
    expect(payload.error).toBe("session_exists");
    expect(payload.session.target_game).toBe("新玩法");
  });

  it("覆盖时带 overwrite=true 可重建", async () => {
    await start();
    const body = { source_path: seedSource("新玩法"), target_game: "新玩法" };
    await post("/api/xspec/intake/session", body);
    const again = await post("/api/xspec/intake/session", { ...body, overwrite: true });
    expect(again.status).toBe(200);
  });

  it("非法玩法名被拒", async () => {
    await start();
    const r = await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "../evil" });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string };
    expect(body.error).toBe("game_invalid");
  });

  it("越级访问后续步骤被重定向回第 1 步", async () => {
    await start();
    // 带上 game：服务端能算出状态，越级才走 303 兜底（不带 game 时给会话选择页，见下一组用例）
    const r = await fetch(`${base}/intake/commit?game=none`, { redirect: "manual" });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toContain("/intake/select");
  });

  it("Host 白名单判据与麻将工作台一致", () => {
    // 注：fetch/undici 不允许覆盖 Host 头，这里直接验证纯函数
    expect(hostAllowed("127.0.0.1:4273", ["127.0.0.1:4273"])).toBe(true);
    expect(hostAllowed("evil.example.com", ["127.0.0.1:4273"])).toBe(false);
    expect(hostAllowed(undefined, ["127.0.0.1:4273"])).toBe(false);
  });
});

describe("基线 Gate 的 HTTP 行为", () => {
  const sessionBody = () => ({ source_path: seedSource("新玩法"), target_game: "新玩法" });

  it("GET baseline 返回候选、建议与链", async () => {
    await start();
    await post("/api/xspec/intake/session", sessionBody());
    const r = await fetch(`${base}/api/xspec/intake/baseline?game=${encodeURIComponent("新玩法")}`);
    expect(r.status).toBe(200);
    const body = (await r.json()) as {
      candidates: Array<{ path: string; chain: unknown[] }>;
      suggestion?: { path: string };
      current: unknown;
    };
    expect(body.candidates.map((c) => c.path)).toEqual(["knowledge/通用基座/", "knowledge/杭州麻将/"]);
    expect(body.suggestion?.path).toBe("knowledge/通用基座/");
    expect(body.current).toBeNull();
  });

  it("写了待确认基线但未确认时第 2 步仍锁定", async () => {
    await start();
    await post("/api/xspec/intake/session", sessionBody());
    const pinned = await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/" });
    expect(pinned.status).toBe(200);
    const state = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; reason?: string }>;
    };
    expect(state.steps[1]!.kind).toBe("locked");
    expect(state.steps[1]!.reason).toContain("基线");
  });

  it("confirm=true 后第 2 步解锁", async () => {
    await start();
    await post("/api/xspec/intake/session", sessionBody());
    const confirmed = await post("/api/xspec/intake/baseline", {
      target_game: "新玩法",
      path: "knowledge/杭州麻将/",
      confirm: true,
    });
    expect(confirmed.status).toBe(200);
    const state = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; done: boolean }>;
    };
    expect(state.steps[0]!.done).toBe(true);
    expect(state.steps[1]!.kind).toBe("current");
  });

  it("不带 path 时确认已有推荐", async () => {
    await start();
    await post("/api/xspec/intake/session", sessionBody());
    await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/" });
    const again = await post("/api/xspec/intake/baseline", { target_game: "新玩法" });
    expect(again.status).toBe(200);
    const body = (await again.json()) as { baseline: { status: string } };
    expect(body.baseline.status).toBe("confirmed");
  });

  it("选目标自身作基线被拒", async () => {
    await start();
    await post("/api/xspec/intake/session", sessionBody());
    const r = await post("/api/xspec/intake/baseline", { target_game: "杭州麻将", path: "knowledge/杭州麻将/" });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string };
    expect(body.error).toBe("baseline_self");
  });
});

describe("第 2 步产物与问答 Gate（HTTP）", () => {
  const ATOMS_MD = [
    "# 原子点",
    "",
    "来源：`knowledge/杭州麻将/index.md`",
    "共 2 条",
    "",
    "- **A001**｜模块：ST-002 开局前准备",
    "  - 原句：开局等 5 秒。",
    "- **A002**｜模块：ST-002 开局前准备",
    "  - 原句：定庄后掷骰洗牌。",
    "",
  ].join("\n");
  const MOD = ["# ST-002 开局前准备", "", "- **A001** 开局等 5 秒。", "- **A002** 定庄后掷骰洗牌。", ""].join("\n");
  const QUESTIONS_MD = [
    "# 待确认问题",
    "",
    "## Q-01 开局等待时长",
    "",
    "- 类别：待澄清",
    "- 位置：A001",
    "- 反问：好友房是否保持 5 秒？",
    "- 选项：沿用基线 / 修改基线",
    "- 建议：沿用基线",
    "- 状态：待确认",
    "",
  ].join("\n");

  async function setup(): Promise<void> {
    await start();
    await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "新玩法" });
    await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
  }

  const write = (rel: string, text: string) => {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text, "utf8");
  };

  it("缺产物时第 3 步锁在第 2 步", async () => {
    await setup();
    const state = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; reason?: string }>;
    };
    expect(state.steps[1]!.kind).toBe("current");
    expect(state.steps[2]!.kind).toBe("locked");
    expect(state.steps[2]!.reason).toContain("atoms.md");
  });

  it("交叉校验通过后第 3 步解锁", async () => {
    await setup();
    write("xtemp/新玩法/diff/atoms.md", ATOMS_MD);
    write("xtemp/新玩法/diff/modules/ST-002-开局前准备.md", MOD);
    const state = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; summary?: string; reason?: string; done: boolean; visitable: boolean }>;
    };
    expect(state.steps[1]!.done).toBe(true);
    // 没有 questions.md = 没有待确认问题，第 3 步直接视为完成；第 4 步（卡片预览）可进
    expect(state.steps[2]!.done).toBe(true);
    expect(state.steps[3]!.visitable).toBe(true);
    expect(state.steps[1]!.summary).toContain("2 条原子点");
  });

  it("GET atoms 返回校验结论与原文", async () => {
    await setup();
    write("xtemp/新玩法/diff/atoms.md", ATOMS_MD);
    write("xtemp/新玩法/diff/modules/ST-002-开局前准备.md", MOD);
    const body = (await (await fetch(`${base}/api/xspec/intake/atoms?game=${encodeURIComponent("新玩法")}`)).json()) as {
      problems: string[];
      modules: unknown[];
      text: string;
    };
    expect(body.problems).toEqual([]);
    expect(body.modules).toHaveLength(1);
    expect(body.text).toContain("A001");
  });

  it("保存 atoms.md 时非法内容被拒且不落盘", async () => {
    await setup();
    const r = await post("/api/xspec/intake/atoms", { target_game: "新玩法", text: "# 原子点\n" });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string };
    expect(body.error).toBe("atoms_empty");
    expect(existsSync(join(root, "xtemp/新玩法/diff/atoms.md"))).toBe(false);
  });

  it("保存合法 atoms.md 后返回校验结果", async () => {
    await setup();
    write("xtemp/新玩法/diff/modules/ST-002-开局前准备.md", MOD);
    const r = await post("/api/xspec/intake/atoms", { target_game: "新玩法", text: ATOMS_MD });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { atoms: number; problems: string[] };
    expect(body.atoms).toBe(2);
    expect(body.problems).toEqual([]);
  });

  it("有问题未答时第 3 步保持锁定，答完解锁", async () => {
    await setup();
    write("xtemp/新玩法/diff/atoms.md", ATOMS_MD);
    write("xtemp/新玩法/diff/modules/ST-002-开局前准备.md", MOD);
    write("xtemp/新玩法/diff/questions.md", QUESTIONS_MD);

    const before = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; reason?: string; done: boolean; visitable: boolean }>;
    };
    // 第 3 步本身要能进（否则没法逐条答复），锁的是后面的卡片预览
    expect(before.steps[2]!.kind).toBe("current");
    expect(before.steps[2]!.done).toBe(false);
    expect(before.steps[3]!.kind).toBe("locked");
    expect(before.steps[3]!.reason).toContain("答完");

    const submitted = await post("/api/xspec/intake/answers", {
      target_game: "新玩法",
      answers: { "Q-01": { option: "沿用基线" } },
    });
    expect(submitted.status).toBe(200);

    const after = (await (await fetch(`${base}/api/xspec/intake/state?game=${encodeURIComponent("新玩法")}`)).json()) as {
      steps: Array<{ step: string; kind: string; reason?: string; done: boolean; visitable: boolean }>;
    };
    // 提交即视为可继续（无 AI 模式下 questions.md 状态翻转要靠 Skill，见执行报告）
    expect(after.steps[2]!.done).toBe(true);
    expect(after.steps[3]!.visitable).toBe(true);
    expect(after.steps[4]!.kind).toBe("locked");
  });

  it("answers.json 形状与 ask-board.js 一致（option/accept/custom 拼接）", async () => {
    await setup();
    write("xtemp/新玩法/diff/questions.md", QUESTIONS_MD.replace("- 选项：沿用基线 / 修改基线", "- 选项：沿用基线 / 修改基线 / 新增规则"));
    await post("/api/xspec/intake/answers", {
      target_game: "新玩法",
      answers: { "Q-01": { option: "修改基线", custom: "按杭州写法" } },
    });
    const raw = JSON.parse(readFileSync(join(root, "xtemp/新玩法/diff/answers.json"), "utf8")) as Record<
      string,
      { answer: string; at: number }
    >;
    expect(raw["Q-01"]!.answer).toBe("修改基线；补充：按杭州写法");
    expect(typeof raw["Q-01"]!.at).toBe("number");
  });

  it("没有 questions.md 时提交答复被拒", async () => {
    await setup();
    const r = await post("/api/xspec/intake/answers", { target_game: "新玩法", answers: { "Q-01": { accept: true } } });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string };
    expect(body.error).toBe("no_questions");
  });
});

describe("第 4/5 步：预览、二次确认写入与检查（HTTP）", () => {
  const CARD = [
    "# ST-007 吃碰杠胡",
    "",
    "#### R-NEW-01 新增判定",
    "",
    "- **差异**：新增",
    "- **基座**：无",
    "- **触发**：玩家吃牌",
    "- **条件**：第 3 次",
    "- **否则**：不限制",
    "- **结果**：拦截",
    "- **验收**：被拦截",
    "",
  ].join("\n");

  async function setupToConfirm(): Promise<void> {
    await start();
    await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "新玩法" });
    await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
    const writeFile = (rel: string, text: string) => {
      const full = join(root, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text, "utf8");
    };
    writeFile("xtemp/新玩法/diff/atoms.md", "# 原子点\n\n共 1 条\n\n- **A001**｜模块：ST-007 吃碰杠胡\n  - 原句：第 3 次吃牌起禁手。\n");
    writeFile("xtemp/新玩法/diff/modules/ST-007-吃碰杠胡.md", "# ST-007 吃碰杠胡\n\n- **A001** 第 3 次吃牌起禁手。\n");
  }

  it("preview 只算不写，返回指纹与 diff", async () => {
    await setupToConfirm();
    const r = await post("/api/xspec/intake/cards/preview", {
      target_game: "新玩法",
      drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: CARD }],
    });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { plan: { previewId: string; changedCount: number; problems: unknown[]; files: Array<{ target?: string; diff: unknown[] }> } };
    expect(body.plan.changedCount).toBe(1);
    expect(body.plan.problems).toEqual([]);
    expect(body.plan.previewId).toHaveLength(64);
    // 绝对路径不下发到浏览器
    expect(body.plan.files[0]!.target).toBeUndefined();
    expect(existsSync(join(root, "knowledge/新玩法"))).toBe(false);
  });

  it("commit 缺 confirm 或 preview_id 被拒", async () => {
    await setupToConfirm();
    const noConfirm = await post("/api/xspec/intake/cards/commit", {
      target_game: "新玩法",
      preview_id: "x",
      drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: CARD }],
    });
    expect(noConfirm.status).toBe(400);
    expect(((await noConfirm.json()) as { error: string }).error).toBe("not_confirmed");

    const noId = await post("/api/xspec/intake/cards/commit", {
      target_game: "新玩法",
      confirm: true,
      drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: CARD }],
    });
    expect(noId.status).toBe(400);
  });

  it("正确指纹写入成功；错误指纹被拒", async () => {
    await setupToConfirm();
    const drafts = [{ fileName: "ST-007-吃碰杠胡.md", text: CARD }];
    const preview = (await (await post("/api/xspec/intake/cards/preview", { target_game: "新玩法", drafts })).json()) as {
      plan: { previewId: string };
    };

    const stale = await post("/api/xspec/intake/cards/commit", { target_game: "新玩法", drafts, preview_id: "0".repeat(64), confirm: true });
    expect(stale.status).toBe(400);
    expect(((await stale.json()) as { error: string }).error).toBe("preview_stale");

    const ok = await post("/api/xspec/intake/cards/commit", { target_game: "新玩法", drafts, preview_id: preview.plan.previewId, confirm: true });
    expect(ok.status).toBe(200);
    expect(readFileSync(join(root, "knowledge/新玩法/ST-007-吃碰杠胡.md"), "utf8")).toContain("R-NEW-01");
  });

  it("不合规卡片在 preview 阶段就报错，不写文件", async () => {
    await setupToConfirm();
    const r = await post("/api/xspec/intake/cards/preview", {
      target_game: "新玩法",
      drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: "# ST-007 吃碰杠胡\n\n#### R-X-01 缺槽\n\n- **差异**：新增\n" }],
    });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { plan: { problems: Array<{ message: string }> } };
    expect(body.plan.problems.length).toBeGreaterThan(0);
    expect(existsSync(join(root, "knowledge/新玩法"))).toBe(false);
  });

  it("没有 check-cards.js 时检查接口报错而不是假装通过", async () => {
    await setupToConfirm();
    const r = await post("/api/xspec/intake/check", { target_game: "新玩法" });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string; message: string };
    expect(body.error).toBe("check_failed");
    expect(body.message).toContain("check-cards.js");
  });
});

describe("步骤跳转不能丢 game 参数（回归：第 2 步点下一步回到第 1 步）", () => {
  it("第 2 步的页脚链接带着 game", async () => {
    await start();
    await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "新玩法" });
    await post("/api/xspec/intake/baseline", { target_game: "新玩法", path: "knowledge/杭州麻将/", confirm: true });
    const write = (rel: string, text: string) => {
      const full = join(root, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text, "utf8");
    };
    write("xtemp/新玩法/diff/atoms.md", "# 原子点\n\n共 1 条\n\n- **A001**｜模块：ST-007 吃碰杠胡\n  - 原句：第 3 次吃牌起禁手。\n");
    write("xtemp/新玩法/diff/modules/ST-007-吃碰杠胡.md", "# ST-007 吃碰杠胡\n\n- **A001** 第 3 次吃牌起禁手。\n");

    const page = await (await fetch(`${base}/intake/atoms?game=${encodeURIComponent("新玩法")}`)).text();
    // 所有 /intake/<step> 链接都必须带 game，否则服务端算不出状态会兜底回第 1 步
    const hrefs = [...page.matchAll(/href="\/intake\/([a-z]+)([^"]*)"/g)];
    expect(hrefs.length).toBeGreaterThan(0);
    for (const [, , query] of hrefs) {
      expect(query).toContain("game=");
    }
    expect(page).toContain(`/intake/confirm?game=${encodeURIComponent("新玩法")}`);
  });

  it("不带 game 访问中间步骤时给出会话选择页，而不是静默回第 1 步", async () => {
    await start();
    await post("/api/xspec/intake/session", { source_path: seedSource("新玩法"), target_game: "新玩法" });

    const r = await fetch(`${base}/intake/confirm`, { redirect: "manual" });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain("要继续哪个玩法");
    expect(text).toContain("新玩法");
    expect(text).toContain(`/intake/confirm?game=${encodeURIComponent("新玩法")}`);
  });

  it("完全没有会话时不带 game 访问仍回到第 1 步", async () => {
    await start();
    const r = await fetch(`${base}/intake/confirm`, { redirect: "manual" });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("还没有任何会话");
  });
});
