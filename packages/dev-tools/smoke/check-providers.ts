// 核对所有走模型的入口解析到的 provider：库根 > 用户级 > 报错（不落全局兜底）
import { requireProvidersConfig, resolveProvidersConfigFile } from "../../../apps/web/src/providers-store.ts";
import { resolveChatModel } from "../../../packages/studio-runtime/src/assistant/llm-client.ts";

const root = process.env.RULE_STUDIO_WORKSPACE ?? process.argv[2] ?? ".";
console.log("库根:", root);
const resolved = resolveProvidersConfigFile(root);
console.log("配置文件:", resolved ? `${resolved.file}（${resolved.scope}）` : "(未找到)");
try {
  const { file } = requireProvidersConfig(root);
  const model = resolveChatModel(undefined, { kbRoot: root, providersFile: file });
  console.log(`将使用模型: ${model.modelKey ?? model.model}`);
} catch (error) {
  console.log("将直接报错:", (error as Error).message.split(" ")[0]);
}
