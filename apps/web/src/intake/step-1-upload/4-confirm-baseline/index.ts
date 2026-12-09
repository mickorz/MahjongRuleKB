// 1.4 确认建玩法：建骨架 → 文档从 _inbox 移进 rulebook/sources/<玩法>/ → 记基线快照。
//
// 同一步内只引用更靠前的节点（1.2 的候选计算）：方向向前、无环，不是跨步引用。
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createVariantSkeleton } from "../../../variant-create.ts";
import { INBOX_DIR, readInboxDoc, safeDocName } from "../../shared/inbox.ts";
import { baselineOptions, matchOption, type BaselineOption } from "../2-recommend-baseline/index.ts";

export const STATUS_KEY = "1.4" as const;

export interface ConfirmBaselineResult {
  variant: string;
  dir: string;
  baseline: BaselineOption;
  sourcePath: string;
  baseVersion: string;
  created: boolean;
}

/**
 * 确认基线 → 建玩法骨架 → 文档从 _inbox 移进 rulebook/sources/<玩法>/。
 * 玩法骨架当前固定继承杭州基座（Rule Studio 的变体模型只有 hangzhou 一个基座），
 * baseline 记录用于后续口径核对；两者不一致时在返回里带上 baseline，由界面提示。
 *
 * **幂等**（评审 P1-1）：产物建好但任务状态写失败时，原文已经离开 _inbox，
 * 重试不能要求用户重新上传。判据是「目标位置已有这篇原文、_inbox 里已没有它」→ 跳过移动，
 * 只补写 baseline.json 并返回（app 侧随后补写状态）。
 * 目标已有、_inbox 也还在 → 真冲突（两篇同名不同文），照旧报错。
 */
export function confirmBaseline(
  kbRoot: string,
  input: { fileName: string; game: string; baseline: string; displayName?: string },
): ConfirmBaselineResult {
  const root = resolve(kbRoot);
  const { options } = baselineOptions(root);
  const matched = matchOption(input.baseline, options);
  if (!matched) throw new Error(`基线不在候选里：${input.baseline}`);

  const name = safeDocName(input.fileName);
  const inboxFile = join(root, INBOX_DIR, name);
  const created = createVariantSkeleton(root, input.game);
  const targetDir = join(root, "rulebook", "sources", created.variant);
  const target = join(targetDir, name);
  const moved = existsSync(target);
  if (!moved) {
    const doc = readInboxDoc(root, input.fileName); // 原文不在 _inbox 且产物也不在 → 明确报错
    mkdirSync(targetDir, { recursive: true });
    renameSync(join(root, INBOX_DIR, doc.name), target);
  } else if (existsSync(inboxFile)) {
    throw new Error(`目标已存在同名资料：rulebook/sources/${created.variant}/${name}`);
  }

  // 记录本次基线判定，供后续拆解/核对引用（不写正式规则资产）
  const recordDir = join(root, ".rule-studio", "intake");
  mkdirSync(recordDir, { recursive: true });
  writeFileSync(
    join(recordDir, `${created.variant}.baseline.json`),
    `${JSON.stringify(
      {
        variant: created.variant,
        baseline: matched.path,
        baseline_title: matched.title,
        source: `rulebook/sources/${created.variant}/${name}`,
        decided_at: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    variant: created.variant,
    dir: created.dir,
    baseline: matched,
    sourcePath: `rulebook/sources/${created.variant}/${name}`,
    baseVersion: created.base.version,
    created: created.created,
  };
}
