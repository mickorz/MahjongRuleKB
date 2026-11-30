// 真实模型的 ChatClient 实现（OpenAI 兼容 /chat/completions）
//
// 只做协议适配：把 Runtime 的 ChatMessage / tools 转成请求体，
// 把响应里的 tool_calls / content 转回来。业务判断全部留在 Runtime。
import { resolveProviderConfig } from "../generate/llm-generator.ts";
import { resolveTierModel } from "../generate/model-tiers.ts";
import type { ChatClient, ChatMessage, ChatResponse, ToolCall } from "./runtime.ts";

export interface ChatModelConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 档位名：fast 等（用户可在界面里选） */
  tier?: string;
}

export class ChatModelUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatModelUnavailable";
  }
}

/**
 * 解析模型：给了档位就只用那一档（档位不可用时抛错，由界面提示换档）；
 * 没给档位按 fast → big → ultra 依次尝试。
 */
export function resolveChatModel(preferredTier?: string): ChatModelConfig {
  const warnings: string[] = [];
  const order = preferredTier ? [preferredTier] : ["fast", "big", "ultra"];
  for (const tier of order) {
    const resolved = resolveTierModel(tier);
    if (resolved.warning) warnings.push(resolved.warning);
    const modelString = resolved.model;
    if (!modelString) continue;
    const idx = modelString.indexOf("/");
    if (idx <= 0) continue;
    try {
      const config = resolveProviderConfig(modelString.slice(0, idx));
      if (config.baseUrl && config.apiKey) {
        return { baseUrl: config.baseUrl, apiKey: config.apiKey, model: modelString.slice(idx + 1), tier };
      }
    } catch {
      // 换下一档
    }
  }
  throw new ChatModelUnavailable(warnings[0] ?? "未配置可用模型（RULE_STUDIO_LLM_* 或 ~/.pi/agent/models.json）");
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
): ChatClient & { model: string; tier?: string; chatStream?: (input: { messages: ChatMessage[]; tools?: unknown[]; onDelta: (text: string) => void }) => Promise<ChatResponse> } {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  return {
    model: config.model,
    tier: config.tier,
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
