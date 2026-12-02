// Skill Runtime 公共契约（纯类型 + 纯函数，不碰磁盘）
//
// 边界：
// - Skill 是「怎么做这类活」的 Markdown 指令，不是权限；requires 只用于预检，不授予工具；
// - 目录扫描与文件读取由调用方注入的 SkillProvider 负责（apps/* 实现）；
// - 正文与资源大小、同时加载数量的上限都在这里定义，Runtime 与界面共用同一份口径。

export type SkillSource = "builtin" | "workspace";

export interface SkillStep {
  id: string;
  title: string;
}

export interface SkillDescriptor {
  name: string;
  description: string;
  version: string;
  /** 这份 Skill 假设可用的工具名；只做预检提示，不授权 */
  requires: string[];
  source: SkillSource;
  /** 正文 SHA-256，用于恢复时判断 Skill 是否变化 */
  contentHash: string;
  /** 可选：结构化执行步骤（进度展示用） */
  steps?: SkillStep[];
  /** SKILL.md 所在目录的相对路径（用于可观测性，不含绝对路径） */
  path?: string;
}

export interface LoadedSkill {
  descriptor: SkillDescriptor;
  body: string;
  /** references/ 等附属资源的相对路径 */
  resources: string[];
  loadedAt: string;
}

export interface SkillResource {
  path: string;
  text: string;
}

export interface SkillProvider {
  list(): SkillDescriptor[] | Promise<SkillDescriptor[]>;
  load(name: string): LoadedSkill | null | Promise<LoadedSkill | null>;
  /** 只允许读本 Skill 目录内的相对路径 */
  readResource?(name: string, relativePath: string): SkillResource | Promise<SkillResource>;
}

export interface UseSkillArgs {
  /** 精确加载 */
  name?: string;
  /** 关键词搜索（只返回候选，不加载正文） */
  query?: string;
}

/** 预算：同时保留全文的 Skill 数、单篇正文上限、全部正文合计上限 */
export const SKILL_LIMITS = {
  maxLoaded: 3,
  maxBodyChars: 30 * 1024,
  maxTotalBodyChars: 60 * 1024,
  maxSearches: 3,
  maxResourceChars: 20 * 1024,
  maxCatalogInline: 12,
  maxCatalogCandidates: 8,
} as const;

/** 恢复时对比用的最小引用 */
export interface LoadedSkillRef {
  name: string;
  version: string;
  contentHash: string;
}
