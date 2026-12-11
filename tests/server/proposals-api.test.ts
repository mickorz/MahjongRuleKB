// FR-5：规则 / 配置提案的创建、审批、应用
// 覆盖：契约校验、状态机、路径白名单、基座快照、目标文件被改、原子写与内容
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { createWorkbenchServer } from "../../apps/web/src/app.ts";
import { renderRuleCard, upsertConfigEntry, targetPathOf } from "../../packages/studio-runtime/src/transaction/apply-rule.ts";
import type { ConfigProposalInput, RuleProposalInput } from "../../packages/kb-domain/src/contracts/rule-proposal.ts";

const CSRF = { "x-rule-studio": "1", "content-type": "application/json" } as const;

const ruleInput = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  proposal_type: "rule",
  operation: "add",
  rule_id: "TL-R-CAISHEN",
  target_variant: "tonglu",
  rationale: "桐庐财神按翻牌确定",
  evidence: [
    {
      requirement_id: "TL-F-001",
      source_ref: "rulebook/sources/tonglu/CHG-001-rules.md#财神",
      anchor: "2.3 财神 / L10-14",
    },
  ],
  content: {
    meta: {
      id: "TL-R-CAISHEN",
      origin: "variant",
      type: "judgment",
      name: "财神",
      scope: "four_player_friend_room",
      status: "confirmed",
      release_blocker: false,
      sources: [{ source: "rulebook/sources/tonglu/CHG-001-rules.md", section: "财神" }],
      depends_on: [],
      change_type: "added",
      compares_to: [],
      not_applicable_slots: [],
    },
    body: "- **触发**：开局定财神阶段。\n- **条件**：翻牌。\n- **否则**：无法确定。\n- **结果**：翻到的牌为财神。\n- **验收**：翻到三万则三万为财神。",
  },
  ...over,
});

describe("提案内容生成（纯函数）", () => {
  it("规则卡含 front matter 与正文", () => {
    const text = renderRuleCard(ruleInput() as unknown as RuleProposalInput);
    expect(text.startsWith("---\n")).toBe(true);
    expect(text).toContain("id: TL-R-CAISHEN");
    expect(text).toContain("change_type: added");
    expect(text).toContain("**触发**");
  });

  it("inherit 不重写正文", () => {
    const text = renderRuleCard({
      proposal_type: "rule",
      operation: "inherit",
      rule_id: "TL-R-ANGANG",
      base_rule_ref: "HJ-R-ANGANG",
      target_variant: "tonglu",
      rationale: "沿用",
      evidence: [{ requirement_id: "TL-F-002", source_ref: "rulebook/sources/x/y.md", anchor: "a" }],
      not_applicable_slots: [],
    } as unknown as RuleProposalInput);
    expect(text).toContain("change_type: inherited");
    expect(text).toContain("继承卡");
    expect(text).not.toContain("**触发**");
  });

  it("配置条目 upsert：新增与替换", () => {
    const existing = "- id: HJ-C-DIFEN\n  value: 1\n";
    const add = upsertConfigEntry(existing, {
      proposal_type: "config",
      operation: "add",
      config_id: "TL-C-DIFEN",
      target_variant: "tonglu",
      rationale: "r",
      evidence: [{ requirement_id: "TL-F-001", source_ref: "rulebook/sources/x/y.md", anchor: "a" }],
      item: {
        id: "TL-C-DIFEN",
        origin: "variant",
        name: "底分",
        scope: "four_player_friend_room",
        status: "confirmed",
        release_blocker: false,
        change_type: "added",
        value: 2,
      },
    } as unknown as ConfigProposalInput);
    expect(add).toContain("TL-C-DIFEN");
    expect(add).toContain("HJ-C-DIFEN");
  });

  it("目标路径：规则按类型目录、配置固定 config.yaml", () => {
    expect(targetPathOf("tonglu", ruleInput() as unknown as RuleProposalInput)).toBe(
      "rulebook/specs/variants/tonglu/guize/tl-r-caishen.md",
    );
    expect(
      targetPathOf("tonglu", {
        proposal_type: "config",
        operation: "add",
        config_id: "TL-C-X",
      } as unknown as ConfigProposalInput),
    ).toBe("rulebook/specs/variants/tonglu/config.yaml");
  });
});

