// 口径快照快速核对：源工程只读，快照落工作区（或系统临时目录）
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  buildKnowledgeCardsBrief,
  loadClarifySkill,
  prepareClarifyBasis,
  readClarifyConfig,
  readClarifyRules,
} from "../../apps/web/src/xspec-intake/clarify.ts";
import { collectStages, systemPrompt } from "../../apps/web/src/xspec-intake/ai.ts";

const kbRoot = process.env.RULE_STUDIO_WORKSPACE;
const basis = prepareClarifyBasis({ ...(kbRoot ? { kbRoot } : {}) });
console.log("源工程:", basis.sourceRoot);
console.log("工作区配置:", kbRoot ? JSON.stringify(readClarifyConfig(kbRoot)) : "(未设置 RULE_STUDIO_WORKSPACE)");
console.log(`快照: ${basis.root}（${basis.copied ? "新复制" : "复用"}，hash ${basis.contentHash.slice(0, 8)}，${basis.files} 文件）`);

const skill = loadClarifySkill(basis.root, "atoms");
const rules = readClarifyRules(basis.root);
const knowledge = buildKnowledgeCardsBrief(basis.root, "杭州麻将");
const stages = collectStages(basis.root, "杭州麻将");
const prompt = systemPrompt(stages, {
  ...(skill.skill ? { skill: skill.skill } : {}),
  ...(rules.text ? { rules: rules.text } : {}),
  ...(knowledge.text ? { knowledge: knowledge.text } : {}),
});
console.log("技能:", skill.skill?.name, `${skill.skill?.body.length ?? 0} 字`);
console.log("rules:", `${rules.text?.length ?? 0} 字`, "| 基座卡片:", knowledge.text.split("\n").filter((l) => l.startsWith("- ")).length);
console.log("阶段:", stages.map((s) => s.code).join(" "));
console.log("提示词:", `${prompt.length} 字`);
const snapRoot = kbRoot ? join(kbRoot, ".rule-studio/xspec-snapshot") : "";
if (snapRoot && existsSync(snapRoot)) console.log("快照目录份数:", readdirSync(snapRoot).length);
