// 原子点/模块稿与问答解析测试（用目标工程真实产物形状做 fixture）
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseAtoms,
  parseModule,
  readAtomWorkspace,
  readAtomsText,
  saveAtoms,
  saveModule,
} from "../../apps/web/src/xspec-intake/atoms.ts";
import {
  buildQuestionBoard,
  mergeAnswerText,
  parseQuestions,
  readAnswers,
  saveAnswers,
} from "../../apps/web/src/xspec-intake/questions.ts";
import { XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

const ATOMS_MD = [
  "# 原子点",
  "",
  "来源：`xtemp/原文.md`",
  "共 4 条",
  "",
  "- **A001**｜模块：ST-002 开局前准备",
  "  - 原句：四人好友房。",
  "- **A002**｜模块：ST-002 开局前准备",
  "  - 原句：固定 8 局、底分 1。",
  "- **A003**｜模块：ST-007 吃碰杠胡",
  "  - 原句：碰算摊关闭。〔置信：低〕",
  "- **A004**｜模块：超出范围 / 包厢",
  "  - 原句：支持换座。",
  "",
].join("\n");

const MOD_002 = ["# ST-002 开局前准备", "", "- **A001** 四人好友房。", "- **A002** 固定 8 局、底分 1。", ""].join("\n");
const MOD_007 = ["# ST-007 吃碰杠胡", "", "- **A003** 碰算摊关闭。", "- 〔已确认口径 Q-01〕只有吃牌记摊。", ""].join("\n");
const MOD_OUT = ["# 超出范围", "", "- **A004** 支持换座。", ""].join("\n");

const QUESTIONS_MD = [
  "# 待确认问题",
  "",
  "## Q-01 碰和明杠是否算摊",
  "",
  "- 类别：逻辑问题",
  "- 位置：A003",
  "- 反问：碰和明杠到底算不算摊？",
  "- 建议：按「碰算摊关闭」处理。",
  "- 状态：已确认",
  "- 答复：按建议",
  "",
  "## Q-02 禁打牌能否提起",
  "",
  "- 类别：待澄清",
  "- 位置：A002",
  "- 反问：禁打牌是否允许玩家提起？",
  "- 选项：沿用基线 / 修改基线 / 本玩法不适用",
  "- 建议：沿用基线",
  "- 状态：待确认",
  "",
  "## Q-03 换座算不算本期范围",
  "",
  "- 类别：范围确认",
  "- 位置：A004",
  "- 反问：本期是否要做换座？",
  "- 选项：本期不做 / 本期要做",
  "- 建议：本期不做",
  "- 状态：待确认",
  "",
].join("\n");

let tmp: string;
let root: string;
let game = "新玩法";

function makeGame(opts: { atoms?: string; modules?: Array<[string, string]>; questions?: string } = {}): void {
  const diff = join(root, "xtemp", game, "diff");
  mkdirSync(join(diff, "modules"), { recursive: true });
  if (opts.atoms !== "") writeFileSync(join(diff, "atoms.md"), opts.atoms ?? ATOMS_MD, "utf8");
  const modules = opts.modules ?? [
    ["ST-002-开局前准备.md", MOD_002],
    ["ST-007-吃碰杠胡.md", MOD_007],
    ["超出范围.md", MOD_OUT],
  ];
  for (const [name, text] of modules) writeFileSync(join(diff, "modules", name), text, "utf8");
  if (opts.questions) writeFileSync(join(diff, "questions.md"), opts.questions, "utf8");
}

beforeEach(() => {
  tmp = join(tmpdir(), `xspec-atoms-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  root = tmp;
  mkdirSync(join(root, "knowledge/通用基座"), { recursive: true });
  mkdirSync(join(root, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(root, "knowledge/通用基座/index.md"), "# 通用基座\n\n## 类型\n\n全文。\n", "utf8");
  writeFileSync(join(root, ".opencode/skills/xspec-structure-diff/references/yaml/flow.yaml"), "v\n", "utf8");
  writeFileSync(join(root, ".opencode/skills/xspec-structure-diff/references/rules.md"), "# 规则\n", "utf8");
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("parseAtoms", () => {
  it("解析编号、模块、原句、低置信标记与头部信息", () => {
    const parsed = parseAtoms(ATOMS_MD);
    expect(parsed.atoms).toHaveLength(4);
    expect(parsed.atoms[0]).toMatchObject({ id: "A001", module: "ST-002 开局前准备", sentence: "四人好友房。" });
    expect(parsed.atoms[2]!.lowConfidence).toBe(true);
    expect(parsed.atoms[3]!.module).toBe("超出范围 / 包厢");
    expect(parsed.source).toBe("xtemp/原文.md");
    expect(parsed.declaredTotal).toBe(4);
  });

  it("CRLF 与额外注记不影响解析", () => {
    const parsed = parseAtoms(ATOMS_MD.replace(/\n/g, "\r\n"));
    expect(parsed.atoms.map((a) => a.id)).toEqual(["A001", "A002", "A003", "A004"]);
  });

  it("空文件返回空列表而不是抛错", () => {
    expect(parseAtoms("").atoms).toEqual([]);
  });
});

describe("parseModule", () => {
  it("只取原子点行，忽略口径注记", () => {
    const mod = parseModule(MOD_007, "ST-007-吃碰杠胡.md");
    expect(mod.stage).toBe("ST-007");
    expect(mod.atoms).toEqual([{ id: "A003", sentence: "碰算摊关闭。" }]);
  });
});

describe("readAtomWorkspace", () => {
  it("完整产物无问题", () => {
    makeGame({ modules: [] });
    // modules: [] 表示不建任何模块稿之外的默认；重新建全量
    makeGame();
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems).toEqual([]);
    expect(ws.modules.map((m) => m.stage).sort()).toEqual(["ST-002", "ST-007", "超出范围"]);
    expect(ws.warnings.join()).toContain("置信：低");
    expect(ws.warnings.join()).toContain("超出范围");
  });

  it("缺 atoms.md 与 modules 时给出问题", () => {
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("缺少 atoms.md");
    expect(ws.problems.join()).toContain("缺少 modules");
  });

  it("编号重复被查出来", () => {
    makeGame({
      atoms: ATOMS_MD.replace("**A002**", "**A001**"),
    });
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("重复");
  });

  it("原子点没归入模块稿", () => {
    makeGame({
      modules: [
        ["ST-002-开局前准备.md", MOD_002],
        ["ST-007-吃碰杠胡.md", MOD_007],
      ],
    });
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("A004 没有归入任何模块稿");
  });

  it("同一原子点出现在两个模块稿", () => {
    makeGame({
      modules: [
        ["ST-002-开局前准备.md", MOD_002],
        ["ST-007-吃碰杠胡.md", MOD_007 + "- **A001** 重复归入。\n"],
        ["超出范围.md", MOD_OUT],
      ],
    });
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("出现在多个模块稿");
  });

  it("模块稿引用了不存在的编号", () => {
    makeGame({
      modules: [
        ["ST-002-开局前准备.md", MOD_002 + "- **A999** 幽灵原子点。\n"],
        ["ST-007-吃碰杠胡.md", MOD_007],
        ["超出范围.md", MOD_OUT],
      ],
    });
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("A999");
  });

  it("头部条数与实际不符被查出来", () => {
    makeGame({ atoms: ATOMS_MD.replace("共 4 条", "共 9 条") });
    const ws = readAtomWorkspace(root, game);
    expect(ws.problems.join()).toContain("共 9 条");
  });
});

describe("saveAtoms / saveModule", () => {
  it("合法内容写盘并可读回", () => {
    saveAtoms(root, game, ATOMS_MD);
    expect(readAtomsText(root, game)).toBe(ATOMS_MD);
    saveModule(root, game, "ST-002-开局前准备.md", MOD_002);
    expect(existsSync(join(root, "xtemp", game, "diff", "modules", "ST-002-开局前准备.md"))).toBe(true);
  });

  it("空内容 / 重复编号 / 缺原句被拒且不写盘", () => {
    expect(() => saveAtoms(root, game, "# 原子点\n")).toThrow(XspecPathError);
    expect(() => saveAtoms(root, game, ATOMS_MD.replace("**A002**", "**A001**"))).toThrow(/重复/);
    expect(() => saveAtoms(root, game, "- **A001**｜模块：ST-002\n")).toThrow(/缺少/);
    expect(existsSync(join(root, "xtemp", game, "diff", "atoms.md"))).toBe(false);
  });

  it("模块稿文件名非法被拒", () => {
    expect(() => saveModule(root, game, "随便.md", MOD_002)).toThrow(/ST-xxx/);
  });
});

describe("parseQuestions", () => {
  it("解析类别/位置/反问/选项/建议/状态/答复", () => {
    const parsed = parseQuestions(QUESTIONS_MD);
    expect(parsed.questions).toHaveLength(3);
    const q1 = parsed.questions[0]!;
    expect(q1.id).toBe("Q-01");
    expect(q1.category).toBe("逻辑问题");
    expect(q1.status).toBe("已确认");
    expect(q1.reply).toBe("按建议");
    expect(parsed.questions[1]!.options).toEqual(["沿用基线", "修改基线", "本玩法不适用"]);
  });

  it("「## 用户答复」节里的问答也能读出来", () => {
    const parsed = parseQuestions(QUESTIONS_MD + "\n## 用户答复\n\n- Q-02：本期不做\n");
    expect(parsed.questions[1]!.reply).toBe("本期不做");
  });

  it("没有 questions.md 内容时返回空列表", () => {
    expect(parseQuestions("").questions).toEqual([]);
  });
});

describe("answers 读写（与 ask-board.js 同形）", () => {
  it("mergeAnswerText 与 ask-board 的拼接规则一致", () => {
    expect(mergeAnswerText({ option: "本期不做" })).toBe("本期不做");
    expect(mergeAnswerText({ accept: true })).toBe("按建议");
    expect(mergeAnswerText({ accept: true, custom: "另外注意" })).toBe("按建议；补充：另外注意");
    expect(mergeAnswerText({ option: "修改基线", custom: "按杭州写法" })).toBe("修改基线；补充：按杭州写法");
    expect(mergeAnswerText({})).toBeUndefined();
  });

  it("保存后文件形状是 {id:{answer,at}}", () => {
    const qf = parseQuestions(QUESTIONS_MD);
    saveAnswers(root, game, qf, { "Q-02": { option: "沿用基线" } });
    const raw = JSON.parse(readFileSync(join(root, "xtemp", game, "diff", "answers.json"), "utf8")) as Record<
      string,
      { answer: string; at: number }
    >;
    expect(raw["Q-02"]!.answer).toBe("沿用基线");
    expect(typeof raw["Q-02"]!.at).toBe("number");
    expect(readAnswers(root, game)["Q-02"]!.answer).toBe("沿用基线");
  });

  it("未知编号被忽略，不产生孤儿键", () => {
    const qf = parseQuestions(QUESTIONS_MD);
    const saved = saveAnswers(root, game, qf, { "Q-99": { option: "x" } });
    expect(Object.keys(saved)).toEqual([]);
  });

  it("坏 answers.json 不会让页面崩", () => {
    mkdirSync(join(root, "xtemp", game, "diff"), { recursive: true });
    writeFileSync(join(root, "xtemp", game, "diff", "answers.json"), "{ 坏 json", "utf8");
    expect(readAnswers(root, game)).toEqual({});
  });
});

describe("buildQuestionBoard", () => {
  it("区分已确认 / 仅提交 / 未答", () => {
    const qf = parseQuestions(QUESTIONS_MD);
    const board = buildQuestionBoard(qf, { "Q-02": { answer: "沿用基线", at: 1 } });
    expect(board.answeredCount).toBe(1);
    expect(board.submittedCount).toBe(1);
    expect(board.pendingCount).toBe(1);
    expect(board.ready).toBe(false);
    expect(board.notes.join()).toContain("按答复重算");
  });

  it("全部提交后 ready（无 AI 模式下不因状态未翻转而卡死）", () => {
    const qf = parseQuestions(QUESTIONS_MD);
    const board = buildQuestionBoard(qf, {
      "Q-02": { answer: "沿用基线", at: 1 },
      "Q-03": { answer: "本期不做", at: 1 },
    });
    expect(board.pendingCount).toBe(0);
    expect(board.ready).toBe(true);
  });

  it("没有问题文件时直接 ready", () => {
    const board = buildQuestionBoard({ questions: [], raw: "" }, {});
    expect(board.ready).toBe(true);
    expect(board.notes.join()).toContain("没有待确认问题");
  });
});
