// 3.1 的后置动作：把「本玩法不适用」等结论同步进覆盖矩阵。
//
// 为什么要落：只「不生成提案」等于这个结论丢了。覆盖矩阵（base-coverage.json）是
// 「每条基座规则都必须有明确处置」的唯一账本，not_applicable 是合法处置之一，
// 不写进去下次编译前就无从判断这条是被有意排除还是被漏掉。
//
// 边界：本文件在 apps 层（允许 I/O）。矩阵计算复用 kb-domain 的契约纯函数。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { CoverageEntry, CoverageStatus } from "../../../../../../packages/kb-domain/src/contracts/coverage.ts";
import { buildCoverageSummary } from "../../../../../../packages/kb-domain/src/contracts/coverage.ts";
import { readExtraction } from "../../../extraction-runner.ts";
import { answerKeyOf, readAnswers } from "../../shared/answers.ts";
import { actionOfChoice, intentToAction } from "../../shared/decision.ts";

export interface IntakeCoverageFile {
  change_id: string;
  target_variant: string;
  base_ruleset: { ruleset_id: string; version: string; content_hash: string };
  entries: CoverageEntry[];
  coverage: ReturnType<typeof buildCoverageSummary>["coverage"];
  metrics: ReturnType<typeof buildCoverageSummary>["metrics"];
  generated_at: string;
}

function coverageDir(kbRoot: string, changeId: string): string {
  return join(kbRoot, ".rule-studio", "changes", "active", changeId, "coverage");
}

export function coveragePath(kbRoot: string, changeId: string): string {
  return join(coverageDir(kbRoot, changeId), "base-coverage.json");
}

/** 读杭州基座快照（manifest 三元组） */
function readBaseSnapshot(kbRoot: string): IntakeCoverageFile["base_ruleset"] {
  const file = join(kbRoot, "rulebook", "specs", "base", "hangzhou", "manifest.yaml");
  if (!existsSync(file)) return { ruleset_id: "unknown", version: "0.0.0", content_hash: "0".repeat(64) };
  const text = readFileSync(file, "utf8");
  const id = /ruleset_id:\s*(\S+)/.exec(text)?.[1] ?? "hangzhou-friends-4p";
  const version = /^version:\s*(\S+)/m.exec(text)?.[1] ?? "0.0.0";
  const hash = /content_hash:\s*(\S+)/.exec(text)?.[1] ?? "0".repeat(64);
  return { ruleset_id: id, version, content_hash: hash };
}

/** 覆盖状态的「强度」：越具体的处置越优先 */
const STATUS_STRENGTH: Record<CoverageStatus, number> = {
  unresolved: 4, // 未决最强：不能被别的结论悄悄覆盖掉
  modified: 3,
  not_applicable: 2,
  confirmed_inherited: 1,
};

function isStrongerStatus(next: CoverageStatus, prev: CoverageStatus): boolean {
  return STATUS_STRENGTH[next] >= STATUS_STRENGTH[prev];
}

export interface CoverageSyncResult {
  written: boolean;
  path: string;
  counts: Record<CoverageStatus, number>;
  /** 没有对应基座卡、无法落矩阵的需求（新增规则不属于覆盖矩阵） */
  skippedNoBase: string[];
}

/**
 * 把「第 3 步的处置结论」同步进覆盖矩阵。
 *
 * 只处理「有基座卡」的需求：
 * - 本玩法不适用  → not_applicable
 * - 修改杭州      → modified
 * - 沿用杭州      → confirmed_inherited
 * 新增规则（无基座卡）不属覆盖矩阵范畴，记入 skippedNoBase。
 *
 * 已存在的条目按 base_ref 覆盖（后一次确认优先），其余条目保留。
 */
export function syncCoverageFromAnswers(kbRoot: string, variant: string): CoverageSyncResult {
  const extraction = readExtraction(kbRoot);
  const empty: Record<CoverageStatus, number> = {
    confirmed_inherited: 0,
    modified: 0,
    not_applicable: 0,
    unresolved: 0,
  };
  if (!extraction || extraction.batch.target_variant !== variant) {
    return { written: false, path: "", counts: empty, skippedNoBase: [] };
  }
  const changeId = extraction.change_id ?? "CHG-001";
  const answers = readAnswers(kbRoot, changeId);
  const questions = extraction.questions;

  const incoming = new Map<string, CoverageEntry>();
  const skippedNoBase: string[] = [];

  extraction.batch.requirements.forEach((req) => {
    const qIndex = questions.findIndex((q) => q.requirement_ids.includes(req.requirement_id));
    const answer = qIndex >= 0 ? answers[answerKeyOf(questions[qIndex]!, qIndex)] : undefined;
    const action = qIndex < 0 ? intentToAction(req.change_intent) : actionOfChoice(answer?.choice, answer?.skipped);

    const baseRef = req.base_rule_refs[0];
    if (!baseRef) {
      // 新增规则没有基座卡，不进覆盖矩阵
      if (action === "add") skippedNoBase.push(req.requirement_id);
      return;
    }

    let status: CoverageStatus | undefined;
    if (action === "not_applicable") status = "not_applicable";
    else if (action === "modify") status = "modified";
    else if (action === "inherit") status = "confirmed_inherited";
    if (!status) return;

    const isConfig = /^[A-Z]{2}-C-/.test(baseRef);
    const prev = incoming.get(baseRef);
    // 同一张卡被多条需求指向时取「最强」处置：modified > not_applicable > confirmed_inherited
    // 否则会被后遍历到的弱结论覆盖（例如 modify 被 inherit 顶掉）
    if (prev && !isStrongerStatus(status, prev.status)) {
      // 弱结论：只补证据，不改状态
      const merged: CoverageEntry = {
        ...prev,
        evidence: [...new Set([...(prev.evidence ?? []), req.requirement_id])],
      } as CoverageEntry;
      incoming.set(baseRef, merged);
      return;
    }
    incoming.set(baseRef, {
      base_ref: baseRef,
      kind: isConfig ? "config" : "rule",
      status,
      ...(status === "modified" ? { variant_ref: null } : {}),
      evidence: [...new Set([...(prev?.evidence ?? []), req.requirement_id])],
      ...(status === "not_applicable"
        ? { reason: `需求分析确认：${req.statement.slice(0, 80)}` }
        : prev?.reason
          ? { reason: prev.reason }
          : {}),
      unresolved_ref: null,
    } as CoverageEntry);
  });

  const file = coveragePath(kbRoot, changeId);
  const existing: IntakeCoverageFile | undefined = existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf8")) as IntakeCoverageFile)
    : undefined;

  const merged = new Map<string, CoverageEntry>();
  for (const e of existing?.entries ?? []) merged.set(e.base_ref, e);
  for (const [ref, entry] of incoming) merged.set(ref, entry);
  const entries = [...merged.values()].sort((a, b) => a.base_ref.localeCompare(b.base_ref));

  const { coverage, metrics } = buildCoverageSummary(entries, { rule: [], config: [] });
  const payload: IntakeCoverageFile = {
    change_id: changeId,
    target_variant: variant,
    base_ruleset: existing?.base_ruleset ?? readBaseSnapshot(kbRoot),
    entries,
    coverage,
    metrics,
    generated_at: new Date().toISOString(),
  };

  mkdirSync(coverageDir(kbRoot, changeId), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  renameSync(tmp, file);

  const counts = entries.reduce(
    (acc, e) => {
      acc[e.status] += 1;
      return acc;
    },
    { ...empty },
  );

  return { written: true, path: `changes/active/${changeId}/coverage/base-coverage.json`, counts, skippedNoBase };
}
