// 规则集结构校验入口。
// 用法：node apps/cli/src/validate.ts [规则集目录] [--kind base|variant]
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_BASE_DIR } from "../../../packages/compiler/src/paths.ts";
import { resolveWorkspaceRoot } from "./workspace-root.ts";
import { inferRulesetKind, type RuleSetKind } from "../../../packages/compiler/src/types.ts";
import { validateRuleset } from "../../../packages/compiler/src/validate.ts";
import { loadRuleset } from "./load-ruleset.ts";

// 直接运行时执行（argv[1] 是本文件路径）
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const kindFlag = args.indexOf("--kind");
  const explicitKind = kindFlag >= 0 ? (args[kindFlag + 1] as RuleSetKind | undefined) : undefined;
  if (explicitKind && explicitKind !== "base" && explicitKind !== "variant") {
    console.error(`--kind 只能是 base 或 variant，收到：${explicitKind}`);
    process.exit(2);
  }
  const root = resolveWorkspaceRoot();
  const targetRel = args.find((a, i) => !a.startsWith("--") && i !== (kindFlag >= 0 ? kindFlag + 1 : -1)) ?? DEFAULT_BASE_DIR;
  const target = join(root, targetRel);
  const kind = explicitKind ?? inferRulesetKind(targetRel);
  const rs = loadRuleset(target, kind);
  const base = kind === "variant" ? loadRuleset(DEFAULT_BASE_DIR, "base") : undefined;
  const errs = validateRuleset(rs, base, { fileExists: existsSync });
  if (errs.length === 0) {
    console.log(`[通过] ${target}（${kind}）：${rs.rules.length} 张卡，${rs.config.length} 项玩法配置，${rs.configUi.length} 项界面配置`);
  } else {
    console.error(`[失败] ${target}（${kind}）：${errs.length} 处错误`);
    for (const e of errs) console.error(`  ${e.file}  ${e.path}  ${e.message}`);
    process.exit(1);
  }
}
