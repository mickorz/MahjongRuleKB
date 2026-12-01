// 真实模型的 ChatClient 实现（OpenAI 兼容 /chat/completions）
//
// 只做协议适配：把 Runtime 的 ChatMessage / tools 转成请求体，
// 把响应里的 tool_calls / content 转回来。业务判断全部留在 Runtime。
import { join } from "node:path";

import { fallbackProviderConfig, loadProvidersConfig, resolveProviderConfig } from "../generate/llm-generator.ts";
import { defaultModelKey, findEnabledProvider, PROVIDERS_PATH, splitModelString } from "../generate/providers.ts";
import type { ChatClient, ChatMessage, ChatResponse, ToolCall } from "./runtime.ts";

export interface ChatModelConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** provider/model-id：用户在界面里选的那一条 */
  modelKey?: string;
  /** 解析过程中的告警（例如走了全局兜底），调用方应展示给用户 */
  warning?: string;
}

export class ChatModelUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatModelUnavailable";
  }
}

/**
 * 单点解析模型：给了 modelKey（provider/model-id）就只解析这一条（不可用即报错，不跨档回退）；
 * 没给按 providers.json 的 default（缺省第一个 enabled × 第一个 model）。
 * providers.json 缺失时走 RULE_STUDIO_LLM_* / ~/.pi/agent/models.json 兑底（存量环境零迁移）。
 */
export function resolveChatModel(
  modelKey?: string,
  options: { kbRoot?: string; providersFile?: string; modelsFile?: string; env?: Record<string, string | undefined> } = {},
): ChatModelConfig {
  const warnings: string[] = [];
  const loaded = loadProvidersConfig(options.kbRoot ?? ".", options.providersFile);
  if (loaded.warning) warnings.push(loaded.warning);

  if (loaded.file) {
    const wanted =
      modelKey ??
      (() => {
        const def = defaultModelKey(loaded.file!);
        if (def.warning) warnings.push(def.warning);
        return def.key;
      })();
    if (wanted) {
      const hit = findEnabledProvider(loaded.file, wanted);
      if (hit) return { baseUrl: hit.provider.baseUrl, apiKey: hit.provider.apiKey, model: hit.modelId, modelKey: wanted };
      throw new ChatModelUnavailable(
        `模型 ${wanted} 未配置或未启用：请到工作台「设置」页检查 provider 配置${warnings.length > 0 ? `（${warnings[0]}）` : ""}`,
      );
    }
    // providers.json 存在但没有启用中的 provider：以它为准（配置了就走设置页），不再落兑底
    throw new ChatModelUnavailable(
      `providers.json 里没有启用中的 provider：请到工作台「设置」页启用或新增${warnings.length > 0 ? `（${warnings[0]}）` : ""}`,
    );
  } else if (modelKey) {
    // 无 providers.json 但显式指定：按 provider 前缀走 env / models.json 兑底
    const split = splitModelString(modelKey);
    if (!split) throw new ChatModelUnavailable(`模型串必须形如 provider/model，实际为 ${modelKey}`);
    let config;
    try {
      config = resolveProviderConfig(split.provider, {
        ...(options.kbRoot ? { providersFile: join(options.kbRoot, PROVIDERS_PATH) } : {}),
        ...(options.providersFile ? { providersFile: options.providersFile } : {}),
        ...(options.modelsFile ? { modelsFile: options.modelsFile } : {}),
        ...(options.env ? { env: options.env } : {}),
      });
    } catch (e) {
      throw new ChatModelUnavailable((e as Error).message);
    }
    return { baseUrl: config.baseUrl, apiKey: config.apiKey, model: split.modelId, modelKey };
  }

  // 无 providers.json 且未指定：兑底 provider 的第一个模型
  //
  // 注意：这是"存量环境零迁移"用的兜底，但**静默走它很危险**——
  // ~/.pi/agent/models.json 里可能是用户在这个项目根本没打算用的 provider
  //（真实踩过：新建工作区没带 providers.json，解析跑成了 glm-5.3-flash）。
  // 所以带上 warning，由调用方展示给用户。
  const fb = fallbackProviderConfig({
    ...(options.modelsFile ? { modelsFile: options.modelsFile } : {}),
    ...(options.env ? { env: options.env } : {}),
  });
  if (fb) {
    const modelId = fb.modelIds[0];
    if (modelId) {
      warnings.push(
        `未配置 ${PROVIDERS_PATH}，正在使用全局兜底模型 ${fb.provider}/${modelId}（来自 ~/.pi/agent/models.json 或环境变量）。` +
          `要固定用某个模型请到工作台「设置」页配置 provider`,
      );
      return {
        baseUrl: fb.baseUrl,
        apiKey: fb.apiKey,
        model: modelId,
        modelKey: `${fb.provider}/${modelId}`,
        warning: warnings.join("；"),
      };
    }
    warnings.push(`兑底 provider ${fb.provider} 没有模型清单，无法确定模型`);
  }
  throw new ChatModelUnavailable(
    `尚未配置任何模型 provider：请打开工作台「设置」页配置${warnings.length > 0 ? `（${warnings[0]}）` : ""}`,
  );
}

