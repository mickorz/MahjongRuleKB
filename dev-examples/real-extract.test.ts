// 真实模型提取验证：导入一份迷你桐庐文档，跑提取端点，检查产出
import { it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { idPrefixOf, runExtraction } from "../../apps/web/src/extraction-runner.ts";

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

it("真实模型提取：迷你文档产出原子需求与问题", async () => {
  const kb = join(tmpdir(), `kb-extract-${process.pid}-${Date.now()}`);
  const srcDir = join(kb, "packages/rulebook/sources/tonglu");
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
      sourcePath: `packages/rulebook/sources/tonglu/CHG-001-rules.md`,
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
    expect(result.model.length).toBeGreaterThan(0);
    // 模型输出质量不作硬断言（依赖具体模型），只要求流程跑通且不抛错
    expect(Array.isArray(result.batch.requirements)).toBe(true);
  } finally {
    rmSync(join(kb, ".rule-studio/changes/active/CHG-900"), { recursive: true, force: true });
    rmSync(kb, { recursive: true, force: true });
  }
}, 180000);
