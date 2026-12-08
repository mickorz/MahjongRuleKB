// 判定基线端到端冒烟（临时实例，不碰真实工作区）：建库 → 拷口径 → 真实模型判定
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const T = mkdtempSync(join(tmpdir(), "kb-base-smoke-"));
const tpl = join(T, "tpl");
mkdirSync(join(tpl, "rulebook/specs/base/hangzhou"), { recursive: true });
mkdirSync(join(tpl, "rulebook/sources"), { recursive: true });
writeFileSync(join(tpl, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
writeFileSync(join(tpl, "workspace.json"), JSON.stringify({ version: 1, name: "模板", variants: ["hangzhou"] }));
const current = join(T, "current");
mkdirSync(current, { recursive: true });
writeFileSync(join(current, "workspace.json"), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }));
mkdirSync(join(current, "rulebook/specs/base/hangzhou"), { recursive: true });
writeFileSync(join(current, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");

const port = Number(process.env.SMOKE_PORT ?? 4377);
const child = spawn(process.execPath, ["apps/web/src/index.ts"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    RULE_STUDIO_USER_DATA: join(T, "userdata"),
    RULE_STUDIO_WORKSPACES_DIR: join(T, "lib"),
    RULE_STUDIO_TEMPLATE: tpl,
    RULE_STUDIO_WORKSPACE: current,
  },
  stdio: ["ignore", "ignore", "pipe"],
});

const base = `http://127.0.0.1:${port}`;
child.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  for (let i = 0; i < 40; i += 1) {
    try {
      if ((await fetch(`${base}/workspaces`)).status === 200) break;
    } catch {}
    await sleep(300);
  }
  const created = await (
    await fetch(`${base}/api/workspaces/from-doc`, {
      method: "POST",
      headers: { "x-rule-studio": "1", "content-type": "text/markdown", "x-file-name": encodeURIComponent("湖州麻将.md") },
      body: "# 湖州麻将\n底分 2 分；财神用白板；封顶 100 分。\n",
    })
  ).json();
  console.log("建库:", created.workspace?.dir, "| 口径资产:", created.assets?.copied?.join("、"), `(${created.assets?.files} 文件)`);

  const inbox = readdirSync(join(created.workspace.dir, "rulebook/sources/_inbox"));
  const recommended = await (
    await fetch(`${base}/api/intake/baseline/recommend`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify({ file: inbox[0] }),
    })
  ).json();
  console.log("推荐:", recommended.recommended?.path ?? "(无)", "| 模型:", recommended.model ?? "(无)");
  console.log("依据:", (recommended.why ?? "").slice(0, 160));
  console.log("不选:", (recommended.rejected ?? []).map((r) => r.name).join("、") || "(无)");
  console.log("问题:", (recommended.problems ?? []).join("；") || "(无)");
} finally {
  child.kill();
  rmSync(T, { recursive: true, force: true });
}