// 工作区版本快照：清单契约与差分（纯函数，不碰磁盘）。
// 目的：规则唯一事实源（rulebook/specs）与文档产物（documents）在工作区里没有 git 保护，
// 用内建快照兜底：每次快照记录「相对路径 → 内容 sha256」，内容存 blobs/<sha256>（同内容只存一份）。
//
// 设计约束：
// - 快照是只读历史，不参与运行时读写路径（生成/编辑照旧直接读写工作区）
// - 恢复前必须自动打一份 pre-restore 快照（由调用方保证，见 apps/cli/src/snapshot-store.ts）
import { z } from "zod";

export const SNAPSHOT_DIR = ".rule-studio/snapshots";
export const SNAPSHOT_BLOBS = "blobs";
export const SNAPSHOT_INDEX = "index.json";

/** 快照覆盖范围（相对工作区根）：规则事实源 + 文档产物。sources 只读、compiled 可重编译，都不进快照 */
export const SNAPSHOT_SCOPE = ["rulebook/specs", "documents"] as const;

export const snapshotFileSchema = z
  .object({
    /** 工作区相对路径 */
    path: z.string().min(1),
    /** 内容 sha256（同时是 blob 文件名） */
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    bytes: z.number().int().nonnegative(),
  })
  .strict();
export type SnapshotFile = z.infer<typeof snapshotFileSchema>;

export const snapshotManifestSchema = z
  .object({
    version: z.literal(1),
    /** SNP-001 递增编号 */
    id: z.string().regex(/^SNP-\d{3,}$/),
    createdAt: z.string().datetime(),
    /** 用户可读标签；自动快照由系统给（如 before-restore / before-compile） */
    label: z.string().min(1),
    /** manual | before-restore | before-compile */
    kind: z.enum(["manual", "before-restore", "before-compile"]),
    note: z.string().optional(),
    scope: z.array(z.string()).min(1),
    files: z.array(snapshotFileSchema),
    /** 文件数 / 总字节（列表页不读全部清单时用） */
    fileCount: z.number().int().nonnegative(),
    totalBytes: z.number().int().nonnegative(),
  })
  .strict();
export type SnapshotManifest = z.infer<typeof snapshotManifestSchema>;

/** 快照列表索引：避免列出时遍历每个目录 */
export const snapshotIndexSchema = z
  .object({
    version: z.literal(1),
    snapshots: z.array(
      z
        .object({
          id: z.string(),
          createdAt: z.string(),
          label: z.string(),
          kind: z.string(),
          fileCount: z.number().int().nonnegative(),
          totalBytes: z.number().int().nonnegative(),
        })
        .strict(),
    ),
  })
  .strict();
export type SnapshotIndex = z.infer<typeof snapshotIndexSchema>;

export interface SnapshotDiff {
  added: string[];
  removed: string[];
  modified: string[];
}

/** 两份清单的差分（按路径比对 sha256） */
export function diffSnapshots(before: ReadonlyArray<SnapshotFile>, after: ReadonlyArray<SnapshotFile>): SnapshotDiff {
  const beforeMap = new Map(before.map((f) => [f.path, f.sha256]));
  const afterMap = new Map(after.map((f) => [f.path, f.sha256]));
  const added: string[] = [];
  const removed: string[] = [];
  const modified: string[] = [];
  for (const [path, hash] of afterMap) {
    const prev = beforeMap.get(path);
    if (prev === undefined) added.push(path);
    else if (prev !== hash) modified.push(path);
  }
  for (const path of beforeMap.keys()) if (!afterMap.has(path)) removed.push(path);
  return { added: added.sort(), removed: removed.sort(), modified: modified.sort() };
}

/** 下一个快照编号：SNP-001 起，取现有最大值 +1 */
export function nextSnapshotId(existing: ReadonlyArray<string>): string {
  let max = 0;
  for (const id of existing) {
    const hit = /^SNP-(\d+)$/.exec(id);
    if (hit) max = Math.max(max, Number(hit[1]));
  }
  return `SNP-${String(max + 1).padStart(3, "0")}`;
}

/** 快照摘要文案（列表页与 CLI 共用） */
export function describeSnapshot(
  manifest: Pick<SnapshotManifest, "id" | "createdAt" | "label" | "fileCount" | "totalBytes"> & { kind: string },
): string {
  const kb = (manifest.totalBytes / 1024).toFixed(1);
  return `${manifest.id} ${manifest.label}（${manifest.kind}，${manifest.fileCount} 文件 / ${kb} KB，${manifest.createdAt}）`;
}
