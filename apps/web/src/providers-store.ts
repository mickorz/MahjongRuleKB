// providers.json 与 onboarding.json 的磁盘读写（工作台侧唯一入口）
// 分层约束：解析纯函数在 studio-runtime/generate/providers.ts；磁盘 I/O 只允许在 apps/web
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  maskApiKey,
  parseProvidersFile,
  providersFileSchema,
  serializeProvidersFile,
  type ProvidersFile,
  type ProvidersFileInput,
} from "../../../packages/studio-runtime/src/generate/providers.ts";

export const ONBOARDING_PATH = ".rule-studio/onboarding.json";
export type OnboardingStatus = "pending" | "completed" | "skipped";

export function loadProvidersRaw(kbRoot: string): ProvidersFile | undefined {
  const file = join(kbRoot, ".rule-studio", "providers.json");
  if (!existsSync(file)) return undefined;
  return parseProvidersFile(readFileSync(file, "utf8"));
}

export function saveProvidersRaw(kbRoot: string, file: ProvidersFile): void {
  const dir = join(kbRoot, ".rule-studio");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "providers.json"), serializeProvidersFile(file), "utf8");
}

/** GET 视图：apiKey 脱敏为末 4 位，完整值不出服务端 */
export function providersView(file: ProvidersFile): Array<{ id: string; name: string; baseUrl: string; apiKeyMasked: string; models: string[]; enabled: boolean }> {
  return file.providers.map((p) => ({
    id: p.id,
    name: p.name,
    baseUrl: p.baseUrl,
    apiKeyMasked: maskApiKey(p.apiKey),
    models: p.models,
    enabled: p.enabled,
  }));
}

/**
 * POST 保存的合并规则：apiKey 留空 = 沿用现有同 id 条目的 key（完整 key 永不回显、永不回传）。
 * 新增 provider 且 key 为空 → 报错；合并后重新过 schema，不过即报错。
 */
export function mergeProviders(existing: ProvidersFile | undefined, incoming: ProvidersFileInput): { file?: ProvidersFile; error?: string } {
  const merged = {
    version: 1 as const,
    ...(incoming.default ? { default: incoming.default } : {}),
    providers: incoming.providers.map((p) => {
      if (p.apiKey !== "") return p;
      const prior = existing?.providers.find((x) => x.id === p.id);
      return { ...p, apiKey: prior?.apiKey ?? "" };
    }),
  };
  const checked = providersFileSchema.safeParse(merged);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    // path 形如 ["providers", 1, "apiKey"]：第二段是数组下标，用它找具体哪个 provider
    const idx = typeof issue.path[1] === "number" ? issue.path[1] : -1;
    const id = idx >= 0 ? incoming.providers[idx]?.id : "";
    return { error: id ? `服务商 ${id} 的配置不完整：${issue.path.join(".")} ${issue.message}` : `配置不完整：${issue.path.join(".")} ${issue.message}` };
  }
  return { file: checked.data };
}

export function loadOnboarding(kbRoot: string): OnboardingStatus {
  const file = join(kbRoot, ONBOARDING_PATH);
  if (!existsSync(file)) return "pending";
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { status?: string };
    return raw.status === "completed" || raw.status === "skipped" ? raw.status : "pending";
  } catch {
    return "pending";
  }
}

export function saveOnboarding(kbRoot: string, status: OnboardingStatus): void {
  const dir = join(kbRoot, ".rule-studio");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "onboarding.json"), `${JSON.stringify({ version: 1, status }, null, 2)}\n`, "utf8");
}

/** onboarding 判定：无任何启用中的 provider 且未跳过 → 弹引导 */
export function onboardingState(kbRoot: string): { status: OnboardingStatus; providersConfigured: boolean } {
  const file = loadProvidersRaw(kbRoot);
  const providersConfigured = (file?.providers ?? []).some((p) => p.enabled);
  return { status: loadOnboarding(kbRoot), providersConfigured };
}
