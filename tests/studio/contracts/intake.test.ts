// Batch 0-C：Intake 与原子需求契约测试（正反向）
import { describe, it, expect } from "vitest";
import {
  duplicateSourceReason,
  rejectUploadReason,
  sameNameVersions,
  sanitizeSourceFileName,
  sourceRecordPath,
  sourceRecordSchema,
  INTAKE_MAX_BYTES,
  type SourceRecord,
} from "../../../packages/kb-domain/src/contracts/intake.ts";
import {
  anchorInvalidReason,
  extractionBatchSchema,
  extractedRequirementSchema,
  findSuspectedDuplicates,
  mergeRequirements,
  normalizeStatement,
  pendingInterviewCounts,
  statementSimilarity,
  type ExtractedRequirement,
} from "../../../packages/kb-domain/src/contracts/requirement.ts";

const H = "a".repeat(64);

const sourceRecord: SourceRecord = {
  source_record_id: "SRC-000001",
  change_id: "CHG-001",
  target_variant: "tonglu",
  path: "packages/rulebook/sources/tonglu/CHG-001-tonglu-rules.md",
  original_filename: "桐庐规则 v1.md",
  sha256: H,
  bytes: 12345,
  origin: "upload",
  received_at: "2026-11-30T10:00:00.000Z",
  received_by: "策划A",
};

