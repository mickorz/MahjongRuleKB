// 调用目标工程自带的确定性脚本（不重写它们的判据）
//
// 为什么一定要调用而不是自己判断：
// - baseline-candidates.js 决定「修改卡的 ID 只能从候选里选」
// - check-cards.js 决定「这张卡格式对不对、原子点有没有落地」
// 两条判据如果 UI 各写一份，迟早与 Skill 分叉。所以这里只做两件事：
// 拼参数（数组，不经过 shell）与读结果文件。
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { XSPEC_SKILL_DIR, resolveInside } from "./paths.ts";

export interface ScriptResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
  /** 超时或无法启动 */
  failure?: string;
}

const MAX_OUTPUT = 64 * 1024;

/** 脚本路径；不存在时明确报错，不静默跳过 */
export function scriptPath(root: string, name: "baseline-candidates.js" | "check-cards.js"): string {
  const file = resolveInside(root, `${XSPEC_SKILL_DIR}/scripts/${name}`);
  if (!existsSync(file)) {
    throw new Error(`目标工程缺少脚本：${XSPEC_SKILL_DIR}/scripts/${name}`);
  }
  return file;
}

/**
 * 执行 `node <script> <args...>`。
 *
 * 参数一律走数组：玩法名允许中文，绝不能拼进 shell 字符串。
 * 输出截断到 64KB：脚本正常只打印几行，异常时可能刷屏，没必要全量回给页面。
 */
export function runNodeScript(root: string, scriptName: "baseline-candidates.js" | "check-cards.js", args: string[], timeoutMs = 30_000): Promise<ScriptResult> {
  const file = scriptPath(root, scriptName);
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [file, ...args],
      { cwd: root, timeout: timeoutMs, maxBuffer: MAX_OUTPUT, windowsHide: true },
      (error, stdout, stderr) => {
        const code = error && typeof (error as { code?: unknown }).code === "number" ? (error as { code: number }).code : error ? 1 : 0;
        resolve({
          ok: !error,
          code,
          stdout: String(stdout ?? "").slice(0, MAX_OUTPUT),
          stderr: String(stderr ?? "").slice(0, MAX_OUTPUT),
          ...(error && (error as { killed?: boolean }).killed ? { failure: `脚本超时（>${timeoutMs}ms）` } : {}),
        });
      },
    );
  });
}

export interface StageCandidateRun {
  stage: string;
  ok: boolean;
  /** 脚本打印的摘要行 */
  summary: string;
  /** candidates/<阶段>.md 原文 */
  markdown?: string;
  error?: string;
}

/** 跑某个阶段的候选清单（对应 xspec 第 3 步的前置） */
export async function runBaselineCandidates(root: string, game: string, stage: string): Promise<StageCandidateRun> {
  const result = await runNodeScript(root, "baseline-candidates.js", [game, stage]);
  const summary = (result.stdout + result.stderr)
    .split(/\r?\n/)
    .filter((line) => line.includes("[baseline-candidates]"))
    .join("\n");
  const file = resolveInside(root, `xtemp/${game}/diff/candidates/${stage}.md`);
  const markdown = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  if (!result.ok) {
    return {
      stage,
      ok: false,
      summary,
      ...(markdown ? { markdown } : {}),
      error: result.failure ?? (result.stderr.trim() || result.stdout.trim() || `退出码 ${result.code}`),
    };
  }
  return { stage, ok: true, summary, ...(markdown ? { markdown } : {}) };
}

export interface CheckRun {
  ok: boolean;
  /** check-cards.js 的输出（问题会写在这里） */
  output: string;
  error?: string;
  /** 脚本产出的报告文件内容 */
  reports: {
    mechanical?: string;
    coverage?: string;
    /** check.md 由人/Skill 写，脚本不产出；存在时一并读回 */
    conclusions?: string;
  };
}

/** 跑权威检查（xspec 第 4 步的前半段） */
export async function runCheckCards(root: string, game: string): Promise<CheckRun> {
  const result = await runNodeScript(root, "check-cards.js", [game], 60_000);
  const diffDir = `xtemp/${game}/diff`;
  const read = (name: string): string | undefined => {
    const file = resolveInside(root, `${diffDir}/${name}`);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  };
  const mechanical = read("check-mechanical.md");
  const coverage = read("base-coverage.md");
  const conclusions = read("check.md");

  // 脚本把确定性问题打印到 stdout；退出码非 0 也算失败
  const problems = result.stdout
    .split(/\r?\n/)
    .filter((line) => /问题|错误|未完成|problem/i.test(line))
    .join("\n");

  return {
    ok: result.ok,
    output: (result.stdout + (result.stderr ? `\n${result.stderr}` : "")).trim(),
    ...(result.ok ? {} : { error: result.failure ?? (problems || `退出码 ${result.code}`) }),
    reports: {
      ...(mechanical ? { mechanical } : {}),
      ...(coverage ? { coverage } : {}),
      ...(conclusions ? { conclusions } : {}),
    },
  };
}

/** 读某份报告的关键行数（页面摘要用） */
export function reportStat(text: string | undefined, pattern: RegExp): number {
  if (!text) return 0;
  return text.split(/\r?\n/).filter((line) => pattern.test(line)).length;
}

/** 候选清单所在目录（脚本产物） */
export function candidatesDir(root: string, game: string): string {
  return resolveInside(root, `xtemp/${game}/diff/candidates`);
}
