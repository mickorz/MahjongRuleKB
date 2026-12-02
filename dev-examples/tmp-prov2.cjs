const fs = require("node:fs");

// 1) extraction-runner：/intake/analyze 的 AI 拆解入口
let p = "apps/web/src/extraction-runner.ts";
let t = fs.readFileSync(p, "utf8");
const eol = t.includes("\r\n") ? "\r\n" : "\n";
const importAnchor = `import { createChatClient, resolveChatModel, ChatModelUnavailable } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";`;
if (!t.includes(importAnchor)) throw new Error("extraction import anchor");
t = t.replace(
  importAnchor,
  importAnchor + eol + `import { requireProvidersConfig } from "./providers-store.ts";`,
);
const callAnchor = `    client = createChatClient(resolveChatModel(input.model, { kbRoot: input.kbRoot }));`;
if (!t.includes(callAnchor)) throw new Error("extraction call anchor");
t = t.replace(
  callAnchor,
  [
    "    // 与设置页同一顺序找 providers.json；完全没有就报错，不退到全局兜底模型",
    "    const providers = requireProvidersConfig(input.kbRoot);",
    "    client = createChatClient(",
    "      resolveChatModel(input.model, { kbRoot: input.kbRoot, providersFile: providers.file }),",
    "    );",
  ].join(eol),
);
fs.writeFileSync(p, t);

// 2) xspec intake ai.ts：改用共享实现，删掉重复的 resolveProvidersFile/requireProvidersFile
p = "apps/web/src/xspec-intake/ai.ts";
t = fs.readFileSync(p, "utf8");
const eol2 = t.includes("\r\n") ? "\r\n" : "\n";
const marker = "/**" + eol2 + " * 找 providers.json";
const start = t.indexOf(marker);
const end = t.indexOf("export interface AnalyzeResult", start);
if (start < 0 || end < 0) throw new Error("ai anchor");

const replacement = [
  "/**",
  " * 找 providers.json：与工作台共用 providers-store 的顺序（库根 > 用户级）。",
  " * 返回 undefined 只用于提示；真正调用模型前用 requireProvidersFile 拦掉全局兜底模型。",
  " */",
  "export function resolveProvidersFile(root: string): { file: string | undefined; warning?: string } {",
  "  const resolved = resolveProvidersConfigFile(root);",
  "  return resolved ? { file: resolved.file } : { file: undefined };",
  "}",
  "",
  "/** 没有 providers.json 时直接报错并指路设置页（不允许落进全局兜底模型） */",
  "export function requireProvidersFile(root: string): { file: string; warning?: string } {",
  "  try {",
  "    return { file: requireProvidersConfig(root).file };",
  "  } catch (error) {",
  "    throw new XspecPathError(\"providers_missing\", (error as Error).message);",
  "  }",
  "}",
  "",
].join(eol2);

t = t.slice(0, start) + replacement + t.slice(end);
t = t.replace(
  `import { providersPath } from "../providers-store.ts";`,
  `import { requireProvidersConfig, resolveProvidersConfigFile } from "../providers-store.ts";`,
);
fs.writeFileSync(p, t);
console.log("ok");