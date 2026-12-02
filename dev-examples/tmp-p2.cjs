const fs = require("node:fs");
const p = "apps/web/src/xspec-intake/ai.ts";
let t = fs.readFileSync(p, "utf8");

const marker = "/**\n * 找 providers.json";
const start = t.indexOf(marker);
if (start < 0) throw new Error("start not found");
const end = t.indexOf("export interface AnalyzeResult", start);
if (end < 0) throw new Error("end not found");

const block = [
  "/**",
  " * 找 providers.json（与工作台同一套优先级，绝不静默落进全局兜底模型）。",
  " *",
  " * 顺序：",
  " * 1. <库根>/.rule-studio/providers.json —— 设置页/工作台实际用的位置，必须先认；",
  " * 2. 用户级 RULE_STUDIO_USER_DATA/providers.json 或 ~/.rule-studio/providers.json；",
  " * 3. 都没有 → 返回 undefined，由 requireProvidersFile 明确报错。",
  " *",
  " * 踩过的坑：只查用户级落点，库里明明配了 bianfeng，解析却跑成了 ~/.pi/agent/models.json 的",
  " * glm-5.3-flash 并「成功」返回。所以没找到配置时不允许继续往下走。",
  " */",
  "export function resolveProvidersFile(root: string): { file: string | undefined; warning?: string } {",
  "  const inKb = join(root, PROVIDERS_PATH);",
  "  if (exists(inKb)) return { file: inKb };",
  "  const userLevel = providersPath(root);",
  "  if (exists(userLevel)) return { file: userLevel };",
  "  const legacy = join(homedir(), \".rule-studio\", \"providers.json\");",
  "  if (exists(legacy) && legacy !== userLevel) {",
  "    return {",
  "      file: legacy,",
  "      warning: `没有找到 ${PROVIDERS_PATH}，已沿用 ${legacy}（如需独立配置，在设置页保存一次即可）`,",
  "    };",
  "  }",
  "  return { file: undefined };",
  "}",
  "",
  "/** 没有 providers.json 时直接报错并指路设置页（不允许落进全局兜底模型） */",
  "export function requireProvidersFile(root: string): { file: string; warning?: string } {",
  "  const resolved = resolveProvidersFile(root);",
  "  if (!resolved.file) {",
  "    throw new XspecPathError(",
  '      "providers_missing",',
  "      [",
  "        `没有找到模型 provider 配置（已查 ${join(root, PROVIDERS_PATH)}、${providersPath(root)}）。`,",
  '        "请打开工作台「设置 → 服务商与模型」配置可用的 provider 后重试；",',
  "        '未配置时会退到 ~/.pi/agent/models.json 的全局兜底模型（例如 glm-5.3-flash），结果不可信。\",",
  "      ].join(\"\\n\"),",
  "    );",
  "  }",
  "  return { file: resolved.file, ...(resolved.warning ? { warning: resolved.warning } : {}) };",
  "}",
  "",
].join("\n");

t = t.slice(0, start) + block + t.slice(end);
t = t.replace(
  "  const providersFile = resolveProvidersFile(root);",
  "  // 先确认有 provider 配置：没有就直接报错，不跑在全局兜底模型上\n  const providersFile = requireProvidersFile(root);",
);
fs.writeFileSync(p, t);
console.log("ok");