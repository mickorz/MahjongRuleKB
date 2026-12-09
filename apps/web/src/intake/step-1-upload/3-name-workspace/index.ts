// 1.3 填名称：工作区名与玩法目录名（清洗规则在 shared/name.ts，1.2 也用同一套）。
export const STATUS_KEY = "1.3" as const;

export { sanitizeGameSlug, sanitizeWorkspaceName } from "../../shared/name.ts";
