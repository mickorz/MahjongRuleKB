// 5.5 应用：approved → 写入规则库（事务 + 白名单 + 基座/目标双校验）
//
// 纯业务函数：只收数据、只返结果，HTTP 适配在 proposals-api.ts。
// CLI / Agent / 后台 Worker 调同一个函数，恢复判定也读同一份结果（见任务书 §3.5.5）。
//
// 边界：正文与目标路径由服务端推导；基座变过标 stale，目标被外部改过标 stale，
// 都不静默覆盖——人重新看一眼再决定。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { baseBindingMismatch, canApply } from "../../../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { applyRuleProposal, contentOf, RuleApplyError } from "../../../../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { readBaseBinding, readProposal, writeProposalAtomic, type StoredProposal } from "../../../proposals-store.ts";

export const STATUS_KEY = "5.5" as const;

export type ApplyResult =
  | { ok: true; result: ReturnType<typeof applyRuleProposal>; proposal: StoredProposal }
  | {
      ok: false;
      /** 建议的 HTTP 状态码；非 HTTP 调用方按 error 自行处理 */
      httpStatus: number;
      error: string;
      proposalId: string;
      proposalStatus?: StoredProposal["status"];
      message?: string;
      hint?: string;
    };

/** 应用一条 approved 提案；返回落盘后的提案记录（含 applied_sha256，恢复判定要它） */
export function applyProposal(kbRoot: string, id: string): ApplyResult {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id };
  if (!canApply(proposal.status)) {
    return { ok: false, httpStatus: 409, error: "not_approved", proposalId: id, proposalStatus: proposal.status, hint: "只有 approved 可应用" };
  }

  const currentBase = readBaseBinding(kbRoot);
  const staleReason = baseBindingMismatch(proposal.base_binding, currentBase);
  if (staleReason) {
    const marked: StoredProposal = { ...proposal, status: "stale", updated_at: new Date().toISOString(), rejection_reason: staleReason };
    writeProposalAtomic(kbRoot, marked);
    return { ok: false, httpStatus: 409, error: "base_changed", proposalId: id, message: staleReason };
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
    return { ok: true, result, proposal: applied };
  } catch (err) {
    if (err instanceof RuleApplyError) {
      const failed: StoredProposal = {
        ...proposal,
        status: err.code === "target_changed" || err.code === "base_changed" ? "stale" : "failed",
        updated_at: new Date().toISOString(),
        rejection_reason: err.message,
      };
      writeProposalAtomic(kbRoot, failed);
      return { ok: false, httpStatus: 409, error: err.code, proposalId: id, message: err.message };
    }
    return { ok: false, httpStatus: 500, error: "apply_failed", proposalId: id, message: (err as Error).message };
  }
}
