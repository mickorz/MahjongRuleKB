// 工作区管理（workspaces-store + /api/workspaces）测试
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

import { createWorkspace, createWorkspaceFromDoc, deleteWorkspace, exportWorkspace, exportWorkspaceToFile, importFolderToLibrary, importWorkspace, importZipToLibrary, listWorkspaces, readConfigKbDir, readWorkspaceState, renameWorkspace, resolveWorkspaceKey, switchWorkspace, workspaceActivity } from "../../apps/web/src/workspaces-store.ts";
import { createZip, readZip } from "../../apps/web/src/zip.ts";
import { createWorkbenchServer, resolveRoute } from "../../apps/web/src/app.ts";
import { WORKSPACE_META } from "../../packages/compiler/src/paths.ts";

/** 搭一个模板工作区（两张卡 + documents + workspace.json） */
function makeTemplate(dir: string): void {
  const compiledVariant = join(dir, "rulebook/compiled/hangzhou");
  mkdirSync(join(compiledVariant, "guize"), { recursive: true });
  mkdirSync(join(dir, "documents/hangzhou"), { recursive: true });
  writeFileSync(join(compiledVariant, "manifest.yaml"), "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\n", "utf8");
  writeFileSync(join(compiledVariant, "config.yaml"), "- id: HJ-C-A\n  name: A\n  value: 1\n", "utf8");
  writeFileSync(
    join(compiledVariant, "guize/hj-r-a.md"),
    "---\nid: HJ-R-A\norigin: base\ntype: judgment\nname: A 卡\n---\n正文",
    "utf8",
  );
  writeFileSync(join(dir, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
  writeFileSync(
    join(dir, WORKSPACE_META),
    JSON.stringify({ version: 1, name: "模板工作区", createdAt: "2026-11-30T00:00:00Z", variants: ["hangzhou"] }, null, 2),
    "utf8",
  );
}

describe("路由", () => {
  it("workspaces 路由", () => {
    expect(resolveRoute("/api/workspaces")).toEqual({ kind: "workspaces" });
    expect(resolveRoute("/workspaces")).toEqual({ kind: "workspaces-page" });
    expect(resolveRoute("/api/doc/hangzhou")).toEqual({ kind: "document", variant: "hangzhou" });
  });
});

describe("workspaces-store", () => {
  let root: string;
  let template: string;
  let userData: string;
  let lib: string;
  let currentKb: string;

  beforeEach(() => {
    root = join(tmpdir(), `ws-mgr-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    template = join(root, "template");
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(currentKb, { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }), "utf8");
    makeTemplate(template);
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const env = () => ({ workspacesDir: lib, userDataDir: userData, templateDir: template, currentKb });

  it("create：从模板拷贝、改名、登记并设为当前", () => {
    const created = createWorkspace(env(), "新玩法库");
    expect(created.managed).toBe(true);
    expect(created.current).toBe(true);
    expect(created.name).toBe("新玩法库");
    const meta = JSON.parse(readFileSync(join(created.dir, WORKSPACE_META), "utf8"));
    expect(meta.name).toBe("新玩法库");
    // 模板内容确实拷贝
    expect(existsSync(join(created.dir, "rulebook/compiled/hangzhou/manifest.yaml"))).toBe(true);
    // config 记录当前与登记
    const config = JSON.parse(readFileSync(join(userData, "config.json"), "utf8"));
    expect(config.kbDir).toBe(created.dir);
    expect(config.workspaces[created.dir].name).toBe("新玩法库");
    // 列表出现（current 表示「当前正在服务的」，切换需重启才生效）
    const list = listWorkspaces(env());
    const listed = list.find((w) => w.dir === created.dir);
    expect(listed).toBeDefined();
    expect(listed!.name).toBe("新玩法库");
    //「当前工作区」跟着 config.kbDir 走：新建即切换，所以当前是新建的这个，不是启动根
    expect(list.find((w) => w.current)?.dir).toBe(created.dir);
  });

  it("import：只登记不拷贝", () => {
    const external = join(root, "external-kb");
    mkdirSync(external, { recursive: true });
    writeFileSync(join(external, WORKSPACE_META), JSON.stringify({ version: 1, name: "外部库", variants: ["xiaoshan"] }), "utf8");
    const imported = importWorkspace(env(), external);
    expect(imported.managed).toBe(false);
    expect(imported.name).toBe("外部库");
    // 未拷贝（external 位置不变、库里没有副本）
    expect(existsSync(join(lib, "external-kb"))).toBe(false);
    expect(listWorkspaces(env()).some((w) => w.dir === external && !w.managed)).toBe(true);
  });

  it("switch：写 kbDir 且自动登记", () => {
    const created = createWorkspace(env(), "另一个");
    switchWorkspace(env(), currentKb); // 切回
    const r = switchWorkspace(env(), created.dir);
    expect(r).toEqual({ ok: true, needsRestart: false });
    const config = JSON.parse(readFileSync(join(userData, "config.json"), "utf8"));
    expect(config.kbDir).toBe(created.dir);
  });

  it("delete：当前工作区也可删（删完清空 kbDir）；外部只解除登记；库内副本移入回收站", () => {
    const created = createWorkspace(env(), "待删除");
    switchWorkspace(env(), created.dir);
    const cleared = deleteWorkspace({ ...env(), currentKb: created.dir }, created.dir);
    expect(cleared.clearedCurrent).toBe(true);
    expect(existsSync(created.dir)).toBe(false);
    // 删当前库后不再有"当前工作区"（kbDir 清空），服务端据此挡住工作台
    const cfg = JSON.parse(readFileSync(join(userData, "config.json"), "utf8"));
    expect(cfg.kbDir).toBe("");

    const external = join(root, "ext");
    mkdirSync(external, { recursive: true });
    writeFileSync(join(external, WORKSPACE_META), "{}", "utf8");
    importWorkspace(env(), external);
    deleteWorkspace(env(), external);
    expect(existsSync(external)).toBe(true); // 外部文件保留
    expect(listWorkspaces(env()).some((w) => w.dir === external)).toBe(false); // 登记解除

    const fresh = createWorkspace(env(), "另一个待删除");
    const removed = deleteWorkspace(env(), fresh.dir);
    // 不再物理删除：移入 <workspacesDir>/.trash/<名字>-<时间戳>，可人工找回
    expect(existsSync(fresh.dir)).toBe(false);
    expect(removed.trashPath && existsSync(removed.trashPath)).toBe(true);
    expect(removed.trashPath).toContain(".trash");
  });

  it("删除保护：内置模板来源不可删", () => {
    const envWithTemplate = { ...env(), templateDir: template };
    expect(() => deleteWorkspace(envWithTemplate, template)).toThrow(/内置模板来源/);
    expect(existsSync(template)).toBe(true);
  });

  it("listWorkspaces：非工作区目录不进列表；按当前优先排序", () => {
    mkdirSync(join(lib, "not-a-workspace"), { recursive: true });
    const created = createWorkspace(env(), "甲");
    const list = listWorkspaces(env());
    expect(list[0].current).toBe(true);
    expect(list.filter((w) => w.dir.includes("not-a-workspace")).length).toBe(0);
    expect(created.dir.startsWith(lib)).toBe(true);
  });
});

describe("HTTP API /api/workspaces", () => {
  let server: Server;
  let root: string;
  let template: string;
  let userData: string;
  let lib: string;
  let currentKb: string;
  let base: string;

  beforeEach(async () => {
    root = join(tmpdir(), `ws-api-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    template = join(root, "template");
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(join(currentKb, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(currentKb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
    makeTemplate(template);
    // 隔离进程环境：workspacesEnv 从这三个变量推导目录
    process.env.RULE_STUDIO_USER_DATA = userData;
    process.env.RULE_STUDIO_WORKSPACES_DIR = lib;
    process.env.RULE_STUDIO_TEMPLATE = template;
    // 显式启用热切换（与 apps/web/src/index.ts 入口一致）
    server = createWorkbenchServer({ kbRoot: currentKb, kbResolver: readConfigKbDir });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    base = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    delete process.env.RULE_STUDIO_USER_DATA;
    delete process.env.RULE_STUDIO_WORKSPACES_DIR;
    delete process.env.RULE_STUDIO_TEMPLATE;
    rmSync(root, { recursive: true, force: true });
  });

  const CSRF = { "content-type": "application/json", "x-rule-studio": "1" } as const;

  it("GET 列表 + POST create + switch", async () => {
    const list1 = await (await fetch(`${base}/api/workspaces`)).json();
    expect(list1.current).toBe(currentKb);
    expect((list1.workspaces as Array<{ current: boolean }>).some((w) => w.current)).toBe(true);

    // create：从模板建库内副本
    const created = await fetch(`${base}/api/workspaces/create`, { method: "POST", headers: CSRF, body: JSON.stringify({ name: "新建工作区" }) });
    expect(created.status).toBe(200);
    const createdData = await created.json();
    expect(createdData.workspace.name).toBe("新建工作区");
    expect(createdData.workspace.managed).toBe(true);
    expect(existsSync(join(createdData.workspace.dir, WORKSPACE_META))).toBe(true);
    // 名字为空 → 400
    const badName = await fetch(`${base}/api/workspaces/create`, { method: "POST", headers: CSRF, body: JSON.stringify({ name: "  " }) });
    expect(badName.status).toBe(400);

    // switch 到模板（模板是有效工作区）
    const sw = await fetch(`${base}/api/workspaces/switch`, { method: "POST", headers: CSRF, body: JSON.stringify({ dir: template }) });
    expect(sw.status).toBe(200);
    const swData = await sw.json();
    expect(swData.needsRestart).toBe(false);
    const list2 = await (await fetch(`${base}/api/workspaces`)).json();
    expect((list2.workspaces as Array<{ dir: string }>).some((w) => w.dir === template)).toBe(true);
  });

  it("热切换：切换后同一服务进程立即从新工作区读数据（无需重启）", async () => {
    // 先看当前工作区的文档
    const before = await (await fetch(`${base}/api/doc/hangzhou`)).json();
    expect(before.blocks.length).toBe(0); // 当前工作区 document.json 是空 blocks

    // 造一个结构不同的工作区（2 个 block），并切换过去
    const other = join(root, "other-kb");
    mkdirSync(join(other, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(other, WORKSPACE_META), JSON.stringify({ version: 1, name: "另一个库", variants: ["hangzhou"] }), "utf8");
    const seg = (id: string) => ({
      segment_id: id, text: `段 ${id}`, editable: true, lineage: "base",
      decision_status: "confirmed", diff_status: "not_applicable", release_blocker_refs: [],
      references: { requirement_refs: [], rule_refs: [], config_refs: [], source_evidence_refs: [] },
    });
    const block = (id: string) => ({
      block_id: id, logical_block_id: `LBL-${id}`, section_id: "opening", type: "paragraph",
      document_version: 1, content: [seg(`SEG-${id}`)],
      references: { requirement_refs: [], rule_refs: [], config_refs: [], source_evidence_refs: [] },
    });
    writeFileSync(
      join(other, "documents/hangzhou/document.json"),
      JSON.stringify({ ruleset_id: "hangzhou-friends-4p", target_variant: "hangzhou", template_version: "1.0.0", ruleset_version: "1.2.0", document_version: 1, blocks: [block("DOC-A"), block("DOC-B")], segment_lineage: [] }),
      "utf8",
    );

    const sw = await fetch(`${base}/api/workspaces/switch`, { method: "POST", headers: CSRF, body: JSON.stringify({ dir: other }) });
    expect(sw.status).toBe(200);
    expect((await sw.json()).needsRestart).toBe(false);

    // 同一进程、同一端口，立刻读到新工作区（2 个 block）
    const after = await (await fetch(`${base}/api/doc/hangzhou`)).json();
    expect(after.blocks.length).toBe(2);
    // 列表里的 current 也跟着变
    const list = await (await fetch(`${base}/api/workspaces`)).json();
    expect(list.current).toBe(resolve(other));
  });

  it("POST 无 CSRF 头拒绝；非法目录 400", async () => {
    const noCsrf = await fetch(`${base}/api/workspaces/switch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dir: template }) });
    expect(noCsrf.status).toBe(403);
    const badDir = await fetch(`${base}/api/workspaces/switch`, { method: "POST", headers: CSRF, body: JSON.stringify({ dir: join(root, "不存在") }) });
    expect(badDir.status).toBe(400);
  });
});

describe("工作区导出 / 导入（zip 与文件夹）", () => {
  let root: string;
  let lib: string;
  let userData: string;
  let kb: string;

  beforeEach(() => {
    root = join(tmpdir(), `ws-zip-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    lib = join(root, "workspaces");
    userData = join(root, "userdata");
    kb = join(root, "kb");
    mkdirSync(join(kb, "documents/hangzhou"), { recursive: true });
    mkdirSync(join(kb, "rulebook/specs/base/hangzhou"), { recursive: true });
    mkdirSync(join(kb, ".rule-studio"), { recursive: true });
    writeFileSync(join(kb, WORKSPACE_META), JSON.stringify({ version: 1, name: "导出源麻将", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(kb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 1\n", "utf8");
    writeFileSync(join(kb, ".rule-studio/onboarding.json"), '{"version":1,"status":"completed"}', "utf8");
    mkdirSync(lib, { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const env = () => ({ workspacesDir: lib, userDataDir: userData, currentKb: kb });

  it("exportWorkspace：带数据、排除 .rule-studio 运行时", () => {
    const { zip, fileName, fileCount } = exportWorkspace(kb);
    // 文件名带时间戳：<名称>-YYYYMMDD-HHMMSS.zip
    expect(fileName).toMatch(/^导出源麻将-\d{8}-\d{6}\.zip$/);
    expect(fileCount).toBe(3); // workspace.json + document.json + config.yaml
    const entries = readZip(zip);
    const paths = entries.map((e) => e.path).sort();
    expect(paths).toEqual(["documents/hangzhou/document.json", "rulebook/specs/base/hangzhou/config.yaml", "workspace.json"]);
    expect(paths.some((p) => p.startsWith(".rule-studio"))).toBe(false);
  });

  it("导出 → 导入往返：内容一致、命名可覆盖、登记进列表", () => {
    const { zip } = exportWorkspace(kb);
    const imported = importZipToLibrary(env(), zip, "别人发来的麻将");
    expect(imported.name).toBe("别人发来的麻将");
    expect(imported.managed).toBe(true);
    expect(imported.dir.startsWith(lib)).toBe(true);
    // 数据完整
    expect(readFileSync(join(imported.dir, "documents/hangzhou/document.json"), "utf8")).toBe('{"blocks":[]}');
    expect(readFileSync(join(imported.dir, "rulebook/specs/base/hangzhou/config.yaml"), "utf8")).toContain("value: 1");
    // workspace.json 名字已覆盖
    expect(JSON.parse(readFileSync(join(imported.dir, WORKSPACE_META), "utf8")).name).toBe("别人发来的麻将");
    // 列表可见
    expect(listWorkspaces(env()).some((w) => w.dir === imported.dir && w.name === "别人发来的麻将")).toBe(true);
  });

  it("导入外面套了一层目录的 zip 也能识别", () => {
    const { zip } = exportWorkspace(kb);
    const inner = readZip(zip).map((e) => ({ path: `外层文件夹/${e.path}`, data: e.data }));
    const wrapped = createZip(inner);
    const imported = importZipToLibrary(env(), wrapped);
    expect(imported.name).toBe("导出源麻将");
    expect(existsSync(join(imported.dir, "workspace.json"))).toBe(true);
    expect(existsSync(join(imported.dir, "documents/hangzhou/document.json"))).toBe(true);
  });

  it("导入非法包：报人话错误，不产生垃圾目录", () => {
    expect(() => importZipToLibrary(env(), Buffer.from("not a zip at all"))).toThrow(/解压失败|不是有效的 zip/);
    // 没有 workspace.json 的合法 zip
    const bogus = createZip([{ path: "readme.md", data: Buffer.from("hi") }]);
    expect(() => importZipToLibrary(env(), bogus)).toThrow(/没有 workspace\.json/);
  });

  it("importFolderToLibrary：复制进库（自包含），命名可覆盖", () => {
    const imported = importFolderToLibrary(env(), kb, "文件夹来的麻将");
    expect(imported.dir.startsWith(lib)).toBe(true);
    expect(imported.dir).not.toBe(kb);
    expect(imported.name).toBe("文件夹来的麻将");
    expect(existsSync(join(imported.dir, "documents/hangzhou/document.json"))).toBe(true);
    // 源目录仍在（复制不是移动）
    expect(existsSync(join(kb, "documents/hangzhou/document.json"))).toBe(true);
  });
});

describe("导出落盘（exportWorkspaceToFile）", () => {
  let root: string;
  let kb: string;
  beforeEach(() => {
    root = join(tmpdir(), `ws-exp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    kb = join(root, "kb");
    mkdirSync(join(kb, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(kb, WORKSPACE_META), JSON.stringify({ version: 1, name: "落盘麻将", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(kb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("写到指定目录，文件名带时间戳，内容是可读 zip", () => {
    const outDir = join(root, "exports");
    const result = exportWorkspaceToFile(kb, outDir, new Date("2026-11-30T09:05:06"));
    expect(result.fileName).toBe("落盘麻将-20261130-090506.zip");
    expect(result.path).toBe(join(outDir, result.fileName));
    expect(existsSync(result.path)).toBe(true);
    expect(result.fileCount).toBe(2);
    // 落盘文件能被自己读回来
    const entries = readZip(readFileSync(result.path));
    expect(entries.map((e) => e.path).sort()).toEqual(["documents/hangzhou/document.json", "workspace.json"]);
  });
});

describe("/workspaces 页面入口", () => {
  it("顶栏有服务商与模型设置入口（与工作台一致）", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const html = workspacesHtml();
    expect(html).toContain('href="/settings"');
    expect(html).toContain("服务商与模型");
    expect(html).toContain('href="/workbench"');
  });
});

describe("删光工作区后：工作台挡住，/workspaces 仍可自救", () => {
  let root: string;
  let userData: string;
  let lib: string;
  let currentKb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    root = join(tmpdir(), `ws-none-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(join(currentKb, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(currentKb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
    process.env.RULE_STUDIO_USER_DATA = userData;
    process.env.RULE_STUDIO_WORKSPACES_DIR = lib;
    process.env.RULE_STUDIO_TEMPLATE = "";
    server = createWorkbenchServer({ kbRoot: currentKb, kbResolver: readConfigKbDir, workspaceStateResolver: readWorkspaceState });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    delete process.env.RULE_STUDIO_USER_DATA;
    delete process.env.RULE_STUDIO_WORKSPACES_DIR;
    delete process.env.RULE_STUDIO_TEMPLATE;
    rmSync(root, { recursive: true, force: true });
  });

  it("删掉当前工作区后：工作台 303 回 /workspaces，接口 409，工作区页仍可用", async () => {
    // 先把当前库登记进列表并切到它（真实场景：服务启动时 kbRoot 就是它）
    switchWorkspace({ userDataDir: userData, workspacesDir: lib, currentKb }, currentKb);

    const del = await fetch(`${base}/api/workspaces/delete`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify({ dir: currentKb }),
    });
    expect(del.status).toBe(200);
    expect((await del.json()).clearedCurrent).toBe(true);
    // 外部登记目录只解除登记、文件保留（库内副本才会移入回收站）
    expect(existsSync(currentKb)).toBe(true);

    // 页面：挡住并跳回工作区页
    const page = await fetch(`${base}/workbench`, { headers: { accept: "text/html" }, redirect: "manual" });
    expect(page.status).toBe(303);
    expect(page.headers.get("location")).toBe("/workspaces?need=workspace");

    // 接口：明确 409，不返回空数据
    const api = await fetch(`${base}/api/doc/hangzhou`);
    expect(api.status).toBe(409);
    expect((await api.json()).error).toBe("no_workspace");

    // 工作区页与设置仍然可用（能自救）
    expect((await fetch(`${base}/workspaces`, { headers: { accept: "text/html" } })).status).toBe(200);
    const listRes = await fetch(`${base}/api/workspaces`);
    expect(listRes.status).toBe(200);
    // 没有当前工作区时 current 是 null，而不是服务启动的 fallback 根
    expect((await listRes.json()).current).toBeNull();
    expect((await fetch(`${base}/settings`, { headers: { accept: "text/html" } })).status).toBe(200);
  });
});

describe("拖入需求文档新建工作区", () => {
  let root: string;
  let userData: string;
  let lib: string;
  let currentKb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    root = join(tmpdir(), `ws-doc-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(join(currentKb, "rulebook/sources/xiaoshan"), { recursive: true });
    mkdirSync(join(currentKb, "rulebook/specs"), { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou", "xiaoshan"] }), "utf8");
    writeFileSync(join(currentKb, "rulebook/sources/xiaoshan/old.md"), "# 旧资料\n", "utf8");
    process.env.RULE_STUDIO_USER_DATA = userData;
    process.env.RULE_STUDIO_WORKSPACES_DIR = lib;
    process.env.RULE_STUDIO_TEMPLATE = currentKb; // 用当前库当模板
    // 口径资产拷贝走真实 xc-spec-clarify（200+ 文件），单测里指到不存在的路径让它快速失败
    process.env.RULE_STUDIO_CLARIFY_ROOT = join(root, "no-clarify");
    server = createWorkbenchServer({ kbRoot: currentKb, kbResolver: readConfigKbDir, workspaceStateResolver: readWorkspaceState });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    delete process.env.RULE_STUDIO_USER_DATA;
    delete process.env.RULE_STUDIO_WORKSPACES_DIR;
    delete process.env.RULE_STUDIO_TEMPLATE;
    delete process.env.RULE_STUDIO_CLARIFY_ROOT;
    rmSync(root, { recursive: true, force: true });
  });

  it("新建工作区 + 文档落到 rulebook/sources/<玩法>/ + 自动切换", { timeout: 20_000 }, async () => {
    const res = await fetch(`${base}/api/workspaces/from-doc`, {
      method: "POST",
      headers: {
        "x-rule-studio": "1",
        "content-type": "text/markdown",
        "x-file-name": encodeURIComponent("湖州麻将差异.md"),
      },
      body: "# 湖州麻将\n底分 2 分。\r\n",
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    // 不在这一步拿文件名当工作区名：等第 1 步判定基线时给
    expect(data.workspace.name).toBe("未命名玩法");
    // 玩法未定：原文落在 _inbox，等「判定基线」再移进变体目录
    expect(data.relativePath).toBe("rulebook/sources/_inbox/湖州麻将差异.md");
    // 测试环境口径源不存在：拷贝失败不应影响建库
    expect(data.assetsError).toBeTruthy();
    const file = join(data.workspace.dir, data.relativePath);
    expect(existsSync(file)).toBe(true);
    // CRLF 归一成 LF
    expect(readFileSync(file, "utf8")).toBe("# 湖州麻将\n底分 2 分。\n");
    // 新库不继承模板的原始资料（includeSources=false）
    expect(existsSync(join(data.workspace.dir, "rulebook/sources/xiaoshan/old.md"))).toBe(false);
    expect(existsSync(join(data.workspace.dir, "rulebook/sources/_inbox/湖州麻将差异.md"))).toBe(true);
    // 自动切换到新库
    expect((await (await fetch(`${base}/api/workspaces`)).json()).current).toBe(data.workspace.dir);
  });

  it("非 .md/.txt 与空文档被拒", async () => {
    const bad = await fetch(`${base}/api/workspaces/from-doc`, {
      method: "POST",
      headers: { "x-rule-studio": "1", "content-type": "application/octet-stream", "x-file-name": encodeURIComponent("规则.docx") },
      body: "xx",
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).message).toMatch(/只支持 \.md \/ \.txt/);

    const empty = await fetch(`${base}/api/workspaces/from-doc`, {
      method: "POST",
      headers: { "x-rule-studio": "1", "content-type": "text/markdown", "x-file-name": encodeURIComponent("空.md") },
      body: "",
    });
    expect(empty.status).toBe(400);
    expect((await empty.json()).message).toMatch(/空的/);
  });

  it("工作区页只剩「拖入需求文档」，不再有导入压缩包/文件夹", async () => {
    const res = await fetch(`${base}/workspaces`, { headers: { accept: "text/html" } });
    const html = await res.text();
    expect(html).toContain("拖入需求文档");
    expect(html).not.toContain("导入压缩包");
    expect(html).not.toContain("导入文件夹");
    expect(html).toContain("/api/workspaces/from-doc");
  });
});

describe("工作区卡片：名字由第 1 步给、展示最近更新时间", () => {
  let root: string;
  let userData: string;
  let lib: string;
  let currentKb: string;

  beforeEach(() => {
    root = join(tmpdir(), `ws-card-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(join(currentKb, "rulebook/specs/base/hangzhou"), { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(currentKb, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: x\nversion: 1.0.0\nkind: base\n", "utf8");
    mkdirSync(userData, { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const env = () => ({ workspacesDir: lib, userDataDir: userData, templateDir: currentKb, currentKb });

  it("拖入文档不再用文件名当工作区名；renameWorkspace 改成第 1 步给的名字", () => {
    const created = createWorkspaceFromDoc(env(), { fileName: "曲靖飞小鸡需求（初版）.md", bytes: Buffer.from("# 曲靖飞小鸡\n") });
    expect(created.workspace.name).toBe("未命名玩法");
    const renamed = renameWorkspace(env(), created.workspace.dir, "曲靖飞小鸡麻将");
    expect(renamed.name).toBe("曲靖飞小鸡麻将");
    expect(JSON.parse(readFileSync(join(created.workspace.dir, WORKSPACE_META), "utf8")).name).toBe("曲靖飞小鸡麻将");
    expect(listWorkspaces(env()).find((w) => w.dir === created.workspace.dir)?.name).toBe("曲靖飞小鸡麻将");
  });

  it("updatedAt 取关键位置 mtime 的最大值", () => {
    const created = createWorkspaceFromDoc(env(), { fileName: "a.md", bytes: Buffer.from("# a\n") });
    const stamp = workspaceActivity(created.workspace.dir);
    expect(stamp).toBeTruthy();
    expect(Number.isNaN(new Date(stamp!).getTime())).toBe(false);
    // 改一下 documents/ 目录 → 时间跟着前进
    mkdirSync(join(created.workspace.dir, "documents/hangzhou"), { recursive: true });
    const later = workspaceActivity(created.workspace.dir)!;
    expect(new Date(later).getTime()).toBeGreaterThanOrEqual(new Date(stamp!).getTime());
    expect(listWorkspaces(env()).find((w) => w.dir === created.workspace.dir)?.updatedAt).toBeTruthy();
  });

  it("卡片 HTML 不再显示变体标签与路径", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const html = workspacesHtml();
    expect(html).not.toContain("badge gold");
    expect(html).toContain("最近更新");
    expect(html).not.toContain("'\"' + w.dir + \"'\"");
  });
});

describe("工作区卡片：用 key 而不是绝对路径，点卡片直接进工作台", () => {
  let root: string;
  let userData: string;
  let lib: string;
  let currentKb: string;

  beforeEach(() => {
    root = join(tmpdir(), `ws-key-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    userData = join(root, "userdata");
    lib = join(root, "workspaces");
    currentKb = join(root, "current");
    mkdirSync(join(currentKb, "rulebook/specs/base/hangzhou"), { recursive: true });
    writeFileSync(join(currentKb, WORKSPACE_META), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }), "utf8");
    writeFileSync(join(currentKb, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: x\nversion: 1.0.0\nkind: base\n", "utf8");
    mkdirSync(userData, { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const env = () => ({ workspacesDir: lib, userDataDir: userData, templateDir: currentKb, currentKb });

  it("列表带 key（16 位哈希），能由 key 反查目录，非法 key 被拒", () => {
    const entry = listWorkspaces(env()).find((w) => w.dir === resolve(currentKb))!;
    expect(entry.key).toMatch(/^[0-9a-f]{16}$/);
    expect(resolveWorkspaceKey(env(), entry.key)).toBe(resolve(currentKb));
    expect(() => resolveWorkspaceKey(env(), "../../etc")).toThrowError(/标识不合法/);
    expect(() => resolveWorkspaceKey(env(), "0123456789abcdef")).toThrowError(/没有这个工作区/);
  });

  it("卡片 HTML 不再出现绝对路径与「切换」按钮，点卡片进 /workbench", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const html = workspacesHtml();
    expect(html).not.toContain('data-act="switch"');
    expect(html).not.toContain("data-dir");
    expect(html).toContain("data-key");
    expect(html).toContain('role="link"');
    // 跳转目标由服务端 entry 决定（intake 没走完回 intake），页面不再硬编码 /workbench
    expect(html).toContain("location.href = url;");
  });
});

describe("工作区卡片入口：intake 没走完回 intake", () => {
  it("接口给每个工作区带 entry；卡片按 entry 跳转并显示原因", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const html = workspacesHtml();
    expect(html).toContain("w.entry && w.entry.url");
    expect(html).toContain('location.href = url;');
    expect(html).toContain("继续需求分析");
    // 五段进度条 + 服务端摘要（不再在前端拼原因文案）
    expect(html).toContain("ws-steps");
    expect(html).toContain("w.entry.summary");
    expect(html).toContain("data-step=");
    // 不再一律跳 /workbench（只在 entry 缺失时兜底）
    expect(html).not.toContain('location.href = "/workbench"; return;');
    expect(html).toContain('|| "/workbench";');
  });
});

describe("工作区页内联脚本必须是合法 JS", () => {
  it("渲染后的 <script> 能通过语法检查（模板字符串里的 \/ 与 \\\" 转义漏一层就会整页失效）", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const html = workspacesHtml();
    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(scripts.length).toBeGreaterThan(0);
    for (const code of scripts) expect(() => new Function(code)).not.toThrow();
  });
});
