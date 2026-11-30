// 工作区版本快照：纯函数（清单/diff/编号）与存储（blobs + manifest）测试
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { diffSnapshots, nextSnapshotId, SNAPSHOT_DIR, type SnapshotFile } from "../../packages/studio-runtime/src/snapshot/manifest.ts";
import { createSnapshot, diffAgainstCurrent, listSnapshots, readSnapshot, restoreSnapshot } from "../../apps/cli/src/snapshot-store.ts";
import { createWorkbenchServer, resolveRoute } from "../../apps/web/src/app.ts";

const f = (path: string, sha256: string): SnapshotFile => ({ path, sha256: sha256.repeat(64).slice(0, 64), bytes: 1 });

describe("快照纯函数", () => {
  it("diffSnapshots：新增/删除/修改按路径与 sha256 区分", () => {
    const before = [f("a.md", "1"), f("b.md", "2")];
    const after = [f("b.md", "3"), f("c.md", "4")];
    const diff = diffSnapshots(before, after);
    expect(diff.added).toEqual(["c.md"]);
    expect(diff.removed).toEqual(["a.md"]);
    expect(diff.modified).toEqual(["b.md"]);
  });

  it("diffSnapshots：内容一致时三类都为空", () => {
    const same = [f("a.md", "1")];
    expect(diffSnapshots(same, same)).toEqual({ added: [], removed: [], modified: [] });
  });

  it("nextSnapshotId：SNP-001 起，取最大编号 +1，非标准 ID 忽略", () => {
    expect(nextSnapshotId([])).toBe("SNP-001");
    expect(nextSnapshotId(["SNP-001"])).toBe("SNP-002");
    expect(nextSnapshotId(["SNP-009", "SNP-003", "垃圾"])).toBe("SNP-010");
  });
});

