// 5.5 应用：approved → 写入规则库（事务 + 白名单 + 基座/目标双校验）
//
// 边界：正文与目标路径由服务端推导；基座变过标 stale，目标被外部改过标 stale，
// 都不静默覆盖——人重新看一眼再决定。
import type { ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { json } from "../../../http-response.ts";
import { baseBindingMismatch, canApply } from "../../../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { applyRuleProposal, contentOf, RuleApplyError } from "../../../../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { readBaseBinding, readProposal, writeProposalAtomic, type StoredProposal } from "../../../proposals-store.ts";

export const STATUS_KEY = "5.5" as const;

/** POST /api/proposals/:id/apply */
export function proposalApply(res: ServerResponse, kbRoot: string, id: string): void {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return json(res, 404, { error: "proposal_not_found", proposal_id: id });
  if (!canApply(proposal.status)) {
    return json(res, 409, { error: "not_approved", status: proposal.status, hint: "只有 approved 可应用" });
  }

  const currentBase = readBaseBinding(kbRoot);
  const stale = baseBindingMismatch(proposal.base_binding, currentBase);
  if (stale) {
    const marked: StoredProposal = { ...proposal, status: "stale", updated_at: new Date().toISOString(), rejection_reason: stale };
    writeProposalAtomic(kbRoot, marked);
    return json(res, 409, { error: "base_changed", message: stale });
  }

  const content = contentOf(
    proposal.input,
    proposal.input.proposal_type === "config" && existsSync(join(kbRoot, proposal.target_path))
      ? readFileSync(join(kbRoot, proposal.target_path), "utf8")
      : "",
  );

  try {
    const result = applyRuleProposal({
      kbRoot,
      proposalId: proposal.id,
      status: proposal.status,
      targetVariant: proposal.target_variant,
      targetPath: proposal.target_path,
      recordedTargetSha256: proposal.target_sha256,
      recordedBase: proposal.base_binding,
      currentBase,
      content,
    });
    const now = new Date().toISOString();
    const applied: StoredProposal = { ...proposal, status: "applied", applied_at: now, applied_sha256: result.appliedSha256, updated_at: now };
    writeProposalAtomic(kbRoot, applied);
    json(res, 200, { ok: true, result, proposal: { ...applied, input: undefined } });
  } catch (err) {
    if (err instanceof RuleApplyError) {
      const failed: StoredProposal = {
        ...proposal,
        status: err.code === "target_changed" || err.code === "base_changed" ? "stale" : "failed",
        updated_at: new Date().toISOString(),
        rejection_reason: err.message,
      };
      writeProposalAtomic(kbRoot, failed);
      return json(res, 409, { error: err.code, message: err.message });
    }
    json(res, 500, { error: "apply_failed", message: (err as Error).message });
  }
}
