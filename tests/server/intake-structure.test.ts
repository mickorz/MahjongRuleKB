// Batch 4 契约：intake 按大步骤拆分后的结构约束（评审 §7.2 第 17–20 条）
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd(), "apps/web/src/intake");
const STEPS = ["step-1-upload", "step-2-analyze", "step-3-confirm", "step-4-requirements", "step-5-proposals"];

describe("intake/ 目录结构", () => {
  it("大步骤各一个文件夹，含 page.ts；旧 intake.ts 已删", () => {
    for (const s of STEPS) {
      expect(existsSync(join(ROOT, s, "page.ts")), s).toBe(true);
    }
    expect(existsSync(join(ROOT, "index.ts"))).toBe(true);
    expect(existsSync(join(process.cwd(), "apps/web/src/intake.ts"))).toBe(false);
  });

  it("每个 page.ts 导出 BODY_n 与 JS_n，内容保持模板转义形态（不再二次转义）", () => {
    for (const [i, s] of STEPS.entries()) {
      const n = i + 1;
      const src = readFileSync(join(ROOT, s, "page.ts"), "utf8");
      expect(src).toContain(`export const BODY_${n} = \``);
      expect(src).toContain(`export const JS_${n} = \``);
      // HEAD 源里的正则是 \\d（模板转义），搬过来还应该是 \\d；若被二次转义会变成 \\\\d
      expect(src).not.toContain("\\\\\\\\d");
    }
  });

  it("index.ts 只做壳与拼装：五步 body/JS 都从 page.ts 来", () => {
    const src = readFileSync(join(ROOT, "index.ts"), "utf8");
    for (const n of [1, 2, 3, 4, 5]) {
      expect(src).toContain(`\${BODY_${n}}`);
      expect(src).toContain(`\${JS_${n}}`);
    }
    // 不再有各步的业务代码（以第 2 步的 runAnalyze 为例）
    expect(src).not.toContain("var runAnalyze");
    expect(src.split("\n").length).toBeLessThan(600); // 原 1241 行
  });

  it("step-N 之间不互相 import（跨步数据走 status/ 或 app.ts）", () => {
    for (const s of STEPS) {
      const files = readdirSync(join(ROOT, s)).filter((f) => f.endsWith(".ts"));
      for (const f of files) {
        const src = readFileSync(join(ROOT, s, f), "utf8");
        for (const other of STEPS) {
          if (other === s) continue;
          expect(src, `${s}/${f} → ${other}`).not.toContain(`../${other}/`);
        }
      }
    }
  });

  it("status/ 六个模块齐全：schema / migration / store / projection / navigation / writers", () => {
    for (const m of ["schema", "migration", "store", "projection", "navigation", "writers", "index"]) {
      expect(existsSync(join(ROOT, "status", `${m}.ts`)), m).toBe(true);
    }
  });
});
