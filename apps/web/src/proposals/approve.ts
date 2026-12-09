// 批准：ready → approved（人签个字，正文才允许落盘）
//
// 纯业务函数：入参是数据，出参是「结果或无 HTTP 语义的失败描述」。
// 这样 CLI / Agent / 后台 Worker 都能直接调用，HTTP 适配在 proposals-api.ts。
// 归 proposals/ 而不是 intake/：批准是提案的通用动作，工作台也调它（第 5 步只是其中一个入口）。
//
// 并发：写入走 store.updateProposal（锁内重读 + CAS）。
// 只有 ready 可批准：draft 还没生成完、applied 已经落盘、stale 需要重建。
import { canApprove } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { readProposal, updateProposal, type StoredProposal } from "./store.ts";

export type ApproveResult =
  | { ok: true; proposal: StoredProposal }
  | {
      ok: false;
      /** 建议的 HTTP 状态码；非 HTTP 调用方按 error 自行处理 */
      httpStatus: number;
      error: "proposal_not_found" | "not_ready" | "revision_conflict";
      proposalId: string;
      /** 失败时的提案状态（给人看「为什么不能批准」） */
      proposalStatus?: StoredProposal["status"];
      hint?: string;
      /** revision_conflict 时带上磁盘上的最新版本，供调用方刷新 */
      currentRevision?: number;
    };

/** 批准一条 ready 提案；approver 省略时为 local-user */
export async function approveProposal(kbRoot: string, id: string, approver?: string, expectedRevision?: number): Promise<ApproveResult> {
  const existing = readProposal(kbRoot, id);
  if (!existing) return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id };

  const who = typeof approver === "string" && approver.trim() ? approver.trim().slice(0, 40) : "local-user";
  const now = new Date().toISOString();
  const outcome = await updateProposal(kbRoot, id, expectedRevision, (current) => {
    if (!canApprove(current.status)) return { reject: current.status };
    return { ...current, status: "approved", approved_by: who, approved_at: now };
  });

  if (outcome.ok) return { ok: true, proposal: outcome.proposal };
  if (outcome.reason === "not_found") return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id };
  if (outcome.reason === "revision_conflict") {
    return {
      ok: false,
      httpStatus: 409,
      error: "revision_conflict",
      proposalId: id,
      proposalStatus: outcome.current.status,
      currentRevision: outcome.current.revision,
      hint: "提案已被改过，请刷新后重新审核",
    };
  }
  // rejected：updater 返回的正是当前状态
  return {
    ok: false,
    httpStatus: 409,
    error: "not_ready",
    proposalId: id,
    proposalStatus: outcome.error as StoredProposal["status"],
    hint: "只有 ready 可批准",
  };
}
