// 创建提案：校验输入 → 推导目标路径与内容 → 分配编号 → 原子落盘
//
// 目标路径与内容一律由服务端推导，不接受调用方指定。
// 兼容两种入参信封：{ proposal_type, input, change_id } 与直接给完整提案体。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { proposalInputSchemaFor } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import type { ConfigProposalInput, RuleProposalInput } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { contentOf, targetPathOf } from "../../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { createStoredProposal, readBaseBinding, sha256, type StoredProposal } from "./store.ts";

/**
 * 创建提案记录（纯业务，不含 HTTP）。供 /api/proposals 与需求分析的自动生成复用。
 * 目标路径与内容一律由服务端推导，不接受调用方指定。
 */
export async function createProposalRecord(
  kbRoot: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; proposal: StoredProposal; preview: { path: string; content: string; bytes: number } } | { ok: false; status: number; error: string; issues?: string[] }> {
  const type = body.proposal_type;
  if (type !== "rule" && type !== "config") {
    return { ok: false, status: 400, error: "bad_proposal_type" };
  }
  const schema = proposalInputSchemaFor(type);
  if (!schema) return { ok: false, status: 400, error: "unsupported_type" };
  const parsed = schema.safeParse(body.input ?? body);
  if (!parsed.success) {
    return { ok: false, status: 400, error: "invalid_proposal", issues: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`) };
  }
  const input = parsed.data as RuleProposalInput | ConfigProposalInput;
  const targetVariant = input.target_variant;

  const targetPath = targetPathOf(targetVariant, input);
  const targetAbs = join(kbRoot, targetPath);
  const targetSha = existsSync(targetAbs) ? sha256(readFileSync(targetAbs)) : null;
  const base = readBaseBinding(kbRoot);

  const content = contentOf(
    input,
    input.proposal_type === "config" && existsSync(targetAbs) ? readFileSync(targetAbs, "utf8") : "",
  );

  const now = new Date().toISOString();
  // 编号在锁内分配（createStoredProposal），这里只准备内容
  const draft = {
    proposal_type: input.proposal_type,
    change_id: typeof body.change_id === "string" && /^CHG-\d{3}$/.test(body.change_id) ? body.change_id : null,
    target_variant: targetVariant,
    status: "ready",
    base_binding: base,
    target_path: targetPath,
    target_sha256: targetSha,
    created_at: now,
    updated_at: now,
    approved_by: null,
    approved_at: null,
    applied_at: null,
    applied_sha256: null,
    rejection_reason: null,
    input,
  };
  const proposal = await createStoredProposal(kbRoot, () => draft as Parameters<typeof createStoredProposal>[1] extends (id: string) => infer D ? D : never);
  return { ok: true, proposal, preview: { path: targetPath, content, bytes: Buffer.byteLength(content, "utf8") } };
}