describe("源文件登记", () => {
  it("合法记录通过", () => {
    const r = sourceRecordSchema.safeParse(sourceRecord);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("路径必须带 CHG 前缀（不原地覆盖的落地形式）", () => {
    const bad = { ...sourceRecord, path: "packages/rulebook/sources/tonglu/tonglu-rules.md" };
    expect(sourceRecordSchema.safeParse(bad).success).toBe(false);
  });

  it("路径不得逃逸到其它变体", () => {
    const bad = { ...sourceRecord, path: "packages/rulebook/sources/xiaoshan/CHG-001-x.md" };
    // 形状合法（路径模式不绑定 variant 值），variant 一致性由业务层校验；此处确认形状层不误杀
    expect(sourceRecordSchema.safeParse(bad).success).toBe(true);
  });

  it("超过 5MB 被拒", () => {
    expect(sourceRecordSchema.safeParse({ ...sourceRecord, bytes: INTAKE_MAX_BYTES + 1 }).success).toBe(false);
  });

  it("sha256 必须 64 位十六进制", () => {
    expect(sourceRecordSchema.safeParse({ ...sourceRecord, sha256: "xyz" }).success).toBe(false);
  });
});

describe("文件名安全化", () => {
  it("中文与空格转连字符并折叠（sources/README 要求文件名用英文）", () => {
    expect(sanitizeSourceFileName("桐庐规则 v1.md", "CHG-001")).toBe("CHG-001-v1.md");
    expect(sanitizeSourceFileName("桐庐规则.md", "CHG-001")).toBe("CHG-001-source.md");
  });

  it("保留字母数字点划线", () => {
    expect(sanitizeSourceFileName("xiaoshan-rules.md", "CHG-002")).toBe("CHG-002-xiaoshan-rules.md");
  });

  it("去掉前导点与多余连字符", () => {
    expect(sanitizeSourceFileName("...a--b.md", "CHG-003")).toBe("CHG-003-a-b.md");
  });

  it("空名兜底为 source", () => {
    expect(sanitizeSourceFileName("....md", "CHG-004")).toBe("CHG-004-source.md");
  });

  it("路径推导带变体与 Change 前缀", () => {
    expect(sourceRecordPath("tonglu", "rules.md", "CHG-001")).toBe("packages/rulebook/sources/tonglu/CHG-001-rules.md");
  });
});

describe("上传前检查", () => {
  it("只收 .md", () => {
    expect(rejectUploadReason("a.md", 100)).toBeUndefined();
    expect(rejectUploadReason("a.docx", 100)).toBeTruthy();
    expect(rejectUploadReason("a.pdf", 100)).toBeTruthy();
  });

  it("空文件与超限被拒", () => {
    expect(rejectUploadReason("a.md", 0)).toBeTruthy();
    expect(rejectUploadReason("a.md", INTAKE_MAX_BYTES + 1)).toBeTruthy();
  });

  it("文件名含路径分隔符被拒", () => {
    expect(rejectUploadReason("a/b.md", 100)).toBeTruthy();
    expect(rejectUploadReason("a\\b.md", 100)).toBeTruthy();
  });
});

describe("重复上传判定", () => {
  it("相同内容不重复登记", () => {
    expect(duplicateSourceReason([sourceRecord], H)).toContain("SRC-000001");
  });

  it("不同内容允许新建", () => {
    expect(duplicateSourceReason([sourceRecord], "b".repeat(64))).toBeUndefined();
  });

  it("同名不同内容 → 提示已有版本，不静默覆盖", () => {
    const v2 = { ...sourceRecord, source_record_id: "SRC-000002", sha256: "b".repeat(64) };
    const versions = sameNameVersions([sourceRecord, v2], "桐庐规则 v1.md");
    expect(versions).toHaveLength(2);
  });
});

describe("原子需求", () => {
  const baseReq: ExtractedRequirement = {
    requirement_id: "TL-F-001",
    statement: "桐庐的财神按翻牌确定，不使用白板固定财神",
    category: "rule",
    change_intent: "modify",
    source_record_id: "SRC-000001",
    evidence_anchor: {
      file_sha256: H,
      heading_path: ["二、功能详情", "2.3 财神"],
      line_range: [42, 48],
      excerpt: "本局财神由翻牌确定，翻到的牌面即为本局财神。",
    },
    base_rule_refs: ["HJ-R-CAISHEN"],
    base_config_refs: [],
    slots_hint: ["触发", "条件"],
    confidence: 0.9,
    extraction_status: "extracted",
    merged_from: [],
    target_variant: "tonglu",
  };

  it("合法需求通过", () => {
    const r = extractedRequirementSchema.safeParse(baseReq);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("requirement_id 必须符合既有 pattern（HZ-F-001 形状）", () => {
    expect(extractedRequirementSchema.safeParse({ ...baseReq, requirement_id: "REQ-001" }).success).toBe(false);
    expect(extractedRequirementSchema.safeParse({ ...baseReq, requirement_id: "TL-F-001" }).success).toBe(true);
  });

  it("证据必须有行号范围与原文片段（只给章节不算）", () => {
    const noLines = { ...baseReq, evidence_anchor: { ...baseReq.evidence_anchor, line_range: undefined } };
    expect(extractedRequirementSchema.safeParse(noLines).success).toBe(false);
    const noExcerpt = { ...baseReq, evidence_anchor: { ...baseReq.evidence_anchor, excerpt: "" } };
    expect(extractedRequirementSchema.safeParse(noExcerpt).success).toBe(false);
  });

  it("行号范围倒置被拒", () => {
    const bad = { ...baseReq, evidence_anchor: { ...baseReq.evidence_anchor, line_range: [48, 42] } };
    expect(extractedRequirementSchema.safeParse(bad).success).toBe(false);
  });

  it("change_intent=add 不得指向基座卡", () => {
    const bad = { ...baseReq, change_intent: "add", base_rule_refs: ["HJ-R-CAISHEN"] };
    expect(extractedRequirementSchema.safeParse(bad).success).toBe(false);
  });

  it("置信度 <0.5 必须标 change_intent=unknown", () => {
    expect(extractedRequirementSchema.safeParse({ ...baseReq, confidence: 0.3 }).success).toBe(false);
    expect(extractedRequirementSchema.safeParse({ ...baseReq, confidence: 0.3, change_intent: "unknown" }).success).toBe(true);
  });

  it("merged 状态必须有 merged_from，反之不得携带", () => {
    expect(extractedRequirementSchema.safeParse({ ...baseReq, extraction_status: "merged" }).success).toBe(false);
    expect(extractedRequirementSchema.safeParse({ ...baseReq, extraction_status: "merged", merged_from: ["TL-F-002"] }).success).toBe(true);
    expect(extractedRequirementSchema.safeParse({ ...baseReq, extraction_status: "extracted", merged_from: ["TL-F-002"] }).success).toBe(false);
  });
});

describe("提取批次", () => {
  const req = (over: Record<string, unknown> = {}) => ({
    requirement_id: "TL-F-001",
    statement: "财神按翻牌确定",
    category: "rule" as const,
    change_intent: "modify" as const,
    source_record_id: "SRC-000001",
    evidence_anchor: { file_sha256: H, heading_path: ["h"], line_range: [1, 2] as [number, number], excerpt: "x" },
    base_rule_refs: ["HJ-R-CAISHEN"],
    base_config_refs: [],
    slots_hint: [],
    confidence: 0.9,
    extraction_status: "extracted" as const,
    merged_from: [],
    target_variant: "tonglu",
    ...over,
  });

  it("引用未登记源文件被拒", () => {
    const bad = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      source_record_ids: ["SRC-000001"],
      requirements: [req({ source_record_id: "SRC-999999" })],
      unhandled_sections: [],
      created_at: "2026-11-30T10:00:00.000Z",
    };
    expect(extractionBatchSchema.safeParse(bad).success).toBe(false);
  });

  it("requirement_id 重复被拒", () => {
    const bad = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      source_record_ids: ["SRC-000001"],
      requirements: [req(), req()],
      unhandled_sections: [],
      created_at: "2026-11-30T10:00:00.000Z",
    };
    expect(extractionBatchSchema.safeParse(bad).success).toBe(false);
  });

  it("未处理段落必须显式登记（不得静默丢弃）", () => {
    const ok = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      source_record_ids: ["SRC-000001"],
      requirements: [req()],
      unhandled_sections: [{ heading_path: ["附录 A"], reason: "属后续版本范围" }],
      created_at: "2026-11-30T10:00:00.000Z",
    };
    expect(extractionBatchSchema.safeParse(ok).success).toBe(true);
  });
});

describe("相似度与去重", () => {
  it("规范化去掉空白与标点", () => {
    expect(normalizeStatement("财神，按  翻牌 确定。")).toBe("财神按翻牌确定");
  });

  it("相同陈述相似度为 1", () => {
    expect(statementSimilarity("财神按翻牌确定", "财神按翻牌确定")).toBe(1);
  });

  it("无关陈述相似度低", () => {
    expect(statementSimilarity("财神按翻牌确定", "杠后从牌墙尾部补牌")).toBeLessThan(0.3);
  });

  it("指向同一基座卡的高相似需求被报疑似", () => {
    const a = { requirement_id: "TL-F-001", statement: "财神按翻牌确定本局财神", base_rule_refs: ["HJ-R-CAISHEN"] } as ExtractedRequirement;
    const b = { requirement_id: "TL-F-002", statement: "财神按翻牌确定本局财神牌", base_rule_refs: ["HJ-R-CAISHEN"] } as ExtractedRequirement;
    const dups = findSuspectedDuplicates([a, b], 0.8);
    expect(dups).toHaveLength(1);
    expect(dups[0]!.similarity).toBeGreaterThanOrEqual(0.8);
  });

  it("指向不同基座卡时不报重复", () => {
    const a = { requirement_id: "TL-F-001", statement: "财神按翻牌确定本局财神", base_rule_refs: ["HJ-R-CAISHEN"] } as ExtractedRequirement;
    const b = { requirement_id: "TL-F-002", statement: "财神按翻牌确定本局财神", base_rule_refs: ["HJ-R-ANGANG"] } as ExtractedRequirement;
    expect(findSuspectedDuplicates([a, b])).toHaveLength(0);
  });
});

describe("合并", () => {
  it("合并保留来源、取最小置信度、并集槽位", () => {
    const a = {
      requirement_id: "TL-F-001",
      statement: "s1",
      base_rule_refs: ["HJ-R-A"],
      base_config_refs: [],
      slots_hint: ["触发"],
      confidence: 0.9,
      extraction_status: "extracted",
      merged_from: [],
    } as unknown as ExtractedRequirement;
    const b = {
      requirement_id: "TL-F-002",
      statement: "s2",
      base_rule_refs: ["HJ-R-B"],
      base_config_refs: [],
      slots_hint: ["条件"],
      confidence: 0.6,
      extraction_status: "extracted",
      merged_from: [],
    } as unknown as ExtractedRequirement;
    const merged = mergeRequirements([a, b]);
    expect(merged.extraction_status).toBe("merged");
    expect(merged.merged_from).toEqual(["TL-F-002"]);
    expect(merged.confidence).toBe(0.6);
    expect(merged.slots_hint.sort()).toEqual(["条件", "触发"].sort());
    expect(merged.base_rule_refs.sort()).toEqual(["HJ-R-A", "HJ-R-B"].sort());
  });
});

describe("锚点失效与待拷问统计", () => {
  it("源文件变化导致锚点失效", () => {
    const anchor = { file_sha256: H, heading_path: ["h"], line_range: [1, 2] as [number, number], excerpt: "x" };
    expect(anchorInvalidReason(anchor, H)).toBeUndefined();
    expect(anchorInvalidReason(anchor, "b".repeat(64))).toContain("失效");
  });

  it("统计低置信 / 未映射 / 未处理段落", () => {
    const batch = {
      change_id: "CHG-001",
      target_variant: "tonglu",
      source_record_ids: ["SRC-000001"],
      requirements: [
        { confidence: 0.6, base_rule_refs: [], change_intent: "modify" },
        { confidence: 0.95, base_rule_refs: ["HJ-R-A"], change_intent: "modify" },
        { confidence: 0.9, base_rule_refs: [], change_intent: "add" },
      ],
      unhandled_sections: [{ heading_path: ["x"], reason: "y" }],
      created_at: "2026-11-30T10:00:00.000Z",
    } as unknown as Parameters<typeof pendingInterviewCounts>[0];
    const counts = pendingInterviewCounts(batch);
    expect(counts.lowConfidence).toBe(1); // 0.6
    expect(counts.unmapped).toBe(1); // 第一条：无映射且不是 add
    expect(counts.unhandledSections).toBe(1);
  });
});
