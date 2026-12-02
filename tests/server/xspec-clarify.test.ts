// intake AI 分析口径验收：技能来自目标工程 .opencode/skills，知识来自目标工程 knowledge/
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildKnowledgeCardsBrief,
  findClarifySkill,
  listClarifySkills,
  loadClarifySkill,
  parseSkillDoc,
  prepareClarifyBasis,
  readClarifyConfig,
  readClarifyRules,
  resolveClarifyRoot,
  writeClarifyConfig,
} from "../../apps/web/src/xspec-intake/clarify.ts";
import { collectStages, systemPrompt } from "../../apps/web/src/xspec-intake/ai.ts";

let root: string;

const write = (logical: string, text: string): void => {
  const abs = join(root, logical);
  mkdirSync(resolve(abs, ".."), { recursive: true });
  writeFileSync(abs, text, "utf8");
};

const SKILL = (name: string, description: string, body: string): string =>
  ["---", `name: ${name}`, `description: ${description}`, "---", "", body].join("\n");

beforeEach(() => {
  root = resolve(tmpdir(), `clarify-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  // 技能：顶层 + 子技能（子技能名以数字开头，正好是 opencode 的写法）
  write(".opencode/skills/xspec-structure-diff/SKILL.md", SKILL("xspec-structure-diff", "差异结构化总调度", "# 总调度"));
  write(
    ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md",
    SKILL("2-diff-atom-skill", "拆原子点", "# 2-diff-atom-skill\n只拆句和归类。\n〔置信：低〕写法要用全角括号。"),
  );
  write(".opencode/skills/xspec-structure-diff/1-diff-baseline-skill/SKILL.md", SKILL("1-diff-baseline-skill", "推荐基线", "# 基线"));
  write(".opencode/skills/xspec-structure-diff/references/rules.md", "# 差异规则\n只写一小局打牌。\n不写包厢和框架。\n");
  // 知识库：全文基线 + 差异库，index.md 声明类型与基线
  write("knowledge/通用基座/index.md", ["# 通用基座", "", "## 类型", "", "全文", ""].join("\n"));
  write("knowledge/通用基座/ST-003-定庄.md", "# ST-003 定庄\n\n#### R-BANK-01 首局庄家\n\n- **触发**：首局\n");
  write(
    "knowledge/杭州麻将/index.md",
    ["# 杭州麻将", "", "## 类型", "", "差异", "", "## 基线", "", "- 目录：`knowledge/通用基座/`", ""].join("\n"),
  );
  write("knowledge/杭州麻将/ST-003-定庄.md", "# ST-003 定庄\n\n#### R-HZ-BANK-01 连庄\n\n- **触发**：庄家胡牌\n");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("目标工程根", () => {
  it("显式路径必须是 xc-spec-clarify 结构", () => {
    expect(resolveClarifyRoot(root)).toEqual({ root: resolve(root), via: "explicit" });
    expect(() => resolveClarifyRoot(join(root, "nope"))).toThrowError(/根不可用/);
  });
});

describe("技能读取", () => {
  it("列出顶层与子技能，顶层目录先出现、子技能名允许数字开头", () => {
    const names = listClarifySkills(root).map((skill) => skill.name);
    expect(names).toEqual(["xspec-structure-diff", "1-diff-baseline-skill", "2-diff-atom-skill"]);
  });

  it("按步骤取技能正文，缺技能时降级并说明", () => {
    const loaded = loadClarifySkill(root, "atoms");
    expect(loaded.skill?.name).toBe("2-diff-atom-skill");
    expect(loaded.skill?.body).toContain("只拆句和归类");
    expect(loaded.warnings).toEqual([]);

    const missing = loadClarifySkill(root, "cards");
    expect(missing.skill).toBeUndefined();
    expect(missing.warnings[0]).toMatch(/没有技能「3-diff-card-skill」/);
  });

  it("读差异口径 rules.md，缺文件时给 warning", () => {
    expect(readClarifyRules(root).text).toContain("不写包厢和框架");
    rmSync(join(root, ".opencode/skills/xspec-structure-diff/references/rules.md"));
    const missing = readClarifyRules(root);
    expect(missing.text).toBeUndefined();
    expect(missing.warnings[0]).toMatch(/缺少/);
  });

  it("front matter 只取 name/description，正文原样保留", () => {
    const parsed = parseSkillDoc(SKILL("a", "b", "# 正文\n内容"));
    expect(parsed).toMatchObject({ name: "a", description: "b" });
    expect(parsed.body).toContain("# 正文");
  });
});

describe("知识卡片摘要", () => {
  it("沿基线链收集已有卡片 ID 与名称", () => {
    const brief = buildKnowledgeCardsBrief(root, "杭州麻将");
    expect(brief.warnings).toEqual([]);
    expect(brief.text).toContain("通用基座（全文库）");
    expect(brief.text).toContain("R-BANK-01 首局庄家");
    expect(brief.text).toContain("杭州麻将（差异库）");
    expect(brief.text).toContain("R-HZ-BANK-01 连庄");
  });

  it("基线库不存在时返回 warning 而不是空成功", () => {
    const brief = buildKnowledgeCardsBrief(root, "不存在");
    expect(brief.text).toBe("");
    expect(brief.warnings.join()).toMatch(/没有「不存在」/);
  });
});

describe("提示词组装", () => {
  it("外部口径进提示词，但 JSON 输出格式仍以后半段为准", () => {
    const skill = findClarifySkill(root, "2-diff-atom-skill")!;
    const prompt = systemPrompt(
      [
        { code: "ST-003", name: "定庄" },
        { code: "ST-008", name: "单局结算" },
      ],
      { skill, rules: "只写一小局打牌。", knowledge: "- R-BANK-01 首局庄家" },
    );
    expect(prompt).toContain("执行技能（来自目标工程 .opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md）");
    expect(prompt).toContain("只拆句和归类");
    expect(prompt).toContain("差异口径（来自目标工程 references/rules.md）");
    expect(prompt).toContain("基线已有卡片");
    expect(prompt).toContain("- ST-003 定庄");
    // 格式指令必须在外部口径之后，且明确优先级
    expect(prompt.indexOf("输出格式以本提示词为准")).toBeLessThan(prompt.indexOf("只输出 JSON"));
  });

  it("没有外部口径时保持原提示词", () => {
    const prompt = systemPrompt([{ code: "ST-001", name: "对局开始" }]);
    expect(prompt).not.toContain("执行技能（来自目标工程");
    expect(prompt).toContain("只输出 JSON");
  });

  it("collectStages 读的是目标工程 knowledge/ 的阶段文件", () => {
    expect(collectStages(root, "杭州麻将")).toEqual([
      { code: "ST-003", name: "定庄" },
    ]);
  });
});
describe("工作区快照：每次分析都复制，源只读", () => {
  let kb: string;
  beforeEach(() => {
    kb = resolve(tmpdir(), `clarify-kb-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    mkdirSync(kb, { recursive: true });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));
  const sourceMtime = () => statSync(join(root, "knowledge/杭州麻将/index.md")).mtimeMs;

  it("首次复制到工作区，第二次同哈希复用，源工程不被写入", () => {
    const before = sourceMtime();
    const first = prepareClarifyBasis({ kbRoot: kb, sourceRoot: root });
    expect(first.copied).toBe(true);
    expect(first.root.startsWith(join(kb, ".rule-studio", "xspec-snapshot"))).toBe(true);
    expect(existsSync(join(first.root, ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md"))).toBe(true);
    expect(existsSync(join(first.root, "knowledge/杭州麻将/ST-003-定庄.md"))).toBe(true);
    // 源工程没有多出任何快照目录
    expect(existsSync(join(root, ".rule-studio"))).toBe(false);
    expect(sourceMtime()).toBe(before);

    const second = prepareClarifyBasis({ kbRoot: kb, sourceRoot: root });
    expect(second.copied).toBe(false);
    expect(second.root).toBe(first.root);
    expect(second.contentHash).toBe(first.contentHash);
  });

  it("源内容变了 → 新哈希新目录；技能正文读的是快照", () => {
    const first = prepareClarifyBasis({ kbRoot: kb, sourceRoot: root });
    write(
      ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md",
      SKILL("2-diff-atom-skill", "拆原子点", "# 新版技能\n不许合并句子。"),
    );
    const second = prepareClarifyBasis({ kbRoot: kb, sourceRoot: root });
    expect(second.copied).toBe(true);
    expect(second.root).not.toBe(first.root);
    expect(second.contentHash).not.toBe(first.contentHash);

    // 旧快照内容保持不变（可追溯），新快照才是最新口径
    expect(loadClarifySkill(first.root, "atoms").skill?.body).toContain("只拆句和归类");
    expect(loadClarifySkill(second.root, "atoms").skill?.body).toContain("不许合并句子");
  });

  it("工作区配置里的 source_root 优先于环境变量与默认路径", () => {
    const configFile = writeClarifyConfig(kb, root);
    expect(configFile).toBe(join(kb, ".rule-studio", "xspec-clarify.json"));
    expect(readClarifyConfig(kb)).toEqual({ source_root: resolve(root) });
    const prepared = prepareClarifyBasis({ kbRoot: kb });
    expect(prepared.sourceRoot).toBe(resolve(root));
    expect(prepared.via).toBe("explicit");
  });

  it("配置指向不存在的工程时明确失败，不静默降级", () => {
    writeClarifyConfig(kb, join(root, "nope"));
    expect(() => prepareClarifyBasis({ kbRoot: kb })).toThrowError(/根不可用/);
  });

  it("最多保留 3 份快照", () => {
    for (let i = 0; i < 5; i += 1) {
      write(".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md", SKILL("2-diff-atom-skill", "x", `# 版本 ${i}`));
      prepareClarifyBasis({ kbRoot: kb, sourceRoot: root });
    }
    const dirs = readdirSync(join(kb, ".rule-studio", "xspec-snapshot")).filter((name) => name.startsWith("xc-spec-clarify-"));
    expect(dirs.length).toBeLessThanOrEqual(3);
  });
});
