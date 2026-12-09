// 5.3 补槽位：改 ready 提案的正文（骨架卡的人补内容）
//
// 纯业务函数：只收数据、只返结果，HTTP 适配在 intake/routes.ts（proposalBodyUpdate / proposalBodyGet）。
//
// 边界：
// - 只允许 ready（approved/applied 的正文不能再改，否则与已批准内容不符）
// - 只允许 rule 类型且有 content 的（inherit 没有正文）
// - 目标文件还没写入，所以不动 target_sha256（那是「提案创建时目标文件的状态」）
import { readProposal, writeProposalAtomic, type StoredProposal } from "../../../proposals-store.ts";

export const STATUS_KEY = "5.3" as const;

export function updateProposalBody(
  kbRoot: string,
  id: string,
  body: string,
): { ok: true; proposal: StoredProposal } | { ok: false; status: number; error: string; message?: string } {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return { ok: false, status: 404, error: "proposal_not_found" };
  if (proposal.status !== "ready") {
    return { ok: false, status: 409, error: "not_ready", message: `只有 ready 可编辑正文，当前是 ${proposal.status}` };
  }
  if (proposal.proposal_type !== "rule") {
    return { ok: false, status: 400, error: "not_rule_proposal" };
  }
  const input = proposal.input as { operation?: string; content?: { meta: unknown; body: string } };
  if (input.operation === "inherit" || !input.content) {
    return { ok: false, status: 400, error: "no_body", message: "继承提案没有正文可编辑" };
  }
  if (!body.trim()) return { ok: false, status: 400, error: "empty_body" };

  const next: StoredProposal = {
    ...proposal,
    updated_at: new Date().toISOString(),
    input: { ...(input as object), content: { ...input.content, body } } as StoredProposal["input"],
  };
  writeProposalAtomic(kbRoot, next);
  return { ok: true, proposal: next };
}

/** 读提案的正文（供界面预填编辑器） */
export function readProposalBody(kbRoot: string, id: string): string | undefined {
  const proposal = readProposal(kbRoot, id);
  if (!proposal || proposal.proposal_type !== "rule") return undefined;
  const input = proposal.input as { content?: { body?: string } };
  return input.content?.body;
}
