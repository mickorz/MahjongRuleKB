// provider 配置解析：库根优先，缺失直接报错（不许静默落全局兜底模型）
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { requireProvidersConfig, resolveProvidersConfigFile } from "../../apps/web/src/providers-store.ts";

let kb: string;
const providers = (id: string) =>
  JSON.stringify({
    version: 1,
    default: `${id}/model-a`,
    providers: [{ id, name: id, baseUrl: "https://x/v1", apiKey: "k", models: ["model-a"], enabled: true }],
  });

beforeEach(() => {
  kb = resolve(tmpdir(), `prov-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(kb, ".rule-studio"), { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("resolveProvidersConfigFile", () => {
  it("库根有配置时优先用它（设置页/工作台写的位置）", () => {
    writeFileSync(join(kb, ".rule-studio", "providers.json"), providers("bianfeng"), "utf8");
    expect(resolveProvidersConfigFile(kb)).toEqual({ file: join(kb, ".rule-studio", "providers.json"), scope: "workspace" });
    expect(requireProvidersConfig(kb).file).toBe(join(kb, ".rule-studio", "providers.json"));
  });

  it("库根没有时才看用户级；两者都没有就报错并指路设置页", () => {
    const home = join(kb, "home");
    const userData = join(home, "userdata");
    mkdirSync(userData, { recursive: true });
    mkdirSync(join(userData, ".."), { recursive: true });

    const previous = {
      userData: process.env.RULE_STUDIO_USER_DATA,
      userProfile: process.env.USERPROFILE,
      home: process.env.HOME,
    };
    process.env.RULE_STUDIO_USER_DATA = userData;
    process.env.USERPROFILE = home;
    process.env.HOME = home;
    try {
      // 用户级也没有 → 报错（不返回全局兜底模型）
      expect(resolveProvidersConfigFile(kb)).toBeUndefined();
      expect(() => requireProvidersConfig(kb)).toThrowError(/没有找到模型 provider 配置/);
      expect(() => requireProvidersConfig(kb)).toThrowError(/glm-5\.3-flash/);

      // 补上用户级配置 → 用用户级
      writeFileSync(join(userData, "providers.json"), providers("zhipu"), "utf8");
      expect(resolveProvidersConfigFile(kb)).toEqual({ file: join(userData, "providers.json"), scope: "user" });

      // 库根加上后立刻优先库根
      writeFileSync(join(kb, ".rule-studio", "providers.json"), providers("bianfeng"), "utf8");
      expect(resolveProvidersConfigFile(kb)?.scope).toBe("workspace");
    } finally {
      for (const [key, value] of [
        ["RULE_STUDIO_USER_DATA", previous.userData],
        ["USERPROFILE", previous.userProfile],
        ["HOME", previous.home],
      ] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
