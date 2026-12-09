// 工作区的「入口地址」：点卡片该去哪
//
// 规则（用户要求）：一个工作区如果 intake 还没走完，点卡片要回到 intake 的进度里，而不是直接进工作台。
// 判定顺序（先命中的赢）：
//   1. _inbox 里有未判定的原文            → 第 1 步（上传 + 判定基线）
//   2. 还没有任何玩法（没确认过基线）       → 第 1 步
//   3. 五步向导的最后一步（提案）没完成     → 第 1 步（defaultStep：从头看进度条）
//   4. 全部完成                           → /workbench
//
// 不在这里做跳步推断：进 intake 后 stepper 自己会显示哪步可点，用户从顶部点进去即可。
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { computeSteps } from "./intake-progress.ts";
import { INBOX_DIR } from "./intake-baseline.ts";

export type WorkspaceEntry =
  | { kind: "intake"; url: string; variant: string; reason: "inbox" | "no-variant" | "incomplete" }
  | { kind: "workbench"; url: string };

/** 工作区里第一个非基座玩法；只有基座（还没确认过基线）就 undefined */
function firstVariant(variants: readonly string[]): string | undefined {
  return variants.find((v) => v !== "hangzhou");
}

/**
 * 工作区入口。variants 为空或 intake 没走完都回 intake；
 * 任何磁盘异常都按「回 intake」处理——宁可多看一眼进度，也不要跳过步骤。
 */
export function workspaceEntry(kbRoot: string, variants: readonly string[]): WorkspaceEntry {
  const root = resolve(kbRoot);

  // 1) _inbox 有待判定原文：一定在 intake 里
  try {
    const inbox = join(root, INBOX_DIR);
    if (existsSync(inbox) && readdirSync(inbox).some((n) => /\.(md|txt)$/i.test(n))) {
      return { kind: "intake", url: "/intake/upload", variant: "", reason: "inbox" };
    }
  } catch {
    return { kind: "intake", url: "/intake/upload", variant: "", reason: "inbox" };
  }

  // 2) 没有任何玩法：还没确认过基线
  const variant = firstVariant(variants);
  if (!variant) return { kind: "intake", url: "/intake/upload", variant: "", reason: "no-variant" };

  // 3) 五步向导没走完（最后一步「提案」未完成）
  try {
    const states = computeSteps(root, variant);
    const last = states[states.length - 1];
    if (!last?.done) {
      return { kind: "intake", url: `/intake/upload?v=${encodeURIComponent(variant)}`, variant, reason: "incomplete" };
    }
  } catch {
    return { kind: "intake", url: `/intake/upload?v=${encodeURIComponent(variant)}`, variant, reason: "incomplete" };
  }

  // 4) 全部完成 → 工作台
  return { kind: "workbench", url: "/workbench" };
}
