// 提案存储：<kb>/.rule-studio/proposals/*.json 的读、写、编号、基座快照
//
// 提案是 Change 的通用产物（工作台、需求分析第 5 步、将来的 CLI / Agent 都写它），
// 所以归在 proposals/ 而不是 intake/。这里只有文件操作：没有 HTTP，也没有业务判定。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { BaseBinding, ConfigProposalInput, RuleProposalInput } from "../../../../packages/kb-domain/src/contracts/rule-proposal.ts";

export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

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

export function proposalsDir(kbRoot: string): string {
  return join(kbRoot, ".rule-studio", "proposals");
}

export function proposalPath(kbRoot: string, id: string): string {
  return join(proposalsDir(kbRoot), `${id}.json`);
}

export function readProposal(kbRoot: string, id: string): StoredProposal | undefined {
  const file = proposalPath(kbRoot, id);
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, "utf8")) as StoredProposal;
}

export function writeProposalAtomic(kbRoot: string, proposal: StoredProposal): void {
  const dir = proposalsDir(kbRoot);
  mkdirSync(dir, { recursive: true });
  const tmp = `${proposalPath(kbRoot, proposal.id)}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(proposal, null, 2)}\n`, "utf8");
  renameSync(tmp, proposalPath(kbRoot, proposal.id));
}

export function nextProposalId(kbRoot: string): string {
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
export function readBaseBinding(kbRoot: string): BaseBinding {
  const manifestFile = join(kbRoot, "rulebook", "specs", "base", "hangzhou", "manifest.yaml");
  if (!existsSync(manifestFile)) return { ruleset_id: "unknown", version: "0.0.0", content_hash: "0".repeat(64) };
  const text = readFileSync(manifestFile, "utf8");
  const rulesetId = /ruleset_id:\s*(\S+)/.exec(text)?.[1] ?? "unknown";
  const version = /^version:\s*(\S+)/m.exec(text)?.[1] ?? "0.0.0";
  const contentHash = /content_hash:\s*(\S+)/.exec(text)?.[1] ?? sha256(text);
  return { ruleset_id: rulesetId, version, content_hash: contentHash };
}

export interface ProposalSummary {
  id: string;
  proposal_type: StoredProposal["proposal_type"];
  target_variant: string;
  status: StoredProposal["status"];
  target_path: string;
  created_at: string;
  approved_by?: string;
}

/** 列表：只给列表页需要的字段（不把正文塞进列表） */
export function listProposals(kbRoot: string): ProposalSummary[] {
  const dir = proposalsDir(kbRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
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
}
