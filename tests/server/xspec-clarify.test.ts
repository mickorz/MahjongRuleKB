// intake AI 分析口径验收：技能来自目标工程 .opencode/skills，知识来自目标工程 knowledge/
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildKnowledgeCardsBrief,
  findClarifySkill,
  listClarifySkills,
  loadClarifySkill,
  missingClarifyAssets,
  parseSkillDoc,
  prepareClarifyBasis,
  readClarifyConfig,
  readClarifyRules,
  resolveClarifyRoot,
} from "../../apps/web/src/xspec-intake/clarify.ts";
import { checkXspecSource, hashXspecAssets, importXspecAssets } from "../../apps/cli/src/xspec-assets.ts";
import { collectStages, requireProvidersFile, resolveProvidersFile, systemPrompt } from "../../apps/web/src/xspec-intake/ai.ts";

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
describe("资产导入工作区（新建工作区时执行一次）", () => {
  let kb: string;
  beforeEach(() => {
    kb = resolve(tmpdir(), `clarify-kb-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    mkdirSync(kb, { recursive: true });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  it("技能与知识库复制进工作区，来源与哈希记在工作区里", () => {
    const result = importXspecAssets({ from: root, to: kb });
    expect(result.copied).toEqual([".opencode/skills", "knowledge"]);
    expect(existsSync(join(kb, ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md"))).toBe(true);
    expect(existsSync(join(kb, "knowledge/杭州麻将/ST-003-定庄.md"))).toBe(true);
    expect(existsSync(join(kb, ".rule-studio/xspec-source.json"))).toBe(true);
    expect(readClarifyConfig(kb).source_root).toBe(resolve(root));
    // 源工程不被写入
    expect(existsSync(join(root, ".rule-studio"))).toBe(false);
    expect(result.contentHash).toBe(hashXspecAssets(kb).contentHash);
  });

  it("目标已存在时默认跳过；--force 才覆盖", () => {
    importXspecAssets({ from: root, to: kb });
    writeFileSync(join(kb, "knowledge/杭州麻将/ST-003-定庄.md"), "# 本地改过\n", "utf8");
    const again = importXspecAssets({ from: root, to: kb });
    expect(again.copied).toEqual([]);
    expect(again.skipped).toEqual([".opencode/skills", "knowledge"]);
    expect(readFileSync(join(kb, "knowledge/杭州麻将/ST-003-定庄.md"), "utf8")).toBe("# 本地改过\n");

    importXspecAssets({ from: root, to: kb, force: true });
    expect(readFileSync(join(kb, "knowledge/杭州麻将/ST-003-定庄.md"), "utf8")).toContain("R-HZ-BANK-01");
  });

  it("文本文件复制时 CRLF 统一成 LF", () => {
    write(".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md", SKILL("2-diff-atom-skill", "x", "# 行一\r\n行二"));
    importXspecAssets({ from: root, to: kb });
    const text = readFileSync(join(kb, ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md"), "utf8");
    expect(text).not.toContain("\r\n");
  });

  it("源不完整时拒绝导入并说明缺什么", () => {
    rmSync(join(root, "knowledge"), { recursive: true, force: true });
    expect(checkXspecSource(root)).toEqual(["knowledge"]);
    expect(() => importXspecAssets({ from: root, to: kb })).toThrowError(/口径源缺少：knowledge/);
  });
});

describe("分析口径读工作区（不再复制）", () => {
  let kb: string;
  beforeEach(() => {
    kb = resolve(tmpdir(), `clarify-ws-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    mkdirSync(kb, { recursive: true });
    importXspecAssets({ from: root, to: kb });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  it("root 就是工作区，技能/知识库/xtemp 都在库内", () => {
    const basis = prepareClarifyBasis({ kbRoot: kb });
    expect(basis.root).toBe(resolve(kb));
    expect(basis.sourceRoot).toBe(resolve(root));
    expect(basis.files).toBeGreaterThan(0);
    expect(loadClarifySkill(basis.root, "atoms").skill?.body).toContain("只拆句和归类");
    expect(buildKnowledgeCardsBrief(basis.root, "杭州麻将").text).toContain("R-HZ-BANK-01 连庄");
  });

  it("工作区内容变了哈希跟着变", () => {
    const first = prepareClarifyBasis({ kbRoot: kb });
    writeFileSync(join(kb, ".opencode/skills/xspec-structure-diff/2-diff-atom-skill/SKILL.md"), SKILL("2-diff-atom-skill", "x", "# 改过"));
    const second = prepareClarifyBasis({ kbRoot: kb });
    expect(second.contentHash).not.toBe(first.contentHash);
  });

  it("工作区缺资产时明确报错并指路导入命令", () => {
    const empty = join(kb, "empty");
    mkdirSync(empty, { recursive: true });
    expect(missingClarifyAssets(empty)).toEqual([
      ".opencode/skills",
      ".opencode/skills/xspec-structure-diff/references/rules.md",
      "knowledge",
    ]);
    expect(() => prepareClarifyBasis({ kbRoot: empty })).toThrowError(/import-xspec\.ts/);
  });
});

describe("模型配置：优先用库里的 providers.json，不许静默落全局兜底", () => {
  let kb: string;
  beforeEach(() => {
    kb = resolve(tmpdir(), `clarify-prov-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    mkdirSync(join(kb, ".rule-studio"), { recursive: true });
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  const providers = (id: string) =>
    JSON.stringify({ version: 1, default: `${id}/model-a`, providers: [{ id, name: id, baseUrl: "https://x/v1", apiKey: "k", models: ["model-a"], enabled: true }] });

  it("库根有 providers.json 时优先用它（不再看用户级与全局兜底）", () => {
    writeFileSync(join(kb, ".rule-studio", "providers.json"), providers("bianfeng"), "utf8");
    const resolved = resolveProvidersFile(kb);
    expect(resolved.file).toBe(join(kb, ".rule-studio", "providers.json"));
    expect(resolved.warning).toBeUndefined();
    expect(requireProvidersFile(kb).file).toBe(resolved.file);
  });

  it("库里没配置时明确报错并指路设置页，不返回全局兜底模型", () => {
    // 用一个不可能存在用户级配置的临时 home
    const home = join(kb, "home");
    mkdirSync(home, { recursive: true });
    const previous = {
      userData: process.env.RULE_STUDIO_USER_DATA,
      userProfile: process.env.USERPROFILE,
      home: process.env.HOME,
    };
    // homedir() 在 Windows 读 USERPROFILE、在类 Unix 读 HOME：两个都指到临时目录，
    // 才能真的模拟「哪里都没配」
    process.env.RULE_STUDIO_USER_DATA = join(home, "userdata");
    process.env.USERPROFILE = home;
    process.env.HOME = home;
    try {
      expect(resolveProvidersFile(kb).file).toBeUndefined();
      expect(() => requireProvidersFile(kb)).toThrowError(/没有找到模型 provider 配置/);
      expect(() => requireProvidersFile(kb)).toThrowError(/glm-5\.3-flash/);
    } finally {
      for (const [key, value] of [
        ["RULE_STUDIO_USER_DATA", previous.userData],
        ["USERPROFILE", previous.userProfile],
        ["HOME", previous.home],
      ] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
