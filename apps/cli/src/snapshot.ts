// 工作区版本快照 CLI。
// 用法：
//   node apps/cli/src/snapshot.ts create --label "改萧山拖底前"
//   node apps/cli/src/snapshot.ts list
//   node apps/cli/src/snapshot.ts diff SNP-003
//   node apps/cli/src/snapshot.ts restore SNP-003 [--yes]
// 环境：RULE_STUDIO_WORKSPACE 指向工作区（未设置时按 cwd 检测）
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describeSnapshot } from "../../../packages/studio-runtime/src/snapshot/manifest.ts";
import { createSnapshot, diffAgainstCurrent, listSnapshots, readSnapshot, restoreSnapshot } from "./snapshot-store.ts";
import { resolveWorkspaceRoot } from "./workspace-root.ts";

const USAGE = `用法：
  node apps/cli/src/snapshot.ts create --label <标签>
  node apps/cli/src/snapshot.ts list
  node apps/cli/src/snapshot.ts diff <SNP-xxx>
  node apps/cli/src/snapshot.ts restore <SNP-xxx> [--yes]`;

function argValue(argv: string[], flag: string): string | undefined {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const kbRoot = resolveWorkspaceRoot();

  if (command === "create") {
    const label = argValue(argv, "--label");
    if (!label) {
      console.error("缺少 --label\n" + USAGE);
      process.exit(2);
    }
    const manifest = createSnapshot(kbRoot, { label, kind: "manual" });
    console.log(`[snapshot] 已创建 ${describeSnapshot(manifest)}`);
  } else if (command === "list") {
    const list = listSnapshots(kbRoot);
    if (list.length === 0) {
      console.log("[snapshot] 还没有快照。用 create --label <标签> 创建一份。");
    } else {
      for (const s of list) console.log(`  ${describeSnapshot(s)}`);
    }
  } else if (command === "diff") {
    const id = argv[1];
    if (!id) {
      console.error("缺少快照 ID\n" + USAGE);
      process.exit(2);
    }
    const result = diffAgainstCurrent(kbRoot, id);
    if (!result) {
      console.error(`[snapshot] 快照不存在：${id}`);
      process.exit(1);
    }
    const { diff, changed } = result;
    if (changed === 0) {
      console.log(`[snapshot] ${id} 与当前工作区内容一致（无差异）`);
    } else {
      console.log(`[snapshot] ${id} → 当前：${changed} 处差异`);
      // added = 快照有但当前没有（恢复会写回来）；removed = 当前新增（恢复会删掉）
      for (const p of diff.added) console.log(`  + 恢复会写回：${p}`);
      for (const p of diff.removed) console.log(`  - 恢复会删除：${p}`);
      for (const p of diff.modified) console.log(`  ~ 恢复会覆盖：${p}`);
    }
  } else if (command === "restore") {
    const id = argv[1];
    if (!id) {
      console.error("缺少快照 ID\n" + USAGE);
      process.exit(2);
    }
    if (!readSnapshot(kbRoot, id)) {
      console.error(`[snapshot] 快照不存在：${id}`);
      process.exit(1);
    }
    const preview = diffAgainstCurrent(kbRoot, id);
    if (!argv.includes("--yes")) {
      console.log(`[snapshot] 将把工作区恢复到 ${id}（${preview?.changed ?? 0} 处改动）`);
      console.log("[snapshot] 恢复前会自动打一份 before-restore 快照。确认请加 --yes");
      process.exit(0);
    }
    const result = restoreSnapshot(kbRoot, id);
    console.log(
      `[snapshot] 已恢复到 ${id}：写回 ${result.written} 个文件，删除 ${result.removed} 个；` +
        `安全快照 ${result.safetySnapshot}（如需反悔：restore ${result.safetySnapshot} --yes）`,
    );
  } else {
    console.error(USAGE);
    process.exit(2);
  }
}
