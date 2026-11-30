// 规则集的内存结构与校验错误类型。纯类型 + 纯字符串判断，不含 I/O。
import type { RuleMeta } from "../../schema/src/rule.ts";
import type { ConfigItem } from "../../schema/src/config.ts";
import type { UnresolvedEntry } from "../../schema/src/unresolved.ts";

/** 规则集类型。校验与编译只认这个显式值，不看目录位置 */
export type RuleSetKind = "base" | "variant";

export interface LoadedRule {
  meta: RuleMeta;
  body: string;
  file: string;
}

export interface LoadedRuleset {
  dir: string;
  kind: RuleSetKind;
  manifest: Record<string, unknown>;
  config: ConfigItem[];
  configUi: ConfigItem[];
  rules: LoadedRule[];
  unresolved: UnresolvedEntry[];
}

export interface ValidationError {
  file: string;
  path: string;
  message: string;
}

/**
 * 按目录位置推断规则集类型。
 * 过渡期兼容用：仅当调用方没有显式传 kind 时才走这里。
 * 目录迁移到 packages/rulebook/specs/{base,variants} 后应逐步改为全部显式传入。
 */
export function inferRulesetKind(dir: string): RuleSetKind {
  const norm = dir.replaceAll("\\", "/");
  return /(^|\/)variants\//.test(norm) ? "variant" : "base";
}
