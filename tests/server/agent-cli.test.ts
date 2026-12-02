// P2-16 验收：外部 Agent CLI staging 隔离、环境、超时、取消、产物发布
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createAgentCliStaging,
  parseAgentCliLine,
  prepareAgentCli,
  runAgentCli,
  type AgentCliEvent,
} from "../../apps/web/src/workflow/agent-cli.ts";

let root: string;
let script: string;

/** 假 Runtime：只能看 staging cwd；故意尝试读真实 workspace 标记，必须读不到。 */
const FAKE = `
const fs = require("node:fs");
const path = require("node:path");
let task = "";
process.stdin.on("data", (chunk) => { task += chunk; });
process.stdin.on("end", () => {
  const mode = process.env.FAKE_MODE || "ok";
  const hasInput = fs.existsSync(path.join(process.cwd(), "input", "input", "source.txt"));
  const leaked = fs.existsSync(path.join(process.cwd(), "rulebook", "specs", "secret.md"));
  console.log(JSON.stringify({ type: "progress", message: "输入=" + hasInput + " 泄漏=" + leaked + " 任务=" + task.trim().slice(0, 20) }));
  if (mode === "hang") { setTimeout(() => {}, 60000); return; }
  if (mode === "fail") { console.error("boom"); process.exit(3); }
  const dir = path.join(process.cwd(), "output");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "result.md"), "# 结果\\n");
  console.log(JSON.stringify({ type: "artifact", path: mode === "escape" ? "../escape.md" : "output/result.md" }));
  if (mode === "noresult") return;
  console.log(JSON.stringify({ type: "result", data: { ok: true } }));
});
`;

