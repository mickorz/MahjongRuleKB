// P1 运行入口：变体全文 + changes.json（支持任意变体）
// 用法：node studio/pipeline/run-p1.ts [--variant <name>] [--out <dir>]
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkCoverage, renderDocument } from "./gates.ts";
import { buildChangesFile } from "./changes-json.ts";
import { compileVariantFromWorkspace, generateVariantDocument, sharedOutline } from "./generate-variant.ts";
import { readBaseRuleSet } from "./read-ruleset.ts";
import { loadDiffReview } from "./diff-review.ts";
import { isDocumentOutputDir, writeStageArtifact } from "../../../kb-domain/src/paths/stage-writer.ts";
import { join as joinPath } from "node:path";
import { PATHS } from "../../../compiler/src/paths.ts";

export interface RunP1Options {
  /** 变体名；缺省 xiaoshan（保留旧行为） */
  variant?: string;
  /** 产出目录；缺省 documents/<variant> */
  outDir?: string;
  /** 工作区根；缺省当前目录（合并 mickorz/chat 的工作区支持） */
  kbRoot?: string;
}

export function runP1(
  options: RunP1Options | string = {},
  /** 兼容 mickorz/chat 的双参数调用：runP1(outDir, { kbRoot }) */
  extra?: { kbRoot?: string },
): {
  documentPath: string;
  markdownPath: string;
  changesPath: string;
  report: ReturnType<typeof checkCoverage>;
  blockers: number;
  changes: number;
  /** 已人工确认差异的规则数 */
  confirmedDiff: number;
  variant: string;
} {
  // 兼容两种调用：runP1("documents/xiaoshan") 与 runP1(outDir, { kbRoot })
  const base: RunP1Options = typeof options === "string" ? { outDir: options } : { ...options };
  const opts: RunP1Options = extra?.kbRoot ? { ...base, kbRoot: extra.kbRoot } : base;
  const variantName = opts.variant ?? "xiaoshan";
  const kbRoot = opts.kbRoot;
  const outDir = opts.outDir ?? `documents/${variantName}`;
  const baseRuleset = readBaseRuleSet(kbRoot ? join(kbRoot, PATHS.baseDir) : PATHS.baseDir);
  const outline = sharedOutline(baseRuleset);
  const { compiled, variant } = compileVariantFromWorkspace({
    variant: variantName,
    ...(kbRoot ? { root: kbRoot } : {}),
  });
  const vm = compiled.manifest as { ruleset_id: string; version: string; base: { ruleset_id: string; version: string } };

  // 人工差异审核结果（文件不存在时等于一条都没确认）
  const diffReview = loadDiffReview(joinPath(outDir, "diff-review.yaml"));

  const { document, blockers } = generateVariantDocument(compiled as never, outline, {
    variant: variantName,
    templateVersion: outline.template_version,
    rulesetId: vm.ruleset_id,
    rulesetVersion: vm.version,
    unresolved: (variant.unresolved as never[]) ?? [],
    diffReview,
  });
  const report = checkCoverage(baseRuleset, outline, {
    ...document,
    blocks: document.blocks.map((b) => ({
      ...b,
      // 覆盖门禁按基座卡 ID 统计；变体块里是变体 ID，这里只用于章节结构核对
      references: b.references,
    })),
  });
  const changes = buildChangesFile(
    compiled as never,
    baseRuleset.rules.map((r) => ({ id: r.id, body: r.body })),
    {
      rulesetId: vm.ruleset_id,
      baseRulesetId: vm.base.ruleset_id,
      baseVersion: vm.base.version,
      variantVersion: vm.version,
    },
    new Date().toISOString(),
    diffReview.rules,
  );

  mkdirSync(outDir, { recursive: true });
  const documentPath = join(outDir, "document.json");
  const markdownPath = join(outDir, "需求全文.md");
  const changesPath = join(outDir, "changes.json");
  writeFileSync(documentPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  writeFileSync(markdownPath, renderDocument(document, outline), "utf8");
  writeFileSync(changesPath, `${JSON.stringify(changes, null, 2)}\n`, "utf8");
  return {
    documentPath,
    markdownPath,
    changesPath,
    report,
    blockers: blockers.length,
    changes: changes.entries.length,
    confirmedDiff: changes.entries.filter((e) => e.diff_status === "confirmed").length,
    variant: variantName,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const variantFlag = process.argv.indexOf("--variant");
  const outFlag = process.argv.indexOf("--out");
  const variant = variantFlag >= 0 ? process.argv[variantFlag + 1] : undefined;
  const r = runP1({
    ...(variant ? { variant } : {}),
    ...(outFlag >= 0 ? { outDir: process.argv[outFlag + 1] } : {}),
  });
  console.log(`[P1] 变体：${r.variant}`);
  console.log(`[P1] 章节：${r.report.sections.length}，块数：${r.report.sections.length}`);
  console.log(`[P1] 差异条目：${r.changes}（modified + added），已人工确认 ${r.confirmedDiff} 条`);
  console.log(`[P1] 待裁决规则卡：${r.blockers}`);
  console.log(`[P1] 产出：${r.documentPath}`);
  console.log(`[P1] 渲染：${r.markdownPath}`);
  console.log(`[P1] 差异：${r.changesPath}`);
}
