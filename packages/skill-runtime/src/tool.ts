// use_skill 工具定义（模型可见）与参数解析
export const USE_SKILL_TOOL_NAME = "use_skill";

export const USE_SKILL_DESCRIPTION =
  "加载某个 Skill 的完整执行规范，或按关键词搜索本机 Skill 列表（搜索只返回名称和简介）。" +
  "任务匹配某个 Skill 时先加载它再照做；name 与 query 只能给一个。";

export const USE_SKILL_PARAMETERS = {
  type: "object",
  properties: {
    name: { type: "string", description: "要加载的 Skill 准确名称（kebab-case）" },
    query: { type: "string", description: "按关键词搜索 Skill；只返回候选，不加载正文" },
  },
  required: [],
  additionalProperties: false,
} as const;

export interface ParsedUseSkillArgs {
  name?: string;
  query?: string;
}

export type UseSkillParseError = "invalid_args" | "both" | "neither";

export function parseUseSkillArgs(input: unknown): { ok: true; args: ParsedUseSkillArgs } | { ok: false; code: UseSkillParseError; message: string } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, code: "invalid_args", message: "参数必须是对象" };
  }
  const record = input as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const query = typeof record.query === "string" ? record.query.trim() : "";
  const extra = Object.keys(record).filter((key) => key !== "name" && key !== "query");
  if (extra.length > 0) return { ok: false, code: "invalid_args", message: `不认识的参数：${extra.join(", ")}` };
  if (name && query) return { ok: false, code: "both", message: "name 与 query 只能给一个" };
  if (!name && !query) return { ok: false, code: "neither", message: "必须给 name（加载）或 query（搜索）" };
  return { ok: true, args: { ...(name ? { name } : {}), ...(query ? { query } : {}) } };
}

/* ---------------- 进度上报（P0-08） ---------------- */

export const REPORT_SKILL_PROGRESS_TOOL_NAME = "report_skill_progress";

export const REPORT_SKILL_PROGRESS_PARAMETERS = {
  type: "object",
  properties: {
    name: { type: "string", description: "Skill 名称（必须已加载）" },
    step_id: { type: "string", description: "Skill front matter 里 steps 的 id" },
    status: { type: "string", enum: ["started", "completed", "failed"] },
  },
  required: ["name", "step_id", "status"],
  additionalProperties: false,
} as const;

export interface SkillProgressArgs {
  name: string;
  step_id: string;
  status: "started" | "completed" | "failed";
}

/* ---------------- 资源读取（P1-11） ---------------- */

export const READ_SKILL_RESOURCE_TOOL_NAME = "read_skill_resource";

export const READ_SKILL_RESOURCE_PARAMETERS = {
  type: "object",
  properties: {
    skill: { type: "string", description: "Skill 名称（必须已用 use_skill 加载）" },
    path: { type: "string", description: "该 Skill 目录内的相对路径，例如 references/checklist.md" },
  },
  required: ["skill", "path"],
  additionalProperties: false,
} as const;

export interface ReadSkillResourceArgs {
  skill: string;
  path: string;
}