describe("提案 API", () => {
  let kb: string;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    kb = join(tmpdir(), `kb-prop-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    // 造一个最小杭州基座（manifest 即可）
    const baseDir = join(kb, "rulebook/specs/base/hangzhou");
    mkdirSync(baseDir, { recursive: true });
    writeFileSync(
      join(baseDir, "manifest.yaml"),
      "ruleset_id: hangzhou-friends-4p\nversion: 1.0.0\ncontent_hash: " + "a".repeat(64) + "\n",
      "utf8",
    );
    mkdirSync(join(kb, "documents/xiaoshan"), { recursive: true });
    server = createWorkbenchServer({ kbRoot: kb });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(kb, { recursive: true, force: true });
  });

  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, { method: "POST", headers: CSRF, body: JSON.stringify(body) });

  it("创建 → ready，返回预览但不落盘", async () => {
    const res = await post("/api/proposals", ruleInput());
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      proposal: { id: string; status: string; target_path: string };
      preview: { content: string };
    };
    expect(data.proposal.status).toBe("ready");
    expect(data.proposal.target_path).toContain("tonglu/guize/tl-r-caishen.md");
    expect(data.preview.content).toContain("**触发**");
    // 尚未落盘
    expect(existsSync(join(kb, data.proposal.target_path))).toBe(false);
  });

  it("正文编辑契约：GET 带 revision；POST 传 expected_revision 冲突 409；类型错 400", async () => {
    const created = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const id = created.proposal.id;

    const got = (await (await fetch(`${base}/api/proposals/${id}/body`)).json()) as { revision: number; body: string };
    expect(got.revision).toBe(1);
    expect(typeof got.body).toBe("string");

    const ok = await post(`/api/proposals/${id}/body`, { body: "- **触发**：改过一次\n", expected_revision: 1 });
    expect(ok.status).toBe(200);

    // 拿旧 revision 再提交 → 409 revision_conflict，并带最新版本
    const conflict = await post(`/api/proposals/${id}/body`, { body: "- **触发**：旧页面\n", expected_revision: 1 });
    expect(conflict.status).toBe(409);
    const conflictBody = (await conflict.json()) as { error: string; current_revision: number };
    expect(conflictBody.error).toBe("revision_conflict");
    expect(conflictBody.current_revision).toBe(2);

    // 类型错不能静默降级成「不校验」
    const bad = await post(`/api/proposals/${id}/body`, { body: "x", expected_revision: "2" });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe("bad_request");
  });

  it("approve 传 expected_revision 同样严格；不传保持旧行为", async () => {
    const a = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    // 不传 → 老行为
    expect((await post(`/api/proposals/${a.proposal.id}/approve`, {})).status).toBe(200);

    const b = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const stale = await post(`/api/proposals/${b.proposal.id}/approve`, { expected_revision: 99 });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { error: string }).error).toBe("revision_conflict");
  });

  it("change_id 正则收 \d（以前写成 d，Change 号永远存不进去）", async () => {
    // 信封形：change_id 与提案正文分开，createProposalRecord 只校验 body.input
    const res = await post("/api/proposals", { proposal_type: "rule", change_id: "CHG-042", input: ruleInput() });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { proposal: { id: string } };
    const saved = JSON.parse(readFileSync(join(kb, ".rule-studio/proposals", `${data.proposal.id}.json`), "utf8")) as { change_id: string };
    expect(saved.change_id).toBe("CHG-042");
  });

  it("非法提案被拒", async () => {
    const res = await post("/api/proposals", ruleInput({ evidence: [] }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("invalid_proposal");
  });

  it("未批准不能应用（409）", async () => {
    const created = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const res = await post(`/api/proposals/${created.proposal.id}/apply`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("not_approved");
  });

  it("批准 → 应用 → 文件落盘且内容正确", async () => {
    const created = (await (await post("/api/proposals", ruleInput())).json()) as {
      proposal: { id: string; target_path: string };
    };
    const id = created.proposal.id;

    const approved = await post(`/api/proposals/${id}/approve`, { approved_by: "策划A" });
    expect(approved.status).toBe(200);
    expect(((await approved.json()) as { proposal: { status: string; approved_by: string } }).proposal.status).toBe("approved");

    const applied = await post(`/api/proposals/${id}/apply`, {});
    expect(applied.status).toBe(200);
    const result = (await applied.json()) as { ok: boolean; result: { appliedSha256: string } };
    expect(result.ok).toBe(true);
    expect(result.result.appliedSha256).toHaveLength(64);

    const file = join(kb, created.proposal.target_path);
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, "utf8");
    expect(text).toContain("id: TL-R-CAISHEN");
    expect(text).toContain("**验收**");
  });

  it("重复应用被拒（已 applied）", async () => {
    const created = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const id = created.proposal.id;
    await post(`/api/proposals/${id}/approve`, {});
    expect((await post(`/api/proposals/${id}/apply`, {})).status).toBe(200);
    expect((await post(`/api/proposals/${id}/apply`, {})).status).toBe(409);
  });

  it("目标文件在创建后被改 → 409 target_changed", async () => {
    // 先建一个已存在的目标文件，让 target_sha256 有值
    const targetRel = "rulebook/specs/variants/tonglu/guize/tl-r-caishen.md";
    mkdirSync(join(kb, "rulebook/specs/variants/tonglu/guize"), { recursive: true });
    writeFileSync(join(kb, targetRel), "旧内容", "utf8");

    const created = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const id = created.proposal.id;
    await post(`/api/proposals/${id}/approve`, {});

    // 外部改文件
    writeFileSync(join(kb, targetRel), "被别人改了", "utf8");

    const res = await post(`/api/proposals/${id}/apply`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("target_changed");
  });

  it("基座版本升级 → 409 base_changed，提案标 stale", async () => {
    const created = (await (await post("/api/proposals", ruleInput())).json()) as { proposal: { id: string } };
    const id = created.proposal.id;
    await post(`/api/proposals/${id}/approve`, {});

    // 基座升级
    writeFileSync(
      join(kb, "rulebook/specs/base/hangzhou/manifest.yaml"),
      "ruleset_id: hangzhou-friends-4p\nversion: 1.1.0\ncontent_hash: " + "b".repeat(64) + "\n",
      "utf8",
    );

    const res = await post(`/api/proposals/${id}/apply`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("base_changed");

    const list = (await (await fetch(`${base}/api/proposals`)).json()) as { proposals: Array<{ id: string; status: string }> };
    expect(list.proposals.find((p) => p.id === id)!.status).toBe("stale");
  });

  it("GET /api/proposals 列出提案", async () => {
    await post("/api/proposals", ruleInput());
    const res = await fetch(`${base}/api/proposals`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { proposals: Array<{ id: string; status: string; proposal_type: string }> };
    expect(data.proposals).toHaveLength(1);
    expect(data.proposals[0]!.proposal_type).toBe("rule");
  });

  it("不存在的提案 → 404", async () => {
    expect((await post("/api/proposals/PR-999/approve", {})).status).toBe(404);
    expect((await post("/api/proposals/PR-999/apply", {})).status).toBe(404);
  });

  it("缺 CSRF → 403", async () => {
    const res = await fetch(`${base}/api/proposals`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ruleInput()),
    });
    expect(res.status).toBe(403);
  });
});

describe("第 3 步选项文案 → 处置动作", () => {
  it("现行四个文案各自映射正确，顺序不影响判断", async () => {
    const { actionOfChoice } = await import("../../apps/web/src/intake/shared/decision.ts");
    expect(actionOfChoice("新增变体玩法规则")).toBe("add");
    expect(actionOfChoice("覆盖基座规则")).toBe("modify");
    expect(actionOfChoice("不要修改规则，沿用基座规则")).toBe("inherit");
    expect(actionOfChoice("玩法规则有误，不纳入当前变体")).toBe("not_applicable");
  });

  it("旧文案仍能读懂（历史答案不会退化成未确认）", async () => {
    const { actionOfChoice } = await import("../../apps/web/src/intake/shared/decision.ts");
    expect(actionOfChoice("沿用杭州")).toBe("inherit");
    expect(actionOfChoice("修改杭州")).toBe("modify");
    expect(actionOfChoice("新增规则")).toBe("add");
    expect(actionOfChoice("本玩法不适用")).toBe("not_applicable");
  });

  it("「不要修改规则」不会被含「修改」的兜底判成覆盖基座", async () => {
    const { actionOfChoice } = await import("../../apps/web/src/intake/shared/decision.ts");
    // 自定义输入里同样可能出现这种互相包含的表述
    expect(actionOfChoice("不要修改，沿用杭州即可")).toBe("inherit");
    expect(actionOfChoice("基座那条要覆盖掉")).toBe("modify");
  });

  it("跳过与空答案是未确认", async () => {
    const { actionOfChoice } = await import("../../apps/web/src/intake/shared/decision.ts");
    expect(actionOfChoice(undefined)).toBe("unanswered");
    expect(actionOfChoice("", true)).toBe("unanswered");
    expect(actionOfChoice("随便写点无法归类的话")).toBe("unanswered");
  });
});

describe("答案结构化后按 action 生成提案", () => {
  it("action 优先于 choice 文案", async () => {
    const { actionOfAnswer } = await import("../../apps/web/src/intake/step-5-proposals/1-plan/index.ts");
    // 选了「新增」，但 choice 文案里含「沿用」——仍应按 action 走
    expect(actionOfAnswer({ action: "add", choice: "沿用杭州现有规则" })).toBe("add");
    expect(actionOfAnswer({ action: "rewrite", choice: "随便什么" })).toBe("rewrite");
  });

  it("旧数据没有 action 时按 choice 兜底", async () => {
    const { actionOfAnswer } = await import("../../apps/web/src/intake/step-5-proposals/1-plan/index.ts");
    expect(actionOfAnswer({ choice: "沿用杭州", skipped: false })).toBe("inherit");
    expect(actionOfAnswer({ choice: "本玩法不适用", skipped: false })).toBe("not_applicable");
  });

  it("跳过是 pending 而不是未确认", async () => {
    const { actionOfAnswer } = await import("../../apps/web/src/intake/step-5-proposals/1-plan/index.ts");
    expect(actionOfAnswer({ skipped: true })).toBe("pending");
    expect(actionOfAnswer({ action: "pending", skipped: true })).toBe("pending");
    expect(actionOfAnswer(undefined)).toBe("unanswered");
  });

  it("补充说明不影响动作判定", async () => {
    const { actionOfAnswer } = await import("../../apps/web/src/intake/step-5-proposals/1-plan/index.ts");
    // 用户按提示写了「底分改为 2」，动作仍是界面按钮决定的 modify
    expect(actionOfAnswer({ action: "modify", choice: "修改杭州现有规则", note: "底分改为 2" })).toBe("modify");
  });
});
