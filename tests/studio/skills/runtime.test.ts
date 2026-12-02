// P0-07 验收：use_skill 拦截、正文注入、预算与能力预检
import { describe, expect, it } from "vitest";

import { runAssistant, type ChatClient, type ChatMessage, type ChatResponse, type RuntimeEvent } from "../../../packages/studio-runtime/src/assistant/runtime.ts";
import type { ToolSpec } from "../../../packages/studio-runtime/src/assistant/tools.ts";
import { SKILL_LIMITS, type LoadedSkill, type SkillDescriptor, type SkillProvider } from "../../../packages/skill-runtime/src/index.ts";

const skill = (name: string, body: string, requires: string[] = []): LoadedSkill => ({
  descriptor: {
    name,
    description: `${name} 的说明`,
    version: "1.0.0",
    requires,
    source: "builtin",
    contentHash: `hash-${name}`,
  },
  body,
  resources: [],
  loadedAt: new Date().toISOString(),
});

const provider = (skills: LoadedSkill[]): SkillProvider => ({
  list: () => skills.map((s) => s.descriptor),
  load: (name) => skills.find((s) => s.descriptor.name === name) ?? null,
});

const echoTool: ToolSpec = {
  name: "search_rules",
  description: "测试用只读工具",
  parameters: { type: "object", properties: {}, additionalProperties: true },
  maxCallsPerTool: 3,
  run: () => ({ ok: true, data: { ids: [] }, context: undefined as never, citations: [] }),
};

interface Capture {
  client: ChatClient;
  systems: string[];
  toolNames: string[][];
}

/** 按脚本依次返回响应，同时记录每次请求的 system 文本与工具名 */
const scripted = (responses: ChatResponse[]): Capture => {
  let index = 0;
  const capture: Capture = {
    systems: [],
    toolNames: [],
    client: {
      async chat({ messages, tools }) {
        capture.systems.push(String(messages.find((m: ChatMessage) => m.role === "system")?.content ?? ""));
        capture.toolNames.push((tools ?? []).map((t) => (t as { function: { name: string } }).function.name));
        const response = responses[Math.min(index, responses.length - 1)]!;
        index += 1;
        return response;
      },
    },
  };
  return capture;
};

const useSkill = (args: unknown, id = "s1"): ChatResponse => ({
  tool_calls: [{ id, function: { name: "use_skill", arguments: JSON.stringify(args) } }],
});

