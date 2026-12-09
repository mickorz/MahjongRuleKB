// 提案路由总入口：规则 / 配置提案的创建与列表（通用入口，工作台与需求分析共用）
//
//   POST /api/proposals              创建候选提案（预览，不写 specs/）
//   POST /api/proposals/:id/approve  → 5.4 批准（intake/step-5-proposals/4-approve）
//   POST /api/proposals/:id/apply    → 5.5 应用（intake/step-5-proposals/5-apply）
//   POST /api/proposals/:id/body     → 5.3 补槽位（intake/step-5-proposals/3-edit-body）
//   GET  /api/proposals              列出提案
//
// 存储原语（读/写/编号/基座快照）在 proposals-store.ts：提案是 Change 的通用产物，
// 不属于 intake；批准与应用是「第 5 步」的业务动作，所以归到节点里。
//
// 与现有 /api/proposal（文档 Mutation）并存但互不复用：
// 文档提案的 op 语义是 append/replace-text/...，规则提案是 add/modify/inherit，
// 强行共用会生成一张谁都看不懂的联合 Schema。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { ServerResponse } from "node:http";

import { proposalInputSchemaFor } from "../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import type { ConfigProposalInput, RuleProposalInput } from "../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { contentOf, targetPathOf } from "../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { json } from "./http-response.ts";
import {
  listProposals,
  nextProposalId,
  readBaseBinding,
  sha256,
  writeProposalAtomic,
  type StoredProposal,
} from "./proposals-store.ts";
import { approveProposal } from "./intake/step-5-proposals/4-approve/index.ts";
import { applyProposal } from "./intake/step-5-proposals/5-apply/index.ts";

export type { StoredProposal, ProposalSummary } from "./proposals-store.ts";
export { readProposal, nextProposalId, readBaseBinding, proposalPath } from "./proposals-store.ts";

export interface ProposalRequestContext {
  kbRoot: string;
  /** 路由捕获的 proposal id（approve / apply 时存在） */
  proposalId?: string;
  /** 动作：create / approve / apply / list */
  action: "create" | "approve" | "apply" | "list";
}

const jsonOut = json;

/**
 * 提案路由总入口（工作台的 /api/proposals*）。
 *
 * 分层：列表/创建写在这里（通用提案入口），批准与应用已归位到需求分析第 5 步的节点
 * （5.4 批准 / 5.5 应用）——它们是同一个业务动作，不能两份实现。
 */
export function handleProposals(res: ServerResponse, ctx: ProposalRequestContext, body: Record<string, unknown>): void {
  switch (ctx.action) {
    case "list":
      return jsonOut(res, 200, { proposals: listProposals(ctx.kbRoot) });
    case "create":
      return createProposal(res, ctx.kbRoot, body);
    case "approve":
      return approveHttp(res, ctx.kbRoot, ctx.proposalId!, body);
    case "apply":
      return applyHttp(res, ctx.kbRoot, ctx.proposalId!);
  }
}

/* ---------------- 5.4 / 5.5 的 HTTP 适配（业务在 intake 节点里，纯函数） ---------------- */

function approveHttp(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): void {
  const result = approveProposal(kbRoot, id, typeof body.approved_by === "string" ? body.approved_by : undefined);
  if (!result.ok) {
    return json(res, result.httpStatus, {
      error: result.error,
      proposal_id: result.proposalId,
      ...(result.proposalStatus ? { status: result.proposalStatus } : {}),
      ...(result.hint ? { hint: result.hint } : {}),
    });
  }
  json(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined } });
}

function applyHttp(res: ServerResponse, kbRoot: string, id: string): void {
  const result = applyProposal(kbRoot, id);
  if (!result.ok) {
    return json(res, result.httpStatus, {
      error: result.error,
      ...(result.error === "proposal_not_found" ? { proposal_id: result.proposalId } : {}),
      ...(result.proposalStatus ? { status: result.proposalStatus } : {}),
      ...(result.message ? { message: result.message } : {}),
      ...(result.hint ? { hint: result.hint } : {}),
    });
  }
  json(res, 200, { ok: true, result: result.result, proposal: { ...result.proposal, input: undefined } });
}

/**
 * 创建提案记录（纯业务，不含 HTTP）。供 /api/proposals 与需求分析的自动生成复用。
 * 目标路径与内容一律由服务端推导，不接受调用方指定。
 */
export function createProposalRecord(
  kbRoot: string,
  body: Record<string, unknown>,
): { ok: true; proposal: StoredProposal; preview: { path: string; content: string; bytes: number } } | { ok: false; status: number; error: string; issues?: string[] } {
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

  const id = nextProposalId(kbRoot);
  const now = new Date().toISOString();
  const proposal: StoredProposal = {
    id,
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
  writeProposalAtomic(kbRoot, proposal);
  return { ok: true, proposal, preview: { path: targetPath, content, bytes: Buffer.byteLength(content, "utf8") } };
}

function createProposal(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): void {
  const result = createProposalRecord(kbRoot, body);
  if (!result.ok) {
    return jsonOut(res, result.status, { error: result.error, ...(result.issues ? { issues: result.issues } : {}) });
  }
  jsonOut(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined }, preview: result.preview });
}
