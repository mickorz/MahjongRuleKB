// 规则 / 配置提案的原子提交
//
// 与 apply.ts（文档提案）的区别：
// - 文档提案要递增 document.json 的 document_version 并双写；
// - 规则提案只写一个目标文件（specs/variants/<v>/<dir>/<id>.md 或 config.yaml），
//   没有文档版本概念，但多了 base_binding 基座快照校验与路径白名单。
//
// 安全边界（与文档提案同一口径）：
// 1. 先取写锁，再校验
// 2. 目标路径必须过白名单（只允许本变体目录）
// 3. 基座快照必须与提案记录一致（防拷问期间基座升级导致结论失效）
// 4. 目标文件当前 Hash 必须与提案记录一致（防外部编辑被覆盖）
// 5. 原子写：temp + rename；失败恢复原内容或删除新文件
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";

import { rejectReasonForTargetPath } from "../../../kb-domain/src/contracts/rule-proposal.ts";
import type { BaseBinding, ConfigProposalInput, RuleProposalInput } from "../../../kb-domain/src/contracts/rule-proposal.ts";
import { ruleCardPath } from "../../../kb-domain/src/contracts/rule-proposal.ts";

export type RuleApplyErrorCode =
  | "not_approved"
  | "path_denied"
  | "base_changed"
  | "target_changed"
  | "write_failed"
  | "lock_busy";

export class RuleApplyError extends Error {
  readonly code: RuleApplyErrorCode;
  constructor(message: string, code: RuleApplyErrorCode) {
    super(message);
    this.code = code;
    this.name = "RuleApplyError";
  }
}

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const now = () => new Date().toISOString();

/** 进程内写锁（与文档提案共享同一语义：同库同时只允许一个事务） */
/**
 * 进程内事务互斥（fast-path）。跨进程互斥由调用方持有提案库写锁保证
 * （proposals/apply.ts 用 withProposalWriteLock 一锁到底）。
 */
const busyRoots = new Set<string>();

/** Windows：目标被别的句柄占用时 rename 会 EPERM/EBUSY，短重试足够 */
function renameWithRetry(from: string, to: string, attempts = 3): void {
  for (let i = 0; ; i += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (i + 1 < attempts && (code === "EPERM" || code === "EBUSY")) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        continue;
      }
      throw error;
    }
  }
}
function withWriteLock<T>(root: string, fn: () => T): T {
  if (busyRoots.has(root)) throw new RuleApplyError(`同一知识库已有事务在写入：${root}`, "lock_busy");
  busyRoots.add(root);
  try {
    return fn();
  } finally {
    busyRoots.delete(root);
  }
}

export interface ApplyRuleProposalInput {
  kbRoot: string;
  proposalId: string;
  status: "draft" | "ready" | "approved" | "applied" | "rejected" | "stale" | "failed";
  targetVariant: string;
  /** 已由服务端推导的目标相对路径 */
  targetPath: string;
  /** 提案创建时记录的目标文件 hash（不存在为 null） */
  recordedTargetSha256: string | null;
  /** 提案记录的基座快照 */
  recordedBase: BaseBinding;
  /** 当前基座快照（调用方现读） */
  currentBase: BaseBinding;
  /** 要写入的内容（规则卡 Markdown 或整个 config.yaml） */
  content: string;
  /** 事务 ID（用于日志文件名与审计） */
  transactionId?: string;
}

export interface ApplyRuleProposalResult {
  proposalId: string;
  targetPath: string;
  appliedSha256: string;
  transactionId: string;
  bytes: number;
}

/**
 * 应用一个已批准的规则/配置提案。
 * 失败时不留下半写状态：原文件恢复、新文件删除。
 */