describe("快照存储", () => {
  let kb: string;
  beforeEach(() => {
    kb = join(tmpdir(), `snap-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "rulebook/specs/base/hangzhou"), { recursive: true });
    mkdirSync(join(kb, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 1\n", "utf8");
    writeFileSync(join(kb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
  });
  afterEach(() => rmSync(kb, { recursive: true, force: true }));

  it("create：记录 scope 内文件；内容进 blobs（同内容不重复存）", () => {
    const m1 = createSnapshot(kb, { label: "第一份" });
    expect(m1.id).toBe("SNP-001");
    expect(m1.kind).toBe("manual");
    expect(m1.fileCount).toBe(2);
    expect(m1.files.map((x) => x.path)).toEqual(["documents/hangzhou/document.json", "rulebook/specs/base/hangzhou/config.yaml"]);
    // blobs 目录里应有 2 个内容文件
    const blobs = join(kb, SNAPSHOT_DIR, "blobs");
    expect(existsSync(join(blobs, m1.files[0].sha256))).toBe(true);

    // 内容没变 → 第二份快照引用同一批 blob（不新增文件）
    const m2 = createSnapshot(kb, { label: "第二份" });
    expect(m2.id).toBe("SNP-002");
    expect(m2.files.map((x) => x.sha256)).toEqual(m1.files.map((x) => x.sha256));
  });

  it("diffAgainstCurrent：改内容 → modified；加文件 → removed（恢复会删）", () => {
    createSnapshot(kb, { label: "基线" });
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 2\n", "utf8");
    writeFileSync(join(kb, "documents/hangzhou/new.json"), "{}", "utf8");

    const result = diffAgainstCurrent(kb, "SNP-001");
    expect(result?.changed).toBe(2);
    expect(result?.diff.modified).toEqual(["rulebook/specs/base/hangzhou/config.yaml"]);
    expect(result?.diff.removed).toEqual(["documents/hangzhou/new.json"]);
  });

  it("restore：内容回退、多余文件删除，并自动留下 before-restore 安全快照", () => {
    createSnapshot(kb, { label: "基线" });
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 999\n", "utf8");
    writeFileSync(join(kb, "documents/hangzhou/extra.json"), "{}", "utf8");

    const result = restoreSnapshot(kb, "SNP-001");
    expect(result.written).toBe(2);
    expect(result.removed).toBe(1);
    // 内容回退
    expect(readFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "utf8")).toContain("value: 1");
    // 多余文件被删
    expect(existsSync(join(kb, "documents/hangzhou/extra.json"))).toBe(false);
    // 安全快照存在且记录了恢复前的 999
    const safety = readSnapshot(kb, result.safetySnapshot);
    expect(safety?.kind).toBe("before-restore");
    expect(safety?.note).toContain("restoring SNP-001");
    const safetyConfig = safety!.files.find((x) => x.path.endsWith("config.yaml"))!;
    const restored = readFileSync(join(kb, SNAPSHOT_DIR, "blobs", safetyConfig.sha256), "utf8");
    expect(restored).toContain("value: 999");
  });

  it("list：新的在前；快照不存在时 readSnapshot 返回 undefined", () => {
    createSnapshot(kb, { label: "一" });
    createSnapshot(kb, { label: "二" });
    expect(listSnapshots(kb).map((s) => s.id)).toEqual(["SNP-002", "SNP-001"]);
    expect(readSnapshot(kb, "SNP-999")).toBeUndefined();
    expect(() => restoreSnapshot(kb, "SNP-999")).toThrow(/快照不存在/);
  });
});

describe("HTTP API /api/snapshots", () => {
  let server: Server;
  let kb: string;
  let base: string;
  const CSRF = { "content-type": "application/json", "x-rule-studio": "1" } as const;

  beforeEach(async () => {
    kb = join(tmpdir(), `snap-api-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(join(kb, "rulebook/specs/base/hangzhou"), { recursive: true });
    mkdirSync(join(kb, "documents/hangzhou"), { recursive: true });
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 1\n", "utf8");
    writeFileSync(join(kb, "documents/hangzhou/document.json"), '{"blocks":[]}', "utf8");
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(kb, { recursive: true, force: true });
  });

  it("路由 + 列表（含 scope）+ 新建 + 差异 + 恢复", async () => {
    expect(resolveRoute("/api/snapshots")).toEqual({ kind: "snapshots" });
    expect(resolveRoute("/snapshots")).toEqual({ kind: "snapshots-page" });

    const empty = await (await fetch(`${base}/api/snapshots`)).json();
    expect(empty.snapshots).toEqual([]);
    expect(empty.scope).toEqual(["rulebook/specs", "documents"]);

    const created = await fetch(`${base}/api/snapshots/create`, { method: "POST", headers: CSRF, body: JSON.stringify({ label: "基线" }) });
    expect(created.status).toBe(200);
    expect((await created.json()).snapshot.id).toBe("SNP-001");

    // 改内容后看差异
    writeFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "- id: A\n  value: 2\n", "utf8");
    const diff = await (await fetch(`${base}/api/snapshots/diff`, { method: "POST", headers: CSRF, body: JSON.stringify({ id: "SNP-001" }) })).json();
    expect(diff.changed).toBe(1);
    expect(diff.diff.modified).toEqual(["rulebook/specs/base/hangzhou/config.yaml"]);

    // 恢复
    const restored = await fetch(`${base}/api/snapshots/restore`, { method: "POST", headers: CSRF, body: JSON.stringify({ id: "SNP-001" }) });
    expect(restored.status).toBe(200);
    const restoredData = await restored.json();
    expect(restoredData.written).toBe(2);
    expect(restoredData.safetySnapshot).toBe("SNP-002");
    expect(readFileSync(join(kb, "rulebook/specs/base/hangzhou/config.yaml"), "utf8")).toContain("value: 1");
  });

  it("参数校验：空标签 400；不存在的快照 404；无 CSRF 403", async () => {
    expect((await fetch(`${base}/api/snapshots/create`, { method: "POST", headers: CSRF, body: JSON.stringify({ label: "  " }) })).status).toBe(400);
    expect((await fetch(`${base}/api/snapshots/restore`, { method: "POST", headers: CSRF, body: JSON.stringify({ id: "SNP-404" }) })).status).toBe(404);
    expect((await fetch(`${base}/api/snapshots/create`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "x" }) })).status).toBe(403);
  });
});
