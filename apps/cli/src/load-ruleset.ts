// 规则集目录加载：读文件、解析 YAML、组装 LoadedRuleset。I/O 只允许出现在 cli/apps 层。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { ruleMetaSchema } from "../../../packages/schema/src/rule.ts";
import { configListSchema, type ConfigItem } from "../../../packages/schema/src/config.ts";
import { unresolvedListSchema, type UnresolvedEntry } from "../../../packages/schema/src/unresolved.ts";
import { splitFrontMatter } from "../../../packages/compiler/src/front-matter.ts";
import { inferRulesetKind, type LoadedRule, type LoadedRuleset, type RuleSetKind } from "../../../packages/compiler/src/types.ts";

/** 递归找 .md 文件，跳过非规则卡文件 */
function walkMd(dir: string): string[] {
  const out: string[] = [];
  const skip = new Set(["coverage.md", "README.md"]);
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walkMd(p));
    else if (name.endsWith(".md") && !skip.has(name)) out.push(p);
  }
  return out;
}

/** 列出变体目录名（I/O 归 cli 层，供通用变体入口给出友好错误） */
export function listVariantNames(variantsDir: string): string[] {
  try {
    return readdirSync(variantsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/** 变体目录是否有 manifest（I/O 归 cli 层） */
export function variantExists(variantDir: string): boolean {
  return statSync(join(variantDir, "manifest.yaml"), { throwIfNoEntry: false })?.isFile() === true;
}

/** 加载一个规则集目录（kind 省略时按目录位置推断） */
export function loadRuleset(dir: string, kind: RuleSetKind = inferRulesetKind(dir)): LoadedRuleset {
  const manifestFile = join(dir, "manifest.yaml");
  const manifest = parseYaml(readFileSync(manifestFile, "utf8"));
  const configFile = join(dir, "config.yaml");
  const config = configListSchema.parse(parseYaml(readFileSync(configFile, "utf8")));
  let configUi: ConfigItem[] = [];
  try {
    configUi = configListSchema.parse(parseYaml(readFileSync(join(dir, "config.ui.yaml"), "utf8")));
  } catch {
    // 可选
  }
  const rules: LoadedRule[] = [];
  for (const file of walkMd(dir).sort()) {
    const { meta, body } = splitFrontMatter(readFileSync(file, "utf8"));
    rules.push({ meta: ruleMetaSchema.parse(meta), body, file });
  }
  let unresolved: UnresolvedEntry[] = [];
  const unresolvedFile = join(dir, "unresolved.yaml");
  try {
    unresolved = unresolvedListSchema.parse(parseYaml(readFileSync(unresolvedFile, "utf8")));
  } catch (error) {
    // 文件不存在时才按可选处理；文件存在但格式错误必须暴露。
    if (statSync(unresolvedFile, { throwIfNoEntry: false })) throw error;
  }
  return { dir, kind, manifest, config, configUi, rules, unresolved };
}
