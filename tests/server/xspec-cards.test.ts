// 阶段卡：候选解析、格式校验、diff、二次确认写入
//
// 其中一条用例直接读目标工程的 check-cards.js，把它的 SLOTS 表与本地 CARD_SLOTS 比对：
// 两边漂移会让「预览通过但权威检查失败」，这是最难受的失败方式，必须锁住。
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  CARD_SLOTS,
  commitCards,
  existingStageFiles,
  lineDiff,
  parseCandidates,
  planCommit,
  validateStageFile,
  type CardFile,
} from "../../apps/web/src/xspec-intake/cards.ts";
import { XSPEC_FLOW_FILE, XSPEC_RULES_FILE, XspecPathError } from "../../apps/web/src/xspec-intake/paths.ts";

const REAL_CHECK_SCRIPT = join(
  process.env.XSPEC_SKILL_DIR ?? "E:/WorkProjects/xc-spec-clarify/.opencode/skills/xspec-structure-diff",
  "scripts/check-cards.js",
);

const CANDIDATES_MD = [
  "# 候选基线卡 ST-007",
  "",
  "| 基线卡 ID | 名称 | 基线阶段 | 匹配原句 | 分数 |",
  "| --- | --- | --- | --- | --- |",
  "| `R-BLOCK-01` | 吃禁手 | ST-007 | A101、A102 | 0.55 |",
  "| `R-DRAW-01` | 摸牌与流局 | ST-006 | A201 | 0.31 |",
].join("\n");

const CARD = (id: string, diff = "修改") =>
  [
    `#### ${id} 测试判定`,
    "",
    "- **差异**：" + diff,
    "- **基座**：基座无此限制",
    "- **触发**：玩家操作",
    "- **条件**：满足某条件",
    "- **否则**：不限制",
    "- **结果**：拦截",
    "- **验收**：被拦截并提示",
    "",
  ].join("\n");

const STAGE_FILE = (cards: string[]) => ["# ST-007 吃碰杠胡", "", ...cards].join("\n");

let tmp: string;
let root: string;
let game = "新玩法";

function makeProject(): void {
  root = join(tmp, "proj");
  mkdirSync(join(root, ".opencode/skills/xspec-structure-diff/references/yaml"), { recursive: true });
  writeFileSync(join(root, XSPEC_FLOW_FILE), "version: 1\n", "utf8");
  writeFileSync(join(root, XSPEC_RULES_FILE), "# 规则\n", "utf8");
  mkdirSync(join(root, "knowledge/通用基座"), { recursive: true });
  writeFileSync(join(root, "knowledge/通用基座/index.md"), "# 通用基座\n\n## 类型\n\n全文。\n", "utf8");
}

