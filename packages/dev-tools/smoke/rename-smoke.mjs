// 确认基线 → 工作区改名 的端到端冒烟（临时实例，不碰真实工作区）
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const T = mkdtempSync(join(tmpdir(), "kb-rename-smoke-"));
const tpl = join(T, "tpl");
mkdirSync(join(tpl, "rulebook/specs/base/hangzhou"), { recursive: true });
mkdirSync(join(tpl, "knowledge/通用基座"), { recursive: true });
writeFileSync(join(tpl, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
writeFileSync(join(tpl, "knowledge/通用基座/index.md"), "# 通用基座\n\n## 类型\n\n全文\n");
writeFileSync(join(tpl, "workspace.json"), JSON.stringify({ version: 1, name: "模板", variants: ["hangzhou"] }));
const current = join(T, "current");
mkdirSync(join(current, "rulebook/specs/base/hangzhou"), { recursive: true });
mkdirSync(join(current, "knowledge/通用基座"), { recursive: true });
writeFileSync(join(current, "rulebook/specs/base/hangzhou/manifest.yaml"), "ruleset_id: hangzhou-friends-4p\nversion: 1.2.0\nkind: base\n");
writeFileSync(join(current, "knowledge/通用基座/index.md"), "# 通用基座\n\n## 类型\n\n全文\n");
writeFileSync(join(current, "workspace.json"), JSON.stringify({ version: 1, name: "当前", variants: ["hangzhou"] }));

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
    RULE_STUDIO_CLARIFY_ROOT: join(T, "nope"),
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
      headers: { "x-rule-studio": "1", "content-type": "text/markdown", "x-file-name": encodeURIComponent("曲靖飞小鸡需求（初版）.md") },
      body: "# 曲靖飞小鸡麻将\n底分 2 分。\n",
    })
  ).json();
  console.log("建库名（占位）:", created.workspace.name);

  const confirmed = await (
    await fetch(`${base}/api/intake/baseline/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify({ file: "曲靖飞小鸡需求（初版）.md", game: "qujing", baseline: "knowledge/通用基座", displayName: "曲靖飞小鸡麻将" }),
    })
  ).json();
  console.log("确认结果:", confirmed.ok, "| 玩法:", confirmed.variant, "| 文档:", confirmed.sourcePath);

  const list = await (await fetch(`${base}/api/workspaces`)).json();
  const ws = (list.workspaces || []).find((w) => w.dir === created.workspace.dir);
  console.log("改名后工作区名:", ws && ws.name, "| updatedAt:", ws && ws.updatedAt);
} finally {
  child.kill();
  rmSync(T, { recursive: true, force: true });
}