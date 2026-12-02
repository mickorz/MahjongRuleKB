// 核对 intake 解析用的模型配置：库根 providers.json > 用户级 > 报错（不落全局兜底）
import { resolveProvidersFile, requireProvidersFile } from "../../apps/web/src/xspec-intake/ai.ts";
import { resolveChatModel } from "../../packages/studio-runtime/src/assistant/llm-client.ts";

const root = process.env.RULE_STUDIO_WORKSPACE ?? process.argv[2] ?? ".";
const resolved = resolveProvidersFile(root);
console.log("库根:", root);
console.log("配置文件:", resolved.file ?? "(未找到)");
if (resolved.warning) console.log("警告:", resolved.warning);
try {
  const { file } = requireProvidersFile(root);
  const model = resolveChatModel(undefined, { kbRoot: root, providersFile: file });
  console.log(`将使用模型: ${model.modelKey ?? model.model}（来源 ${file}）`);
} catch (error) {
  console.log("将直接报错:", (error as Error).message.split("\n")[0]);
}