beforeEach(() => {
  tmp = join(tmpdir(), `xspec-cards-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(tmp, { recursive: true });
  makeProject();
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const fileOf = (text: string, fileName = "ST-007-吃碰杠胡.md"): CardFile => ({
  path: `knowledge/${game}/${fileName}`,
  fileName,
  text,
});

describe("parseCandidates", () => {
  it("解析候选清单表格", () => {
    const rows = parseCandidates(CANDIDATES_MD);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ id: "R-BLOCK-01", name: "吃禁手", stage: "ST-007", matchedAtoms: "A101、A102", score: "0.55" });
  });

  it("无关行被忽略", () => {
    expect(parseCandidates("# 标题\n\n没有表格\n")).toEqual([]);
  });
});

describe("validateStageFile", () => {
  it("合法卡无问题", () => {
    expect(validateStageFile(fileOf(STAGE_FILE([CARD("R-BLOCK-01")])), new Set(["R-BLOCK-01"]))).toEqual([]);
  });

  it("首行不是阶段标题时报错", () => {
    const issues = validateStageFile(fileOf("随便写的\n"));
    expect(issues.map((i) => i.message).join()).toContain("# ST-00N 阶段名");
  });

  it("槽缺失/顺序错/槽名错都能指出", () => {
    const bad = STAGE_FILE([CARD("R-BLOCK-01").replace("- **验收**：被拦截并提示\n", "")]);
    const issues = validateStageFile(fileOf(bad));
    expect(issues.map((i) => i.message).join()).toContain("应为 7");
    const wrongOrder = STAGE_FILE([CARD("R-BLOCK-01").replace("- **触发**", "- **起点**")]);
    expect(validateStageFile(fileOf(wrongOrder)).map((i) => i.message).join()).toContain("应为「触发」");
  });

  it("差异取值只能是 修改/新增", () => {
    const odd = STAGE_FILE([CARD("R-BLOCK-01", "沿用")]);
    expect(validateStageFile(fileOf(odd)).map((i) => i.message).join()).toContain("只能是 修改/新增");
  });

  it("修改卡不在候选清单内被拒", () => {
    const issues = validateStageFile(fileOf(STAGE_FILE([CARD("R-GHOST-99")])), new Set(["R-BLOCK-01"]));
    expect(issues.map((i) => i.message).join()).toContain("不在候选基线卡清单内");
  });

  it("新增卡不受候选限制", () => {
    const issues = validateStageFile(fileOf(STAGE_FILE([CARD("R-NEW-01", "新增")])), new Set(["R-BLOCK-01"]));
    expect(issues).toEqual([]);
  });

  it("ST-002 配置表列顺序被校验", () => {
    const bad = ["# ST-002 开局前准备", "", "| 项 | 差异 | 本玩法取值 |", "| --- | --- | --- |"].join("\n");
    const issues = validateStageFile(fileOf(bad, "ST-002-开局前准备.md"));
    expect(issues.map((i) => i.message).join()).toContain("配置表列");
  });
});

describe("lineDiff", () => {
  it("纯新增", () => {
    expect(lineDiff("", "a\nb")).toEqual([
      { kind: "add", text: "a" },
      { kind: "add", text: "b" },
    ]);
  });

  it("改动能标出删除与新增", () => {
    const hunks = lineDiff("a\nb\nc", "a\nB\nc");
    expect(hunks.filter((h) => h.kind === "del").map((h) => h.text)).toEqual(["b"]);
    expect(hunks.filter((h) => h.kind === "add").map((h) => h.text)).toEqual(["B"]);
    expect(hunks.filter((h) => h.kind === "ctx").map((h) => h.text)).toEqual(["a", "c"]);
  });

  it("内容相同为空 diff", () => {
    expect(lineDiff("a\nb", "a\nb").every((h) => h.kind === "ctx")).toBe(true);
  });
});

describe("planCommit / commitCards", () => {
  it("预览不写文件", () => {
    const plan = planCommit({ root, game, drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-01", "新增")]) }] });
    expect(plan.problems).toEqual([]);
    expect(plan.changedCount).toBe(1);
    expect(existsSync(join(root, "knowledge", game))).toBe(false);
  });

  it("确认后写入，且指纹一致", () => {
    const drafts = [{ fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-01", "新增")]) }];
    const plan = planCommit({ root, game, drafts });
    const result = commitCards(plan, plan.previewId);
    expect(result.written).toEqual([`knowledge/${game}/ST-007-吃碰杠胡.md`]);
    expect(readFileSync(join(root, "knowledge", game, "ST-007-吃碰杠胡.md"), "utf8")).toContain("R-NEW-01");
  });

  it("预览后文件被改 → 指纹不符，拒绝写入", () => {
    const drafts = [{ fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-01", "新增")]) }];
    const plan = planCommit({ root, game, drafts });
    // 模拟「确认前有人动了草稿」
    const again = planCommit({ root, game, drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-02", "新增")]) }] });
    expect(() => commitCards(again, plan.previewId)).toThrow(/预览已过期/);
  });

  it("有问题时拒绝写入", () => {
    const plan = planCommit({ root, game, drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: "坏内容" }] });
    expect(plan.problems.length).toBeGreaterThan(0);
    expect(() => commitCards(plan, plan.previewId)).toThrow(XspecPathError);
  });

  it("只允许写 ST-xxx.md 与 index.md", () => {
    const plan = planCommit({ root, game, drafts: [{ fileName: "notes.md", text: "x" }] });
    expect(plan.problems.map((p) => p.message).join()).toContain("只允许写");
  });

  it("目标目录已有但未提交的阶段卡被阻断（不静默删除）", () => {
    mkdirSync(join(root, "knowledge", game), { recursive: true });
    writeFileSync(join(root, "knowledge", game, "ST-006-行牌.md"), "# ST-006 行牌\n", "utf8");
    expect(existingStageFiles(root, game)).toEqual(["ST-006-行牌.md"]);

    const plan = planCommit({ root, game, drafts: [{ fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-01", "新增")]) }] });
    expect(plan.problems.map((p) => p.file)).toContain("ST-006-行牌.md");

    // 一并提交后不再阻断
    const both = planCommit({
      root,
      game,
      drafts: [
        { fileName: "ST-006-行牌.md", text: "# ST-006 行牌\n\n- **差异**：新增\n" },
        { fileName: "ST-007-吃碰杠胡.md", text: STAGE_FILE([CARD("R-NEW-01", "新增")]) },
      ],
    });
    expect(both.problems).toEqual([]);
  });

  it("index.md 不做卡格式校验", () => {
    const plan = planCommit({ root, game, drafts: [{ fileName: "index.md", text: "# 新玩法\n\n## 基线\n\n- 目录：`knowledge/通用基座/`\n" }] });
    expect(plan.problems).toEqual([]);
  });
});

describe.skipIf(!existsSync(REAL_CHECK_SCRIPT))("与 check-cards.js 的槽位表不漂移", () => {
  it("本地 CARD_SLOTS 与目标脚本 SLOTS 完全一致", () => {
    const text = readFileSync(REAL_CHECK_SCRIPT, "utf8");
    const block = /const SLOTS = \{([\s\S]*?)\n\};/.exec(text)?.[1];
    expect(block).toBeTruthy();
    const parsed: Record<string, string[]> = {};
    for (const line of block!.split(/\r?\n/)) {
      const m = /^\s*([A-Z]):\s*\[([^\]]*)\],?\s*$/.exec(line);
      if (!m) continue;
      parsed[m[1]!] = m[2]!
        .split(",")
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
        .filter(Boolean);
    }
    expect(Object.keys(parsed).sort()).toEqual(Object.keys(CARD_SLOTS).sort());
    for (const [prefix, slots] of Object.entries(parsed)) {
      expect(CARD_SLOTS[prefix], `${prefix} 槽位不一致`).toEqual(slots);
    }
  });
});