export function applyRuleProposal(input: ApplyRuleProposalInput): ApplyRuleProposalResult {
  const root = input.kbRoot;
  return withWriteLock(root, () => {
    // 1) 只有 approved 可应用（不得跳过人工审批）
    if (input.status !== "approved") {
      throw new RuleApplyError(`提案 ${input.proposalId} 状态是 ${input.status}，只有 approved 可应用`, "not_approved");
    }

    // 2) 路径白名单：只能写本变体目录
    const denied = rejectReasonForTargetPath(input.targetPath, input.targetVariant);
    if (denied) throw new RuleApplyError(denied, "path_denied");

    // 3) 基座快照校验
    if (input.recordedBase.ruleset_id !== input.currentBase.ruleset_id) {
      throw new RuleApplyError(
        `基座 ruleset 已变更：${input.recordedBase.ruleset_id} → ${input.currentBase.ruleset_id}`,
        "base_changed",
      );
    }
    if (input.recordedBase.version !== input.currentBase.version) {
      throw new RuleApplyError(
        `基座版本已升级：${input.recordedBase.version} → ${input.currentBase.version}，需重新验收`,
        "base_changed",
      );
    }
    if (input.recordedBase.content_hash !== input.currentBase.content_hash) {
      throw new RuleApplyError("基座内容指纹变化，提案需重新确认", "base_changed");
    }

    // 4) 目标文件 Hash 校验
    const targetAbs = join(root, input.targetPath);
    const existed = existsSync(targetAbs);
    const currentHash = existed ? sha256(readFileSync(targetAbs)) : null;
    if (currentHash !== input.recordedTargetSha256) {
      throw new RuleApplyError(
        `目标文件在提案创建后被修改：${input.targetPath}（记录 ${input.recordedTargetSha256 ?? "不存在"}，当前 ${currentHash ?? "不存在"}）`,
        "target_changed",
      );
    }

    // 5) 原子写：temp + rename；失败回滚
    const transactionId = input.transactionId ?? `TX-${Date.now().toString(36)}`;
    const original = existed ? readFileSync(targetAbs) : null;
    let createdDirs: string[] = [];
    try {
      mkdirSyncTracked(dirname(targetAbs), createdDirs);
      // 唯一 tmp（Batch 3.1.1-C）：固定名 `.tmp` 会在两个进程同时应用时互相踩
      const tmp = `${targetAbs}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
      writeFileSync(tmp, input.content, { encoding: "utf8", flag: "wx" });
      try {
        renameWithRetry(tmp, targetAbs);
      } catch (renameError) {
        rmSync(tmp, { force: true });
        throw renameError;
      }
    } catch (err) {
      // 回滚：恢复原内容或删除新文件
      try {
        if (original) writeFileSync(targetAbs, original);
        else if (existsSync(targetAbs)) rmSync(targetAbs, { force: true });
        // 清理因此新建的空目录（从深到浅）
        for (const dir of createdDirs.reverse()) {
          try {
            if (existsSync(dir)) rmSync(dir, { recursive: false });
          } catch {
            // 目录非空说明有别的文件，保留
          }
        }
      } catch {
        throw new RuleApplyError(`写入失败且回滚失败：${input.targetPath}`, "write_failed");
      }
      throw new RuleApplyError(`写入失败已回滚：${(err as Error).message}`, "write_failed");
    }

    const appliedSha256 = sha256(input.content);
    return {
      proposalId: input.proposalId,
      targetPath: input.targetPath,
      appliedSha256,
      transactionId,
      bytes: Buffer.byteLength(input.content, "utf8"),
    };
  });
}

/** mkdir -p 并记录本次新建的目录（回滚时清理） */
function mkdirSyncTracked(dir: string, created: string[]): void {
  const missing: string[] = [];
  let cursor = dir;
  while (!existsSync(cursor)) {
    missing.push(cursor);
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  for (const path of missing.reverse()) {
    mkdirSync(path);
    created.push(path);
  }
}

// ── 内容生成（纯函数） ──

/** 规则卡的 Markdown 文本：front matter + 正文 */
export function renderRuleCard(input: RuleProposalInput): string {
  if (input.operation === "inherit") {
    // inherit 不重新生成正文：只产出一张声明 base_rule_ref 与 not_applicable_slots 的卡片
    const meta = {
      id: input.rule_id,
      origin: "variant",
      type: "judgment",
      name: input.rule_id,
      scope: "four_player_friend_room",
      status: "confirmed",
      release_blocker: false,
      change_type: "inherited",
      base_rule_ref: input.base_rule_ref,
      sources: [{ source: "rulebook/sources/", section: "待补" }],
      depends_on: [],
      compares_to: [],
      not_applicable_slots: input.not_applicable_slots ?? [],
    };
    return `---\n${toYaml(meta)}---\n\n# ${input.rule_id}\n\n> 继承卡：正文逐字复用基座 ${input.base_rule_ref} 的片段，不在此重写。\n`;
  }
  const meta = input.content.meta;
  const body = input.content.body.trim();
  return `---\n${toYaml(meta)}---\n\n${body}\n`;
}

/** 最小 YAML 序列化：只覆盖规则卡 front matter 的字段形状（数组、字符串、布尔、数字） */
function toYaml(value: unknown, indent = 0): string {
  const pad = " ".repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return " []\n";
    return `\n${value.map((item) => `${pad}- ${formatScalar(item, indent + 2)}`).join("\n")}`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    return entries
      .map(([k, v]) => {
        if (Array.isArray(v)) {
          if (v.length === 0) return `${pad}${k}: []\n`;
          const inline = v.every((item) => typeof item !== "object");
          if (inline) return `${pad}${k}: [${v.map((item) => formatInline(item)).join(", ")}]\n`;
          return `${pad}${k}:${toYaml(v, indent + 2).replace(/^\n/, "\n")}`;
        }
        if (v && typeof v === "object") {
          return `${pad}${k}:\n${toYaml(v, indent + 2)}`;
        }
        return `${pad}${k}: ${formatInline(v)}\n`;
      })
      .join("");
  }
  return `${pad}${formatInline(value)}\n`;
}

function formatScalar(value: unknown, indent: number): string {
  if (value && typeof value === "object") {
    const nested = toYaml(value, indent).replace(/^\n/, "");
    return `\n${" ".repeat(indent)}${nested.trimStart()}`;
  }
  return formatInline(value);
}

function formatInline(value: unknown): string {
  if (typeof value === "string") {
    const needsQuote = /[:#\n"'{}[\],&*?|<>=!%@`]/.test(value) || value.trim() !== value || value === "";
    return needsQuote ? `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : value;
  }
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (value === null) return "null";
  return `"${String(value)}"`;
}

/** 配置提案应用后的整个 config.yaml 内容：把目标条目 upsert 进既有条目列表 */
export function upsertConfigEntry(existingYaml: string, input: ConfigProposalInput): string {
  const marker = `id: ${input.config_id}`;
  const block = `\n- ${toYaml(configItemOf(input)).trimStart()}`;
  if (!existingYaml.includes(marker)) {
    return `${existingYaml.trimEnd()}\n${block}\n`;
  }
  // 已存在：按 "- id: XXX" 定位并整体替换该条目（保持其余条目原样）
  const lines = existingYaml.split("\n");
  const startIdx = lines.findIndex((line) => line.trim() === `- ${marker}` || line.trim() === marker);
  if (startIdx < 0) return `${existingYaml.trimEnd()}\n${block}\n`;
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (/^- /.test(lines[i]!) || /^-id:/.test(lines[i]!)) {
      endIdx = i;
      break;
    }
  }
  const head = lines.slice(0, startIdx).join("\n");
  const tail = lines.slice(endIdx).join("\n");
  return `${head}\n${block.trimStart()}\n${tail}`;
}

function configItemOf(input: ConfigProposalInput): Record<string, unknown> {
  if (input.operation === "inherit") {
    return {
      id: input.config_id,
      name: input.config_id,
      origin: "variant",
      change_type: "inherited",
      base_rule_ref: input.base_rule_ref,
      status: "confirmed",
      release_blocker: false,
    };
  }
  const item = input.item as Record<string, unknown>;
  return {
    id: item.id,
    name: item.name,
    origin: "variant",
    change_type: item.change_type,
    ...(item.base_rule_ref ? { base_rule_ref: item.base_rule_ref } : {}),
    ...(item.value !== undefined ? { value: item.value } : {}),
    ...(item.unit ? { unit: item.unit } : {}),
    status: item.status,
    release_blocker: item.release_blocker,
  };
}

/** 提案目标路径：规则卡按类型目录，配置固定 config.yaml */
export function targetPathOf(targetVariant: string, input: RuleProposalInput | ConfigProposalInput): string {
  if ("proposal_type" in input && input.proposal_type === "rule") {
    return ruleCardPath(targetVariant, input.rule_id);
  }
  return `rulebook/specs/variants/${targetVariant}/config.yaml`;
}

/** 提案内容：规则卡 Markdown 或 config.yaml 全量文本（后者需传入既有内容） */
export function contentOf(input: RuleProposalInput | ConfigProposalInput, existingConfigYaml = ""): string {
  if ("proposal_type" in input && input.proposal_type === "rule") {
    return renderRuleCard(input);
  }
  return upsertConfigEntry(existingConfigYaml, input);
}
