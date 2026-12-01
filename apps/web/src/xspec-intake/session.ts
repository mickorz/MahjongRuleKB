// xspec Intake 的会话文件：xtemp/<玩法>/diff/session.json
//
// 为什么要有它：现有 Intake 用 .rule-studio/intake.json 记住进度，xspec 项目里没有这个概念。
// 但第 1 步「选了哪份原文、目标写到哪个玩法目录」必须落盘，否则刷新就丢。
// 只存可重建的元数据（原文逻辑路径 + SHA-256 + 目标玩法），业务事实仍以
// baseline.md / atoms.md / modules / questions.md / 阶段卡为准。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { readSourceText } from "./upload.ts";
import { assertGameName, resolveInside, XspecPathError, xspecPaths } from "./paths.ts";

export interface XspecSession {
  version: 1;
  /** 原文逻辑路径：只允许 xtemp/<玩法>/source/xxx.md（上传的变体差异文档） */
  source_path: string;
  /** 原文来源：现在只有上传一种（保留字段便于老会话读取与将来扩展） */
  source_kind: "upload";
  /** 原文内容 SHA-256：变了就让后续步骤失效 */
  source_sha256: string;
  /** 目标玩法目录名（knowledge/<game>/） */
  target_game: string;
  created_at: string;
  updated_at: string;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 读会话；不存在或格式不对返回 undefined（不抛错，交给上层决定怎么提示） */
export function readSession(root: string, game: string): XspecSession | undefined {
  const file = resolveInside(root, xspecPaths.session(game));
  if (!existsSync(file)) return undefined;
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as XspecSession;
    if (data?.version !== 1) return undefined;
    if (typeof data.source_path !== "string" || typeof data.source_sha256 !== "string") return undefined;
    if (typeof data.target_game !== "string") return undefined;
    // 老会话（source_kind=knowledge）不再接受：原文只能上传
    if (data.source_kind !== "upload") return undefined;
    return data;
  } catch {
    return undefined;
  }
}

export interface CreateSessionInput {
  /** 原文逻辑路径（必须在 knowledge/ 下） */
  sourcePath: string;
  /** 目标玩法目录名 */
  targetGame: string;
  /** 允许覆盖已有会话（默认拒绝，避免误清过程稿） */
  overwrite?: boolean;
}

/**
 * 创建会话。
 *
 * 拒绝：原文不在 knowledge/、目标玩法不合法、目标等于原文所在库、已有会话但未显式 overwrite。
 * 这些条件全部来自 xspec 的常识（不能拿目标库当基线），不在这里猜用户意图。
 */
export function createSession(root: string, input: CreateSessionInput): XspecSession {
  const targetGame = assertGameName(input.targetGame);
  const sourcePath = input.sourcePath;

  // 原文只接受上传件，且必须落在本玩法的 source/ 下（不允许把知识库里已有的卡当原文）
  const expected = `${xspecPaths.sourceDir(targetGame)}/`;
  if (!sourcePath.startsWith(expected)) {
    throw new XspecPathError(
      "source_must_be_upload",
      `原文只能来自上传的变体差异文档（应位于 ${expected} 下），收到：${sourcePath}`,
    );
  }
  // 读一次原文：既校验存在性，也算出 hash（不信任客户端传来的 hash）
  const text = readSourceText(root, sourcePath);

  const existing = readSession(root, targetGame);
  if (existing && !input.overwrite) {
    throw new XspecPathError(
      "session_exists",
      `${targetGame} 已有会话（原文 ${existing.source_path}）。继续请直接进入下一步；重新开始需显式覆盖。`,
    );
  }

  const now = new Date().toISOString();
  const session: XspecSession = {
    version: 1,
    source_path: sourcePath,
    source_kind: "upload",
    source_sha256: sha256(text),
    target_game: targetGame,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  const target = resolveInside(root, xspecPaths.session(targetGame));
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(session, null, 2)}\n`, "utf8");
  renameSync(tmp, target);
  return session;
}

export interface SourceStatus {
  /** 会话存在 */
  hasSession: boolean;
  /** 原文内容是否仍与会话一致 */
  sourceValid: boolean;
  /** 会话里的原文是否还存在 */
  sourceExists: boolean;
  /** 给人看的原因 */
  reason?: string;
}

/**
 * 原文是否仍与会话一致。
 *
 * 变了就意味着后续 atoms/modules 的证据锚点全失效，必须回到第 1 步；
 * 这里只报告事实，不删除任何过程稿（删了就没法对比历史）。
 */
export function checkSource(root: string, session: XspecSession): SourceStatus {
  const file = resolveInside(root, session.source_path);
  if (!existsSync(file)) {
    return { hasSession: true, sourceValid: false, sourceExists: false, reason: `原文已不存在：${session.source_path}` };
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return { hasSession: true, sourceValid: false, sourceExists: true, reason: `原文读取失败：${(e as Error).message}` };
  }
  if (sha256(text) !== session.source_sha256) {
    return { hasSession: true, sourceValid: false, sourceExists: true, reason: "原文内容已变更，需要重新开始本轮分析" };
  }
  return { hasSession: true, sourceValid: true, sourceExists: true };
}
