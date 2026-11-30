// 流式分片累加器验收：OpenAI 兼容的 delta 拼接（正文 + 增量 tool_calls）
import { describe, expect, it } from "vitest";

import { createStreamAccumulator } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";

const delta = (payload: Record<string, unknown>) => ({ choices: [{ delta: payload }] });

describe("createStreamAccumulator", () => {
  it("正文逐片累加，并回调每片新增内容", () => {
    const acc = createStreamAccumulator();
    const added: string[] = [];
    for (const text of ["拖底", "阈值", "是 200"]) added.push(acc.push(delta({ content: text })));
    expect(added).toEqual(["拖底", "阈值", "是 200"]);
    expect(acc.content()).toBe("拖底阈值是 200");
    expect(acc.finish()).toEqual({ content: "拖底阈值是 200" });
  });

  it("tool_calls 分片按 index 拼成完整调用", () => {
    const acc = createStreamAccumulator();
    acc.push(delta({ tool_calls: [{ index: 0, id: "call_1", function: { name: "get_rule", arguments: '{"var' } }] }));
    acc.push(delta({ tool_calls: [{ index: 0, function: { arguments: 'iant":"xiaoshan","id":"XS-R-TUODI"}' } }] }));
    const response = acc.finish();
    expect(response.tool_calls).toHaveLength(1);
    expect(response.tool_calls?.[0]?.function.name).toBe("get_rule");
    expect(JSON.parse(response.tool_calls?.[0]?.function.arguments ?? "{}")).toEqual({
      variant: "xiaoshan",
      id: "XS-R-TUODI",
    });
  });

  it("空分片不产生回调，纯 tool_calls 时不带 content", () => {
    const acc = createStreamAccumulator();
    expect(acc.push(delta({}))).toBe("");
    acc.push(delta({ tool_calls: [{ index: 0, function: { name: "get_config", arguments: "{}" } }] }));
    const response = acc.finish();
    expect(response.content).toBeUndefined();
    expect(response.tool_calls?.[0]?.id).toBe("call_0");
  });
});
