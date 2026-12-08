// 口径核对：技能与知识库应已在工作区里（新建工作区时导入），分析只读工作区
import { readdirSync } from "node:fs";
import { join } from "node:path";

import {
  buildKnowledgeCardsBrief,
  loadClarifySkill,
  missingClarifyAssets,
  prepareClarifyBasis,
  readClarifyConfig,
  readClarifyRules,
} from "../../../apps/web/src/xspec-intake/clarify.ts";
import { collectStages, systemPrompt } from "../../../apps/web/src/xspec-intake/ai.ts";

const kbRoot = process.env.RULE_STUDIO_WORKSPACE;
if (!kbRoot) {
  console.error("需要 RULE_STUDIO_WORKSPACE 指向工作区（技能与知识库在工作区内）");
  process.exit(2);
}

const missing = missingClarifyAssets(kbRoot);
if (missing.length > 0) {
  console.error(`工作区缺口径资产：${missing.join("、")}`);
  console.error("导入：node apps/cli/src/import-xspec.ts --to <工作区> --from <xc-spec-clarify 根>");
  process.exit(1);
}

const basis = prepareClarifyBasis({ kbRoot });
const skill = loadClarifySkill(basis.root, "atoms").skill;
const rules = readClarifyRules(basis.root);
const knowledge = buildKnowledgeCardsBrief(basis.root, "杭州麻将");
const stages = collectStages(basis.root, "杭州麻将");
const prompt = systemPrompt(stages, {
  ...(skill ? { skill } : {}),
  ...(rules.text ? { rules: rules.text } : {}),
  ...(knowledge.text ? { knowledge: knowledge.text } : {}),
});

console.log("工作区:", basis.root);
console.log("来源记录:", JSON.stringify(readClarifyConfig(basis.root)));
console.log(`口径: ${basis.files} 文件 · hash ${basis.contentHash.slice(0, 12)}`);
console.log("技能:", skill?.name, `${skill?.body.length ?? 0} 字`);
console.log("rules:", `${rules.text?.length ?? 0} 字 | 基座卡片:`, knowledge.text.split("\n").filter((l) => l.startsWith("- ")).length);
console.log("阶段:", stages.map((s) => s.code).join(" "));
console.log("提示词:", `${prompt.length} 字`);
console.log("xtemp:", readdirSync(join(basis.root, "xtemp")).slice(0, 5).join("、") || "(空)");
