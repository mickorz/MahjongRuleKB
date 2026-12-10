// 提案路由总入口：规则 / 配置提案的创建与列表（通用入口，工作台与需求分析共用）
//
//   POST /api/proposals              创建候选提案（预览，不写 specs/）
//   POST /api/proposals/:id/approve  → 5.4 批准（intake/step-5-proposals/4-approve）
//   POST /api/proposals/:id/apply    → 5.5 应用（intake/step-5-proposals/5-apply）
//   POST /api/proposals/:id/body     → 5.3 补槽位（intake/step-5-proposals/3-edit-body）
//   GET  /api/proposals              列出提案
//
// 存储原语（读/写/编号/基座快照）在 proposals/store.ts：提案是 Change 的通用产物，
// 不属于 intake；批准与应用是「第 5 步」的业务动作，所以归到节点里。
//
// 与现有 /api/proposal（文档 Mutation）并存但互不复用：
// 文档提案的 op 语义是 append/replace-text/...，规则提案是 add/modify/inherit，
// 强行共用会生成一张谁都看不懂的联合 Schema。
import type { ServerResponse } from "node:http";

import { json } from "./http-response.ts";
import { listProposals } from "./proposals/store.ts";
import { createProposalRecord } from "./proposals/create.ts";
import { approveProposal } from "./proposals/approve.ts";
import { applyProposal } from "./proposals/apply.ts";

export type { StoredProposal, ProposalSummary } from "./proposals/store.ts";
export { readProposal, nextProposalId, readBaseBinding, proposalPath } from "./proposals/store.ts";
export { createProposalRecord } from "./proposals/create.ts";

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
export async function handleProposals(res: ServerResponse, ctx: ProposalRequestContext, body: Record<string, unknown>): Promise<void> {
  switch (ctx.action) {
    case "list":
      return jsonOut(res, 200, { proposals: listProposals(ctx.kbRoot) });
    case "create":
      return createProposal(res, ctx.kbRoot, body);
    case "approve":
      return approveHttp(res, ctx.kbRoot, ctx.proposalId!, body);
    case "apply":
      return applyHttp(res, ctx.kbRoot, ctx.proposalId!, body);
  }
}

/**
 * 可选 expected_revision：不传 = 老行为（不校验），合法非负整数 = 严格 CAS，
 * 传了但类型错 = 400（不能静默降级成「不校验」，否则客户端的并发保护形同虚设）。
 */
type ExpectedRevision = { ok: true; value: number | undefined } | { ok: false };

function expectedRevisionOf(body: Record<string, unknown>): ExpectedRevision {
  if (!("expected_revision" in body) || body.expected_revision === undefined) return { ok: true, value: undefined };
  const raw = body.expected_revision;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0) return { ok: true, value: raw };
  return { ok: false };
}

function badExpectedRevision(res: ServerResponse): void {
  json(res, 400, { error: "bad_request", message: "expected_revision 必须是非负整数（不传表示不校验）" });
}

/* ---------------- 5.4 / 5.5 的 HTTP 适配（业务在 intake 节点里，纯函数） ---------------- */

async function approveHttp(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): Promise<void> {
  const expected = expectedRevisionOf(body);
  if (!expected.ok) return badExpectedRevision(res);
  const result = await approveProposal(kbRoot, id, typeof body.approved_by === "string" ? body.approved_by : undefined, expected.value);
  if (!result.ok) {
    return json(res, result.httpStatus, {
      error: result.error,
      proposal_id: result.proposalId,
      ...(result.proposalStatus ? { status: result.proposalStatus } : {}),
      ...(result.hint ? { hint: result.hint } : {}),
      ...(result.currentRevision !== undefined ? { current_revision: result.currentRevision } : {}),
    });
  }
  json(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined } });
}

async function applyHttp(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): Promise<void> {
  const expected = expectedRevisionOf(body);
  if (!expected.ok) return badExpectedRevision(res);
  const result = await applyProposal(kbRoot, id, expected.value);
  if (!result.ok) {
    return json(res, result.httpStatus, {
      error: result.error,
      ...(result.error === "proposal_not_found" ? { proposal_id: result.proposalId } : {}),
      ...(result.proposalStatus ? { status: result.proposalStatus } : {}),
      ...(result.message ? { message: result.message } : {}),
      ...(result.hint ? { hint: result.hint } : {}),
      ...(result.currentRevision !== undefined ? { current_revision: result.currentRevision } : {}),
    });
  }
  json(res, 200, { ok: true, result: result.result, proposal: { ...result.proposal, input: undefined } });
}

async function createProposal(res: ServerResponse, kbRoot: string, body: Record<string, unknown>): Promise<void> {
  const result = await createProposalRecord(kbRoot, body);
  if (!result.ok) {
    return jsonOut(res, result.status, { error: result.error, ...(result.issues ? { issues: result.issues } : {}) });
  }
  jsonOut(res, 200, { ok: true, proposal: { ...result.proposal, input: undefined }, preview: result.preview });
}
