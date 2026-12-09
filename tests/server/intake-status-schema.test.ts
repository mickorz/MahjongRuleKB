// Batch 1a：状态 Schema + 旧文件迁移
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ALL_NODE_KEYS,
  emptyStatusFile,
  freshTask,
  intakeTaskStatusSchema,
  normalizeTask,
  STEP_OF_SUB,
  SUB_STEP_KEYS,
  subStepKeySchema,
  taskStatusFileSchema,
  TASK_STATUS_VERSION,
  type IntakeTaskStatus,
  type SubStepKey,
} from "../../apps/web/src/intake/status/schema.ts";
import { inboxHasDoc, isConfirmedVariant, migrateFromLegacy, normalizedMigration } from "../../apps/web/src/intake/status/migration.ts";

let kb: string;
const write = (rel: string, text = ""): string => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
  return file;
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-status-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("Schema：节点键集", () => {
  it("12 个状态节点 + 3 个非状态节点 = 15 个行为节点", () => {
    expect(SUB_STEP_KEYS).toHaveLength(12);
    expect(ALL_NODE_KEYS).toHaveLength(15);
    const nonStatus = ALL_NODE_KEYS.filter((k) => !(SUB_STEP_KEYS as readonly string[]).includes(k));
    expect(nonStatus).toEqual(["3.2", "4.1", "5.1"]); // 批量并入 / 只读 / 只读
  });

  it("每个状态节点都归属一个大步骤，且只在 1/2/3/5（第 4 步只读）", () => {
    for (const key of SUB_STEP_KEYS) {
      expect(STEP_OF_SUB[key]).toBe(Number(key.split(".")[0]));
      expect(STEP_OF_SUB[key]).not.toBe(4);
    }
    expect(subStepKeySchema.safeParse("4.1").success).toBe(false);
    expect(subStepKeySchema.safeParse("3.2").success).toBe(false);
  });

  it("freshTask 12 节点全 pending；normalizeTask 补缺键", () => {
    const task = freshTask("draft");
    expect(Object.keys(task.subs)).toHaveLength(12);
    expect(Object.values(task.subs).every((s) => s.status === "pending")).toBe(true);
    // 手改过的文件缺了几个键
    const partial = { ...task, subs: { "1.1": { status: "done" } } } as unknown as IntakeTaskStatus;
    const normalized = normalizeTask(partial);
    expect(Object.keys(normalized.subs)).toHaveLength(12);
    expect(normalized.subs["1.1"]!.status).toBe("done");
    expect(normalized.subs["5.5"]!.status).toBe("pending");
  });

  it("v2 文件结构严格：多字段拒、版本错拒、taskId 必须 kebab", () => {
    const file = emptyStatusFile(1);
    file.tasks.draft = freshTask("draft");
    expect(taskStatusFileSchema.safeParse(file).success).toBe(true);
    expect(taskStatusFileSchema.safeParse({ ...file, version: 1 }).success).toBe(false);
    expect(taskStatusFileSchema.safeParse({ ...file, extra: 1 }).success).toBe(false);
    expect(intakeTaskStatusSchema.safeParse({ ...freshTask("Bad_Name") }).success).toBe(false);
    expect(intakeTaskStatusSchema.safeParse({ ...freshTask("ok"), changeId: "CHG-1" }).success).toBe(false);
    expect(intakeTaskStatusSchema.safeParse({ ...freshTask("ok"), changeId: "CHG-001" }).success).toBe(true);
    expect(TASK_STATUS_VERSION).toBe(2);
  });
});

