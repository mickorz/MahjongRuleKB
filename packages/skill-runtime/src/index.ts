// skill-runtime 公开入口
export {
  SkillMetaError,
  parseSkillFile,
  splitFrontMatter,
  hashBody,
  type ParsedSkillFile,
  type SkillMetaErrorCode,
} from "./schema.ts";

export { catalogFor, namedSkill, rankSkills, terms } from "./catalog.ts";
export { catalogBlock, loadedNote, searchResult, skillBlock } from "./prompt.ts";
export {
  READ_SKILL_RESOURCE_PARAMETERS,
  READ_SKILL_RESOURCE_TOOL_NAME,
  REPORT_SKILL_PROGRESS_PARAMETERS,
  REPORT_SKILL_PROGRESS_TOOL_NAME,
  USE_SKILL_DESCRIPTION,
  USE_SKILL_PARAMETERS,
  USE_SKILL_TOOL_NAME,
  parseUseSkillArgs,
  type ParsedUseSkillArgs,
  type ReadSkillResourceArgs,
  type SkillProgressArgs,
  type UseSkillParseError,
} from "./tool.ts";

export {
  SKILL_LIMITS,
  type LoadedSkill,
  type LoadedSkillRef,
  type SkillDescriptor,
  type SkillProvider,
  type SkillResource,
  type SkillSource,
  type SkillStep,
  type UseSkillArgs,
} from "./types.ts";
