// 1.2 的提示词与口径：技能正文、差异规则、原文预览上限。
//
// 技能/口径缺失时降级为内置要点，不阻断推荐——技能是加分项，不是前置条件。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** 技能与知识库在工作区里的位置（import-xspec 拷进来的） */
export const BASELINE_SKILL_PATH = ".opencode/skills/xspec-structure-diff/1-diff-baseline-skill/SKILL.md";
export const DIFF_RULES_PATH = ".opencode/skills/xspec-structure-diff/references/rules.md";
export const KNOWLEDGE_DIR = "knowledge";

/** 模型只看原文前 4000 字：够判断同源，再多也只是烧 token */
export const MAX_DOC_PREVIEW = 4000;

function readOptional(root: string, logical: string, maxChars: number): string {
  const file = join(root, logical);
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n…（已截断）` : text;
}

/** 技能与口径：读到就用原文，缺了就降级为内置要点（不阻断推荐） */
function readOptionalSafe(root: string, kind: "skill" | "rules"): string {
  const logical = kind === "skill" ? BASELINE_SKILL_PATH : DIFF_RULES_PATH;
  const text = readOptional(root, logical, 6000);
  if (text) return text;
  return kind === "skill"
    ? "只推荐一个基线：能明确继承某份已有差异库时推荐它（并沿 index.md 逐层向上到全文基线）；否则推荐全文基线。不得仅凭玩法名/文件名相同就认为同源。不猜、不写产物。"
    : "只写一小局打牌范围；包厢/框架不写；与基线结果相同的不写。";
}

export function systemPrompt(root: string): string {
  return [
    "你在给一份「麻将玩法差异文档」推荐基线知识库。严格按下面的技能规则执行，不要自由发挥。",
    "",
    "## 技能规则（1-diff-baseline-skill 正文）",
    readOptionalSafe(root, "skill"),
    "",
    "## 差异口径（references/rules.md）",
    readOptionalSafe(root, "rules"),
  ]
    .join("\n")
    .trim();
}
