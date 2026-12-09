// 1.4 确认建玩法：建骨架 → 文档从 _inbox 移进 rulebook/sources/<玩法>/ → 记基线快照。
//
// 同一步内只引用更靠前的节点（1.2 的候选计算）：方向向前、无环，不是跨步引用。
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createVariantSkeleton } from "../../../variant-create.ts";
import { INBOX_DIR, readInboxDoc } from "../../shared/inbox.ts";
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
 */
export function confirmBaseline(
  kbRoot: string,
  input: { fileName: string; game: string; baseline: string; displayName?: string },
): ConfirmBaselineResult {
  const root = resolve(kbRoot);
  const { options } = baselineOptions(root);
  const matched = matchOption(input.baseline, options);
  if (!matched) throw new Error(`基线不在候选里：${input.baseline}`);

  const doc = readInboxDoc(root, input.fileName);
  const created = createVariantSkeleton(root, input.game);
  const targetDir = join(root, "rulebook", "sources", created.variant);
  mkdirSync(targetDir, { recursive: true });
  const target = join(targetDir, doc.name);
  if (existsSync(target)) throw new Error(`目标已存在同名资料：rulebook/sources/${created.variant}/${doc.name}`);
  renameSync(join(root, INBOX_DIR, doc.name), target);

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
        source: `rulebook/sources/${created.variant}/${doc.name}`,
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
    sourcePath: `rulebook/sources/${created.variant}/${doc.name}`,
    baseVersion: created.base.version,
    created: created.created,
  };
}
