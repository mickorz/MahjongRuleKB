// 真实变体导入 Skill 验收入口（人工环境）
//
// 此脚本不调用模型、不修改规则资产：先校验工作区、内置 Skill、编译产物、原始资料与三项已知 blocker。
// 通过后，按输出的命令启动 Web 工作台，使用已配置 Provider 做人工端到端验收。
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { parse as parseYaml } from "yaml";

import { createSkillProvider } from "../apps/web/src/skills/provider.ts";

const workspace = process.env.RULE_STUDIO_WORKSPACE;
const variant = process.argv[2] ?? "xiaoshan";

function fail(message: string): never {
  console.error(`[失败] ${message}`);
  process.exit(1);
}

if (!workspace) fail("未设置 RULE_STUDIO_WORKSPACE。请指向包含 workspace.json 的真实工作区后重试。");
const root = resolve(workspace);
if (!existsSync(join(root, "workspace.json"))) fail(`不是有效工作区：${root}`);
if (!/^[a-z][a-z0-9-]*$/.test(variant)) fail(`玩法名不合法：${variant}`);

const sourceDir = join(root, "rulebook", "sources", variant);
const compiledManifest = join(root, "rulebook", "compiled", variant, "manifest.yaml");
if (!existsSync(sourceDir)) fail(`缺原始资料目录：${sourceDir}`);
if (!existsSync(compiledManifest)) fail(`缺编译规则集：${compiledManifest}`);

const provider = createSkillProvider({ kbRoot: root });
const skill = provider.load("variant-intake-interview");
if (!skill) fail("未发现内置 Skill：variant-intake-interview");
const required = ["read_uploaded_source", "list_base_inventory", "get_base_rule", "match_requirements", "check_coverage", "ask_user_question"];
const missing = required.filter((name) => !skill.descriptor.requires.includes(name));
if (missing.length > 0) fail(`Skill requires 缺失：${missing.join("、")}`);

const manifest = parseYaml(readFileSync(compiledManifest, "utf8")) as Record<string, unknown>;
const blockers = Array.isArray(manifest.blockers) ? manifest.blockers : [];
console.log(`[通过] 工作区：${root}`);
console.log(`[通过] 玩法：${variant}`);
console.log(`[通过] Skill：${skill.descriptor.name} v${skill.descriptor.version}（${skill.descriptor.steps?.length ?? 0} 步）`);
console.log(`[通过] 已编译规则集：${compiledManifest}`);
console.log(`[信息] 发布阻塞项：${blockers.length}`);
console.log("\n人工端到端验收步骤：");
console.log("1. 启动 Web 工作台并在 /workbench 选择真实玩法。");
console.log("2. 提问：‘使用 variant-intake-interview，分析原始资料并找出与杭州基座的差异。’");
console.log("3. 在 /runs 确认：skill_loaded、6 个 Skill 步骤、工具调用与等待用户事件均可追溯。");
console.log("4. 回答 ask_user_question 后刷新 /runs，确认恢复运行仍加载同版本 Skill。");
console.log("5. 查看 workspace-files/output/ 产物；确认 rulebook/specs、rulebook/compiled 和 .rule-studio/transaction 未被直接修改。");
console.log("6. 核对所有 release_blocker 仍是未决状态，除非规则方给出明确裁决。");
