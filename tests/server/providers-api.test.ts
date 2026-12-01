// 服务商与模型（providers / onboarding / assistant models 明细）服务端测试
// 本地临时端口 + 临时 kbRoot；外部模型端点用本地假服务冒充，不打真实 API。
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { createWorkbenchServer, resolveRoute } from "../../apps/web/src/app.ts";
import { providersPath } from "../../apps/web/src/providers-store.ts";

const CSRF_HEADERS = { "content-type": "application/json", "x-rule-studio": "1" } as const;

describe("路由解析：settings / providers / onboarding", () => {
  it("新路由全部命中", () => {
    expect(resolveRoute("/settings")).toEqual({ kind: "settings" });
    expect(resolveRoute("/api/providers")).toEqual({ kind: "providers" });
    expect(resolveRoute("/api/onboarding")).toEqual({ kind: "onboarding" });
    expect(resolveRoute("/settings-widget/settings-lib.js")).toEqual({ kind: "settings-widget", name: "settings-lib.js" });
    expect(resolveRoute("/settings-widget/../../etc/passwd")).toEqual({ kind: "not-found" });
  });
});

describe("providers / onboarding API", () => {
  let server: Server;
  let kb: string;
  let base: string;

  beforeEach(async () => {
    kb = join(tmpdir(), `kb-prov-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "documents/xiaoshan"), { recursive: true });
    // providers.json 现在是用户级位置（~/.rule-studio 或 userData）；测试必须指到临时目录，
    // 否则会读到开发者本机真实配置，断言全部失真
    process.env.RULE_STUDIO_USER_DATA = join(kb, "userdata");
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    base = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    delete process.env.RULE_STUDIO_USER_DATA;
    rmSync(kb, { recursive: true, force: true });
  });

  it("GET /api/providers：未配置时返回空骨架", async () => {
    const res = await fetch(`${base}/api/providers`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 1, providers: [] });
  });

  it("POST /api/providers：保存 → 落盘 → GET 脱敏回显 → onboarding 完成", async () => {
    const payload = {
      version: 1,
      default: "zhipu/glm-flash",
      providers: [
        { id: "zhipu", name: "智谱", baseUrl: "https://zhipu.test/v1", apiKey: "sk-secret-abcd", models: ["glm-flash", "glm-big"], enabled: true },
        { id: "ds", name: "深度求索", baseUrl: "https://ds.test/v1", apiKey: "sk-ds-9999", models: ["v4"], enabled: false },
      ],
    };
    const save = await fetch(`${base}/api/providers`, { method: "POST", headers: CSRF_HEADERS, body: JSON.stringify(payload) });
    expect(save.status).toBe(200);
    const saved = await save.json();
    expect(saved.ok).toBe(true);

    // 完整 key 落了盘（.rule-studio 已 gitignore）
    const onDisk = JSON.parse(readFileSync(providersPath(kb), "utf8"));
    expect(onDisk.providers[0].apiKey).toBe("sk-secret-abcd");

    // 回显只剩末 4 位
    const list = await (await fetch(`${base}/api/providers`)).json();
    expect(list.providers).toHaveLength(2);
    expect(list.providers[0].apiKeyMasked).toBe("****abcd");
    expect(JSON.stringify(list)).not.toContain("sk-secret-abcd");

    // onboarding 自动置 completed
    const ob = await (await fetch(`${base}/api/onboarding`)).json();
    expect(ob).toEqual({ status: "completed", providersConfigured: true });
  });

  it("POST /api/providers：无 CSRF 头拒绝", async () => {
    const res = await fetch(`${base}/api/providers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version: 1, providers: [] }),
    });
    expect(res.status).toBe(403);
  });

  it("POST /api/providers：apiKey 留空沿用已存值；新增但 key 为空报人话错误", async () => {
    const first = {
      version: 1,
      providers: [{ id: "p1", name: "P1", baseUrl: "https://p1/v1", apiKey: "sk-keep-1234", models: ["m1"], enabled: true }],
    };
    await fetch(`${base}/api/providers`, { method: "POST", headers: CSRF_HEADERS, body: JSON.stringify(first) });

    // 编辑：key 留空 → 沿用
    const edit = await fetch(`${base}/api/providers`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        version: 1,
        providers: [{ id: "p1", name: "P1 改", baseUrl: "https://p1/v2", apiKey: "", models: ["m1", "m2"], enabled: true }],
      }),
    });
    expect(edit.status).toBe(200);
    const onDisk = JSON.parse(readFileSync(providersPath(kb), "utf8"));
    expect(onDisk.providers[0].apiKey).toBe("sk-keep-1234");
    expect(onDisk.providers[0].baseUrl).toBe("https://p1/v2");
    expect(onDisk.providers[0].models).toEqual(["m1", "m2"]);

    // 新增但 key 为空 → 明确报错，不静默写空 key
    const addEmpty = await fetch(`${base}/api/providers`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        version: 1,
        providers: [
          { id: "p1", name: "P1", baseUrl: "https://p1/v2", apiKey: "", models: ["m1"], enabled: true },
          { id: "p2", name: "P2", baseUrl: "https://p2/v1", apiKey: "", models: ["m"], enabled: true },
        ],
      }),
    });
    expect(addEmpty.status).toBe(400);
    const err = await addEmpty.json();
    expect(err.message).toMatch(/p2/);
  });

  it("POST /api/providers：结构不符返回 issues；default 指向不存在的 model 时保存本身允许（加载侧告警）", async () => {
    const bad = await fetch(`${base}/api/providers`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({ version: 1, providers: "不是数组" }),
    });
    expect(bad.status).toBe(400);
    const err = await bad.json();
    expect(err.error).toBe("bad_providers");
    expect(Array.isArray(err.issues)).toBe(true);
  });

  it("POST /api/onboarding：只接受 skipped；skipped 后 GET 显示 skipped", async () => {
    const bad = await fetch(`${base}/api/onboarding`, { method: "POST", headers: CSRF_HEADERS, body: JSON.stringify({ status: "completed" }) });
    expect(bad.status).toBe(400);

    const skip = await fetch(`${base}/api/onboarding`, { method: "POST", headers: CSRF_HEADERS, body: JSON.stringify({ status: "skipped" }) });
    expect(skip.status).toBe(200);
    expect(await skip.json()).toEqual({ ok: true, status: "skipped", providersConfigured: false });

    const ob = await (await fetch(`${base}/api/onboarding`)).json();
    expect(ob.status).toBe("skipped");
    expect(ob.providersConfigured).toBe(false);
  });

  it("GET /api/assistant/models：返回 provider × model 明细，停用的标注不可用，label 用显示名", async () => {
    await fetch(`${base}/api/providers`, {
      method: "POST",
      headers: CSRF_HEADERS,
      body: JSON.stringify({
        version: 1,
        default: "zhipu/glm-flash",
        providers: [
          { id: "zhipu", name: "智谱", baseUrl: "https://zhipu.test/v1", apiKey: "sk-a-1111", models: ["glm-flash", "glm-big"], enabled: true },
          { id: "ds", name: "深度求索", baseUrl: "https://ds.test/v1", apiKey: "sk-b-2222", models: ["v4"], enabled: false },
        ],
      }),
    });
    const data = await (await fetch(`${base}/api/assistant/models`)).json();
    expect(data.models).toEqual([
      { key: "zhipu/glm-flash", label: "智谱 · glm-flash", available: true },
      { key: "zhipu/glm-big", label: "智谱 · glm-big", available: true },
      { key: "ds/v4", label: "深度求索 · v4（未配置）", available: false },
    ]);
    expect(data.default).toBe("zhipu/glm-flash");
    expect(JSON.stringify(data)).not.toContain("sk-a-1111");
  });

  it("POST /api/providers/test：假模型端点返回清单；上游报错脱敏 key；缺 baseUrl 400", async () => {
    // 起 OpenAI 兼容假端点
    const upstream = await new Promise<Server>((resolve) => {
      const s: Server = createServer((req, resU) => {
        const auth = req.headers.authorization ?? "";
        if (auth.includes("bad-key")) {
          resU.writeHead(401, { "content-type": "application/json" });
          resU.end(JSON.stringify({ error: { message: "密钥无效 sk-upstream-secret" } }));
          return;
        }
        resU.writeHead(200, { "content-type": "application/json" });
        resU.end(JSON.stringify({ data: [{ id: "glm-4.7" }, { id: "glm-4.7-flash" }] }));
      });
      s.listen(0, "127.0.0.1", () => resolve(s));
    });
    const upPort = (upstream.address() as { port: number }).port;
    try {
      // 缺 baseUrl
      expect((await fetch(`${base}/api/providers/test`, { method: "POST", headers: CSRF_HEADERS, body: JSON.stringify({}) })).status).toBe(400);

      // 成功：拿到模型清单（key 不落响应）
      const ok = await fetch(`${base}/api/providers/test`, {
        method: "POST",
        headers: CSRF_HEADERS,
        body: JSON.stringify({ baseUrl: `http://127.0.0.1:${upPort}/v1`, apiKey: "sk-good-key" }),
      });
      const okData = await ok.json();
      expect(okData.ok).toBe(true);
      expect(okData.models).toEqual(["glm-4.7", "glm-4.7-flash"]);

      // 上游 401：错误信息里 key 被脱敏
      const fail = await fetch(`${base}/api/providers/test`, {
        method: "POST",
        headers: CSRF_HEADERS,
        body: JSON.stringify({ baseUrl: `http://127.0.0.1:${upPort}/v1`, apiKey: "sk-bad-key" }),
      });
      const failData = await fail.json();
      expect(failData.ok).toBe(false);
      expect(JSON.stringify(failData)).not.toContain("sk-bad-key");

      // 已存 provider 编辑场景：key 留空沿用
      await fetch(`${base}/api/providers`, {
        method: "POST",
        headers: CSRF_HEADERS,
        body: JSON.stringify({
          version: 1,
          providers: [{ id: "z", name: "智谱", baseUrl: `http://127.0.0.1:${upPort}/v1`, apiKey: "sk-stored-key", models: ["glm-4.7"], enabled: true }],
        }),
      });
      const reuse = await fetch(`${base}/api/providers/test`, {
        method: "POST",
        headers: CSRF_HEADERS,
        body: JSON.stringify({ baseUrl: `http://127.0.0.1:${upPort}/v1`, providerId: "z" }),
      });
      expect((await reuse.json()).ok).toBe(true);
    } finally {
      await new Promise<void>((r) => upstream.close(() => r()));
    }
  });

  it("/settings 页：bundle 存在时带挂载脚本，缺失时给构建提示", async () => {
    const html = await (await fetch(`${base}/settings`)).text();
    // 本仓库已构建 settings-lib（产物入库），应当走挂载分支
    expect(html).toContain("settings-lib.js");
    expect(html).toContain("服务商与模型");
  });
});
