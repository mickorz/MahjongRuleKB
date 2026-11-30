// provider/model 直配解析（替代 model-tiers.json 档位体系）
// 数据文件：<kb>/.rule-studio/providers.json（运行时数据，不入库）
// 纯函数：schema 校验与推导，不碰磁盘与 process；I/O 在 apps/web 与 llm-generator.ts（白名单）
// 原则沿用 model-tiers.ts：解析不到必须告警，不允许静默回退宿主默认
import { z } from "zod";

export const PROVIDERS_PATH = ".rule-studio/providers.json";

export const providerEntrySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    baseUrl: z.string().min(1),
    apiKey: z.string().min(1),
    models: z.array(z.string().min(1)).min(1),
    enabled: z.boolean(),
  })
  .strict();
export type ProviderEntry = z.infer<typeof providerEntrySchema>;

export const providersFileSchema = z
  .object({
    version: z.literal(1),
    /** 缺省取第一个 enabled provider 的第一个 model；格式 provider/model-id */
    default: z.string().min(1).optional(),
    providers: z.array(providerEntrySchema),
  })
  .strict();
export type ProvidersFile = z.infer<typeof providersFileSchema>;

/** POST /api/providers 的请求体 schema：apiKey 允许空串（= 沿用已存值），其余同磁盘 schema */
export const providersFileInputSchema = z
  .object({
    version: z.literal(1),
    default: z.string().min(1).optional(),
    providers: z.array(providerEntrySchema.extend({ apiKey: z.string() })),
  })
  .strict();
export type ProvidersFileInput = z.infer<typeof providersFileInputSchema>;

export interface ProviderModelItem {
  /** provider/model-id */
  key: string;
  /** provider 显示名 · model id；未启用的 provider 追加「（未配置）」 */
  label: string;
  available: boolean;
}

/** 解析 providers.json 文本；结构不符返回 undefined（调用方告警并走兜底链），不抛错 */
export function parseProvidersFile(raw: string): ProvidersFile | undefined {
  try {
    const parsed = providersFileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** 序列化成磁盘格式（保存统一走这里，字段顺序与缩进稳定，diff 友好） */
export function serializeProvidersFile(file: ProvidersFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** 模型串拆成 provider 与 modelId；格式不符即视为非法（不猜） */
export function splitModelString(model: string): { provider: string; modelId: string } | undefined {
  const idx = model.indexOf("/");
  if (idx <= 0 || idx === model.length - 1) return undefined;
  return { provider: model.slice(0, idx), modelId: model.slice(idx + 1) };
}

/** 全部 provider × model 明细；未启用的 provider 保留并标注（前端置灰提示，不隐藏） */
export function listProviderModels(file: ProvidersFile): ProviderModelItem[] {
  return file.providers.flatMap((p) =>
    p.models.map((m) => ({
      key: `${p.id}/${m}`,
      label: `${p.name} · ${m}${p.enabled ? "" : "（未配置）"}`,
      available: p.enabled,
    })),
  );
}

/**
 * 默认模型解析：
 * 1. file.default 必须命中「启用中 provider 的 models 清单」，否则告警并回退；
 * 2. 缺省取第一个 enabled provider 的第一个 model；
 * 3. 一个启用的 provider 都没有 → 只有 warning，调用方必须报错，不静默回退。
 */
export function defaultModelKey(file: ProvidersFile): { key?: string; warning?: string } {
  const firstEnabled = file.providers.find((p) => p.enabled);
  const fallback = firstEnabled ? `${firstEnabled.id}/${firstEnabled.models[0]}` : undefined;
  if (file.default) {
    const split = splitModelString(file.default);
    const provider = split ? file.providers.find((p) => p.id === split.provider && p.enabled) : undefined;
    if (provider && provider.models.includes(split!.modelId)) return { key: file.default };
    return {
      ...(fallback ? { key: fallback } : {}),
      warning: fallback
        ? `default ${file.default} 不指向任何启用中的 provider model，已回退 ${fallback}`
        : `default ${file.default} 不指向任何启用中的 provider model，且没有启用的 provider`,
    };
  }
  if (fallback) return { key: fallback };
  return { warning: "providers.json 没有启用的 provider，无法确定默认模型" };
}

/** 按 model key（provider/model-id）找启用中的 provider 条目；找不到返回 undefined */
export function findEnabledProvider(file: ProvidersFile, modelKey: string): { provider: ProviderEntry; modelId: string } | undefined {
  const split = splitModelString(modelKey);
  if (!split) return undefined;
  const provider = file.providers.find((p) => p.id === split.provider);
  if (!provider || !provider.enabled || !provider.models.includes(split.modelId)) return undefined;
  return { provider, modelId: split.modelId };
}

/** apiKey 脱敏：只留末 4 位（HTTP 响应与日志用，完整值不出服务端） */
export function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 4) return "****";
  return `****${apiKey.slice(-4)}`;
}
