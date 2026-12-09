// Batch 0-B 契约的 HTTP 落地：规则 / 配置提案的创建、审批、应用
//
// 统一 API（评审方案 B）：
//   POST /api/proposals              创建候选提案（预览，不写 specs/）
//   POST /api/proposals/:id/approve  人工批准
//   POST /api/proposals/:id/apply    应用（事务 + 白名单 + 双校验）
//   GET  /api/proposals              列出提案
//
// 与现有 /api/proposal（文档 Mutation）并存但互不复用：
// 文档提案的 op 语义是 append/replace-text/...，规则提案是 add/modify/inherit，
// 强行共用会生成一张谁都看不懂的联合 Schema。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { IncomingMessage, ServerResponse } from "node:http";

import {
  baseBindingMismatch,
  canApply,
  canApprove,
  proposalInputSchemaFor,
  type BaseBinding,
  type ConfigProposalInput,
  type RuleProposalInput,
} from "../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import {
  applyRuleProposal,
  contentOf,
  targetPathOf,
  RuleApplyError,
} from "../../../packages/studio-runtime/src/transaction/apply-rule.ts";

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

export interface StoredProposal {
  id: string;
  proposal_type: "rule" | "config";
  change_id: string | null;
  target_variant: string;
  status: "draft" | "ready" | "approved" | "applied" | "rejected" | "stale" | "failed";
  base_binding: BaseBinding;
  target_path: string;
  target_sha256: string | null;
  created_at: string;
  updated_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  applied_at?: string | null;
  applied_sha256?: string | null;
  rejection_reason?: string | null;
  input: RuleProposalInput | ConfigProposalInput;
}

function proposalsDir(kbRoot: string): string {
  return join(kbRoot, ".rule-studio", "proposals");
}

function proposalPath(kbRoot: string, id: string): string {
  return join(proposalsDir(kbRoot), `${id}.json`);
}

function readProposal(kbRoot: string, id: string): StoredProposal | undefined {
  const file = proposalPath(kbRoot, id);
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, "utf8")) as StoredProposal;
}

function writeProposalAtomic(kbRoot: string, proposal: StoredProposal): void {
  const dir = proposalsDir(kbRoot);
  mkdirSync(dir, { recursive: true });
  const tmp = `${proposalPath(kbRoot, proposal.id)}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(proposal, null, 2)}\n`, "utf8");
  renameSync(tmp, proposalPath(kbRoot, proposal.id));
}

function nextProposalId(kbRoot: string): string {
  const dir = proposalsDir(kbRoot);
  if (!existsSync(dir)) return "PR-001";
  const used = readdirSync(dir)
    .filter((n) => /^PR-\d{3}\.json$/.test(n))
    .map((n) => Number(n.slice(3, 6)))
    .sort((a, b) => a - b);
  let next = 1;
  for (const n of used) {
    if (n === next) next += 1;
    else break;
  }
  return `PR-${String(next).padStart(3, "0")}`;
}

/** 读当前基座快照（杭州） */
function readBaseBinding(kbRoot: string): BaseBinding {
  const manifestFile = join(kbRoot, "rulebook", "specs", "base", "hangzhou", "manifest.yaml");
  if (!existsSync(manifestFile)) return { ruleset_id: "unknown", version: "0.0.0", content_hash: "0".repeat(64) };
  const text = readFileSync(manifestFile, "utf8");
  const rulesetId = /ruleset_id:\s*(\S+)/.exec(text)?.[1] ?? "unknown";
  const version = /^version:\s*(\S+)/m.exec(text)?.[1] ?? "0.0.0";
  const contentHash = /content_hash:\s*(\S+)/.exec(text)?.[1] ?? sha256(text);
  return { ruleset_id: rulesetId, version, content_hash: contentHash };
}

function jsonOut(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}

export interface ProposalRequestContext {
  kbRoot: string;
  /** 路由捕获的 proposal id（approve / apply 时存在） */
  proposalId?: string;
  /** 动作：create / approve / apply / list */
  action: "create" | "approve" | "apply" | "list";
}

