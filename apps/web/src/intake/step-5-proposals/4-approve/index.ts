// 5.4 批准：ready → approved（人签个字，正文才允许落盘）
//
// 纯业务函数：入参是数据，出参是「结果或无 HTTP 语义的失败描述」。
// 这样 CLI / Agent / 后台 Worker 都能直接调用，HTTP 适配在 proposals-api.ts。
//
// 只有 ready 可批准：draft 还没生成完、applied 已经落盘、stale 需要重建。
import { canApprove } from "../../../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { readProposal, writeProposalAtomic, type StoredProposal } from "../../../proposals-store.ts";

export const STATUS_KEY = "5.4" as const;

export type ApproveResult =
  | { ok: true; proposal: StoredProposal }
  | {
      ok: false;
      /** 建议的 HTTP 状态码；非 HTTP 调用方按 error 自行处理 */
      httpStatus: number;
      error: "proposal_not_found" | "not_ready";
      proposalId: string;
      /** 失败时的提案状态（给人看「为什么不能批准」） */
      proposalStatus?: StoredProposal["status"];
      hint?: string;
    };

/** 批准一条 ready 提案；approver 省略时为 local-user */
export function approveProposal(kbRoot: string, id: string, approver?: string): ApproveResult {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id };
  if (!canApprove(proposal.status)) {
    return { ok: false, httpStatus: 409, error: "not_ready", proposalId: id, proposalStatus: proposal.status, hint: "只有 ready 可批准" };
  }
  const who = typeof approver === "string" && approver.trim() ? approver.trim().slice(0, 40) : "local-user";
  const now = new Date().toISOString();
  const next: StoredProposal = { ...proposal, status: "approved", approved_by: who, approved_at: now, updated_at: now };
  writeProposalAtomic(kbRoot, next);
  return { ok: true, proposal: next };
}
