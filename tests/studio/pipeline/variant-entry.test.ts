// M1：变体入口泛化测试
// 验收：compileVariantFromWorkspace 与 compileXiaoshan 等价；不存在的变体给出人话错误；
//       runP1 支持 --variant 且缺省保持旧行为
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { compileVariantFromWorkspace, compileXiaoshan } from "../../../packages/studio-runtime/src/pipeline/generate-variant.ts";
import { runP1 } from "../../../packages/studio-runtime/src/pipeline/run-p1.ts";
import { devWorkspaceRoot } from "../../helpers/workspace.ts";

const wsRoot = devWorkspaceRoot();

describe.skipIf(!wsRoot)("compileVariantFromWorkspace", () => {
  it("与显式萧山入口等价（规则数 / 别名映射 / 阻塞项一致）", () => {
    const generic = compileVariantFromWorkspace({ variant: "xiaoshan", root: wsRoot ?? "." });
    const legacy = compileXiaoshan(wsRoot ?? ".");
    expect(generic.compiled.rules.length).toBe(legacy.compiled.rules.length);
    expect(generic.compiled.ruleAliases).toEqual(legacy.compiled.ruleAliases);
    expect(generic.compiled.blockers).toEqual(legacy.compiled.blockers);
    expect(generic.compiled.counts).toEqual(legacy.compiled.counts);
  });

  it("未知变体名给出人话错误并列出可用变体", () => {
    expect(() => compileVariantFromWorkspace({ variant: "tonglu-not-exist", root: wsRoot ?? "." })).toThrow(/不存在/);
    expect(() => compileVariantFromWorkspace({ variant: "tonglu-not-exist", root: wsRoot ?? "." })).toThrow(/可用的变体/);
    expect(() => compileVariantFromWorkspace({ variant: "tonglu-not-exist", root: wsRoot ?? "." })).toThrow(/xiaoshan/);
  });

  it("空变体名被拒", () => {
    expect(() => compileVariantFromWorkspace({ variant: "", root: wsRoot ?? "." })).toThrow();
  });
});

describe.skipIf(!wsRoot)("runP1 变体参数", () => {
  it("缺省仍是 xiaoshan（旧行为不变）", () => {
    const out = join(tmpdir(), `p1-default-${process.pid}-${Date.now()}`);
    try {
      const r = runP1({ outDir: out, kbRoot: wsRoot ?? "." });
      expect(r.variant).toBe("xiaoshan");
      expect(existsSync(r.documentPath)).toBe(true);
      expect(JSON.parse(readFileSync(r.changesPath, "utf8")).entries.length).toBe(43);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("显式 --variant xiaoshan 与缺省产物一致（除时间戳）", () => {
    const a = join(tmpdir(), `p1-a-${process.pid}-${Date.now()}`);
    const b = join(tmpdir(), `p1-b-${process.pid}-${Date.now()}`);
    try {
      const ra = runP1({ outDir: a, kbRoot: wsRoot ?? "." });
      const rb = runP1({ variant: "xiaoshan", outDir: b, kbRoot: wsRoot ?? "." });
      expect(readFileSync(ra.documentPath, "utf8")).toBe(readFileSync(rb.documentPath, "utf8"));
      // changes.json 含 generated_at，比较时剔除
      const strip = (p: string) => JSON.parse(readFileSync(p, "utf8")).entries;
      expect(strip(ra.changesPath)).toEqual(strip(rb.changesPath));
    } finally {
      rmSync(a, { recursive: true, force: true });
      rmSync(b, { recursive: true, force: true });
    }
  });

  it("旧字符串调用方式仍可用（兼容）", () => {
    const out = join(tmpdir(), `p1-str-${process.pid}-${Date.now()}`);
    try {
      const r = runP1(out, { kbRoot: wsRoot ?? "." });
      expect(r.variant).toBe("xiaoshan");
      expect(existsSync(r.markdownPath)).toBe(true);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
