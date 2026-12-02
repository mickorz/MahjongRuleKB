// providers.json 与 onboarding.json 的磁盘读写（工作台侧唯一入口）
// 分层约束：解析纯函数在 studio-runtime/generate/providers.ts；磁盘 I/O 只允许在 apps/web
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import {
  maskApiKey,
  PROVIDERS_PATH,
  parseProvidersFile,
  providersFileSchema,
  serializeProvidersFile,
  type ProvidersFile,
  type ProvidersFileInput,
} from "../../../packages/studio-runtime/src/generate/providers.ts";

export const ONBOARDING_PATH = ".rule-studio/onboarding.json";
export type OnboardingStatus = "pending" | "completed" | "skipped";

/**
 * providers.json 位置：**用户级固定位置**，与工作区无关。
 * - 桌面端 / 设了 RULE_STUDIO_USER_DATA：<userData>/providers.json
 * - 浏览器直启：<用户主目录>/.rule-studio/providers.json
 * 理由：API key 属于「这个人」，不属于某个知识库；放工作区里会导致切工作区就丢配置
 * （实测踩过：切换后聊天直接 503，因为新工作区没有 providers.json）。
 */
export function providersPath(_kbRoot: string): string {
  const userData = process.env.RULE_STUDIO_USER_DATA;
  return userData ? join(userData, "providers.json") : join(homedir(), ".rule-studio", "providers.json");
}

/**
 * 找 providers.json 的**实际**位置（按读取优先级）：
 * 1. <库根>/.rule-studio/providers.json —— 设置页/库里自带的配置，必须先认；
 * 2. 用户级 RULE_STUDIO_USER_DATA/providers.json 或 ~/.rule-studio/providers.json；
 * 3. 都没有 → undefined。
 *
 * 踩过的坑：只查用户级落点，库里明明配了 bianfeng 却读不到，最终静默落进
 * ~/.pi/agent/models.json 的全局兜底模型（实测 glm-5.3-flash 被当成「成功」）。
 */
export function resolveProvidersConfigFile(kbRoot: string): { file: string; scope: "workspace" | "user" } | undefined {
  const inKb = join(kbRoot, PROVIDERS_PATH);
  if (existsSync(inKb)) return { file: inKb, scope: "workspace" };
  const user = providersPath(kbRoot);
  if (existsSync(user)) return { file: user, scope: "user" };
  const legacy = join(homedir(), ".rule-studio", "providers.json");
  if (existsSync(legacy) && legacy !== user) return { file: legacy, scope: "user" };
  return undefined;
}

/**
 * 取 provider 配置；完全没有时抛错并指路设置页。
 * 所有调用模型的入口（助手、AI 拆解、xspec intake）都用它，避免各自退到全局兜底模型。
 */
export function requireProvidersConfig(kbRoot: string): { file: string; scope: "workspace" | "user" } {
  const resolved = resolveProvidersConfigFile(kbRoot);
  if (resolved) return resolved;
  throw new Error(
    [
      `没有找到模型 provider 配置（已查 ${join(kbRoot, PROVIDERS_PATH)}、${providersPath(kbRoot)}）。`,
      "请打开工作台「设置 → 服务商与模型」配置可用 provider 后重试；",
      "未配置时会退到 ~/.pi/agent/models.json 的全局兜底模型（例如 glm-5.3-flash），结果不可信。",
    ].join(" "),
  );
}
export function loadProvidersRaw(kbRoot: string): ProvidersFile | undefined {
  const file = providersPath(kbRoot);
  if (!existsSync(file)) return undefined;
  return parseProvidersFile(readFileSync(file, "utf8"));
}

export function saveProvidersRaw(kbRoot: string, file: ProvidersFile): void {
  const target = providersPath(kbRoot);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, serializeProvidersFile(file), "utf8");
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
