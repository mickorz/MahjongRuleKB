// 外部 Agent CLI 适配（P2-16）
//
// 用途：把一个「外部 Skill 运行时」（Pi / Claude Code / OpenCode 等）当子进程跑，
// 由它读 SKILL.md、执行工具、写产物；本文件只负责进程边界，不替它做业务判断。
//
// 边界：
// - 子进程的 cwd 永远是一次性的 staging 目录，绝不直接给真实工作区；
//   授权输入与 Skill 目录只会被复制到 staging/input、staging/skills；
// - 子进程不继承宿主环境变量（白名单），不暴露 provider 密钥；
// - stdout 按行解析 JSON 事件；不认识的行当日志，不猜语义；
// - 超时与取消都会真正杀进程；退出码非 0 / 无可识别结果都算失败；
// - 产物必须先写 staging/output，再由宿主复制到真实工作区的授权输出目录。
//
// 注意：staging 隔离避免将工作区路径交给外部 CLI，但不是操作系统沙箱；
// 不可信二进制仍应放进容器、账号隔离或目标 Runtime 的原生沙箱中运行。
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

export interface AgentCliSpec {
  /** 可执行文件（绝对路径或 PATH 里的名字） */
  command: string;
  /** 固定参数；任务正文通过 stdin 传入，避免 shell 转义 */
  args?: string[];
  /** 真实工作区根目录。外部 CLI 不会以此作为 cwd。 */
  workspaceRoot: string;
  /**
   * 已授权的工作区相对输入目录；运行前只读复制到 staging/input/。
   * 不接受绝对路径与 ..，不可把 rulebook/specs 之类正式资产直接交给外部 CLI。
   */
  inputDirs?: string[];
  /** 已授权的 Skill 目录（绝对路径）；只读复制到 staging/skills/。 */
  skillDirs?: string[];
  /** 环境变量白名单：只透传这些键 */
  envAllowlist?: string[];
  /** 额外固定环境变量 */
  env?: Record<string, string>;
  /** 默认 120s */
  timeoutMs?: number;
}

export type AgentCliEvent =
  | { type: "log"; message: string }
  | { type: "progress"; message: string }
  | { type: "artifact"; path: string }
  | { type: "result"; data: unknown };

export interface AgentCliResult {
  ok: boolean;
  code: number | null;
  timedOut: boolean;
  cancelled: boolean;
  events: AgentCliEvent[];
  artifacts: string[];
  stdoutTail: string;
  stderrTail: string;
  error?: string;
}

export interface AgentCliRunOptions {
  /** 交给外部 Runtime 的任务说明（含「先读哪个 SKILL.md」） */
  task: string;
  /** 真实工作区内的授权输出目录（相对 workspaceRoot）；产物从 staging/output 原子复制到此处 */
  artifactRoot: string;
  onEvent?: (event: AgentCliEvent) => void;
  signal?: AbortSignal;
  /** 本机最小环境变量（不透传密钥） */
  baseEnv?: Record<string, string | undefined>;
}

const MAX_TAIL = 4000;
const SAFE_ENV = ["PATH", "HOME", "USERPROFILE", "TEMP", "TMP", "SystemRoot", "ComSpec", "LANG", "TERM"];
/** 默认不透传的敏感变量（即便调用方写了 allowlist 也拦） */
const SECRET_ENV = /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)/i;

function within(root: string, child: string): boolean {
  const r = resolve(root);
  const c = resolve(child);
  return c === r || c.startsWith(r.endsWith(sep) ? r : r + sep);
}

function tail(text: string): string {
  return text.length > MAX_TAIL ? `…${text.slice(-MAX_TAIL)}` : text;
}

/** 解析一行 JSON 事件；不认识的行原样当日志 */
export function parseAgentCliLine(line: string): AgentCliEvent | undefined {
  const text = line.trim();
  if (!text) return undefined;
  if (!text.startsWith("{")) return { type: "log", message: text };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { type: "log", message: text };
  }
  if (!value || typeof value !== "object") return { type: "log", message: text };
  const record = value as Record<string, unknown>;
  const type = typeof record.type === "string" ? record.type : "";
  if (type === "artifact" && typeof record.path === "string") return { type: "artifact", path: record.path };
  if (type === "progress" && typeof record.message === "string") return { type: "progress", message: record.message };
  if (type === "result") return { type: "result", data: record.data ?? record };
  if (type === "log" && typeof record.message === "string") return { type: "log", message: record.message };
  return { type: "log", message: text };
}

export interface PreparedAgentCli {
  command: string;
  args: string[];
  /** 一次性 staging cwd，不是真实 workspace */
  cwd: string;
  workspaceRoot: string;
  artifactRoot: string;
  env: Record<string, string>;
}

