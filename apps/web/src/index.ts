// W3-1 入口：只监听 127.0.0.1
// 默认端口 4273：本分支是 worktree（mickorz/chat），与 main 的 4173 错开，可并行开两个工作台
//
// flavor 分派（2026-12-01）：
// - mahjong（默认）：现有工作区工作台，行为完全不变
// - xspec：差异结构化 Intake，直接读写目标工程的 knowledge/ 与 xtemp/
// 分派只发生在这里，两个领域的路由与数据根不互相引用。
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createWorkbenchServer } from "./app.ts";
import { readConfigKbDir, readWorkspaceState } from "./workspaces-store.ts";
import { discoverProjectRoot, XspecPathError } from "./xspec-intake/paths.ts";
import { createXspecServer } from "./xspec-intake/xspec-app.ts";

const port = Number(process.env.PORT ?? 4273);
const flavor = (process.env.RULE_STUDIO_FLAVOR ?? "mahjong").toLowerCase();

if (flavor === "xspec") {
  // 库根：优先 RULE_STUDIO_WORKSPACE（技能与知识库已随工作区创建时导入），
  // 否则退回 XSPEC_PROJECT_ROOT / cwd 向上发现（兼容旧用法）
  const workspaceRoot = process.env.RULE_STUDIO_WORKSPACE?.trim();
  let projectRoot: string;
  try {
    projectRoot = discoverProjectRoot({
      explicit: workspaceRoot || process.env.XSPEC_PROJECT_ROOT,
      from: process.cwd(),
    }).root;
  } catch (e) {
    console.error(`[xspec] ${e instanceof XspecPathError ? e.message : String(e)}`);
    process.exit(2);
  }
  const server = createXspecServer({ projectRoot });
  server.listen(port, "127.0.0.1", () => {
    console.error(`[xspec] 差异结构化工作台：http://127.0.0.1:${port}/`);
    console.error(`[xspec] 项目根：${projectRoot}`);
    console.error(`[xspec] 知识库：${join(projectRoot, "knowledge")}（技能 skill 与知识库都在库内，xtemp 也写在库内）`);
  });
} else {
  // 工作区根：RULE_STUDIO_KB（旧名兼容）> RULE_STUDIO_WORKSPACE > cwd 含 workspace.json > 报错退出
  const workspaceCandidates = [process.env.RULE_STUDIO_KB, process.env.RULE_STUDIO_WORKSPACE].filter(Boolean) as string[];
  let kbRoot = workspaceCandidates.find((dir) => existsSync(join(dir, "workspace.json")));
  if (!kbRoot && existsSync(join(process.cwd(), "workspace.json"))) kbRoot = process.cwd();
  // 没有工作区也照常起服务：/workspaces 里新建或导入一个即可（删光所有工作区后仍能自救）
  const hasWorkspace = Boolean(kbRoot);
  if (!kbRoot) kbRoot = process.cwd();
  // kbResolver：每请求读 userData/config.json 的 kbDir → 工作区热切换立即生效
  const server = createWorkbenchServer({ kbRoot, kbResolver: readConfigKbDir, workspaceStateResolver: readWorkspaceState });
  server.listen(port, "127.0.0.1", () => {
    console.log(`[W3] 本地只读工作台：http://127.0.0.1:${port}/`);
    console.log(hasWorkspace ? `[W3] 知识库根目录：${kbRoot}` : "[W3] 当前没有工作区：打开 /workspaces 新建或导入一个");
    console.log("[W3] 仅监听 127.0.0.1；读取无需鉴权，写入需 X-Rule-Studio: 1 且同源");
  });
}