describe("use_skill 动态加载", () => {
  it("加载后下一轮 system 含正文，回执不重复正文，结果带 Skill 引用", async () => {
    const capture = scripted([
      useSkill({ name: "rule-copilot" }),
      { content: "按 Skill 规范完成。\n```json\n{\"claims\":[]}\n```" },
    ]);
    const events: RuntimeEvent[] = [];
    const result = await runAssistant(
      { messages: [{ role: "user", content: "用 rule-copilot 解释规则" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([skill("rule-copilot", "## 执行规范\n必须先查规则卡。")]),
        onEvent: (event) => events.push(event),
      },
    );

    // 第一轮：目录可见 + use_skill 工具已暴露
    expect(capture.systems[0]).toContain("## 可用 Skill");
    expect(capture.systems[0]).not.toContain("必须先查规则卡");
    expect(capture.toolNames[0]).toContain("use_skill");
    // 第二轮：正文已挂进 system
    expect(capture.systems[1]).toContain("必须先查规则卡");
    expect(capture.systems[1]).toContain("### Skill：rule-copilot");

    expect(result.loadedSkills).toEqual([{ name: "rule-copilot", version: "1.0.0", contentHash: "hash-rule-copilot" }]);
    expect(result.toolCalls.map((t) => t.name)).toEqual(["use_skill"]);
    expect(events.some((e) => e.type === "skill_loaded" && e.name === "rule-copilot")).toBe(true);
    // tool result 只回执，不塞正文
    expect(result.text).toContain("按 Skill 规范完成");
  });

  it("query 只搜索候选，不加载正文", async () => {
    const capture = scripted([useSkill({ query: "覆盖检查" }), { content: "先看看候选。\n```json\n{\"claims\":[]}\n```" }]);
    const result = await runAssistant(
      { messages: [{ role: "user", content: "有没有覆盖检查的 Skill" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([skill("coverage-audit", "覆盖检查正文"), skill("rule-copilot", "规则查询正文")]),
      },
    );
    expect(result.loadedSkills).toEqual([]);
    expect(result.toolCalls[0]!.ok).toBe(true);
    expect(capture.systems[1]).not.toContain("覆盖检查正文");
  });

  it("未知 Skill / 参数错误 / requires 缺工具都不加载，也不中断", async () => {
    const cases: Array<{ args: unknown; code: string }> = [
      { args: { name: "not-exist" }, code: "skill_not_found" },
      { args: { name: "a", query: "b" }, code: "both" },
      { args: { name: "needs-shell" }, code: "skill_requires_missing" },
    ];
    for (const item of cases) {
      const capture = scripted([useSkill(item.args), { content: "改走别的路径。\n```json\n{\"claims\":[]}\n```" }]);
      const result = await runAssistant(
        { messages: [{ role: "user", content: "试试" }] },
        {
          client: capture.client,
          tools: [echoTool],
          skills: provider([skill("needs-shell", "需要 shell", ["run_shell"])]),
        },
      );
      expect(result.toolCalls[0]!.ok).toBe(false);
      expect(result.toolCalls[0]!.code).toBe(item.code);
      expect(result.loadedSkills).toEqual([]);
      expect(result.text).toContain("改走别的路径");
    }
  });

  it("requires 全部就绪时可以加载", async () => {
    const capture = scripted([useSkill({ name: "needs-search" }), { content: "ok\n```json\n{\"claims\":[]}\n```" }]);
    const result = await runAssistant(
      { messages: [{ role: "user", content: "查" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([skill("needs-search", "正文", ["search_rules"])]),
      },
    );
    expect(result.toolCalls[0]!.ok).toBe(true);
    expect(result.loadedSkills).toHaveLength(1);
  });

  it("重复加载不重复占位，超上限与超正文预算被拒", async () => {
    const big = "x".repeat(SKILL_LIMITS.maxBodyChars + 1);
    const capture = scripted([
      useSkill({ name: "s1" }, "c1"),
      useSkill({ name: "s1" }, "c2"), // 重复：回执成功但不新增
      useSkill({ name: "s2" }, "c3"),
      useSkill({ name: "s3" }, "c4"),
      useSkill({ name: "s4" }, "c5"), // 超过 maxLoaded=3
      useSkill({ name: "huge" }, "c6"),
      { content: "收口\n```json\n{\"claims\":[]}\n```" },
    ]);
    const result = await runAssistant(
      { messages: [{ role: "user", content: "加载多个" }] },
      {
        client: capture.client,
        maxRounds: 10,
        maxToolCalls: 20,
        tools: [echoTool],
        skills: provider([
          skill("s1", "正文一"),
          skill("s2", "正文二"),
          skill("s3", "正文三"),
          skill("s4", "正文四"),
          skill("huge", big),
        ]),
      },
    );
    expect(result.loadedSkills.map((s) => s.name)).toEqual(["s1", "s2", "s3"]);
    const codes = result.toolCalls.map((t) => t.code ?? "ok");
    expect(codes).toEqual(["ok", "ok", "ok", "ok", "skill_load_limit", "skill_too_large", ]);
  });

  it("每轮模型请求都发 llm_request_started / completed（含耗时与工具数）", async () => {
    const capture = scripted([useSkill({ name: "rule-copilot" }), { content: "好，按规范完成。" }]);
    const llm: RuntimeEvent[] = [];
    await runAssistant(
      { messages: [{ role: "user", content: "查" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([skill("rule-copilot", "正文")]),
        onEvent: (event) => {
          if (event.type === "llm_request_started" || event.type === "llm_request_completed") llm.push(event);
        },
      },
    );
    expect(llm.filter((e) => e.type === "llm_request_started")).toHaveLength(2);
    const completed = llm.filter((e) => e.type === "llm_request_completed") as Array<{ ms: number; toolCalls: number }>;
    expect(completed).toHaveLength(2);
    expect(completed[0]!.toolCalls).toBe(1);
    expect(completed[1]!.toolCalls).toBe(0);
    expect(completed.every((e) => typeof e.ms === "number")).toBe(true);
  });

  it("没有注入 SkillProvider 时模型看不到 use_skill", async () => {
    const capture = scripted([{ content: "直接回答。\n```json\n{\"claims\":[]}\n```" }]);
    await runAssistant({ messages: [{ role: "user", content: "你好" }] }, { client: capture.client, tools: [echoTool] });
    expect(capture.toolNames[0]).not.toContain("use_skill");
    expect(capture.systems[0]).not.toContain("## 可用 Skill");
  });
});

describe("进度上报与恢复", () => {
  const stepped = (): LoadedSkill => {
    const base = skill("variant-intake-interview", "正文");
    return { ...base, descriptor: { ...base.descriptor, steps: [{ id: "read-source", title: "读取原始资料" }] } };
  };

  it("report_skill_progress 只对已加载且声明 steps 的 Skill 生效", async () => {
    const capture = scripted([
      {
        tool_calls: [
          { id: "c1", function: { name: "use_skill", arguments: JSON.stringify({ name: "variant-intake-interview" }) } },
        ],
      },
      {
        tool_calls: [
          {
            id: "c2",
            function: {
              name: "report_skill_progress",
              arguments: JSON.stringify({ name: "variant-intake-interview", step_id: "read-source", status: "started" }),
            },
          },
          {
            id: "c3",
            function: {
              name: "report_skill_progress",
              arguments: JSON.stringify({ name: "variant-intake-interview", step_id: "nope", status: "completed" }),
            },
          },
        ],
      },
      { content: "完成。\n```json\n{\"claims\":[]}\n```" },
    ]);
    const steps: RuntimeEvent[] = [];
    const result = await runAssistant(
      { messages: [{ role: "user", content: "按 skill 走" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([stepped()]),
        onEvent: (event) => {
          if (event.type === "skill_step") steps.push(event);
        },
      },
    );
    expect(result.toolCalls.map((t) => t.code ?? "ok")).toEqual(["ok", "ok", "invalid_params"]);
    expect(steps).toEqual([
      { type: "skill_step", name: "variant-intake-interview", stepId: "read-source", status: "started", title: "读取原始资料" },
    ]);
  });

  it("恢复时按快照重新加载 Skill，正文回到 system", async () => {
    const capture = scripted([{ content: "继续。\n```json\n{\"claims\":[]}\n```" }]);
    const result = await runAssistant(
      { messages: [] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: provider([skill("rule-copilot", "## 恢复后的正文")]),
        resumeMessages: [
          { role: "system", content: "系统提示" },
          { role: "user", content: "用 rule-copilot 解释" },
        ],
        resumeSkills: [{ name: "rule-copilot", version: "1.0.0", contentHash: "hash-rule-copilot" }],
      },
    );
    expect(capture.systems[0]).toContain("## 恢复后的正文");
    expect(result.loadedSkills).toEqual([{ name: "rule-copilot", version: "1.0.0", contentHash: "hash-rule-copilot" }]);
  });

  it("Skill 在暂停期间变了：恢复显式失败，不静默用新版本", async () => {
    const capture = scripted([{ content: "不该走到这" }]);
    await expect(
      runAssistant(
        { messages: [] },
        {
          client: capture.client,
          tools: [echoTool],
          skills: provider([skill("rule-copilot", "新正文")]),
          resumeMessages: [{ role: "system", content: "s" }],
          resumeSkills: [{ name: "rule-copilot", version: "1.0.0", contentHash: "old-hash" }],
        },
      ),
    ).rejects.toThrowError(/在暂停期间发生变化/);

    const missing = scripted([{ content: "也不该走到这" }]);
    await expect(
      runAssistant(
        { messages: [] },
        {
          client: missing.client,
          tools: [echoTool],
          skills: provider([]),
          resumeMessages: [{ role: "system", content: "s" }],
          resumeSkills: [{ name: "gone", version: "1.0.0", contentHash: "h" }],
        },
      ),
    ).rejects.toThrowError(/已不存在/);
  });
});

describe("Skill 资源读取（P1-11）", () => {
  const withResource = (): SkillProvider => ({
    list: () => [skill("rule-copilot", "正文").descriptor],
    load: (name) => (name === "rule-copilot" ? skill("rule-copilot", "正文") : null),
    readResource: (name, path) => {
      if (name !== "rule-copilot" || path !== "references/checklist.md") throw new Error(`资源不存在：${path}`);
      return { path, text: "检查清单内容" };
    },
  });

  it("已加载 Skill 可读自己的资源，并产生 skill_resource_read 事件", async () => {
    const capture = scripted([
      useSkill({ name: "rule-copilot" }, "c1"),
      {
        tool_calls: [
          {
            id: "c2",
            function: { name: "read_skill_resource", arguments: JSON.stringify({ skill: "rule-copilot", path: "references/checklist.md" }) },
          },
        ],
      },
      { content: "读完资源。\n```json\n{\"claims\":[]}\n```" },
    ]);
    const reads: RuntimeEvent[] = [];
    const result = await runAssistant(
      { messages: [{ role: "user", content: "按 skill 走" }] },
      {
        client: capture.client,
        tools: [echoTool],
        skills: withResource(),
        onEvent: (event) => {
          if (event.type === "skill_resource_read") reads.push(event);
        },
      },
    );
    expect(result.toolCalls.map((t) => t.code ?? "ok")).toEqual(["ok", "ok"]);
    expect(reads).toEqual([{ type: "skill_resource_read", name: "rule-copilot", path: "references/checklist.md", chars: 6 }]);
  });

  it("未加载或读取失败都不放行", async () => {
    const capture = scripted([
      {
        tool_calls: [
          {
            id: "c1",
            function: { name: "read_skill_resource", arguments: JSON.stringify({ skill: "rule-copilot", path: "references/checklist.md" }) },
          },
        ],
      },
      useSkill({ name: "rule-copilot" }, "c2"),
      {
        tool_calls: [
          { id: "c3", function: { name: "read_skill_resource", arguments: JSON.stringify({ skill: "rule-copilot", path: "../secret.md" }) } },
        ],
      },
      { content: "结束。\n```json\n{\"claims\":[]}\n```" },
    ]);
    const result = await runAssistant(
      { messages: [{ role: "user", content: "试试" }] },
      { client: capture.client, tools: [echoTool], skills: withResource() },
    );
    expect(result.toolCalls.map((t) => t.code ?? "ok")).toEqual(["invalid_params", "ok", "skill_resource_failed"]);
  });
});
