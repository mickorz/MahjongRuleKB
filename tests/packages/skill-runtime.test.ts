// skill-runtime 验收：front matter 校验 / 候选检索 / 提示词片段
import { describe, expect, it } from "vitest";

import {
  catalogBlock,
  catalogFor,
  hashBody,
  loadedNote,
  namedSkill,
  parseSkillFile,
  parseUseSkillArgs,
  rankSkills,
  skillBlock,
  SkillMetaError,
  splitFrontMatter,
  type SkillDescriptor,
} from "../../packages/skill-runtime/src/index.ts";

const skillText = [
  "---",
  "name: variant-intake-interview",
  "description: 变体需求分析与交互式拷问",
  "version: 1.2.0",
  "requires: [read_file, ask_user_question]",
  "steps:",
  "  - id: read-source",
  "    title: 读取原始资料",
  "  - id: interview",
  "    title: 交互式拷问",
  "---",
  "# 正文",
  "第一步……",
].join("\n");

const descriptor = (name: string, description: string): SkillDescriptor => ({
  name,
  description,
  version: "1.0.0",
  requires: [],
  source: "builtin",
  contentHash: "h",
});

describe("SKILL.md 解析", () => {
  it("解析合法 front matter，正文 Hash 稳定", () => {
    const parsed = parseSkillFile(skillText);
    expect(parsed.name).toBe("variant-intake-interview");
    expect(parsed.version).toBe("1.2.0");
    expect(parsed.requires).toEqual(["read_file", "ask_user_question"]);
    expect(parsed.steps).toEqual([
      { id: "read-source", title: "读取原始资料" },
      { id: "interview", title: "交互式拷问" },
    ]);
    expect(parsed.contentHash).toBe(hashBody(parsed.body));
    expect(parseSkillFile(skillText).contentHash).toBe(parsed.contentHash);
  });

  it("缺 front matter / 非法 YAML / 坏名字都显式失败", () => {
    const codeOf = (text: string): string => {
      try {
        parseSkillFile(text);
        return "ok";
      } catch (error) {
        return (error as SkillMetaError).code;
      }
    };
    expect(codeOf("# 只有正文")).toBe("missing_front_matter");
    expect(codeOf("---\nname: [\n---\nbody")).toBe("invalid_yaml");
    expect(codeOf("---\ndescription: 描述\n---\nbody")).toBe("missing_name");
    expect(codeOf("---\nname: Bad_Name\ndescription: 描述\n---\nbody")).toBe("invalid_name");
    expect(codeOf("---\nname: ok\n---\nbody")).toBe("missing_description");
    expect(codeOf("---\nname: ok\ndescription: d\nversion: v1\n---\nbody")).toBe("invalid_version");
    expect(codeOf("---\nname: ok\ndescription: d\nrequires: 读文件\n---\nbody")).toBe("invalid_requires");
    expect(codeOf("---\nname: ok\ndescription: d\nsteps: [{id: 'a b', title: t}]\n---\nbody")).toBe("invalid_steps");
  });

  it("没有 front matter 时 body 原样返回（交给调用方决定是否报错）", () => {
    expect(splitFrontMatter("# 正文").body).toBe("# 正文");
    expect(splitFrontMatter("# 正文").raw).toBeNull();
  });
});

describe("候选检索", () => {
  const skills = [
    descriptor("variant-intake-interview", "变体需求分析与交互式拷问"),
    descriptor("rule-copilot", "规则查询与差异解释"),
    descriptor("coverage-audit", "基座规则覆盖检查"),
  ];

  it("用户点名优先（/name 与整词）", () => {
    expect(namedSkill("用 /coverage-audit 检查覆盖", skills)).toBe("coverage-audit");
    expect(namedSkill("用 rule-copilot 解释这张卡", skills)).toBe("rule-copilot");
    expect(namedSkill("rule-copilots 不算", skills)).toBeUndefined();
  });

  it("按关键词排序：名称命中优先于描述命中", () => {
    expect(rankSkills(skills, "覆盖检查").map((s) => s.name)).toEqual(["coverage-audit"]);
    expect(rankSkills(skills, "变体需求分析").map((s) => s.name)).toEqual(["variant-intake-interview"]);
    expect(rankSkills(skills, "")).toEqual([]);
  });

  it("Skill 数量超过阈值时只给相关候选", () => {
    const many = Array.from({ length: 20 }, (_, i) => descriptor(`skill-${i}`, `第 ${i} 号技能`));
    many.push(descriptor("variant-intake-interview", "变体需求分析与拷问"));
    const picked = catalogFor(many, "变体需求分析");
    expect(picked[0]!.name).toBe("variant-intake-interview");
    expect(picked.length).toBeLessThanOrEqual(8);
    expect(catalogFor(many.slice(0, 3), "随便").length).toBe(3);
  });
});

describe("提示词片段", () => {
  it("catalogBlock 只给简介不给正文，并声明 Skill 不是权限", () => {
    const block = catalogBlock([descriptor("rule-copilot", "规则查询")], 1);
    expect(block).toContain("rule-copilot：规则查询");
    expect(block).toContain("不是权限");
  });

  it("skillBlock 最多保留 3 篇全文，超出的只留名字", () => {
    const loaded = new Map<string, { body: string }>();
    for (const name of ["a", "b", "c", "d"]) loaded.set(name, { body: `${name}-body` });
    const block = skillBlock(loaded);
    expect(block).toContain("更早加载");
    expect(block).not.toContain("a-body");
    expect(block).toContain("d-body");
  });

  it("loadedNote 只回执，不重复正文", () => {
    const note = loadedNote("rule-copilot", "正文内容");
    expect(note).toContain("已加载 Skill「rule-copilot」");
    expect(note).not.toContain("正文内容");
  });
});

describe("use_skill 参数", () => {
  it("name / query 互斥且必须给一个", () => {
    expect(parseUseSkillArgs({ name: "rule-copilot" })).toEqual({ ok: true, args: { name: "rule-copilot" } });
    expect(parseUseSkillArgs({ query: "覆盖" })).toEqual({ ok: true, args: { query: "覆盖" } });
    expect(parseUseSkillArgs({})).toMatchObject({ ok: false, code: "neither" });
    expect(parseUseSkillArgs({ name: "a", query: "b" })).toMatchObject({ ok: false, code: "both" });
    expect(parseUseSkillArgs({ name: "a", extra: 1 })).toMatchObject({ ok: false, code: "invalid_args" });
    expect(parseUseSkillArgs("name")).toMatchObject({ ok: false, code: "invalid_args" });
  });
});
