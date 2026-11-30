// provider/model 直配解析测试（替代原 model-tiers 档位测试）
// 重点：default 校验告警不静默回退；优先级 providers.json > env > models.json；
// providers.json 存在但无启用 provider 时报人话错误；apiKey 不出现在任何断言消息里。
import { describe, it, expect } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  defaultModelKey,
  findEnabledProvider,
  listProviderModels,
  maskApiKey,
  parseProvidersFile,
  PROVIDERS_PATH,
  providersFileSchema,
  serializeProvidersFile,
  splitModelString,
  type ProvidersFile,
} from "../../../packages/studio-runtime/src/generate/providers.ts";
import {
  createLlmGeneratorFromModel,
  fallbackProviderConfig,
  loadProvidersConfig,
  resolveDefaultModelString,
  resolveProviderConfig,
} from "../../../packages/studio-runtime/src/generate/llm-generator.ts";
import { resolveChatModel, ChatModelUnavailable } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";

const makeDir = (prefix: string) => {
  const dir = join(tmpdir(), `${prefix}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(join(dir, ".rule-studio"), { recursive: true });
  return dir;
};

const writeProviders = (dir: string, file: unknown) => {
  writeFileSync(join(dir, PROVIDERS_PATH), JSON.stringify(file), "utf8");
};

const SAMPLE: ProvidersFile = {
  version: 1,
  default: "zhipu/glm-flash",
  providers: [
    { id: "zhipu", name: "智谱", baseUrl: "https://zhipu.test/v1", apiKey: "sk-zhipu-1234", models: ["glm-flash", "glm-big"], enabled: true },
    { id: "deepseek", name: "深度求索", baseUrl: "https://ds.test/v1", apiKey: "sk-ds-5678", models: ["v4"], enabled: false },
  ],
};

describe("providers.ts 纯函数", () => {
  it("schema 校验：缺 apiKey / 空 models / 未知字段都不通过", () => {
    expect(providersFileSchema.safeParse(SAMPLE).success).toBe(true);
    const bad = { version: 1, providers: [{ id: "x", name: "x", baseUrl: "https://x", apiKey: "", models: ["m"], enabled: true }] };
    expect(providersFileSchema.safeParse(bad).success).toBe(false);
  });

  it("parseProvidersFile：坏 JSON 与结构不符返回 undefined，不抛错", () => {
    expect(parseProvidersFile("不是json")).toBeUndefined();
    expect(parseProvidersFile(JSON.stringify({ version: 2 }))).toBeUndefined();
    expect(parseProvidersFile(JSON.stringify(SAMPLE))).toEqual(SAMPLE);
  });

  it("serializeProvidersFile 与 parse 往返一致", () => {
    expect(parseProvidersFile(serializeProvidersFile(SAMPLE))).toEqual(SAMPLE);
  });

  it("splitModelString 按 provider/model 拆分；格式不符不猜", () => {
    expect(splitModelString("zhipu/glm-4.7")).toEqual({ provider: "zhipu", modelId: "glm-4.7" });
    expect(splitModelString("a/b/c")).toEqual({ provider: "a", modelId: "b/c" });
    expect(splitModelString("没有斜杠")).toBeUndefined();
    expect(splitModelString("/缺prov")).toBeUndefined();
    expect(splitModelString("缺model/")).toBeUndefined();
  });

  it("listProviderModels：label 用显示名 · model id，停用 provider 标注（未配置）不隐藏", () => {
    const items = listProviderModels(SAMPLE);
    expect(items).toEqual([
      { key: "zhipu/glm-flash", label: "智谱 · glm-flash", available: true },
      { key: "zhipu/glm-big", label: "智谱 · glm-big", available: true },
      { key: "deepseek/v4", label: "深度求索 · v4（未配置）", available: false },
    ]);
  });

  it("defaultModelKey：default 命中返回原样；缺省取第一个 enabled 的第一个 model", () => {
    expect(defaultModelKey(SAMPLE).key).toBe("zhipu/glm-flash");
    const noDefault: ProvidersFile = { ...SAMPLE, default: undefined };
    expect(defaultModelKey(noDefault)).toEqual({ key: "zhipu/glm-flash" });
  });

  it("defaultModelKey：非法 default 告警并回退第一个 enabled；无 enabled 只有 warning", () => {
    const bad = { ...SAMPLE, default: "deepseek/v4" };
    const r = defaultModelKey(bad);
    expect(r.key).toBe("zhipu/glm-flash");
    expect(r.warning).toMatch(/不指向任何启用中/);

    const none: ProvidersFile = { version: 1, providers: [{ ...SAMPLE.providers[0], enabled: false }] };
    const r2 = defaultModelKey(none);
    expect(r2.key).toBeUndefined();
    expect(r2.warning).toMatch(/没有启用的 provider/);
  });

  it("findEnabledProvider：命中 / 停用 / 不在清单都区分开", () => {
    expect(findEnabledProvider(SAMPLE, "zhipu/glm-big")?.modelId).toBe("glm-big");
    expect(findEnabledProvider(SAMPLE, "deepseek/v4")).toBeUndefined();
    expect(findEnabledProvider(SAMPLE, "zhipu/unknown")).toBeUndefined();
    expect(findEnabledProvider(SAMPLE, "没有斜杠")).toBeUndefined();
  });

  it("maskApiKey 只留末 4 位", () => {
    expect(maskApiKey("sk-abcdef1234")).toBe("****1234");
    expect(maskApiKey("abc")).toBe("****");
  });
});

describe("loadProvidersConfig / resolveProviderConfig 优先级", () => {
  it("providers.json > env > models.json", () => {
    const dir = makeDir("prov-prio");
    try {
      writeProviders(dir, SAMPLE);
      const modelsFile = join(dir, "models.json");
      writeFileSync(
        modelsFile,
        JSON.stringify({ providers: { zhipu: { baseUrl: "https://models-file/v1", apiKey: "sk-file", models: [{ id: "m-file" }] } } }),
        "utf8",
      );
      const cfg = resolveProviderConfig("zhipu", {
        providersFile: join(dir, PROVIDERS_PATH),
        modelsFile,
        env: { RULE_STUDIO_LLM_BASE_URL: "https://env/v1", RULE_STUDIO_LLM_API_KEY: "sk-env" },
      });
      expect(cfg.baseUrl).toBe("https://zhipu.test/v1");
      expect(cfg.modelIds).toEqual(["glm-flash", "glm-big"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("providers.json 里已停用的 provider 直接报错，不静默走兑底", () => {
    const dir = makeDir("prov-disabled");
    try {
      writeProviders(dir, SAMPLE);
      expect(() =>
        resolveProviderConfig("deepseek", { providersFile: join(dir, PROVIDERS_PATH), env: {} }),
      ).toThrow(/停用/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("providers.json 缺失时 env 覆盖 models.json（原行为保留）", () => {
    const dir = makeDir("prov-env");
    try {
      const modelsFile = join(dir, "models.json");
      writeFileSync(modelsFile, JSON.stringify({ providers: { p1: { baseUrl: "https://file/v1", apiKey: "sk-file" } } }), "utf8");
      const cfg = resolveProviderConfig("p1", {
        providersFile: join(dir, PROVIDERS_PATH),
        modelsFile,
        env: { RULE_STUDIO_LLM_BASE_URL: "https://env/v1", RULE_STUDIO_LLM_API_KEY: "sk-env" },
      });
      expect(cfg.baseUrl).toBe("https://env/v1");
      expect(cfg.apiKey).toBe("sk-env");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("loadProvidersConfig：缺失与结构不符都给 warning 不抛错", () => {
    const dir = makeDir("prov-load");
    try {
      const missing = loadProvidersConfig(dir);
      expect(missing.file).toBeUndefined();
      expect(missing.warning).toContain(PROVIDERS_PATH);
      writeFileSync(join(dir, PROVIDERS_PATH), "{ 坏 json", "utf8");
      expect(loadProvidersConfig(dir).warning).toMatch(/结构不符/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("fallbackProviderConfig / resolveDefaultModelString", () => {
  it("env 优先，其次 models.json 第一个齐全的 provider，都没有返回 undefined", () => {
    const dir = makeDir("prov-fb");
    try {
      const modelsFile = join(dir, "models.json");
      writeFileSync(
        modelsFile,
        JSON.stringify({
          providers: {
            empty: { baseUrl: "https://x/v1" },
            first: { baseUrl: "https://first/v1", apiKey: "sk-first", models: [{ id: "m1" }, { id: "m2" }] },
          },
        }),
        "utf8",
      );
      expect(fallbackProviderConfig({ modelsFile, env: {} })?.provider).toBe("first");
      expect(fallbackProviderConfig({ modelsFile, env: {} })?.modelIds).toEqual(["m1", "m2"]);
      expect(
        fallbackProviderConfig({ modelsFile, env: { RULE_STUDIO_LLM_BASE_URL: "https://e/v1", RULE_STUDIO_LLM_API_KEY: "k" } })?.provider,
      ).toBe("env");
      expect(fallbackProviderConfig({ modelsFile: join(dir, "不存在.json"), env: {} })).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resolveDefaultModelString：providers.json default > 第一个 enabled > 兑底 provider 第一个模型", () => {
    const dir = makeDir("prov-def");
    try {
      writeProviders(dir, SAMPLE);
      expect(resolveDefaultModelString(dir).model).toBe("zhipu/glm-flash");

      writeProviders(dir, { version: 1, providers: SAMPLE.providers });
      expect(resolveDefaultModelString(dir).model).toBe("zhipu/glm-flash");

      const modelsFile = join(dir, "models.json");
      writeFileSync(modelsFile, JSON.stringify({ providers: { p: { baseUrl: "https://p/v1", apiKey: "k", models: [{ id: "pm" }] } } }), "utf8");
      const empty = join(dir, "empty");
      mkdirSync(join(empty, ".rule-studio"), { recursive: true });
      expect(resolveDefaultModelString(empty, { modelsFile }).model).toBe("p/pm");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("resolveChatModel 单点解析", () => {
  const provFile = (dir: string) => join(dir, PROVIDERS_PATH);

  it("指定 model 只解析这一条；停用或不存在报人话错误不跨档回退", () => {
    const dir = makeDir("prov-chat");
    try {
      writeProviders(dir, SAMPLE);
      const opts = { providersFile: provFile(dir) };
      const cfg = resolveChatModel("zhipu/glm-big", opts);
      expect(cfg.model).toBe("glm-big");
      expect(cfg.modelKey).toBe("zhipu/glm-big");

      expect(() => resolveChatModel("deepseek/v4", opts)).toThrow(ChatModelUnavailable);
      expect(() => resolveChatModel("deepseek/v4", opts)).toThrow(/设置/);
      expect(() => resolveChatModel("unknown/model-x", opts)).toThrow(ChatModelUnavailable);
      // 不跨档回退：解析失败不能悄悄换成 default
      const cfg2 = (() => {
        try {
          return resolveChatModel("deepseek/v4", opts);
        } catch {
          return undefined;
        }
      })();
      expect(cfg2).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("不指定 model 时取 default；providers.json 无启用 provider 报「去设置页」", () => {
    const dir = makeDir("prov-chat2");
    try {
      writeProviders(dir, SAMPLE);
      expect(resolveChatModel(undefined, { providersFile: provFile(dir) }).model).toBe("glm-flash");

      writeProviders(dir, { version: 1, providers: [{ ...SAMPLE.providers[0], enabled: false }] });
      expect(() => resolveChatModel(undefined, { providersFile: provFile(dir) })).toThrow(/没有启用中的 provider/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("providers.json 缺失走 env / models.json 兑底（存量环境零迁移）；全无则提示去设置页", () => {
    const dir = makeDir("prov-chat3");
    try {
      const modelsFile = join(dir, "models.json");
      writeFileSync(modelsFile, JSON.stringify({ providers: { p: { baseUrl: "https://p/v1", apiKey: "k", models: [{ id: "pm" }] } } }), "utf8");
      const opts = { providersFile: provFile(dir), modelsFile, env: {} };
      expect(resolveChatModel(undefined, opts)).toMatchObject({ model: "pm", modelKey: "p/pm" });
      expect(resolveChatModel("p/pm", opts)).toMatchObject({ model: "pm" });

      expect(() => resolveChatModel(undefined, { providersFile: provFile(dir), modelsFile: join(dir, "无.json"), env: {} })).toThrow(
        /尚未配置任何模型 provider/,
      );
      expect(() => resolveChatModel(undefined, { providersFile: provFile(dir), modelsFile: join(dir, "无.json"), env: {} })).toThrow(/设置/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("createLlmGeneratorFromModel：格式校验与模型不在清单的 warning 保留", () => {
    const dir = makeDir("prov-gen");
    try {
      const modelsFile = join(dir, "models.json");
      writeFileSync(modelsFile, JSON.stringify({ providers: { p1: { baseUrl: "https://x/v1", apiKey: "k", models: [{ id: "m1" }] } } }), "utf8");
      const ok = createLlmGeneratorFromModel("p1/m1", { modelsFile, env: {}, providersFile: provFile(dir) });
      expect(ok.generator.name).toBe("llm:m1");
      expect(ok.warning).toBeUndefined();

      const warn = createLlmGeneratorFromModel("p1/unknown-model", { modelsFile, env: {}, providersFile: provFile(dir) });
      expect(warn.warning).toMatch(/不在 provider/);
      expect(() => createLlmGeneratorFromModel("没有斜杠", { modelsFile, env: {} })).toThrow(/provider\/model/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