/** 提案路由总入口 */
export function handleProposals(
  res: ServerResponse,
  ctx: ProposalRequestContext,
  body: Record<string, unknown>,
): void {
  switch (ctx.action) {
    case "list":
      return listProposals(res, ctx.kbRoot);
    case "create":
      return createProposal(res, ctx.kbRoot, body);
    case "approve":
      return approveProposal(res, ctx.kbRoot, ctx.proposalId!, body);
    case "apply":
      return applyStoredProposal(res, ctx.kbRoot, ctx.proposalId!, body);
  }
}

function listProposals(res: ServerResponse, kbRoot: string): void {
  const dir = proposalsDir(kbRoot);
  if (!existsSync(dir)) return jsonOut(res, 200, { proposals: [] });
  const proposals = readdirSync(dir)
    .filter((n) => n.endsWith(".json") && !n.endsWith(".tmp"))
    .map((n) => JSON.parse(readFileSync(join(dir, n), "utf8")) as StoredProposal)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      id: p.id,
      proposal_type: p.proposal_type,
      target_variant: p.target_variant,
      status: p.status,
      target_path: p.target_path,
      created_at: p.created_at,
      ...(p.approved_by ? { approved_by: p.approved_by } : {}),
    }));
  jsonOut(res, 200, { proposals });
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

function approveProposal(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): void {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return jsonOut(res, 404, { error: "proposal_not_found", proposal_id: id });
  if (!canApprove(proposal.status)) {
    return jsonOut(res, 409, { error: "not_ready", status: proposal.status, hint: "只有 ready 可批准" });
  }
  const approver = typeof body.approved_by === "string" && body.approved_by.trim() ? body.approved_by.trim().slice(0, 40) : "local-user";
  const now = new Date().toISOString();
  const next: StoredProposal = { ...proposal, status: "approved", approved_by: approver, approved_at: now, updated_at: now };
  writeProposalAtomic(kbRoot, next);
  jsonOut(res, 200, { ok: true, proposal: { ...next, input: undefined } });
}

function applyStoredProposal(res: ServerResponse, kbRoot: string, id: string, body: Record<string, unknown>): void {
  const proposal = readProposal(kbRoot, id);
  if (!proposal) return jsonOut(res, 404, { error: "proposal_not_found", proposal_id: id });
  if (!canApply(proposal.status)) {
    return jsonOut(res, 409, { error: "not_approved", status: proposal.status, hint: "只有 approved 可应用" });
  }

  const currentBase = readBaseBinding(kbRoot);
  const stale = baseBindingMismatch(proposal.base_binding, currentBase);
  if (stale) {
    const marked: StoredProposal = { ...proposal, status: "stale", updated_at: new Date().toISOString(), rejection_reason: stale };
    writeProposalAtomic(kbRoot, marked);
    return jsonOut(res, 409, { error: "base_changed", message: stale });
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
    const applied: StoredProposal = {
      ...proposal,
      status: "applied",
      applied_at: now,
      applied_sha256: result.appliedSha256,
      updated_at: now,
    };
    writeProposalAtomic(kbRoot, applied);
    jsonOut(res, 200, { ok: true, result, proposal: { ...applied, input: undefined } });
  } catch (err) {
    if (err instanceof RuleApplyError) {
      const failed: StoredProposal = {
        ...proposal,
        status: err.code === "target_changed" || err.code === "base_changed" ? "stale" : "failed",
        updated_at: new Date().toISOString(),
        rejection_reason: err.message,
      };
      writeProposalAtomic(kbRoot, failed);
      return jsonOut(res, 409, { error: err.code, message: err.message });
    }
    jsonOut(res, 500, { error: "apply_failed", message: (err as Error).message });
  }
}

/** 供测试与调用方复用的导出 */
/**
 * 更新 ready 状态提案的正文（骨架卡的人补内容）。
 *
 * 边界：
 * - 只允许 ready（approved/applied 的正文不能再改，否则与已批准内容不符）
 * - 只允许 rule 类型且有 content 的（inherit 没有正文）
 * - 改完重算 target_sha256 吗？不需要：target 还没写入，它是"提案创建时目标文件的状态"，
 *   用于 apply 时防止外部改动。这里改的是提案自身内容，不动基线。
 */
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

export { readProposal, nextProposalId, readBaseBinding, proposalPath };
