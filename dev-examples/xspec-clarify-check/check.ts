import { listClarifySkills, loadClarifySkill, readClarifyRules, buildKnowledgeCardsBrief, resolveClarifyRoot } from "./../../apps/web/src/xspec-intake/clarify.ts";
import { systemPrompt, collectStages } from "./../../apps/web/src/xspec-intake/ai.ts";

const { root, via } = resolveClarifyRoot();
console.log("root:", root, "via:", via);
console.log("skills:", listClarifySkills(root).map((s) => `${s.name}(${s.body.length})`).join(" | "));
const skill = loadClarifySkill(root, "atoms");
const rules = readClarifyRules(root);
const knowledge = buildKnowledgeCardsBrief(root, "杭州麻将");
const stages = collectStages(root, "杭州麻将");
const prompt = systemPrompt(stages, {
  ...(skill.skill ? { skill: skill.skill } : {}),
  ...(rules.text ? { rules: rules.text } : {}),
  ...(knowledge.text ? { knowledge: knowledge.text } : {}),
});
console.log("stages:", stages.map((s) => `${s.code} ${s.name}`).join(", "));
console.log("skillChars:", skill.skill?.body.length, "rulesChars:", rules.text?.length, "cards:", knowledge.text?.split("\n").filter((l) => l.startsWith("- ")).length);
console.log("warnings:", [...skill.warnings, ...rules.warnings, ...knowledge.warnings].join(" | ") || "(none)");
console.log("promptChars:", prompt.length);
console.log("head:\n" + prompt.slice(0, 400));