beforeEach(() => {
  root = resolve(tmpdir(), `agentcli-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(join(root, "workspace-files", "input"), { recursive: true });
  mkdirSync(join(root, "workspace-files", "output"), { recursive: true });
  mkdirSync(join(root, "rulebook", "specs"), { recursive: true });
  mkdirSync(join(root, "skills", "rule-copilot"), { recursive: true });
  writeFileSync(join(root, "workspace-files", "input", "source.txt"), "允许输入", "utf8");
  writeFileSync(join(root, "rulebook", "specs", "secret.md"), "正式规则不可泄漏", "utf8");
  writeFileSync(join(root, "skills", "rule-copilot", "SKILL.md"), "# Skill", "utf8");
  script = join(root, "fake-agent.cjs");
  writeFileSync(script, FAKE, "utf8");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const spec = (extra: { env?: Record<string, string>; timeoutMs?: number } = {}) => ({
  command: process.execPath,
  args: [script],
  workspaceRoot: root,
  inputDirs: ["workspace-files/input"],
  skillDirs: [join(root, "skills", "rule-copilot")],
  timeoutMs: extra.timeoutMs ?? 5000,
  env: extra.env,
});

const run = (extra: { env?: Record<string, string>; timeoutMs?: number; signal?: AbortSignal } = {}) =>
  runAgentCli(spec(extra), {
    task: "按 SKILL.md 整理规则",
    artifactRoot: "workspace-files/output",
    ...(extra.signal ? { signal: extra.signal } : {}),
  });

describe("协议行解析", () => {
  it("识别 progress / artifact / result，其余当日志", () => {
    expect(parseAgentCliLine('{"type":"progress","message":"跑着呢"}')).toEqual({ type: "progress", message: "跑着呢" });
    expect(parseAgentCliLine('{"type":"artifact","path":"output/a.md"}')).toEqual({ type: "artifact", path: "output/a.md" });
    expect(parseAgentCliLine('{"type":"result","data":1}')).toEqual({ type: "result", data: 1 });
    expect(parseAgentCliLine("随便一行输出")).toEqual({ type: "log", message: "随便一行输出" });
    expect(parseAgentCliLine("{坏 json")).toEqual({ type: "log", message: "{坏 json" });
    expect(parseAgentCliLine("   ")).toBeUndefined();
  });
});

describe("staging 与环境", () => {
  it("只复制授权输入与 Skill；正式规则不进入 staging", () => {
    const staging = createAgentCliStaging(spec());
    try {
      expect(existsSync(join(staging.inputRoot, "input", "source.txt"))).toBe(true);
      expect(existsSync(join(staging.skillsRoot, "rule-copilot", "SKILL.md"))).toBe(true);
      expect(existsSync(join(staging.root, "rulebook", "specs", "secret.md"))).toBe(false);
    } finally {
      rmSync(staging.root, { recursive: true, force: true });
    }
  });

  it("只透传白名单环境变量，密钥类永不外泄", () => {
    const staging = createAgentCliStaging(spec());
    try {
      const prepared = prepareAgentCli(
        { ...spec(), envAllowlist: ["PATH", "FOO", "MY_KEY"], env: { OPENAI_API_KEY: "sk-1", SAFE: "1" } },
        staging,
        "workspace-files/output",
        { baseEnv: { PATH: "/usr/bin", FOO: "k", MY_KEY: "should-not-pass", HOME: "/home/user", ANTHROPIC_API_KEY: "x" } },
      );
      expect(prepared.cwd).toBe(staging.root);
      expect(prepared.cwd).not.toBe(root);
      expect(prepared.env.PATH).toBe("/usr/bin");
      expect(prepared.env.HOME).toBe("/home/user");
      expect(prepared.env.FOO).toBe("k");
      expect(prepared.env.MY_KEY).toBeUndefined();
      expect(prepared.env.OPENAI_API_KEY).toBeUndefined();
      expect(prepared.env.SAFE).toBe("1");
      expect(prepared.env.RULE_STUDIO_AGENT_OUTPUT).toBe("output");
    } finally {
      rmSync(staging.root, { recursive: true, force: true });
    }
  });

  it("拒绝不存在输入、绝对路径、路径穿越与正式规则输入", () => {
    expect(() => createAgentCliStaging({ ...spec(), inputDirs: ["missing"] })).toThrowError(/输入目录不存在/);
    expect(() => createAgentCliStaging({ ...spec(), inputDirs: ["/outside"] })).toThrowError(/相对路径/);
    expect(() => createAgentCliStaging({ ...spec(), inputDirs: ["rulebook/specs"] })).toThrowError(/正式规则资产/);
    expect(() => createAgentCliStaging({ ...spec(), skillDirs: [join(root, "missing")] })).toThrowError(/Skill 目录不存在/);
  });
});

describe("端到端运行", () => {
  it("成功：CLI 只看到 staging，产物由宿主发布回真实授权目录，staging 被清理", async () => {
    const events: AgentCliEvent[] = [];
    const result = await runAgentCli(spec(), {
      task: "整理规则",
      artifactRoot: "workspace-files/output",
      onEvent: (e) => events.push(e),
    });
    expect(result.ok).toBe(true);
    expect(result.artifacts).toEqual(["output/result.md"]);
    expect(events.map((e) => e.type)).toEqual(["progress", "artifact", "result"]);
    expect((events[0] as { message: string }).message).toContain("输入=true 泄漏=false");
    expect(readFileSync(join(root, "workspace-files", "output", "result.md"), "utf8")).toContain("结果");
  });

  it("产物越出 staging/output：整次运行判失败，真实工作区没有产物", async () => {
    const result = await run({ env: { FAKE_MODE: "escape" } });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/staging\/output/);
    expect(existsSync(join(root, "workspace-files", "output", "result.md"))).toBe(false);
  });

  it("宿主不允许外部 Runtime 静默覆盖真实产物", async () => {
    writeFileSync(join(root, "workspace-files", "output", "result.md"), "旧产物", "utf8");
    const result = await run();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/不允许外部 Runtime 静默覆盖/);
    expect(readFileSync(join(root, "workspace-files", "output", "result.md"), "utf8")).toBe("旧产物");
  });

  it("非 0 退出 / 没有 result 事件：失败并带 stderr 摘要", async () => {
    const failed = await run({ env: { FAKE_MODE: "fail" } });
    expect(failed.ok).toBe(false);
    expect(failed.code).toBe(3);
    expect(failed.error).toMatch(/退出码 3/);
    expect(failed.stderrTail).toContain("boom");

    const noResult = await run({ env: { FAKE_MODE: "noresult" } });
    expect(noResult.ok).toBe(false);
    expect(noResult.error).toMatch(/没有输出 result/);
  });

  it("超时杀进程", async () => {
    const result = await run({ env: { FAKE_MODE: "hang" }, timeoutMs: 300 });
    expect(result.ok).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.error).toMatch(/超过 300ms/);
  });

  it("取消（AbortSignal）真正结束子进程", async () => {
    const controller = new AbortController();
    const promise = run({ env: { FAKE_MODE: "hang" }, timeoutMs: 5000, signal: controller.signal });
    setTimeout(() => controller.abort(), 200);
    const result = await promise;
    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
  });
});
