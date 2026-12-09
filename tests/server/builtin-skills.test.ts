// 内置 Skill 验收（P1-12）：能被发现、解析，且 requires 与真实工具集对齐
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { createSkillProvider } from "../../apps/web/src/skills/provider.ts";
import { createWorkspaceTools } from "../../apps/web/src/workspace-tools.ts";
import { ASK_TOOL_SPEC, READ_ONLY_TOOLS } from "../../packages/studio-runtime/src/assistant/tools.ts";
import { createIntakeTools } from "../../apps/web/src/intake/tools.ts";

const REPO = resolve(process.cwd());
const provider = () =>
  createSkillProvider({ kbRoot: join(REPO, ".rule-studio-empty"), builtinDir: join(REPO, "skills"), warn: () => {} });

describe("内置 Skill", () => {
  it("rule-copilot 与 variant-intake-interview 都能被发现", () => {
    const names = provider().list().map((s) => s.name);
    expect(names).toContain("rule-copilot");
    expect(names).toContain("variant-intake-interview");
  });

  it("rule-copilot 的 requires 与规则阶段工具集兼容（当前为空）", () => {
    const skill = provider().load("rule-copilot");
    const available = new Set([...READ_ONLY_TOOLS.map((t) => t.name), ...createWorkspaceTools(REPO).map((t) => t.name), ASK_TOOL_SPEC.name]);
    expect(skill!.descriptor.requires.filter((tool) => !available.has(tool))).toEqual([]);
  });

  it("variant-intake-interview 的 requires 与 Intake 阶段工具集对齐", () => {
    const skill = provider().load("variant-intake-interview");
    const available = new Set([
      ...createIntakeTools(REPO, "xiaoshan").map((t) => t.name),
      ...createWorkspaceTools(REPO).map((t) => t.name),
      ASK_TOOL_SPEC.name,
    ]);
    expect(skill!.descriptor.requires.filter((tool) => !available.has(tool))).toEqual([]);
    expect(skill!.descriptor.steps?.map((s) => s.id)).toEqual([
      "read-source",
      "extract-requirements",
      "match-base",
      "check-coverage",
      "interview",
      "decision-draft",
    ]);
    // 正文必须写清「不自行裁决 / 不直接写正式规则」
    expect(skill!.body).toContain("不得自行确定未知规则");
    expect(skill!.body).toContain("Proposal");
  });
});
