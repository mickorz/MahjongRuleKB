// 快照存储：扫描工作区 → blobs（内容寻址）+ 每份快照一个 manifest.json。
// 分层：磁盘 I/O 只在 apps/（CLI 与 web 共用本文件；web 侧经 app.ts 调用）。
// 不安全操作的保护原则：任何恢复动作先自动打 before-restore 快照，失败可回退。
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import {
  diffSnapshots,
  nextSnapshotId,
  SNAPSHOT_BLOBS,
  SNAPSHOT_DIR,
  SNAPSHOT_INDEX,
  SNAPSHOT_SCOPE,
  snapshotIndexSchema,
  snapshotManifestSchema,
  type SnapshotDiff,
  type SnapshotFile,
  type SnapshotIndex,
  type SnapshotManifest,
} from "../../../packages/studio-runtime/src/snapshot/manifest.ts";

const snapshotsRoot = (kbRoot: string) => join(kbRoot, SNAPSHOT_DIR);
const blobsRoot = (kbRoot: string) => join(snapshotsRoot(kbRoot), SNAPSHOT_BLOBS);
const snapshotDir = (kbRoot: string, id: string) => join(snapshotsRoot(kbRoot), id);

/** 递归列出目录下全部文件（工作区相对路径，正斜杠） */
function walkFiles(kbRoot: string, relDir: string, out: string[]): void {
  const abs = join(kbRoot, relDir);
  if (!existsSync(abs)) return;
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const child = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walkFiles(kbRoot, child, out);
    else if (entry.isFile()) out.push(child);
  }
}

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function readIndex(kbRoot: string): SnapshotIndex {
  const file = join(snapshotsRoot(kbRoot), SNAPSHOT_INDEX);
  if (!existsSync(file)) return { version: 1, snapshots: [] };
  try {
    const parsed = snapshotIndexSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success ? parsed.data : { version: 1, snapshots: [] };
  } catch {
    return { version: 1, snapshots: [] };
  }
}

function writeIndex(kbRoot: string, index: SnapshotIndex): void {
  mkdirSync(snapshotsRoot(kbRoot), { recursive: true });
  writeFileSync(join(snapshotsRoot(kbRoot), SNAPSHOT_INDEX), `${JSON.stringify(index, null, 2)}\n`, "utf8");
}

/**
 * 打一份快照：扫描 scope 内全部文件 → 算 sha256 → 内容进 blobs（已存在则跳过）→ 写 manifest。
 * 返回 manifest（含 id / 文件数 / 总字节）。
 */
export function createSnapshot(
  kbRoot: string,
  options: { label: string; kind?: SnapshotManifest["kind"]; note?: string } = { label: "manual" },
): SnapshotManifest {
  const index = readIndex(kbRoot);
  const id = nextSnapshotId(index.snapshots.map((s) => s.id));
  const files: SnapshotFile[] = [];
  mkdirSync(blobsRoot(kbRoot), { recursive: true });

  for (const scope of SNAPSHOT_SCOPE) {
    const list: string[] = [];
    walkFiles(kbRoot, scope, list);
    for (const rel of list) {
      const abs = join(kbRoot, rel);
      const hash = sha256(abs);
      const blob = join(blobsRoot(kbRoot), hash);
      // 内容寻址：同一内容只存一份（第二个快照几乎零成本）
      if (!existsSync(blob)) copyFileSync(abs, blob);
      files.push({ path: rel, sha256: hash, bytes: statSync(abs).size });
    }
  }

  const manifest: SnapshotManifest = {
    version: 1,
    id,
    createdAt: new Date().toISOString(),
    label: options.label,
    kind: options.kind ?? "manual",
    ...(options.note ? { note: options.note } : {}),
    scope: [...SNAPSHOT_SCOPE],
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
  };

  mkdirSync(snapshotDir(kbRoot, id), { recursive: true });
  writeFileSync(join(snapshotDir(kbRoot, id), "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  index.snapshots.push({
    id,
    createdAt: manifest.createdAt,
    label: manifest.label,
    kind: manifest.kind,
    fileCount: manifest.fileCount,
    totalBytes: manifest.totalBytes,
  });
  writeIndex(kbRoot, index);
  return manifest;
}

export function listSnapshots(kbRoot: string): SnapshotIndex["snapshots"] {
  return readIndex(kbRoot).snapshots.slice().reverse(); // 新的在前
}

export function readSnapshot(kbRoot: string, id: string): SnapshotManifest | undefined {
  const file = join(snapshotDir(kbRoot, id), "manifest.json");
  if (!existsSync(file)) return undefined;
  const parsed = snapshotManifestSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  return parsed.success ? parsed.data : undefined;
}

/** 与当前工作区内容比对（用于「恢复前预览会改什么」） */
export function diffAgainstCurrent(kbRoot: string, id: string): { diff: SnapshotDiff; changed: number } | undefined {
  const manifest = readSnapshot(kbRoot, id);
  if (!manifest) return undefined;
  const current: SnapshotFile[] = [];
  for (const scope of manifest.scope) {
    const list: string[] = [];
    walkFiles(kbRoot, scope, list);
    for (const rel of list) {
      const abs = join(kbRoot, rel);
      current.push({ path: rel, sha256: sha256(abs), bytes: statSync(abs).size });
    }
  }
  // 方向：当前 → 快照。「恢复」的语义就是让工作区变成快照的样子，所以：
  //   added   = 快照里有、当前没有 → 恢复会写回
  //   removed = 当前有、快照里没有 → 恢复会删除
  //   modified = 两边都有但内容不同 → 恢复会覆盖
  const diff = diffSnapshots(current, manifest.files);
  return { diff, changed: diff.added.length + diff.removed.length + diff.modified.length };
}

/**
 * 恢复快照到工作区：先把当前状态打成 before-restore 快照，再按 manifest 写回文件。
 * force=true 时跳过「无变化」检查。
 */
export function restoreSnapshot(kbRoot: string, id: string): { ok: true; safetySnapshot: string; written: number; removed: number } {
  const manifest = readSnapshot(kbRoot, id);
  if (!manifest) throw new Error(`快照不存在：${id}`);

  // 安全网：恢复前先存一份现状，恢复错了还能回来（即使随后写盘失败也不丢现状）
  const safety = createSnapshot(kbRoot, { label: `恢复 ${id} 前自动快照`, kind: "before-restore", note: `restoring ${id}` });

  let written = 0;
  let removed = 0;
  const keep = new Set(manifest.files.map((f) => f.path));

  // 1) 删除快照里没有的文件（只删 scope 内，避免误删别的目录）
  for (const scope of manifest.scope) {
    const list: string[] = [];
    walkFiles(kbRoot, scope, list);
    for (const rel of list) {
      if (keep.has(rel)) continue;
      rmSync(join(kbRoot, rel), { force: true });
      removed += 1;
    }
  }

  // 2) 写回快照内容
  for (const file of manifest.files) {
    const blob = join(blobsRoot(kbRoot), file.sha256);
    if (!existsSync(blob)) throw new Error(`快照 blob 缺失：${file.sha256}（${file.path}），快照可能被手工破坏`);
    const abs = join(kbRoot, file.path);
    mkdirSync(dirname(abs), { recursive: true });
    copyFileSync(blob, abs);
    written += 1;
  }

  return { ok: true, safetySnapshot: safety.id, written, removed };
}
