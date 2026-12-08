// Skill Runtime 真实模型冒烟（开发沙盒，人工/本地执行）
//
// 目的：确认「真实 Provider + 真实 use_skill 拦截 + 正文注入」这条链路能跑通。
// 不读写业务工作区：kbRoot 用临时目录，只验证事件与工具调用序列。
//
// 用法（仓库根）：node packages/dev-tools/smoke/skill-smoke.ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createChatClient, resolveChatModel } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";
import { runAssistant, type RuntimeEvent } from "../../../packages/studio-runtime/src/assistant/runtime.ts";
import { createSkillProvider } from "../../../apps/web/src/skills/provider.ts";
import { createWorkspaceTools } from "../../../apps/web/src/workspace-tools.ts";

const root = mkdtempSync(join(tmpdir(), "skill-smoke-"));
try {
  const model = resolveChatModel();
  console.log(`[模型] ${model.modelKey ?? model.model}`);
  const client = createChatClient(model);
  const skills = createSkillProvider({ kbRoot: root });
  console.log(`[Skill] ${skills.list().map((s) => `${s.name} v${s.version}`).join("、")}`);

  const events: RuntimeEvent[] = [];
  const result = await runAssistant(
    { messages: [{ role: "user", content: "用 rule-copilot 这个 Skill 告诉我：回答规则问题时应该遵守哪些约束？" }] },
    {
      client,
      tools: createWorkspaceTools(root),
      skills,
      onEvent: (event) => {
        events.push(event);
        if (event.type.startsWith("skill_")) console.log(`[事件] ${JSON.stringify(event)}`);
      },
      maxRounds: 4,
      maxToolCalls: 6,
    },
  );

  console.log(`[工具] ${result.toolCalls.map((t) => `${t.name}:${t.ok ? "ok" : t.code}`).join(", ") || "(无)"}`);
  console.log(`[加载] ${result.loadedSkills.map((s) => `${s.name}@${s.version}`).join(", ") || "(无)"}`);
  console.log(`[回答] ${result.text.slice(0, 200).replace(/\s+/g, " ")}…`);

  const loaded = result.loadedSkills.some((s) => s.name === "rule-copilot");
  const injected = events.some((event) => event.type === "skill_loaded");
  if (!loaded || !injected) {
    console.error("[失败] 模型没有走 use_skill 加载 rule-copilot");
    process.exitCode = 1;
  } else {
    console.log("[通过] 真实模型按 Skill 目录加载了 rule-copilot");
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}