// 5.4 批准：ready → approved（人签个字，正文才允许落盘）
//
// 只有 ready 可批准：draft 还没生成完、applied 已经落盘、stale 需要重建。
import type { ServerResponse } from "node:http";

import { json } from "../../../http-response.ts";
import { canApprove } from "../../../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { readProposal, writeProposalAtomic, type StoredProposal } from "../../../proposals-store.ts";

export const STATUS_KEY = "5.4" as const;

/** POST /api/proposals/:id/approve */
export function proposalApprove(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): void {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return json(res, 404, { error: "proposal_not_found", proposal_id: id });
  if (!canApprove(proposal.status)) {
    return json(res, 409, { error: "not_ready", status: proposal.status, hint: "只有 ready 可批准" });
  }
  const approver = typeof body.approved_by === "string" && body.approved_by.trim() ? body.approved_by.trim().slice(0, 40) : "local-user";
  const now = new Date().toISOString();
  const next: StoredProposal = { ...proposal, status: "approved", approved_by: approver, approved_at: now, updated_at: now };
  writeProposalAtomic(kbRoot, next);
  json(res, 200, { ok: true, proposal: { ...next, input: undefined } });
}
