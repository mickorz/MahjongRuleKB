// Batch 0-C：变体资料导入（Intake）契约 —— 源文件登记
//
// 边界：只定义数据形状与纯函数规则；不做 multipart 解析、不做磁盘写入、不做安全校验执行。
// 磁盘实现由 apps/web 的 intake 路由负责，必须遵守本文件声明的不可变约束。
//
// 解决的需求（v1.2 FR-2 / 第 2 轮评审 P1-3）：
// sources/README.md 原规则是「原始文档有更新时用新版本覆盖」，与「一次导入一个 Change」冲突
// （CHG-002 覆盖同名文件后，CHG-001 无法再准确追溯证据）。
// 本契约定为：不原地覆盖，每次导入产生一个带 Change 前缀的新源文件。
import { z } from "zod";
import { sha256Schema, variantPattern } from "./common.ts";

/** 源文件登记 ID：SRC-000001（6 位序号，与 answers 的 ANS- 同风格） */
export const sourceRecordIdPattern = /^SRC-\d{6}$/;

/**
 * 源文件在 sources/ 下的文件名规则：<change_id>-<安全化原名>.md
 * 例：CHG-001-xiaoshan-rules.md
 *
 * 安全化要求（由 apps/web 执行，契约只声明形状）：
 * - 只保留 [A-Za-z0-9._-]，其余替换为 -
 * - 不得含路径分隔符、不得以 . 开头、长度上限 120
 * - 扩展名固定 .md（第一阶段只收 Markdown）
 */
export const sourceFileNamePattern = /^CHG-\d{3}-[A-Za-z0-9][A-Za-z0-9._-]*\.md$/;

export const INTAKE_MAX_BYTES = 5 * 1024 * 1024;
export const INTAKE_ALLOWED_EXTENSIONS = [".md"] as const;

/** 接收来源：便于审计区分人工上传与迁移导入 */
export const intakeOriginValues = ["upload", "migration", "manual"] as const;

export const sourceRecordSchema = z
  .object({
    source_record_id: z.string().regex(sourceRecordIdPattern, "source_record_id 形如 SRC-000001"),
    change_id: z.string().regex(/^CHG-\d{3}$/),
    target_variant: z.string().regex(variantPattern),
    /** 相对仓库根的路径：packages/rulebook/sources/<variant>/<change>-<name>.md */
    path: z.string().regex(/^packages\/rulebook\/sources\/[a-z][a-z0-9-]*\/CHG-\d{3}-[A-Za-z0-9][A-Za-z0-9._-]*\.md$/),
    /** 用户上传时的原始文件名（仅展示与审计，不参与路径） */
    original_filename: z.string().min(1).max(255),
    /** 内容指纹：重复上传判重、证据锚点引用 */
    sha256: sha256Schema,
    bytes: z.number().int().positive().max(INTAKE_MAX_BYTES),
    origin: z.enum(intakeOriginValues),
    received_at: z.string().datetime(),
    received_by: z.string().min(1),
  })
  .strict();
export type SourceRecord = z.infer<typeof sourceRecordSchema>;

/** 文件名安全化：纯函数，供调用方在写盘前使用（不读盘） */
export function sanitizeSourceFileName(originalFilename: string, changeId: string): string {
  const withoutExt = originalFilename.replace(/\.[^.]*$/, "");
  const safe = withoutExt
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/^[.-]+/, "")
    .replace(/-+/g, "-")
    .slice(0, 120);
  return `${changeId}-${safe || "source"}.md`;
}

/** 目标路径推导：纯函数 */
export function sourceRecordPath(targetVariant: string, originalFilename: string, changeId: string): string {
  return `packages/rulebook/sources/${targetVariant}/${sanitizeSourceFileName(originalFilename, changeId)}`;
}

/**
 * 重复上传判定：同一变体下已存在相同 sha256 的源文件 → 不再新建。
 * 同名但不同内容 → 允许（生成新前缀文件），不是覆盖。
 * 返回 undefined 表示可以新建，否则返回拒绝原因。
 */
export function duplicateSourceReason(existing: readonly SourceRecord[], incomingSha256: string): string | undefined {
  const hit = existing.find((r) => r.sha256 === incomingSha256);
  return hit ? `内容与已登记的 ${hit.source_record_id}（${hit.path}）完全相同，未重复登记` : undefined;
}

/**
 * 同名不同内容：允许新建，但必须提示（不静默覆盖）。
 * 返回需要提示给用户的已有记录，便于界面说明「这是第 N 版」。
 */
export function sameNameVersions(existing: readonly SourceRecord[], originalFilename: string): readonly SourceRecord[] {
  return existing.filter((r) => r.original_filename === originalFilename);
}

/** 上传前检查（纯函数）：扩展名 + 大小。返回 undefined 表示通过。 */
export function rejectUploadReason(filename: string, bytes: number): string | undefined {
  const lower = filename.toLowerCase();
  if (!INTAKE_ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return `只接受 ${INTAKE_ALLOWED_EXTENSIONS.join(" / ")} 文件，收到：${filename}`;
  }
  if (bytes <= 0) return "文件为空";
  if (bytes > INTAKE_MAX_BYTES) return `文件超过 ${INTAKE_MAX_BYTES / 1024 / 1024}MB 上限（收到 ${bytes} 字节）`;
  if (filename.length > 255) return "文件名过长（上限 255 字符）";
  if (/[/\\]/.test(filename)) return "文件名不得包含路径分隔符";
  return undefined;
}
