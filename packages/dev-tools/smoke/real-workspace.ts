// 真实核对：把 xc-spec-clarify 的技能与知识库导入一个临时工作区，再按工作区口径分析
import { mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { importXspecAssets } from "../../../apps/cli/src/xspec-assets.ts";
import { loadClarifySkill, prepareClarifyBasis, buildKnowledgeCardsBrief, readClarifyRules } from "../../../apps/web/src/xspec-intake/clarify.ts";
import { collectStages, systemPrompt } from "../../../apps/web/src/xspec-intake/ai.ts";

const ws = mkdtempSync(join(tmpdir(), "ws-xspec-"));
try {
  const result = importXspecAssets({ from: "E:\\WorkProjects\\xc-spec-clarify", to: ws });
  console.log("导入:", result.copied.join("、"), result.files, "文件", "hash", result.contentHash.slice(0, 12));
  console.log("工作区内容:", readdirSync(ws).join("、"));
  console.log(".opencode 在库内:", existsSync(join(ws, ".opencode/skills")));
  const basis = prepareClarifyBasis({ kbRoot: ws });
  const skill = loadClarifySkill(basis.root, "atoms").skill;
  const stages = collectStages(ws, "杭州麻将");
  const prompt = systemPrompt(stages, {
    ...(skill ? { skill } : {}),
    ...(readClarifyRules(ws).text ? { rules: readClarifyRules(ws).text } : {}),
    ...(buildKnowledgeCardsBrief(ws, "杭州麻将").text ? { knowledge: buildKnowledgeCardsBrief(ws, "杭州麻将").text } : {}),
  });
  console.log("口径: root=", basis.root, "| hash", basis.contentHash.slice(0, 8), "| 来源", basis.sourceRoot);
  console.log("技能:", skill?.name, skill?.body.length, "字 | 阶段:", stages.map((s) => s.code).join(" "), "| 提示词:", prompt.length, "字");
} finally {
  rmSync(ws, { recursive: true, force: true });
}
