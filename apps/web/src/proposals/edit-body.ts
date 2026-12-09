// 正文编辑（补骨架槽位）：改 ready 提案的正文
//
// 提案的通用动作，工作台与第 5 步都调它；纯业务函数，只收数据、只返结果。
// HTTP 适配在 proposals-api.ts（GET/POST /api/proposals/:id/body）。
//
// 边界：
// - 只允许 ready（approved/applied 的正文不能再改，否则与已批准内容不符）
// - 只允许 rule 类型且有 content 的（inherit 没有正文）
// - 目标文件还没写入，所以不动 target_sha256（那是「提案创建时目标文件的状态」）
// - 并发走 store.updateProposal：锁内重读 + CAS，两个编辑器不会互相覆盖
import { readProposal, updateProposal, type StoredProposal } from "./store.ts";

export function readProposalBody(kbRoot: string, id: string): string | undefined {
  const proposal = readProposal(kbRoot, id);
  if (!proposal || proposal.proposal_type !== "rule") return undefined;
  const input = proposal.input as { content?: { body?: string } };
  return input.content?.body;
}

export async function updateProposalBody(
  kbRoot: string,
  id: string,
  body: string,
  expectedRevision?: number,
): Promise<
  | { ok: true; proposal: StoredProposal }
  | { ok: false; status: number; error: string; message?: string; current?: StoredProposal }
> {
  const outcome = await updateProposal(kbRoot, id, expectedRevision, (current) => {
    if (current.status !== "ready") return { reject: `not_ready:${current.status}` };
    if (current.proposal_type !== "rule") return { reject: "not_rule_proposal" };
    const input = current.input as { operation?: string; content?: { meta: unknown; body: string } };
    if (input.operation === "inherit" || !input.content) return { reject: "no_body" };
    if (!body.trim()) return { reject: "empty_body" };
    return { ...current, input: { ...(input as object), content: { ...input.content, body } } as StoredProposal["input"] };
  });

  if (outcome.ok) return { ok: true, proposal: outcome.proposal };
  if (outcome.reason === "not_found") return { ok: false, status: 404, error: "proposal_not_found" };
  if (outcome.reason === "revision_conflict") {
    return {
      ok: false,
      status: 409,
      error: "revision_conflict",
      message: "提案已被改过，请刷新后重新编辑",
      current: outcome.current,
    };
  }
  // rejected：`not_ready:<status>` 或固定的错误码
  const [code, state] = outcome.error.split(":");
  if (code === "not_ready") return { ok: false, status: 409, error: "not_ready", message: `只有 ready 可编辑正文，当前是 ${state}` };
  return { ok: false, status: 400, error: code ?? outcome.error };
}
