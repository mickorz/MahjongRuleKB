// Batch 2a：第 1 步状态接线 —— 1.2 结果落盘、1.3 自动保存、1.4 改名 draft→variant + sourcePath、上传重置
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { recordConfirm, recordNames, recordRecommend, recordUpload } from "../../apps/web/src/intake/status/writers.ts";
import { readStatus } from "../../apps/web/src/intake/status/store.ts";
import { projectTask, readContext } from "../../apps/web/src/intake/status/projection.ts";

let kb: string;
const write = (rel: string, text = "{}"): void => {
  const file = join(kb, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
};

beforeEach(() => {
  kb = resolve(tmpdir(), `kb-writers-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(kb, { recursive: true });
});
afterEach(() => rmSync(kb, { recursive: true, force: true }));

describe("1.2 判定结果落盘", () => {
  it("推荐成功 → subs.1.2.done + result；刷新后能从状态恢复（不再调模型）", async () => {
    write("rulebook/sources/_inbox/曲靖.md", "# 曲靖\n");
    const r = await recordRecommend(kb, {
      recommended: { path: "knowledge/通用基座", title: "通用基座" },
      why: "新开一局",
      suggestedName: "曲靖飞小鸡麻将",
      suggestedGameSlug: "qujing",
      title: "曲靖飞小鸡麻将",
    }, { status: "done" });
    expect(r.ok).toBe(true);
    const s = readStatus(kb).tasks.draft!.subs["1.2"]!;
    expect(s.status).toBe("done");
    expect(s.result).toMatchObject({ recommended: "knowledge/通用基座", suggestedName: "曲靖飞小鸡麻将", suggestedGameSlug: "qujing" });
  });

  it("模型没给出基线 → failed + error", async () => {
    const r = await recordRecommend(kb, { problems: ["模型没有返回 JSON"] }, { status: "failed", error: { message: "模型没有返回 JSON" } });
    expect(r.ok).toBe(true);
    expect(readStatus(kb).tasks.draft!.subs["1.2"]).toMatchObject({ status: "failed", error: { message: "模型没有返回 JSON" } });
  });
});

describe("1.3 名称自动保存", () => {
  it("两个都有 → done；只有一个 → active；都空 → 不写", async () => {
    await recordNames(kb, "曲靖飞小鸡麻将", "");
    expect(readStatus(kb).tasks.draft!.subs["1.3"]).toMatchObject({ status: "active", result: { workspaceName: "曲靖飞小鸡麻将", gameSlug: "" } });
    await recordNames(kb, "曲靖飞小鸡麻将", "qujing");
    expect(readStatus(kb).tasks.draft!.subs["1.3"]).toMatchObject({ status: "done" });
    const before = readStatus(kb).revision;
    await recordNames(kb, "", "");
    expect(readStatus(kb).revision).toBe(before);
  });
});

describe("1.4 确认：draft → variant", () => {
  it("改名 + sourcePath + 1.1 不退回 + 投影正确", async () => {
    write("rulebook/sources/_inbox/曲靖.md", "# 曲靖\n");
    await recordUpload(kb);
    await recordRecommend(kb, { recommended: { path: "knowledge/通用基座", title: "基座" }, why: "x" }, { status: "done" });
    await recordNames(kb, "曲靖飞小鸡麻将", "qujing");

    // 模拟 confirmBaseline 的产物：玩法 manifest + 原文移进 sources/<variant>
    write("rulebook/specs/variants/qujing/manifest.yaml", "ruleset_id: qujing\n");
    write("rulebook/sources/qujing/曲靖.md", "# 曲靖\n");
    rmSync(join(kb, "rulebook/sources/_inbox/曲靖.md"));

    const r = await recordConfirm(kb, { variant: "qujing", sourcePath: "rulebook/sources/qujing/曲靖.md", baseline: "knowledge/通用基座", workspaceName: "曲靖飞小鸡麻将", gameSlug: "qujing" });
    expect(r.ok).toBe(true);

    const file = readStatus(kb);
    expect(file.tasks.draft).toBeUndefined();
    const task = file.tasks.qujing!;
    expect(task.variant).toBe("qujing");
    expect(task.sourcePath).toBe("rulebook/sources/qujing/曲靖.md");
    expect(task.subs["1.2"]!.result!.recommended).toBe("knowledge/通用基座"); // 带走了
    expect(task.subs["1.4"]!.status).toBe("done");

    // 幂等：双击确认 / 响应丢失后重试，不报错也不重建任务（评审 P1-1）
    const again = await recordConfirm(kb, { variant: "qujing", sourcePath: "rulebook/sources/qujing/曲靖.md", baseline: "knowledge/通用基座" });
    expect(again.ok).toBe(true);
    expect(readStatus(kb).tasks.qujing!.subs["1.4"]!.status).toBe("done");

    // 投影：_inbox 已空但 1.1 仍 done（看 sourcePath），第 1 步完成 → resume 第 2 步
    const p = projectTask(task, readContext(kb, task));
    expect(p.subs["1.1"]!.status).toBe("done");
    expect(p.steps[0]!.status).toBe("done");
    expect(p.resume).toEqual({ step: 2 });
    expect(p.summary).toBe("第 2 步 · AI 拆解");
  });

  it("draft 不存在时改名失败 → 抛错（不能吞：下次进来还是 draft）", async () => {
    await expect(recordConfirm(kb, { variant: "q", sourcePath: "x", baseline: "b" })).rejects.toThrow(/任务状态改名失败/);
  });
});

describe("上传重置 draft", () => {
  it("新上传 → draft 全 pending，其它任务不动", async () => {
    await recordRecommend(kb, { recommended: { path: "x", title: "x" } }, { status: "done" });
    await recordConfirm(kb, { variant: "q", sourcePath: "p", baseline: "b" }).catch(() => {}); // 造一个正式任务
    // 直接造正式任务（上面 catch 掉了因为没 draft），换个方式：
    const { setSub } = await import("../../apps/web/src/intake/status/store.ts");
    await setSub(kb, "other", "1.1", { status: "done" });
    const r = await recordUpload(kb);
    expect(r.ok).toBe(true);
    const s = readStatus(kb);
    expect(Object.values(s.tasks.draft!.subs).every((x) => x.status === "pending" || x.status === "done")).toBe(true);
    expect(s.tasks.draft!.subs["1.2"]!.result).toBeUndefined(); // 旧判定作废
    expect(s.tasks.draft!.subs["1.1"]!.status).toBe("done"); // 上传本身就是 1.1 done
    expect(s.tasks.other!.subs["1.1"]!.status).toBe("done");
  });
});
