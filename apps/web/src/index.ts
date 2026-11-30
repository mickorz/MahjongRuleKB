// W3-1 入口：只监听 127.0.0.1
// 默认端口 4273：本分支是 worktree（mickorz/chat），与 main 的 4173 错开，可并行开两个工作台
import { createWorkbenchServer } from "./app.ts";

const port = Number(process.env.PORT ?? 4273);
const kbRoot = process.env.RULE_STUDIO_KB ?? ".";
const server = createWorkbenchServer({ kbRoot });
server.listen(port, "127.0.0.1", () => {
  console.log(`[W3] 本地只读工作台：http://127.0.0.1:${port}/`);
  console.log(`[W3] 知识库根目录：${kbRoot}`);
  console.log("[W3] 仅监听 127.0.0.1；读取无需鉴权，写入需 X-Rule-Studio: 1 且同源");
});
