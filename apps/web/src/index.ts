// W3-1 入口：只监听 127.0.0.1
// 默认端口 4273：本分支是 worktree（mickorz/chat），与 main 的 4173 错开，可并行开两个工作台
import { createWorkbenchServer } from "./app.ts";
import { readConfigKbDir } from "./workspaces-store.ts";

const port = Number(process.env.PORT ?? 4273);
import { existsSync } from "node:fs";
import { join } from "node:path";

// 工作区根：RULE_STUDIO_KB（旧名兼容）> RULE_STUDIO_WORKSPACE > cwd 含 workspace.json > 报错退出
const workspaceCandidates = [process.env.RULE_STUDIO_KB, process.env.RULE_STUDIO_WORKSPACE].filter(Boolean) as string[];
let kbRoot = workspaceCandidates.find((dir) => existsSync(join(dir, "workspace.json")));
if (!kbRoot && existsSync(join(process.cwd(), "workspace.json"))) kbRoot = process.cwd();
if (!kbRoot) {
  console.error("[W3] 未找到工作区：设置 RULE_STUDIO_WORKSPACE 指向工作区目录（含 workspace.json），或在该目录内启动。");
  console.error("[W3] 初始化工作区：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>");
  process.exit(2);
}
// kbResolver：每请求读 userData/config.json 的 kbDir → 工作区热切换立即生效
const server = createWorkbenchServer({ kbRoot, kbResolver: readConfigKbDir });
server.listen(port, "127.0.0.1", () => {
  console.log(`[W3] 本地只读工作台：http://127.0.0.1:${port}/`);
  console.log(`[W3] 知识库根目录：${kbRoot}`);
  console.log("[W3] 仅监听 127.0.0.1；读取无需鉴权，写入需 X-Rule-Studio: 1 且同源");
});
