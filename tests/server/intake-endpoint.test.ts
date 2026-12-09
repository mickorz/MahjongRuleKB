// M3：变体资料上传端点测试
// 覆盖：只收 .md、5MB 上限、UTF-8 校验、不原地覆盖、重复内容拒绝、路径安全
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { createWorkbenchServer } from "../../apps/web/src/app.ts";

const CSRF = { "x-rule-studio": "1", "content-type": "text/markdown; charset=utf-8" } as const;

describe("变体资料上传", () => {
  let kb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    kb = join(tmpdir(), `kb-intake-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "documents/xiaoshan"), { recursive: true });
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(kb, { recursive: true, force: true });
  });

  const post = (variant: string, filename: string, body: string | Buffer, headers: Record<string, string> = CSRF) =>
    fetch(`${base}/api/variant/${variant}/intake?filename=${encodeURIComponent(filename)}`, {
      method: "POST",
      headers,
      body: body as never,
    });

  it("合法 Markdown 上传成功，落到 sources/<variant>/ 并带 CHG 前缀", async () => {
    const res = await post("tonglu", "桐庐规则.md", "# 桐庐麻将\n\n财神翻牌确定。");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; change_id: string; source: { path: string; sha256: string } };
    expect(data.ok).toBe(true);
    expect(data.change_id).toBe("CHG-001");
    expect(data.source.path).toMatch(/^rulebook\/sources\/tonglu\/CHG-001-.+\.md$/);
    expect(data.source.sha256).toHaveLength(64);

    // 文件真实存在且内容一致
    const full = join(kb, data.source.path);
    expect(existsSync(full)).toBe(true);
    expect(readFileSync(full, "utf8")).toContain("财神翻牌确定");
  });

  it("非 .md 被拒", async () => {
    const res = await post("tonglu", "rules.docx", "x");
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("bad_filename");
  });

  it("缺文件名参数被拒", async () => {
    const res = await fetch(`${base}/api/variant/tonglu/intake`, { method: "POST", headers: CSRF, body: "# x" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("missing_filename");
  });

  it("文件名含路径分隔符被拒", async () => {
    const res = await post("tonglu", "../evil.md", "# x");
    expect(res.status).toBe(400);
  });

  it("空文件被拒", async () => {
    const res = await post("tonglu", "empty.md", "");
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("empty_file");
  });

  it("非 UTF-8 被拒", async () => {
    const res = await post("tonglu", "gbk.md", Buffer.from([0xb2, 0xe2, 0xca, 0xd4]));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("not_utf8");
  });

  it("超过 5MB 被拒（413）", async () => {
    const big = "a".repeat(5 * 1024 * 1024 + 100);
    const res = await post("tonglu", "big.md", big);
    expect(res.status).toBe(413);
  });

  it("相同内容重复上传被拒（不重复登记）", async () => {
    const body = "# 桐庐麻将\n\n财神翻牌确定。";
    const first = await post("tonglu", "a.md", body);
    expect(first.status).toBe(200);
    const second = await post("tonglu", "b.md", body);
    expect(second.status).toBe(409);
    expect(((await second.json()) as { error: string }).error).toBe("duplicate_source");
  });

  it("同名不同内容 → 生成带新 Change 前缀的文件，不覆盖", async () => {
    const r1 = await post("tonglu", "rules.md", "# 第一版");
    expect(r1.status).toBe(200);
    const r2 = await post("tonglu", "rules.md", "# 第二版");
    expect(r2.status).toBe(200);
    const d1 = (await r1.json()) as { source: { path: string } };
    const d2 = (await r2.json()) as { source: { path: string } };
    expect(d1.source.path).not.toBe(d2.source.path);
    // 两份都在
    expect(existsSync(join(kb, d1.source.path))).toBe(true);
    expect(existsSync(join(kb, d2.source.path))).toBe(true);
    expect(readFileSync(join(kb, d1.source.path), "utf8")).toContain("第一版");
    expect(readFileSync(join(kb, d2.source.path), "utf8")).toContain("第二版");
    expect(readdirSync(join(kb, "rulebook/sources/tonglu"))).toHaveLength(2);
  });

  it("缺 CSRF 头被拒（403）", async () => {
    const res = await post("tonglu", "x.md", "# x", { "content-type": "text/markdown" });
    expect(res.status).toBe(403);
  });

  it("变体名不合法被拒", async () => {
    const res = await fetch(`${base}/api/variant/BAD_NAME/intake?filename=x.md`, {
      method: "POST",
      headers: CSRF,
      body: "# x",
    });
    expect(res.status).toBe(400);
  });

  it("登记 sources.json 供后续提取引用", async () => {
    await post("tonglu", "rules.md", "# x");
    const recFile = join(kb, ".rule-studio/changes/active/CHG-001/sources.json");
    expect(existsSync(recFile)).toBe(true);
    const records = JSON.parse(readFileSync(recFile, "utf8")) as Array<{ source_record_id: string; sha256: string }>;
    expect(records[0]!.source_record_id).toMatch(/^SRC-\d{6}$/);
    expect(records[0]!.sha256).toHaveLength(64);
  });
});

describe("第一步只上传：玩法与基线挪到判定基线页", () => {
  it("第 1 步没有玩法输入，给「判定基线」入口；上传落 _inbox", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { stepStates } = await import("../../apps/web/src/intake/steps.ts");
    const kb = join(tmpdir(), `kb-intake-page-${process.pid}-${Date.now()}`);
    mkdirSync(kb, { recursive: true });
    try {
      const html = intakeHtml({
        step: "upload",
        states: stepStates(kb, "xiaoshan"),
        variant: "xiaoshan",
        variants: ["hangzhou", "xiaoshan"],
      });
      // 判定基线在第 1 步页面内（不是单独一页）
      expect(html).toContain('id="baseline-panel"');
      expect(html).toContain("判定基线");
      expect(html).toContain("/intake-baseline.js");
      expect(html).toContain('id="baseline-run"');
      expect(html).toContain('id="baseline-confirm"');
      expect(html).not.toContain('href="/intake/baseline"');
      expect(html).not.toContain('id="variant"');
      expect(html).toContain("/api/intake/inbox");
    } finally {
      rmSync(kb, { recursive: true, force: true });
    }
  });
});

describe("intake 页面内联脚本必须是合法 JS（转义漏一层就会整页失效）", () => {
  it("第 1 步页面里的 <script> 能通过语法检查", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { stepStates } = await import("../../apps/web/src/intake/steps.ts");
    const kb = join(tmpdir(), `kb-intake-js-${process.pid}-${Date.now()}`);
    mkdirSync(kb, { recursive: true });
    try {
      const html = intakeHtml({ step: "upload", states: stepStates(kb, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou"] });
      const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
      expect(scripts.length).toBeGreaterThan(0);
      for (const code of scripts) {
        // new Function 只做语法解析，不执行；有语法错会直接抛
        expect(() => new Function(code)).not.toThrow();
      }
    } finally {
      rmSync(kb, { recursive: true, force: true });
    }
  });
});

describe("第 2 步进入页面自动分析（不用手点）", () => {
  it("有 runAnalyze 具名函数 + autoRan 闸；已有结果不重跑；按钮文案「重新分析」", async () => {
    const { intakeHtml } = await import("../../apps/web/src/intake/index.ts");
    const { stepStates } = await import("../../apps/web/src/intake/steps.ts");
    const kb = join(tmpdir(), `kb-intake-auto2-${process.pid}-${Date.now()}`);
    mkdirSync(kb, { recursive: true });
    try {
      const html = intakeHtml({ step: "analyze", states: stepStates(kb, "xiaoshan"), variant: "xiaoshan", variants: ["hangzhou", "xiaoshan"] });
      expect(html).toContain("var runAnalyze = async function () {");
      expect(html).toContain('el("analyze").addEventListener("click", runAnalyze);');
      expect(html).toContain("var autoRan = false;");
      // 已有结果 → 不自动跑
      expect(html).toContain("if (res.ok && res.data && res.data.batch && res.data.batch.requirements) return;");
      expect(html).toContain("重新分析");
      expect(html).not.toContain(">开始分析<");
    } finally {
      rmSync(kb, { recursive: true, force: true });
    }
  });
});

describe("五步状态：判据只有 status 投影一处（Batch 5.2）", () => {
  let kb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    kb = join(tmpdir(), `kb-steps-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "documents/xiaoshan"), { recursive: true });
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(kb, { recursive: true, force: true });
  });

  it("空工作区：第 1 步 current，其余 locked 且给原因", async () => {
    const { stepStates } = await import("../../apps/web/src/intake/steps.ts");
    const states = stepStates(kb, "xiaoshan");
    expect(states.map((s) => s.kind)).toEqual(["current", "locked", "locked", "locked", "locked"]);
    expect(states[1]!.visitable).toBe(false);
    expect(states[1]!.reason).toBe("先完成「导入资料」");
  });

  it("1.4 确认 + extraction 落盘：1/2 步 done，第 3 步 current，后面仍锁", async () => {
    const { stepStates } = await import("../../apps/web/src/intake/steps.ts");
    const { setSub } = await import("../../apps/web/src/intake/status/store.ts");
    const write = (rel: string, text: string): void => {
      const file = join(kb, rel);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, text, "utf8");
    };
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    write("rulebook/sources/qujing/a.md", "# x\n");
    write(
      ".rule-studio/changes/active/CHG-001/extraction/extraction.json",
      JSON.stringify({ batch: { target_variant: "qujing", requirements: [] }, questions: [{ requirement_ids: ["R0"] }, { requirement_ids: ["R1"] }] }),
    );
    await setSub(kb, "qujing", "1.4", { renameTo: "qujing", variant: "qujing", sourcePath: "rulebook/sources/qujing/a.md", changeId: "CHG-001" });
    for (const k of ["1.2", "1.3"] as const) await setSub(kb, "qujing", k, { status: "done" });

    const states = stepStates(kb, "qujing");
    expect(states.map((s) => s.kind)).toEqual(["done", "done", "current", "locked", "locked"]);
    expect(states[3]!.reason).toBe("先完成「确认问题」");
  });

  it("手输未解锁步骤 → 303 回最近可访问步骤并带 blocked", async () => {
    const res = await fetch(`${base}/intake/proposals`, { redirect: "manual" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/intake/upload?blocked=proposals");
  });

  it("打开页面不再写旧 intake.json（旧文件只留给迁移读）", async () => {
    const res = await fetch(`${base}/intake/upload`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("导入资料");
    expect(existsSync(join(kb, ".rule-studio/intake.json"))).toBe(false);
    expect(existsSync(join(kb, ".rule-studio/task-status.json"))).toBe(true); // v2 记了 lastVisited
  });
});
