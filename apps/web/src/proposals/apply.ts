// 应用：approved → 写入规则库（事务 + 白名单 + 基座/目标双校验）
//
// 纯业务函数：只收数据、只返结果，HTTP 适配在 proposals-api.ts。
// 归 proposals/ 而不是 intake/：应用是提案的通用动作。
//
// 并发与副作用（设计稿 v1.1 §4.2.1）：
// 1. 锁内只读校验（inspectProposal）→ 出锁
// 2. 出锁写目标文件（慢 IO，不持锁，避免阻塞其它提案写入）
// 3. 再进锁 CAS 提交（expectedRevision = 第 1 步读到的版本）
//    有人在这期间改了提案 → revision_conflict，如实报错不覆盖
// 崩溃窗口（目标已写、提案未写回）本批不修，留给 Batch 4 的 Apply Intent。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { baseBindingMismatch, canApply } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";
import { applyRuleProposal, contentOf, RuleApplyError } from "../../../../packages/studio-runtime/src/transaction/apply-rule.ts";
import { inspectProposal, readBaseBinding, readProposal, updateProposal, type StoredProposal } from "./store.ts";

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
  // ① 锁内只读 + 校验
  const proposal = await inspectProposal(kbRoot, id);
  if (!proposal) return { ok: false, httpStatus: 404, error: "proposal_not_found", proposalId: id };
  if (expectedRevision !== undefined && expectedRevision !== proposal.revision) {
    return {
      ok: false,
      httpStatus: 409,
      error: "revision_conflict",
      proposalId: id,
      proposalStatus: proposal.status,
      currentRevision: proposal.revision,
      hint: "提案已被改过，请刷新后重新审核",
    };
  }
  if (!canApply(proposal.status)) {
    return { ok: false, httpStatus: 409, error: "not_approved", proposalId: id, proposalStatus: proposal.status, hint: "只有 approved 可应用" };
  }

  const currentBase = readBaseBinding(kbRoot);
  const staleReason = baseBindingMismatch(proposal.base_binding, currentBase);
  if (staleReason) {
    await updateProposal(kbRoot, id, proposal.revision, (current) => ({ ...current, status: "stale", rejection_reason: staleReason }));
    return { ok: false, httpStatus: 409, error: "base_changed", proposalId: id, message: staleReason };
  }

  const content = contentOf(
    proposal.input,
    proposal.input.proposal_type === "config" && existsSync(join(kbRoot, proposal.target_path))
      ? readFileSync(join(kbRoot, proposal.target_path), "utf8")
      : "",
  );

  // ② 出锁：写目标文件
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
    // ③ 再进锁：CAS 提交
    const applied = await updateProposal(kbRoot, id, proposal.revision, (current) => ({
      ...current,
      status: "applied",
      applied_at: new Date().toISOString(),
      applied_sha256: result.appliedSha256,
    }));
    if (!applied.ok) {
      return {
        ok: false,
        httpStatus: 409,
        error: applied.reason === "revision_conflict" ? "revision_conflict" : "apply_not_recorded",
        proposalId: id,
        ...(applied.reason === "revision_conflict" ? { currentRevision: applied.current.revision, proposalStatus: applied.current.status } : {}),
        message: "目标文件已写入，但提案记录未能更新；提案已被其它进程修改，需要人工核对",
      };
    }
    return { ok: true, result, proposal: applied.proposal };
  } catch (err) {
    if (err instanceof RuleApplyError) {
      await updateProposal(kbRoot, id, proposal.revision, (current) => ({
        ...current,
        status: err.code === "target_changed" || err.code === "base_changed" ? "stale" : "failed",
        rejection_reason: err.message,
      }));
      return { ok: false, httpStatus: 409, error: err.code, proposalId: id, message: err.message };
    }
    return { ok: false, httpStatus: 500, error: "apply_failed", proposalId: id, message: (err as Error).message };
  }
}

// 保留只读入口，方便调用方在不应用的情况下先看当前状态
export { readProposal };
