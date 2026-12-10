// 应用：approved → 写入规则库（事务 + 白名单 + 基座/目标双校验）
//
// 纯业务函数：只收数据、只返结果，HTTP 适配在 proposals-api.ts。
// 归 proposals/ 而不是 intake/：应用是提案的通用动作。
//
// 跨进程互斥（Batch 3.1.1 P0-2，评审要求）：
// 「读提案 → 校验 → 写目标文件 → 写回状态」全程持 kbRoot 提案写锁。
// 为什么不「两道锁内操作 + 中间放锁」：放锁期间第二个进程会拿着同一个 approved 提案进来，
// 重复写目标文件——CAS 只能保护提案 JSON，撤不回已经发生的文件副作用。
// 这里写的是本地文件（毫秒级），不值得为几毫秒牺牲事务互斥。
//
// 崩溃窗口（目标文件已写、提案状态未写回）仍在，留给 Batch 4 的 Apply Intent。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { baseBindingMismatch, canApply } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { applyRuleProposal, contentOf, RuleApplyError } from "../../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { readBaseBinding, readProposal, withProposalWriteLock, type StoredProposal } from "./store.ts";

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
      currentRevision?: number;
    };

/** 应用一条 approved 提案；返回落盘后的提案记录（含 applied_sha256，恢复判定要它） */
export async function applyProposal(kbRoot: string, id: string, expectedRevision?: number): Promise<ApplyResult> {
  return withProposalWriteLock(kbRoot, (io) => {
    const proposal = io.read(id);
    if (!proposal) return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id } as const;
    if (expectedRevision !== undefined && expectedRevision !== proposal.revision) {
      return {
        ok: false,
        httpStatus: 409,
        error: "revision_conflict",
        proposalId: id,
        proposalStatus: proposal.status,
        currentRevision: proposal.revision,
        hint: "提案已被改过，请刷新后重新审核",
      } as const;
    }
    if (!canApply(proposal.status)) {
      // 第二个进程在这里被挡住：第一个已经把它变成 applied
      return { ok: false, httpStatus: 409, error: "not_approved", proposalId: id, proposalStatus: proposal.status, hint: "只有 approved 可应用" } as const;
    }

    const currentBase = readBaseBinding(kbRoot);
    const staleReason = baseBindingMismatch(proposal.base_binding, currentBase);
    if (staleReason) {
      io.commit({ ...proposal, status: "stale", rejection_reason: staleReason });
      return { ok: false, httpStatus: 409, error: "base_changed", proposalId: id, message: staleReason } as const;
    }

    const content = contentOf(
      proposal.input,
      proposal.input.proposal_type === "config" && existsSync(join(kbRoot, proposal.target_path))
        ? readFileSync(join(kbRoot, proposal.target_path), "utf8")
        : "",
    );

    try {
      // 持锁写目标文件：同一提案不可能被两个进程同时应用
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
      const applied = io.commit({ ...proposal, status: "applied", applied_at: new Date().toISOString(), applied_sha256: result.appliedSha256 });
      return { ok: true, result, proposal: applied } as const;
    } catch (err) {
      if (err instanceof RuleApplyError) {
        io.commit({
          ...proposal,
          status: err.code === "target_changed" || err.code === "base_changed" ? "stale" : "failed",
          rejection_reason: err.message,
        });
        return { ok: false, httpStatus: 409, error: err.code, proposalId: id, message: err.message } as const;
      }
      return { ok: false, httpStatus: 500, error: "apply_failed", proposalId: id, message: (err as Error).message } as const;
    }
  });
}

// 保留只读入口，方便调用方在不应用的情况下先看当前状态
export { readProposal };
