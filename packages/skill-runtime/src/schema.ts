// SKILL.md 解析与校验（纯函数）
//
// 格式（与 OpenWorkBuddy / Pi 的约定一致）：
//   ---
//   name: variant-intake-interview        # kebab-case，必填
//   description: 一句话说明何时使用        # 必填
//   version: 1.0.0                        # 可选
//   requires: [read_file, ask_user_question] # 可选，只做能力预检
//   steps:                                # 可选，进度展示用
//     - id: read-source
//       title: 读取原始资料
//   ---
//   正文……
import { createHash } from "node:crypto";

import { parse as parseYaml } from "yaml";

import type { SkillStep } from "./types.ts";

export type SkillMetaErrorCode =
  | "missing_front_matter"
  | "invalid_yaml"
  | "missing_name"
  | "invalid_name"
  | "missing_description"
  | "invalid_version"
  | "invalid_requires"
  | "invalid_steps";

export class SkillMetaError extends Error {
  readonly code: SkillMetaErrorCode;

  constructor(code: SkillMetaErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "SkillMetaError";
  }
}

export interface ParsedSkillFile {
  name: string;
  description: string;
  version: string;
  requires: string[];
  steps: SkillStep[];
  body: string;
  contentHash: string;
}

const NAME_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const VERSION_PATTERN = /^[0-9]+(\.[0-9]+){0,2}([-+][0-9A-Za-z.-]+)?$/;

export function splitFrontMatter(text: string): { raw: string | null; body: string } {
  const matched = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!matched) return { raw: null, body: text };
  return { raw: matched[1] ?? "", body: matched[2] ?? "" };
}

export function hashBody(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() : undefined;
}

function asSteps(value: unknown): SkillStep[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new SkillMetaError("invalid_steps", "steps 必须是数组");
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new SkillMetaError("invalid_steps", `steps[${index}] 必须是对象`);
    const step = item as Record<string, unknown>;
    const id = asString(step.id);
    const title = asString(step.title);
    if (!id || !NAME_PATTERN.test(id)) throw new SkillMetaError("invalid_steps", `steps[${index}].id 必须是 kebab-case`);
    if (!title) throw new SkillMetaError("invalid_steps", `steps[${index}].title 不能为空`);
    return { id, title };
  });
}

/** 解析并严格校验 SKILL.md；任何不合规都抛错，不做「猜着修」 */
export function parseSkillFile(text: string): ParsedSkillFile {
  const { raw, body } = splitFrontMatter(String(text ?? ""));
  if (raw === null) throw new SkillMetaError("missing_front_matter", "缺少 YAML front matter");

  let meta: unknown;
  try {
    meta = parseYaml(raw);
  } catch (error) {
    throw new SkillMetaError("invalid_yaml", `front matter 不是合法 YAML：${(error as Error).message}`);
  }
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    throw new SkillMetaError("invalid_yaml", "front matter 必须是对象");
  }

  const record = meta as Record<string, unknown>;
  const name = asString(record.name);
  if (!name) throw new SkillMetaError("missing_name", "缺少 name");
  if (!NAME_PATTERN.test(name)) throw new SkillMetaError("invalid_name", `name 必须是 kebab-case：${name}`);

  const description = asString(record.description);
  if (!description) throw new SkillMetaError("missing_description", "缺少 description");

  const version = asString(record.version) ?? "0.0.0";
  if (!VERSION_PATTERN.test(version)) throw new SkillMetaError("invalid_version", `version 不合法：${version}`);

  const requires: string[] = [];
  if (record.requires !== undefined && record.requires !== null) {
    if (!Array.isArray(record.requires)) throw new SkillMetaError("invalid_requires", "requires 必须是字符串数组");
    for (const item of record.requires) {
      const tool = asString(item);
      if (!tool || !TOOL_NAME_PATTERN.test(tool)) {
        throw new SkillMetaError("invalid_requires", `requires 里有不合法的工具名：${String(item)}`);
      }
      requires.push(tool);
    }
  }

  return {
    name,
    description,
    version,
    requires,
    steps: asSteps(record.steps),
    body,
    contentHash: hashBody(body),
  };
}
