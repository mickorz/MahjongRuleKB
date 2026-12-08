// kb-web Skill 冒烟：脚本能被 node 直接跑（ESM）、SKILL.md 元数据完整、能查到状态
// 不起服务、不碰端口：只跑 status（无记录时也应正常退出）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd());
const SKILL_DIR = join(ROOT, ".pi/skills/kb-web");
const SCRIPT = join(SKILL_DIR, "scripts/start-web.js");

describe("kb-web skill", () => {
  it("SKILL.md 有 name/description，并写明默认端口与入口", () => {
    const text = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");
    expect(text).toMatch(/^---\nname: kb-web\ndescription: /);
    expect(text).toContain("4273");
    expect(text).toContain("start-web.js");
    expect(text).toContain("/workspaces");
  });

  it("启动脚本存在，且 status 能直接跑通（repo 是 ESM，脚本不能残留 require）", () => {
    expect(existsSync(SCRIPT)).toBe(true);
    const source = readFileSync(SCRIPT, "utf8");
    expect(source).not.toMatch(/\brequire\(/);
    expect(source).toContain("apps/web/src/index.ts");

    const result = spawnSync(process.execPath, [SCRIPT, "status"], { cwd: ROOT, encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("[kb-web]");
  });

  it("不认识的动作给出可读报错（非 0 退出）", () => {
    const result = spawnSync(process.execPath, [SCRIPT, "nope"], { cwd: ROOT, encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("可用 start / status / stop");
  });
});

describe("modal 居中（页面全局 * { margin: 0 } 会顶掉 UA 居中）", () => {
  it("workspaces 与 snapshots 的 dialog 显式写回 inset/margin", async () => {
    const { workspacesHtml } = await import("../../apps/web/src/workspaces.ts");
    const { snapshotsHtml } = await import("../../apps/web/src/snapshots.ts");
    for (const html of [workspacesHtml(), snapshotsHtml()]) {
      const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
      expect(css).toMatch(/dialog\.[a-z-]+ \{[\s\S]*?position: fixed; inset: 0; margin: auto;/);
      expect(css).toMatch(/max-height: calc\(100vh - 48px\)/);
    }
  });
});