describe("迁移：intake.json → task-status.json", () => {
  it("没有 v1 文件 → 不建任务", () => {
    expect(migrateFromLegacy(kb, 1)).toBeUndefined();
  });

  it("v1 的 variant 没确认过（模板自带的 xiaoshan）→ 归到 draft，不建 xiaoshan 任务", () => {
    write("workspace.json", JSON.stringify({ variants: ["hangzhou", "xiaoshan"] }));
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "xiaoshan", current_step: "upload", updated_at: "2026-12-09T02:28:56Z" }));
    write("rulebook/sources/_inbox/曲靖.md", "# 曲靖\n");
    expect(isConfirmedVariant(kb, "xiaoshan")).toBe(false);

    const migrated = migrateFromLegacy(kb, 4242, "2026-12-09T03:00:00Z")!;
    expect(Object.keys(migrated.tasks)).toEqual(["draft"]);
    const draft = migrated.tasks.draft!;
    expect(draft.variant).toBeUndefined();
    expect(draft.navigation.lastVisited).toEqual({ step: 1, at: "2026-12-09T02:28:56Z" });
    // _inbox 有原文 → 1.1 done；其它不猜
    expect(draft.subs["1.1"]!.status).toBe("done");
    expect(draft.subs["1.2"]!.status).toBe("pending");
    expect(draft.subs["5.5"]!.status).toBe("pending");
  });

  it("v1 的 variant 有 baseline 产物 → 正式任务，带 variant", () => {
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "qujing", current_step: "confirm", updated_at: "x" }));
    write(".rule-studio/intake/qujing.baseline.json", "{}");
    expect(isConfirmedVariant(kb, "qujing")).toBe(true);
    const migrated = migrateFromLegacy(kb, 1)!;
    expect(Object.keys(migrated.tasks)).toEqual(["qujing"]);
    expect(migrated.tasks.qujing!.variant).toBe("qujing");
    expect(migrated.tasks.qujing!.navigation.lastVisited?.step).toBe(3);
    expect(migrated.tasks.qujing!.subs["1.1"]!.status).toBe("pending"); // 正式任务 1.1 由 sourcePath 推导，不在这猜
  });

  it("只有 manifest 没有 baseline.json → 不算确认过（模板自带 xiaoshan/manifest.yaml 的坑，真实工作区实测）", () => {
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "xiaoshan", current_step: "upload", updated_at: "x" }));
    write("rulebook/specs/variants/xiaoshan/manifest.yaml", "ruleset_id: xiaoshan\n");
    expect(isConfirmedVariant(kb, "xiaoshan")).toBe(false);
    // 归到 draft，不建 xiaoshan
    expect(Object.keys(migrateFromLegacy(kb, 1)!.tasks)).toEqual(["draft"]);
  });

  it("坏 JSON / 缺字段 / 未知 step → 不迁移", () => {
    write(".rule-studio/intake.json", "{oops");
    expect(migrateFromLegacy(kb, 1)).toBeUndefined();
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "a" }));
    expect(migrateFromLegacy(kb, 1)).toBeUndefined();
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "a", current_step: "nope", updated_at: "x" }));
    // step 不认识 → 当作没有可迁移状态（不是空文件：空文件会让 store 以为已迁移、把 v1 丢了）
    expect(migrateFromLegacy(kb, 1)).toBeUndefined();
  });

  it("normalizedMigration 补齐 12 键", () => {
    write(".rule-studio/intake.json", JSON.stringify({ version: 1, variant: "qujing", current_step: "upload", updated_at: "x" }));
    write(".rule-studio/intake/qujing.baseline.json", "{}");
    const n = normalizedMigration(kb, 1)!;
    expect(Object.keys(n.tasks.qujing!.subs)).toHaveLength(12);
    expect(taskStatusFileSchema.safeParse(n).success).toBe(true);
  });

  it("inboxHasDoc 只认 .md/.txt", () => {
    expect(inboxHasDoc(kb)).toBe(false);
    write("rulebook/sources/_inbox/.DS_Store", "");
    expect(inboxHasDoc(kb)).toBe(false);
    write("rulebook/sources/_inbox/a.txt", "x");
    expect(inboxHasDoc(kb)).toBe(true);
  });
});