export interface AgentCliStaging {
  root: string;
  inputRoot: string;
  skillsRoot: string;
  outputRoot: string;
}

/** 检查真实工作区相对路径，阻止绝对路径、.. 与正式规则资产 */
function safeWorkspaceRelative(value: string, label: string): string {
  const normalized = String(value ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.split("/").includes("..")) {
    throw new Error(`${label} 必须是工作区内相对路径：${value}`);
  }
  if (normalized === "rulebook" || normalized.startsWith("rulebook/") || normalized === ".rule-studio" || normalized.startsWith(".rule-studio/")) {
    throw new Error(`${label} 不允许暴露正式规则资产：${normalized}`);
  }
  return normalized;
}

function safeCopy(source: string, target: string): void {
  const real = realpathSync(source);
  cpSync(real, target, { recursive: true, dereference: false, errorOnExist: true });
}

/** 建立一次性 staging：只复制明确授权的输入/Skill，不暴露真实 workspace 根 */
export function createAgentCliStaging(spec: AgentCliSpec): AgentCliStaging {
  const workspaceRoot = realpathSync(resolve(spec.workspaceRoot));
  if (!statSync(workspaceRoot).isDirectory()) throw new Error(`工作区根不是目录：${workspaceRoot}`);

  const root = mkdtempSync(join(tmpdir(), "rule-studio-agent-"));
  const inputRoot = join(root, "input");
  const skillsRoot = join(root, "skills");
  const outputRoot = join(root, "output");
  try {
    for (const rel of spec.inputDirs ?? []) {
      const safe = safeWorkspaceRelative(rel, "输入目录");
      const source = resolve(workspaceRoot, safe);
      if (!within(workspaceRoot, source) || !existsSync(source) || !statSync(source).isDirectory()) {
        throw new Error(`输入目录不存在或越出工作区：${safe}`);
      }
      // 输入在 staging/input 下按相对路径保留；外部 Runtime 永远不会看到 workspaceRoot。
      safeCopy(source, join(inputRoot, relative("workspace-files", safe)));
    }
    for (const dir of spec.skillDirs ?? []) {
      const source = resolve(dir);
      if (!existsSync(source) || !statSync(source).isDirectory()) throw new Error(`Skill 目录不存在：${source}`);
      safeCopy(source, join(skillsRoot, basename(source)));
    }
    // 即使没有输入或 Skill，也要创建固定目录，避免外部 Runtime 凭空猜真实工作区路径
    for (const dir of [inputRoot, skillsRoot, outputRoot]) mkdirSync(dir, { recursive: true });
    return { root, inputRoot, skillsRoot, outputRoot };
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}

/** 组装子进程参数与环境：cwd 必为 staging，敏感环境变量永远不传 */
export function prepareAgentCli(
  spec: AgentCliSpec,
  staging: AgentCliStaging,
  artifactRootInput: string,
  options: { baseEnv?: Record<string, string | undefined> } = {},
): PreparedAgentCli {
  const workspaceRoot = realpathSync(resolve(spec.workspaceRoot));
  const artifactRoot = safeWorkspaceRelative(artifactRootInput, "产物目录");
  const outputRoot = resolve(workspaceRoot, artifactRoot);
  if (!within(workspaceRoot, outputRoot)) throw new Error(`产物目录越出工作区：${artifactRoot}`);

  const source = options.baseEnv ?? process.env;
  const allowlist = new Set([...SAFE_ENV, ...(spec.envAllowlist ?? [])]);
  const env: Record<string, string> = {};
  for (const key of allowlist) {
    if (SECRET_ENV.test(key)) continue;
    const value = source[key];
    if (typeof value === "string") env[key] = value;
  }
  for (const [key, value] of Object.entries(spec.env ?? {})) {
    if (SECRET_ENV.test(key)) continue;
    env[key] = value;
  }
  // 给 Runtime 的永远是 staging 路径，绝不写入真实 workspace 路径。
  env.RULE_STUDIO_AGENT_INPUT = "input";
  env.RULE_STUDIO_AGENT_SKILLS = "skills";
  env.RULE_STUDIO_AGENT_OUTPUT = "output";
  return { command: spec.command, args: spec.args ?? [], cwd: staging.root, workspaceRoot, artifactRoot, env };
}

/** 输出检查后复制：只允许 staging/output 下声明过且真实存在的文件进入授权产出目录 */
function publishArtifacts(prepared: PreparedAgentCli, staging: AgentCliStaging, artifacts: string[]): void {
  const outputRoot = resolve(prepared.workspaceRoot, prepared.artifactRoot);
  for (const artifact of artifacts) {
    const from = resolve(staging.root, artifact);
    if (!within(staging.outputRoot, from) || !existsSync(from) || !statSync(from).isFile()) {
      throw new Error(`产物不存在或越出 staging/output：${artifact}`);
    }
    const outputRelative = relative(staging.outputRoot, from);
    const to = resolve(outputRoot, outputRelative);
    if (!within(outputRoot, to)) throw new Error(`产物越出授权目录：${artifact}`);
    if (existsSync(to)) throw new Error(`目标产物已存在，不允许外部 Runtime 静默覆盖：${prepared.artifactRoot}/${outputRelative}`);
    cpSync(from, to, { errorOnExist: true });
  }
}

/** 运行外部 Runtime：stdin 给任务，stdout 逐行解析，超时/取消杀进程 */
export async function runAgentCli(
  spec: AgentCliSpec,
  options: AgentCliRunOptions,
): Promise<AgentCliResult> {
  // staging 建好后外部 CLI 只看到 staging；真实 workspace 从不作为其 cwd 或环境变量传入。
  const staging = createAgentCliStaging(spec);
  const prepared = prepareAgentCli(spec, staging, options.artifactRoot, options.baseEnv ? { baseEnv: options.baseEnv } : {});
  const timeoutMs = spec.timeoutMs ?? 120_000;
  const artifactRoot = staging.outputRoot;

  const events: AgentCliEvent[] = [];
  const artifacts: string[] = [];
  let stdout = "";
  let stderr = "";
  let timedOut = false;
  let cancelled = false;
  let settled = false;

  const emit = (event: AgentCliEvent): void => {
    events.push(event);
    try {
      options.onEvent?.(event);
    } catch {
      // 观察者出错不影响子进程
    }
  };

  return await new Promise<AgentCliResult>((resolvePromise) => {
    const child = spawn(prepared.command, prepared.args, {
      cwd: prepared.cwd,
      env: prepared.env,
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    });

    const finish = (result: Omit<AgentCliResult, "events" | "artifacts" | "stdoutTail" | "stderrTail" | "timedOut" | "cancelled">): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      const finalResult = {
        ...result,
        timedOut,
        cancelled,
        events,
        artifacts,
        stdoutTail: tail(stdout),
        stderrTail: tail(stderr),
      };
      // 外部 Runtime 退出后立即移除 staging，不遗留中间输入/Skill 副本。
      rmSync(staging.root, { recursive: true, force: true });
      resolvePromise(finalResult);
    };

    const kill = (): void => {
      if (!child.killed) child.kill("SIGKILL");
    };

    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, timeoutMs);

    const onAbort = (): void => {
      cancelled = true;
      kill();
    };
    if (options.signal) {
      if (options.signal.aborted) onAbort();
      else options.signal.addEventListener("abort", onAbort, { once: true });
    }

    let buffer = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout = tail(stdout + chunk);
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        const event = parseAgentCliLine(line);
        if (event) emit(event);
        index = buffer.indexOf("\n");
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = tail(stderr + chunk);
    });

    child.on("error", (error) => {
      finish({ ok: false, code: null, error: `启动失败：${error.message}` });
    });

    child.on("close", (code) => {
      if (buffer.trim()) {
        const event = parseAgentCliLine(buffer);
        if (event) emit(event);
      }
      if (timedOut) {
        finish({ ok: false, code, error: `外部 Runtime 超过 ${timeoutMs}ms 未结束` });
        return;
      }
      if (cancelled) {
        finish({ ok: false, code, error: "已取消" });
        return;
      }
      if (code !== 0) {
        finish({ ok: false, code, error: `外部 Runtime 退出码 ${code}${stderr ? `：${tail(stderr).slice(-200)}` : ""}` });
        return;
      }

      // 产物校验：事件路径必须在 staging/output，且真实存在；随后由宿主复制回授权目录。
      for (const event of events) {
        if (event.type !== "artifact") continue;
        if (!within(artifactRoot, resolve(prepared.cwd, event.path))) {
          finish({ ok: false, code, error: `产物越出 staging/output：${event.path}` });
          return;
        }
        if (!artifacts.includes(event.path)) artifacts.push(event.path);
      }
      const hasResult = events.some((event) => event.type === "result");
      if (!hasResult) {
        finish({ ok: false, code, error: "外部 Runtime 没有输出 result 事件" });
        return;
      }
      try {
        publishArtifacts(prepared, staging, artifacts);
      } catch (error) {
        finish({ ok: false, code, error: (error as Error).message });
        return;
      }
      finish({ ok: true, code });
    });

    child.stdin.end(options.task, "utf8");
  });
}
