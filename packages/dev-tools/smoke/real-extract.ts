// 真实模型提取验证：导入一份迷你桐庐文档，跑提取链路，检查产出（手动跑，不进 CI）
// 用法（仓库根）：node packages/dev-tools/smoke/real-extract.ts
// 需要 .rule-studio/providers.json 已配好可用模型。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { idPrefixOf, runExtraction } from "../../../apps/web/src/intake/step-2-analyze/index.ts";

const SAMPLE = [
  "# 桐庐麻将好友房规则",
  "",
  "## 财神",
  "",
  "本局财神由翻牌确定：开局从牌墙翻出一张牌，其牌面即为本局财神。",
  "财神可以替代顺子、刻子或对子中缺少的牌。",
  "",
  "## 杠",
  "",
  "杠后从牌墙尾部补一张牌。",
  "杠上花在补牌后自摸胡牌，番数加倍。",
].join("\n");

async function main(): Promise<void> {
  const kb = join(tmpdir(), `kb-extract-${process.pid}-${Date.now()}`);
  const srcDir = join(kb, "rulebook/sources/tonglu");
  mkdirSync(srcDir, { recursive: true });
  writeFileSync(join(srcDir, "CHG-001-rules.md"), SAMPLE, "utf8");
  // 把 providers.json 复制到临时 kb，模拟真实工作台环境
  mkdirSync(join(kb, ".rule-studio"), { recursive: true });
  if (existsSync(".rule-studio/providers.json")) {
    writeFileSync(join(kb, ".rule-studio/providers.json"), readFileSync(".rule-studio/providers.json"));
  }
  try {
    const result = await runExtraction({
      kbRoot: kb,
      variant: "tonglu",
      changeId: "CHG-900",
      sourceRecordId: "SRC-000001",
      sourcePath: `rulebook/sources/tonglu/CHG-001-rules.md`,
      idPrefix: idPrefixOf("tonglu"),
      maxChunks: 2,
    });
    console.log("MODEL:", result.model);
    console.log("CHUNKS:", result.chunksProcessed, "/", result.chunksTotal);
    console.log("RAW_LENGTHS:", result.rawLengths);
    console.log("REQUIREMENTS:", result.batch.requirements.length);
    console.log("QUESTIONS:", result.questions.length);
    console.log("REJECTED:", result.rejected);
    if (result.batch.requirements.length > 0) {
      console.log("SAMPLE:", JSON.stringify(result.batch.requirements[0], null, 2).slice(0, 800));
    }
    if (result.model.length === 0) throw new Error("模型名为空：provider 没解析到");
    // 模型输出质量不作硬断言（依赖具体模型），只要求流程跑通且不抛错
    if (!Array.isArray(result.batch.requirements)) throw new Error("requirements 不是数组");
    console.log("[通过] 真实模型提取链路跑通");
  } finally {
    rmSync(join(kb, ".rule-studio/changes/active/CHG-900"), { recursive: true, force: true });
    rmSync(kb, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("[失败]", error.message);
  process.exit(1);
});
