// M6：新变体端到端验证
//
// 目的：证明「通用变体接入」不依赖萧山硬编码。
// 做法：在临时目录构造一个全新变体（tonglu），用通用入口编译 + 校验，
//      不污染仓库里真实的 specs/。
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { compileVariantFromWorkspace } from "../../../packages/studio-runtime/src/pipeline/generate-variant.ts";
import { validateRuleset } from "../../../packages/compiler/src/validate.ts";
import { loadRuleset } from "../../../apps/cli/src/load-ruleset.ts";
import { devWorkspaceRoot } from "../../helpers/workspace.ts";

const wsRoot = devWorkspaceRoot();

/** 基座版本从真实 manifest 读（工作区内），避免硬编码随基座升级失效 */
const BASE_VERSION = (() => {
  if (!wsRoot) return "1.0.0";
  const text = readFileSync(join(wsRoot, "rulebook/specs/base/hangzhou/manifest.yaml"), "utf8");
  return /^version:\s*(\S+)/m.exec(text)?.[1] ?? "1.0.0";
})();

/** 造一个最小可编译的变体目录结构 */
function scaffoldVariant(dir: string, variant: string, prefix: string): void {
  mkdirSync(join(dir, "guize"), { recursive: true });
  writeFileSync(
    join(dir, "manifest.yaml"),
    [
      `ruleset_id: ${variant}-friends-4p`,
      "version: 1.0.0",
      "kind: variant",
      "base:",
      "  ruleset_id: hangzhou-friends-4p",
      "  version: " + BASE_VERSION,
      "scope:",
      "  players: 4",
      "",
    ].join("\n"),
    "utf8",
  );
  writeFileSync(join(dir, "config.yaml"), "[]\n", "utf8");

  // 一张 modified 卡（指向真实杭州卡）
  writeFileSync(
    join(dir, "guize", `${prefix.toLowerCase()}-r-caishen.md`),
    [
      "---",
      `id: ${prefix}-R-CAISHEN`,
      "origin: variant",
      "type: judgment",
      "name: 财神",
      "scope: four_player_friend_room",
      "status: confirmed",
      "release_blocker: false",
      "change_type: modified",
      "base_rule_ref: HJ-R-CAISHEN",
      "sources:",
      `  - source: rulebook/sources/${variant}/CHG-001-rules.md`,
      '    section: "财神"',
      "depends_on: []",
      "compares_to: []",
      "not_applicable_slots: []",
      "---",
      "",
      "# 财神",
      "",
      "- **差异**：桐庐改按翻牌确定财神，杭州为白板固定。",
      "- **杭麻**：白板固定为财神。",
      "- **触发**：开局定财神阶段。",
      "- **条件**：翻牌。",
      "- **否则**：无法确定财神。",
      "- **结果**：翻到的牌面为本局财神。",
      "- **验收**：翻到三万时，三万为财神。",
      "",
    ].join("\n"),
    "utf8",
  );
}

describe.skipIf(!wsRoot)("M6：新变体接入（通用流程，非萧山专用）", () => {
  let root: string;
  let variantsDir: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "m6-variant-"));
    variantsDir = join(root, "variants");
    mkdirSync(variantsDir, { recursive: true });
    scaffoldVariant(join(variantsDir, "tonglu"), "tonglu", "TL");
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("全新变体（TL 前缀）可通过通用入口编译", () => {
    const { compiled } = compileVariantFromWorkspace({
      variant: "tonglu",
      baseDir: join(wsRoot ?? "", "rulebook/specs/base/hangzhou"),
      variantsDir,
    });
    // 基座 61 条 + 新增 1 条 modified 替换（总数不变）
    expect(compiled.rules.length).toBeGreaterThan(50);
    const replaced = compiled.rules.find((r) => r.meta.id === "TL-R-CAISHEN");
    expect(replaced).toBeDefined();
    expect(replaced!.origin).toBe("variant");
    // 别名映射：HJ-R-CAISHEN → TL-R-CAISHEN
    expect(compiled.ruleAliases["HJ-R-CAISHEN"]).toBe("TL-R-CAISHEN");
    // 被替换的基座卡不再出现
    expect(compiled.rules.some((r) => r.meta.id === "HJ-R-CAISHEN")).toBe(false);
  });

  it("新变体通过 validate 校验（引用闭合、槽位完整）", () => {
    const variant = loadRuleset(join(variantsDir, "tonglu"), "variant");
    const base = loadRuleset(join(wsRoot ?? "", "rulebook/specs/base/hangzhou"), "base");
    const errors = validateRuleset(variant, base);
    expect(errors, JSON.stringify(errors.slice(0, 5))).toEqual([]);
  });

  it("TL 前缀被 schema 接受（不再限定 HJ/XS）", () => {
    const variant = loadRuleset(join(variantsDir, "tonglu"), "variant");
    expect(variant.rules[0]!.meta.id).toBe("TL-R-CAISHEN");
  });

  it("同一套流程可为第二个新变体工作（CA 淳安）", () => {
    scaffoldVariant(join(variantsDir, "chunan"), "chunan", "CA");
    const { compiled } = compileVariantFromWorkspace({
      variant: "chunan",
      baseDir: join(wsRoot ?? "", "rulebook/specs/base/hangzhou"),
      variantsDir,
    });
    expect(compiled.rules.some((r) => r.meta.id === "CA-R-CAISHEN")).toBe(true);
    expect(compiled.ruleAliases["HJ-R-CAISHEN"]).toBe("CA-R-CAISHEN");
  });

  it("基座版本不匹配时报明确错误（不会静默编译）", () => {
    const variantDir = join(variantsDir, "tonglu");
    const manifest = readFileSync(join(variantDir, "manifest.yaml"), "utf8");
    writeFileSync(join(variantDir, "manifest.yaml"), manifest.replace(`  version: ${BASE_VERSION}`, "  version: 0.9.0"), "utf8");
    expect(() =>
      compileVariantFromWorkspace({
        variant: "tonglu",
        baseDir: join(wsRoot ?? "", "rulebook/specs/base/hangzhou"),
        variantsDir,
      }),
    ).toThrow(/base\.version|锁定/);
  });

  it("变体不存在时的错误列出可用变体", () => {
    expect(() =>
      compileVariantFromWorkspace({
        variant: "nonexist",
        baseDir: join(wsRoot ?? "", "rulebook/specs/base/hangzhou"),
        variantsDir,
      }),
    ).toThrow(/tonglu/);
  });
});
