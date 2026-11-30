// 工作区根目录解析（CLI 侧）。
// 优先级：RULE_STUDIO_WORKSPACE 环境变量 > cwd 检测（cwd 含 workspace.json 即工作区）。
// 2026-11-30 工作区物理分离后，代码仓库不再包含数据，必须指向工作区才能读写规则资产。
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { WORKSPACE_META } from "../../../packages/compiler/src/paths.ts";

/** 解析当前工作区根；找不到时给可操作的报错（exit 2） */
export function resolveWorkspaceRoot(): string {
  const fromEnv = process.env.RULE_STUDIO_WORKSPACE;
  if (fromEnv) {
    if (!existsSync(join(fromEnv, WORKSPACE_META))) {
      console.error(`[workspace] RULE_STUDIO_WORKSPACE 指向的目录缺少 ${WORKSPACE_META}：${fromEnv}`);
      console.error("[workspace] 用 node apps/cli/src/init-workspace.ts 初始化工作区，或修正环境变量");
      process.exit(2);
    }
    return resolve(fromEnv);
  }
  const cwd = process.cwd();
  if (existsSync(join(cwd, WORKSPACE_META))) return cwd;
  console.error("[workspace] 未找到工作区：请设置 RULE_STUDIO_WORKSPACE 指向工作区目录（含 workspace.json），");
  console.error("[workspace] 或在工作区目录内运行。初始化：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>");
  process.exit(2);
}
