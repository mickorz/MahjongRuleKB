// 上传变体差异文档：落点、判重、版本化与原文来源校验
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import { createXspecServer } from "../../apps/web/src/xspec-intake/xspec-app.ts";
import { createSession, readSession } from "../../apps/web/src/xspec-intake/session.ts";
import {
  INTAKE_MAX_BYTES,
  listUploadedSources,
  saveUploadedSource,
} from "../../apps/web/src/xspec-intake/upload.ts";
import { XSPEC_FLOW_FILE, XSPEC_RULES_FILE, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

const MD = "# 萧山麻将差异\n\n- 二牢起手\n- 拖底 200\n";

let tmp: string;
let root: string;

function makeProject(): void {
  root = join(tmp, "proj");
  mkdirSync(join(root, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(root, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(root, XSPEC_RULES_FILE), "# 规则\n", "utf8");
  mkdirSync(join(root, "knowledge/通用基座"), { recursive: true });
  writeFileSync(join(root, "knowledge/通用基座/index.md"), "# 通用基座\n\n## 类型\n\n全文。\n", "utf8");
}

beforeEach(() => {
  tmp = join(tmpdir(), `xspec-upload-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
  makeProject();
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("saveUploadedSource", () => {
  it("落到 xtemp/<玩法>/source/，不进 knowledge", () => {
    const saved = saveUploadedSource(root, "新玩法", "萧山差异.md", Buffer.from(MD, "utf8"));
    expect(saved.path).toBe("xtemp/新玩法/source/萧山差异.md");
    expect(readFileSync(join(root, saved.path), "utf8")).toBe(MD);
    expect(existsSync(join(root, "knowledge/新玩法"))).toBe(false);
  });

  it("中文文件名原样保留（xspec 的文件名是中文）", () => {
    const saved = saveUploadedSource(root, "新玩法", "【萧山】差异 v1.md", Buffer.from(MD, "utf8"));
    expect(saved.path).toBe("xtemp/新玩法/source/【萧山】差异 v1.md");
  });

  it("Windows 保留字符与控制字符被换成 -", () => {
    const saved = saveUploadedSource(root, "新玩法", 'a:b*c?.md', Buffer.from(MD, "utf8"));
    expect(saved.path).toBe("xtemp/新玩法/source/a-b-c-.md");
  });

  it("拒绝路径分隔符文件名", () => {
    expect(() => saveUploadedSource(root, "新玩法", "a/b.md", Buffer.from(MD, "utf8"))).toThrow(XspecPathError);
  });

  it("拒绝非 md、空文件、超大文件", () => {
    expect(() => saveUploadedSource(root, "新玩法", "a.txt", Buffer.from("x", "utf8"))).toThrow(/只接受/);
    expect(() => saveUploadedSource(root, "新玩法", "a.md", Buffer.alloc(0))).toThrow(/为空/);
    const big = Buffer.alloc(INTAKE_MAX_BYTES + 1, 0x61);
    expect(() => saveUploadedSource(root, "新玩法", "big.md", big)).toThrow(/上限/);
  });

  it("拒绝非 UTF-8", () => {
    const bad = Buffer.from([0x61, 0xff, 0xfe, 0x62]);
    expect(() => saveUploadedSource(root, "新玩法", "a.md", bad)).toThrow(/UTF-8/);
  });

  it("同内容不重复保存，并指出是哪一份", () => {
    saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD, "utf8"));
    try {
      saveUploadedSource(root, "新玩法", "差异-副本.md", Buffer.from(MD, "utf8"));
      throw new Error("应当报错");
    } catch (e) {
      expect((e as XspecPathError).code).toBe("duplicate_source");
      expect((e as Error).message).toContain("xtemp/新玩法/source/差异.md");
    }
  });

  it("同名不同内容生成 -v2、-v3（不覆盖）", () => {
    const a = saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD, "utf8"));
    const b = saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD + "- 新增一条\n", "utf8"));
    const c = saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD + "- 再加一条\n", "utf8"));
    expect([a.version, b.version, c.version]).toEqual([1, 2, 3]);
    expect(b.path.endsWith("差异-v2.md")).toBe(true);
    expect(c.path.endsWith("差异-v3.md")).toBe(true);
    expect(listUploadedSources(root, "新玩法")).toHaveLength(3);
  });

  it("列表带 sha256 与体积", () => {
    saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD, "utf8"));
    const list = listUploadedSources(root, "新玩法");
    expect(list).toHaveLength(1);
    expect(list[0]!.sha256).toHaveLength(64);
    expect(list[0]!.bytes).toBe(Buffer.byteLength(MD, "utf8"));
  });

  it("没有上传过时返回空列表而不是报错", () => {
    expect(listUploadedSources(root, "空玩法")).toEqual([]);
  });
});

describe("会话可用上传的原文", () => {
  it("上传件必须在本玩法 source/ 下", () => {
    const saved = saveUploadedSource(root, "新玩法", "差异.md", Buffer.from(MD, "utf8"));
    const session = createSession(root, { sourcePath: saved.path, targetGame: "新玩法" });
    expect(session.source_kind).toBe("upload");
    expect(readSession(root, "新玩法")?.source_path).toBe(saved.path);
  });

  it("拿别的玩法的上传件被拒", () => {
    const saved = saveUploadedSource(root, "别的玩法", "差异.md", Buffer.from(MD, "utf8"));
    expect(() => createSession(root, { sourcePath: saved.path, targetGame: "新玩法" })).toThrow(/应位于/);
  });

  it("选 knowledge 里的文件时标记为 knowledge", () => {
    const session = createSession(root, { sourcePath: "knowledge/通用基座/index.md", targetGame: "新玩法" });
    expect(session.source_kind).toBe("knowledge");
  });
});

describe("上传 API", () => {
  let server: Server | undefined;
  let base = "";

  async function start(): Promise<void> {
    server = createXspecServer({ projectRoot: root });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  }
  afterEach(async () => {
    if (server) {
      await new Promise<void>((r) => server!.close(() => r()));
      server = undefined;
    }
  });

  const upload = (game: string, name: string, body: Buffer, withHeader = true) =>
    fetch(`${base}/api/xspec/intake/upload?game=${encodeURIComponent(game)}`, {
      method: "POST",
      headers: {
        "content-type": "text/markdown",
        "x-filename": encodeURIComponent(name),
        ...(withHeader ? { "x-rule-studio": "1" } : {}),
      },
      body: new Uint8Array(body),
    });

  it("上传成功并能被列表读到", async () => {
    await start();
    const r = await upload("新玩法", "萧山差异.md", Buffer.from(MD, "utf8"));
    expect(r.status).toBe(200);
    const body = (await r.json()) as { source: { path: string } };
    expect(body.source.path).toBe("xtemp/新玩法/source/萧山差异.md");

    const list = (await (await fetch(`${base}/api/xspec/intake/sources?game=${encodeURIComponent("新玩法")}`)).json()) as {
      sources: Array<{ originalName: string }>;
      maxBytes: number;
    };
    expect(list.sources.map((s) => s.originalName)).toEqual(["萧山差异.md"]);
    expect(list.maxBytes).toBe(INTAKE_MAX_BYTES);
  });

  it("缺 X-Rule-Studio 头 → 403", async () => {
    await start();
    const r = await upload("新玩法", "a.md", Buffer.from(MD, "utf8"), false);
    expect(r.status).toBe(403);
  });

  it("重复内容 → 409 并说明", async () => {
    await start();
    await upload("新玩法", "a.md", Buffer.from(MD, "utf8"));
    const again = await upload("新玩法", "b.md", Buffer.from(MD, "utf8"));
    expect(again.status).toBe(409);
    const body = (await again.json()) as { error: string; message: string };
    expect(body.error).toBe("duplicate_source");
    expect(body.message).toContain("a.md");
  });

  it("非 md → 400", async () => {
    await start();
    const r = await upload("新玩法", "a.txt", Buffer.from("x", "utf8"));
    expect(r.status).toBe(400);
  });
});
