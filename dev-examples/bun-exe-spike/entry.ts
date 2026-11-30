// Bun 单文件可执行验证：把工作台服务端 bundle 编进 exe，运行时解出静态资源，起本地服务。
// 仅为可行性验证脚本（dev-examples 沙盒），不是正式实现。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

// 静态资源以 file 类型嵌入，运行时 Bun 会解到临时目录并给出路径
import chatJs from "./assets/chat-widget/chat-lib.js" with { type: "file" };
import chatCss from "./assets/chat-widget/chat-lib.css" with { type: "file" };
import settingsJs from "./assets/settings-widget/settings-lib.js" with { type: "file" };
import settingsCss from "./assets/settings-widget/settings-lib.css" with { type: "file" };

const port = Number(process.env.PORT ?? 4399);
const dataDir = join(process.env.LOCALAPPDATA ?? tmpdir(), "RuleStudioSpike");

// 把嵌入的静态资源摆成服务端期望的目录结构
const staticRoot = join(dataDir, "static");
for (const [src, dest] of [
  [chatJs, "chat-widget/chat-lib.js"],
  [chatCss, "chat-widget/chat-lib.css"],
  [settingsJs, "settings-widget/settings-lib.js"],
  [settingsCss, "settings-widget/settings-lib.css"],
] as const) {
  const target = join(staticRoot, dest);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readFileSync(src));
}

process.env.RULE_STUDIO_STATIC_DIR = staticRoot;
process.env.PORT = String(port);
process.env.RULE_STUDIO_KB = process.env.RULE_STUDIO_KB ?? "NONE";

console.log(`READY_BOOT dataDir=${dataDir} static=${staticRoot}`);
await import("../../apps/web/src/index.ts");