interface RawResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{ id?: string; type?: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
}

/** 把响应规整成 Runtime 需要的形状 */
export function toChatResponse(raw: RawResponse): ChatResponse {
  const message = raw.choices?.[0]?.message;
  const toolCalls: ToolCall[] = (message?.tool_calls ?? [])
    .map((call, index) => ({
      id: call.id ?? `call_${index}`,
      type: "function" as const,
      function: {
        name: call.function?.name ?? "",
        arguments: call.function?.arguments ?? "{}",
      },
    }))
    .filter((call) => call.function.name.length > 0);

  const content = message?.content ?? undefined;
  return toolCalls.length > 0 ? { ...(content ? { content } : {}), tool_calls: toolCalls } : { ...(content ? { content } : {}) };
}

export function createChatClient(
  config: ChatModelConfig = resolveChatModel(),
  fetchImpl: typeof fetch = fetch,
): ChatClient & { model: string; modelKey?: string; chatStream?: (input: { messages: ChatMessage[]; tools?: unknown[]; onDelta: (text: string) => void }) => Promise<ChatResponse> } {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  return {
    model: config.model,
    modelKey: config.modelKey,
    /** 流式：正文逐字吐给 onDelta；tool_calls 边到边拼，结束时一次性返回 */
    async chatStream({ messages, tools, onDelta }) {
      const body: Record<string, unknown> = {
        model: config.model,
        temperature: 0.2,
        stream: true,
        messages: messages.map(toWireMessage),
      };
      if (tools && tools.length > 0) {
        body.tools = tools;
        body.tool_choice = "auto";
      }
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        throw new Error(`模型返回 ${res.status}：${text.slice(0, 300)}`);
      }
      const accumulator = createStreamAccumulator();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const SEP = String.fromCharCode(10, 10);
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut = buffer.indexOf(SEP);
        while (cut >= 0) {
          const frame = buffer.slice(0, cut);
          buffer = buffer.slice(cut + SEP.length);
          for (const line of frame.split(String.fromCharCode(10))) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const added = accumulator.push(JSON.parse(payload) as RawStreamChunk);
              if (added) onDelta(added);
            } catch {
              // 分片解析失败就跳过，不让单条坏数据打断整段回答
            }
          }
          cut = buffer.indexOf(SEP);
        }
      }
      return accumulator.finish();
    },
    async chat({ messages, tools }) {
      const body: Record<string, unknown> = {
        model: config.model,
        temperature: 0.2,
        messages: messages.map(toWireMessage),
      };
      if (tools && tools.length > 0) {
        body.tools = tools;
        body.tool_choice = "auto";
      }

      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`模型返回 ${res.status}：${text.slice(0, 300)}`);
      }
      const raw = (await res.json()) as RawResponse;
      return toChatResponse(raw);
    },
  };
}

interface RawStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
}

/** 把 OpenAI 兼容的流式分片拼成完整响应 */
export function createStreamAccumulator() {
  let content = "";
  const calls = new Map<number, { id: string; name: string; args: string }>();
  return {
    push(chunk: RawStreamChunk): string {
      const delta = chunk.choices?.[0]?.delta;
      let added = "";
      if (typeof delta?.content === "string" && delta.content.length > 0) {
        content += delta.content;
        added = delta.content;
      }
      for (const [index, call] of (delta?.tool_calls ?? []).entries()) {
        const slot = call.index ?? index;
        const current = calls.get(slot) ?? { id: call.id ?? `call_${slot}`, name: "", args: "" };
        if (call.id) current.id = call.id;
        if (call.function?.name) current.name += call.function.name;
        if (call.function?.arguments) current.args += call.function.arguments;
        calls.set(slot, current);
      }
      return added;
    },
    finish(): ChatResponse {
      const toolCalls: ToolCall[] = [...calls.values()]
        .filter((call) => call.name.length > 0)
        .map((call) => ({ id: call.id, type: "function" as const, function: { name: call.name, arguments: call.args || "{}" } }));
      return toolCalls.length > 0
        ? { ...(content ? { content } : {}), tool_calls: toolCalls }
        : { ...(content ? { content } : {}) };
    },
    content: () => content,
  };
}

function toWireMessage(message: ChatMessage): Record<string, unknown> {
  if (message.role === "tool") {
    return { role: "tool", tool_call_id: message.tool_call_id, name: message.name, content: message.content ?? "" };
  }
  if (message.role === "assistant" && message.tool_calls?.length) {
    return {
      role: "assistant",
      ...(message.content ? { content: message.content } : {}),
      tool_calls: message.tool_calls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.function.name, arguments: call.function.arguments },
      })),
    };
  }
  return { role: message.role, content: message.content ?? "" };
}
