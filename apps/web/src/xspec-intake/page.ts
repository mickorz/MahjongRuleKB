// xspec Intake 页面（P0：选择原文 + 五步骨架）
//
// 零构建 vanilla：服务端算好五步状态后整页渲染，前端只做当前步骤的交互。
// 与麻将版 intake.ts 的关系：布局与配色沿用同一套纸色视觉，但标签、数据源、门禁
// 全部换成 xspec；两个领域不共用 HTML 模板，避免一边改坏另一边。
import type { XspecStepState, XspecStep } from "./progress.ts";
import type { KnowledgeLibrary } from "./knowledge.ts";
import type { BaselineView } from "./baseline.ts";
import type { AtomWorkspace } from "./atoms.ts";
import type { QuestionBoard } from "./questions.ts";
import type { CandidateCard, CommitPlan } from "./cards.ts";
import type { CheckRun } from "./check.ts";

export interface XspecPageOptions {
  step: XspecStep;
  steps: readonly XspecStepState[];
  libraries: readonly KnowledgeLibrary[];
  /** 已选中会话时的原文与目标 */
  session?: { source_path: string; target_game: string };
  /** URL 上的目标玩法（尚未建会话时也有值：上传完就能直接确认基线） */
  gameParam?: string;
  /** 基线候选与建议（第 1 步的 Gate） */
  baseline?: BaselineView;
  /** 本玩法已上传的差异文档 */
  uploaded?: Array<{ path: string; originalName: string; bytes: number; version: number }>;
  /** 第 2 步产物视图 */
  atoms?: AtomWorkspace;
  /** 第 3 步问答视图 */
  questions?: QuestionBoard;
  /** 当前编辑中的 atoms.md 原文 */
  atomsText?: string;
  /** 第 4 步：候选清单与草稿 */
  cards?: {
    stages: Array<{ stage: string; fileName: string; atoms: number; current: string; candidates: CandidateCard[]; candidateError?: string }>;
    /** 上一次预览（由 POST /cards/preview 生成后重定向参数带回时展示） */
    plan?: CommitPlan;
    /** 目标目录已有但本次没提交的阶段卡（阻断项） */
    unmanaged: string[];
  };
  /** 第 5 步：检查结果 */
  check?: CheckRun & { ranAt?: string };
  /** 状�级问题（会话缺失、原文变更等） */
  problems?: readonly string[];
  localFonts?: boolean;
  projectRoot: string;
}

const GOLD = "#A8842E";
/** 目标玩法的默认值：新建时预填，用户可直接改前缀（如「萧山麻将」） */
export const DEFAULT_TARGET_GAME = "新玩法麻将";

/**
 * 步骤链接的查询串。
 *
 * 必须带上 game：服务端算步骤状态依赖它；丢了 game 就等价于「没有任何会话」，
 * 于是越级访问被兜底重定向回第 1 步——这正是「第 2 步点下一步又回到第 1 步」的原因。
 */
function gameQuery(game?: string): string {
  return game ? `?game=${encodeURIComponent(game)}` : "";
}

function stepper(steps: readonly XspecStepState[], current: XspecStep, game?: string): string {
  return steps
    .map((s, index) => {
      const isCurrent = s.step === current;
      const cls = `si${s.kind === "done" ? " done" : ""}${isCurrent ? " on" : ""}${s.kind === "locked" ? " locked" : ""}`;
      const badge = s.kind === "done" ? "✓" : String(index + 1);
      const bar = index < steps.length - 1 ? `<span class="sbar${s.kind === "done" ? " done" : ""}"></span>` : "";
      const title = s.reason ? ` title="${escapeHtml(s.reason)}"` : "";
      const inner = `<span class="sno">${badge}</span><span class="st">${escapeHtml(s.label)}</span>${bar}`;
      return s.visitable
        ? `<a class="${cls}" href="/intake/${s.step}${gameQuery(game)}"${title}>${inner}</a>`
        : `<span class="${cls}" aria-disabled="true"${title}>${inner}</span>`;
    })
    .join("");
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 第 1 步内容：三件条件，各带勾选。
 *
 * 勾选即「满足」，不再为每件事各点一次确认：目标玩法有值 ✓、选中一份已上传文档 ✓、
 * 选中一个基线知识库 ✓。三项齐了右下「下一步」才可点，点下去才真正建会话 + 写 baseline.md。
 */
function selectBody(options: XspecPageOptions): string {
  const problems = options.problems ?? [];
  const problemHtml = problems.length
    ? `<div class="note warn">${problems.map((p) => `<div>${escapeHtml(p)}</div>`).join("")}</div>`
    : "";
  const sessionNote = options.session
    ? `<div class="note ok">当前会话：原文 <code>${escapeHtml(options.session.source_path)}</code> → 目标 <code>knowledge/${escapeHtml(options.session.target_game)}/</code></div>`
    : "";

  return `
  ${problemHtml}${sessionNote}
  <ol class="conds">
    <li>
      <span class="chk" id="chk-game" aria-hidden="true"></span>
      <div class="br">
        <label for="game">1. 填写目标玩法</label>
        <input id="game" type="text" placeholder="如：萧山麻将" value="${escapeHtml(options.session?.target_game ?? options.gameParam ?? DEFAULT_TARGET_GAME)}" />
        <span class="muted small">产出写到 <code>knowledge/&lt;玩法&gt;/</code></span>
      </div>
    </li>
    <li>
      <span class="chk" id="chk-source" aria-hidden="true"></span>
      <div class="br">
        <span class="lbl">2. 上传变体差异文档</span>
        <div class="drop" id="drop">
          <div class="big">拖拽 Markdown 到这里，或点击选择</div>
          <div class="small">只接受 .md，单文件不超过 5MB；存到 <code>xtemp/&lt;玩法&gt;/source/</code>，不复制进 <code>knowledge/</code></div>
        </div>
        <input type="file" id="file" accept=".md,text/markdown" hidden />
        <div id="upload-alert"></div>
        <div class="list" id="uploaded">${uploadedList(options)}</div>
      </div>
    </li>
    <li>
      <span class="chk" id="chk-base" aria-hidden="true"></span>
      <div class="br">${options.baseline ? baselineBody(options) : `<div class="note warn">知识库里没有可用基线</div>`}</div>
    </li>
  </ol>
  <p class="muted small" id="hint">三项都打勾后，右下「下一步」才可用。</p>`;
}

/** 已上传原文列表（点击即选为原文） */
function uploadedList(options: XspecPageOptions): string {
  const sources = options.uploaded ?? [];
  if (sources.length === 0) return `<div class="muted small">还没有上传差异文档。</div>`;
  return sources
    .map(
      (src) =>
        `<div class="src${options.session?.source_path === src.path ? " on" : ""}" data-path="${escapeHtml(src.path)}" data-kind="upload">
          <span class="fname">${escapeHtml(src.originalName)}</span>
          <span class="muted small">v${src.version} · ${(src.bytes / 1024).toFixed(1)} KB</span>
          ${options.session?.source_path === src.path ? '<span class="tag">当前原文</span>' : ""}
        </div>`,
    )
    .join("");
}

/** 基线区块：知识库下拉（选中即满足，不需要确认按钮） */
function baselineBody(options: XspecPageOptions): string {
  const view = options.baseline;
  if (!view) return "";
  const confirmed = view.current?.status === "confirmed" && view.current.recommendedPath;
  const selected = confirmed ? view.current!.recommendedPath! : (view.suggestion?.path ?? view.candidates[0]?.path ?? "");

  if (view.candidates.length === 0) {
    const why = view.problems.length
      ? view.problems.map((p) => `<div>· ${escapeHtml(p)}</div>`).join("")
      : "<div>· 没有可用基线（知识库缺少全文基线，或差异库的基线链有问题）</div>";
    return `<div class="note warn"><div>没有可用基线</div>${why}</div>`;
  }

  const optionList = view.candidates
    .map(
      (c) =>
        `<option value="${escapeHtml(c.path)}" data-chain="${escapeHtml(c.chain.map((x) => x.name).join(" → "))}"${c.path === selected ? " selected" : ""}>${escapeHtml(c.name)}（${c.full ? "全文基线" : "差异库"}）· ${escapeHtml(c.path)}</option>`,
    )
    .join("");

  const chainOf = (path: string): string => {
    const hit = view.candidates.find((c) => c.path === path);
    return hit ? hit.chain.map((x) => escapeHtml(x.name)).join(" → ") : "";
  };


  const rejected = view.rejected.length
    ? `<details class="muted small"><summary>不可用的库（${view.rejected.length}）</summary><ul>${view.rejected
        .map((r) => `<li>${escapeHtml(r.name)}：${escapeHtml(r.reasons.join("；"))}</li>`)
        .join("")}</ul></details>`
    : "";

  return `
  <span class="lbl">3. 选择基线知识库</span>
  ${confirmed ? `<div class="note ok">基线已确认：<code>${escapeHtml(view.current!.recommendedPath!)}</code>（${escapeHtml(view.current!.name ?? "")}）</div>` : ""}
  <div class="row">
    <select id="base-select" style="min-width:420px" aria-label="基线知识库">${optionList}</select>
  </div>
  <p class="muted small" id="base-chain">展开顺序：${chainOf(selected)}</p>
  ${rejected}`;
}

/** 第 2 步：原子点与模块稿（无 AI：解析 + 校验 + 手工编辑保存） */
function atomsBody(options: XspecPageOptions): string {
  const ws = options.atoms;
  if (!ws) return `<div class="note warn">还没有读取到第 2 步产物。</div>`;
  const problemHtml = ws.problems.length
    ? `<div class="note warn"><strong>交叉校验未通过（${ws.problems.length} 项）</strong>${ws.problems
        .map((p) => `<div>· ${escapeHtml(p)}</div>`)
        .join("")}</div>`
    : `<div class="note ok">交叉校验通过：${ws.atomFile?.atoms.length ?? 0} 条原子点，${ws.modules.length} 个模块稿，每条恰好归入一处。</div>`;
  const warnHtml = ws.warnings.length
    ? `<div class="note warn">${ws.warnings.map((w) => `<div>· ${escapeHtml(w)}</div>`).join("")}</div>`
    : "";

  const moduleRows = ws.modules
    .map((m) => `<tr><td><code>${escapeHtml(m.fileName)}</code></td><td>${escapeHtml(m.stage)}</td><td>${m.atoms.length}</td></tr>`)
    .join("");

  // 只预览前 60 条：664 条的完整表会让页面变重，完整内容在下面的编辑器里
  const preview = ws.atomFile?.atoms.slice(0, 60) ?? [];
  const atomRows = preview
    .map(
      (a) =>
        `<tr><td><code>${escapeHtml(a.id)}</code></td><td>${escapeHtml(a.module)}</td><td>${escapeHtml(a.sentence)}${a.lowConfidence ? ' <span class="tag">低置信</span>' : ""}</td></tr>`,
    )
    .join("");

  const hasAtoms = Boolean(ws.atomFile);
  return `
  ${problemHtml}${warnHtml}
  <div class="row" style="margin:0 0 12px">
    <button class="btn gold" id="run-analyze" type="button"${hasAtoms ? ' data-overwrite="1"' : ""}>
      ${hasAtoms ? "重新用 AI 拆解（覆盖现有产物）" : "用 AI 拆解原文"}
    </button>
    <span class="muted small" id="analyze-hint">
      ${hasAtoms ? "会覆盖 atoms.md / modules / questions.md（含人工修改），确认后再点" : "按基线阶段清单拆句，并生成待确认问题"}
    </span>
  </div>
  <p class="muted small">产物也可以手工维护：编辑器保存前会解析，格式不对直接拒绝。产物在
    <code>xtemp/${escapeHtml(options.session?.target_game ?? "<玩法>")}/diff/</code> 下的
    <code>atoms.md</code> 与 <code>modules/</code>。格式：
    <code>- **A001**｜模块：ST-002 …</code> 下一行缩进 <code>- 原句：…</code>；模块稿每行 <code>- **A001** 原句</code>。</p>
  ${ws.modules.length ? `<table class="tbl"><thead><tr><th>模块稿</th><th>阶段</th><th>原子点</th></tr></thead><tbody>${moduleRows}</tbody></table>` : ""}
  ${ws.atomFile && ws.atomFile.atoms.length > preview.length ? `<p class="muted small">下面只预览前 ${preview.length} 条，共 ${ws.atomFile.atoms.length} 条；全部内容见「编辑 atoms.md」。</p>` : ""}
  ${atomRows ? `<div class="listbox"><table class="tbl"><thead><tr><th>编号</th><th>模块</th><th>原句</th></tr></thead><tbody>${atomRows}</tbody></table></div>` : ""}
  <details class="edit"><summary>编辑 atoms.md</summary>
    <textarea id="atoms-text" spellcheck="false">${escapeHtml(options.atomsText ?? ws.atomFile?.raw ?? "")}</textarea>
    <div class="row"><button class="btn" id="save-atoms" type="button">保存并重新校验</button>
      <span class="muted small" id="atoms-hint">保存前会解析：编号重复、缺原句都会拒绝写入</span></div>
  </details>`;
}

/** 第 3 步：确认问题（只写 answers.json，questions.md 由 Skill 维护） */
function confirmBody(options: XspecPageOptions): string {
  const board = options.questions;
  if (!board) return `<div class="note warn">还没有读取到 questions.md。</div>`;
  if (board.questions.length === 0) {
    return `<div class="note ok">没有待确认问题，第 2 步产物可以直接进入卡片预览。</div>`;
  }
  const noteHtml = board.notes.length
    ? `<div class="note ${board.pendingCount > 0 ? "warn" : "ok"}">${board.notes.map((n) => `<div>${escapeHtml(n)}</div>`).join("")}</div>`
    : "";

  const cards = board.questions
    .map((q, index) => {
      const done = q.state === "answered";
      const submitted = q.state === "submitted";
      const optionHtml = q.options.length
        ? `<div class="opts">${q.options
            .map(
              (o) =>
                `<label><input type="radio" name="opt-${escapeHtml(q.id)}" value="${escapeHtml(o)}" />${escapeHtml(o)}</label>`,
            )
            .join("")}</div>`
        : "";
      const answerLine = done
        ? `<div class="ans ok">已确认：${escapeHtml(q.reply ?? "")}</div>`
        : submitted
          ? `<div class="ans warn">已提交，待按答案重算：${escapeHtml(q.submitted ?? "")}</div>`
          : "";
      return `<div class="qcard${done ? " done" : ""}" data-qid="${escapeHtml(q.id)}">
        <div class="qhead"><span class="qid">${escapeHtml(q.id)}</span>
          <span class="qtitle">${escapeHtml(q.title)}</span>
          <span class="tag">${escapeHtml(q.category || "未分类")}</span>
          <span class="tag">${escapeHtml(q.location || "—")}</span></div>
        <div class="qtext">${escapeHtml(q.question)}</div>
        <div class="qsug">建议：${escapeHtml(q.suggestion || "无")}</div>
        ${optionHtml}
        ${done ? "" : `<div class="row" style="margin-top:8px">
          <input type="text" class="qcus" placeholder="自定义答复（可留空）" />
          ${q.options.length ? "" : `<label class="acc-l"><input type="checkbox" class="qacc" />按建议</label>`}
        </div>`}
        ${answerLine}
        <div class="qidx muted small">第 ${index + 1} / ${board.questions.length} 条</div>
      </div>`;
    })
    .join("");

  return `
  ${noteHtml}
  <p class="muted small">本页只写 <code>answers.json</code>；<code>questions.md</code> 的正文与状态由 Skill/模型维护（与 ask-board.js 同一约定）。</p>
  <div id="qcards">${cards}</div>
  <div class="row"><button class="btn gold" id="submit-answers" type="button">提交本轮答复</button>
    <span class="muted small" id="q-hint"></span></div>`;
}

/** 第 4 步：候选清单 + 草稿编辑 + diff 预览（写入前必须看到 diff） */
function cardsBody(options: XspecPageOptions): string {
  const data = options.cards;
  if (!data) return `<div class="note warn">还没有读取到第 4 步数据。</div>`;
  const plan = data.plan;

  const planHtml = plan
    ? `<div class="note ${plan.problems.length ? "warn" : "ok"}">
        <div><strong>${plan.problems.length ? `有 ${plan.problems.length} 项问题，不能写入` : `将写入 ${plan.changedCount} 个文件`}</strong></div>
        ${plan.problems.map((p) => `<div>· ${escapeHtml(p.file)}：${escapeHtml(p.message)}</div>`).join("")}
      </div>
      ${plan.files
        .filter((f) => f.changed)
        .map(
          (f) => `<details class="filediff" open>
            <summary><code>${escapeHtml(f.path)}</code>${f.isNew ? ' <span class="tag">新建</span>' : ""}</summary>
            <pre class="diff">${f.diff
              .map(
                (h) =>
                  `<span class="${h.kind}">${h.kind === "add" ? "+" : h.kind === "del" ? "-" : " "} ${escapeHtml(h.text)}</span>`,
              )
              .join("\n")}</pre>
          </details>`,
        )
        .join("")}
      ${
        plan.problems.length === 0 && plan.changedCount > 0
          ? `<div class="row"><button class="btn gold" id="confirm-write" data-preview="${escapeHtml(plan.previewId)}" type="button">确认写入 knowledge/</button>
              <span class="muted small" id="write-hint">写入前会重算指纹：中途有人改过文件就会拒绝</span></div>`
          : ""
      }`
    : "";

  if (data.unmanaged.length > 0) {
    // 旧卡保护：存在但本次没提交的阶段卡，必须让用户知道
    return `<div class="note warn">目标目录已有这些阶段卡，但本次草稿没有包含它们：
      ${data.unmanaged.map((n) => `<div>· <code>${escapeHtml(n)}</code></div>`).join("")}
      <div>请把它们的正文一并提交，或先人工确认，避免索引与卡不一致。</div></div>`;
  }

  const stageBlocks = data.stages
    .map((st) => {
      // 候选清单按需生成：脚本要读基线库全部卡片，一次跑 11 个阶段会拖慢首屏
      const candHtml = `<div class="row" style="margin:0 0 8px">
          <button class="btn" type="button" data-cand="${escapeHtml(st.stage)}">生成候选基线卡</button>
          <span class="muted small" data-cand-hint="${escapeHtml(st.stage)}">标「修改」的卡 ID 只能从候选里选</span>
        </div>
        <div class="cand-host" data-stage="${escapeHtml(st.stage)}"></div>`;

      return `<div class="stage" data-stage="${escapeHtml(st.stage)}">
        <div class="stagehead"><strong>${escapeHtml(st.fileName)}</strong>
          <span class="muted small">${st.atoms} 条原子点 · ${st.current ? "已有卡片" : "尚无卡片"}</span></div>
        ${candHtml}
        <textarea class="card-text" data-file="${escapeHtml(st.fileName)}" spellcheck="false">${escapeHtml(st.current)}</textarea>
      </div>`;
    })
    .join("");

  return `
  <div class="note warn">
    <div>本阶段不生成卡正文：请把按 xspec 规则写好的阶段卡贴进各阶段编辑框（可先在 <code>knowledge/${escapeHtml(options.session?.target_game ?? "<玩法>")}/</code> 里手写，这里会读出来）。</div>
    <div>写入前会校验卡头、槽名与顺序、差异取值、修改卡是否在候选内，并把 diff 摆给你确认。</div>
  </div>
  ${planHtml}
  ${stageBlocks}
  <div class="row" style="margin-top:12px">
    <button class="btn" id="preview-btn" type="button">生成预览（diff）</button>
    <span class="muted small" id="preview-hint">预览不会写任何文件</span>
  </div>`;
}

/** 第 5 步：跑权威检查并展示报告 */
function commitBody(options: XspecPageOptions): string {
  const check = options.check;
  const reportHtml = check
    ? `<div class="note ${check.ok ? "ok" : "warn"}">
        <div><strong>${check.ok ? "check-cards.js 通过" : "check-cards.js 未通过"}</strong>${check.ranAt ? ` · ${escapeHtml(check.ranAt)}` : ""}</div>
        ${check.error ? `<div>· ${escapeHtml(check.error)}</div>` : ""}
      </div>
      <pre class="out">${escapeHtml(check.output || "(无输出)")}</pre>
      ${(
        [
          ["机械检查", check.reports.mechanical],
          ["基线覆盖", check.reports.coverage],
          ["逐条结论", check.reports.conclusions],
        ] as Array<[string, string | undefined]>
      )
        .filter(([, text]) => text)
        .map(
          ([label, text]) =>
            `<details class="filediff"><summary>${label}</summary><pre class="diff">${escapeHtml(text!)}</pre></details>`,
        )
        .join("")}`
    : `<div class="note warn">还没有运行检查。检查会跑目标工程的 <code>scripts/check-cards.js</code>，它的判定是权威口径。</div>`;

  return `
  ${reportHtml}
  <div class="row"><button class="btn gold" id="run-check" type="button">运行 check-cards.js</button>
    <span class="muted small" id="check-hint">会写 check-mechanical.md / base-coverage.md（xtemp 内，可丢弃）</span></div>`;
}
/** 已开放但未实现的步骤：明确写清"未开放"，不假装可用 */
function placeholderBody(step: XspecStep): string {
  return `<div class="note warn">「${escapeHtml(step)}」在 P0 阶段未开放。当前可完成第 1 步：选择原文与目标玩法。</div>`;
}

export function xspecPageHtml(options: XspecPageOptions): string {
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600&family=Noto+Serif+SC:wght@500;600&display=swap" />';
  const body =
    options.step === "select"
      ? selectBody(options)
      : options.step === "atoms"
        ? atomsBody(options)
        : options.step === "confirm"
          ? confirmBody(options)
          : options.step === "cards"
            ? cardsBody(options)
            : options.step === "commit"
              ? commitBody(options)
              : placeholderBody(options.step);

  const currentIndex = options.steps.findIndex((s) => s.step === options.step);
  const prev = currentIndex > 0 ? options.steps[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 && currentIndex < options.steps.length - 1 ? options.steps[currentIndex + 1] : undefined;
  const activeGame = options.session?.target_game ?? options.gameParam;
  // 第 1 步的「下一步」由前端的三个勾选控制（建会话 + 写基线后才放行），其余步骤用链接/禁用态
  const nextHtml =
    options.step === "select"
      ? `<button class="btn gold" id="go-next" type="button" disabled>下一步 →</button>`
      : next
        ? next.visitable
          ? `<a class="btn gold" href="/intake/${next.step}${gameQuery(activeGame)}">下一步 →</a>`
          : `<span class="btn gold" aria-disabled="true" title="${escapeHtml(next.reason ?? "")}">下一步 →</span>`
        : "";
  const footer = [
    prev
      ? `<a class="btn" href="/intake/${prev.step}${gameQuery(activeGame)}">← 上一步</a>`
      : `<span class="btn" aria-disabled="true">← 上一步</span>`,
    nextHtml,
  ].join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>差异结构化 · ${escapeHtml(options.steps.find((s) => s.step === options.step)?.label ?? "")}</title>
${fontLink}
<style>
  :root { --ink:#2A2420; --muted:#7B7160; --paper:#FBF8F1; --line:rgba(34,29,22,.12); --gold:${GOLD}; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--paper); color:var(--ink); font:14px/1.6 "Noto Sans SC",-apple-system,"Segoe UI",sans-serif; }
  .wrap { max-width:1040px; margin:0 auto; padding:28px 20px 60px; }
  header { display:flex; align-items:baseline; gap:12px; flex-wrap:wrap; margin-bottom:6px; }
  h1 { font:600 22px/1.3 "Noto Serif SC",serif; margin:0; }
  .root { color:var(--muted); font-size:12px; word-break:break-all; }
  .stepper { display:flex; align-items:center; gap:2px; margin:20px 0 22px; flex-wrap:wrap; }
  .si { display:flex; align-items:center; gap:8px; padding:7px 10px; border-radius:8px; color:var(--muted);
        text-decoration:none; font-size:13px; border:1px solid transparent; }
  .si.done { color:var(--ink); }
  .si.on { color:var(--gold); border-color:rgba(168,132,46,.35); background:#F4EDDD; font-weight:500; }
  .si.locked { opacity:.45; cursor:not-allowed; }
  .sno { width:20px; height:20px; border-radius:50%; border:1px solid var(--line); display:flex;
         align-items:center; justify-content:center; font-size:11px; }
  .si.done .sno { background:var(--gold); color:#fff; border-color:var(--gold); }
  .si.on .sno { border-color:var(--gold); color:var(--gold); }
  .sbar { width:18px; height:1px; background:var(--line); display:inline-block; }
  .sbar.done { background:var(--gold); }
  .card { background:#fff; border:1px solid var(--line); border-radius:12px; padding:20px; }
  .row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px; }
  select, input[type=text] { font:inherit; color:inherit; background:#FEFCF8; border:1px solid rgba(34,29,22,.18);
        border-radius:7px; padding:7px 10px; }
  input[type=text] { min-width:200px; }
  select:focus, input:focus { outline:none; border-color:var(--gold); }
  .btn { font:inherit; padding:7px 14px; border-radius:7px; border:1px solid var(--line);
         background:#FEFCF8; color:inherit; cursor:pointer; text-decoration:none; display:inline-block; }
  .btn.gold { background:var(--gold); border-color:var(--gold); color:#fff; }
  .btn[aria-disabled=true], .btn:disabled { opacity:.45; cursor:not-allowed; }
  .listbox { border:1px solid var(--line); border-radius:10px; max-height:46vh; overflow:auto; margin-bottom:14px; }
  .listbox ul { list-style:none; margin:0; padding:0; }
  .listbox li { display:flex; justify-content:space-between; gap:12px; padding:9px 14px;
                border-bottom:1px solid rgba(34,29,22,.07); cursor:pointer; }
  .listbox li:last-child { border-bottom:0; }
  .listbox li.on { background:#F4EDDD; }
  .sep { border:0; border-top:1px solid var(--line); margin:22px 0 16px; }
  .sec { font:600 15px/1.4 "Noto Serif SC",serif; margin:0 0 10px; }
  .listbox.bases li { display:block; cursor:default; }
  .listbox.bases label { display:block; cursor:pointer; }
  .listbox.bases .bname { font-weight:500; margin:0 8px; }
  .tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
  .tbl th, .tbl td { text-align:left; padding:6px 10px; border-bottom:1px solid rgba(34,29,22,.07); vertical-align:top; word-break:break-word; }
  .tbl td:first-child { white-space:nowrap; }
  .tbl th { color:var(--muted); font-weight:500; }
  .edit { margin-top:16px; }
  .edit summary { cursor:pointer; color:var(--gold); font-size:13px; }
  textarea { width:100%; min-height:260px; margin-top:10px; font:12px/1.5 ui-monospace,Consolas,monospace;
    color:inherit; background:#FEFCF8; border:1px solid rgba(34,29,22,.18); border-radius:8px; padding:10px; resize:vertical; }
  .qcard { border:1px solid var(--line); border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#FEFCF8; }
  .qcard.done { background:#F5F7F2; }
  .qhead { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .qid { font-family:ui-monospace,Consolas,monospace; color:var(--gold); font-size:12px; }
  .qtitle { font-weight:500; }
  .qtext { margin:8px 0 4px; }
  .qsug { color:var(--muted); font-size:12.5px; }
  .opts { display:flex; gap:14px; flex-wrap:wrap; margin-top:8px; font-size:13px; }
  .opts label, .acc-l { display:flex; align-items:center; gap:5px; cursor:pointer; }
  .ans { margin-top:8px; font-size:12.5px; }
  .ans.ok { color:#4F7A54; }
  .ans.warn { color:#8C6C22; }
  .qidx { margin-top:6px; }
  .conds { list-style:none; margin:0; padding:0; }
  .conds > li { display:flex; gap:12px; align-items:flex-start; padding:14px 0; border-bottom:1px solid var(--line); }
  .conds > li:last-child { border-bottom:0; }
  .conds .br { flex:1; min-width:0; }
  .conds .lbl { display:block; font-weight:500; margin-bottom:6px; }
  .conds label { display:block; font-weight:500; margin-bottom:6px; }
  .chk { flex:0 0 22px; width:22px; height:22px; border-radius:50%; border:1px solid var(--line);
    display:flex; align-items:center; justify-content:center; font-size:13px; color:#fff; background:#FEFCF8; }
  .chk.ok { background:var(--gold); border-color:var(--gold); }
  .drop { border:1px dashed rgba(168,132,46,.5); border-radius:10px; padding:22px; text-align:center;
    background:#FDF9F0; cursor:pointer; margin-bottom:12px; }
  .drop.hot { background:#F7EEDC; border-color:var(--gold); }
  .drop .big { font-size:14px; margin-bottom:6px; }
  .drop .small { color:var(--muted); font-size:12px; }
  .alert { border:1px solid rgba(176,90,60,.45); background:#FBEDE7; color:#8A3A20; border-radius:8px;
    padding:9px 12px; font-size:13px; margin-bottom:10px; display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .alert .btn { padding:4px 10px; font-size:12px; }
  .list .src { display:flex; justify-content:space-between; gap:10px; align-items:center;
    padding:8px 12px; border:1px solid var(--line); border-radius:8px; margin-bottom:6px; cursor:pointer; background:#FEFCF8; }
  .list .src.on { border-color:var(--gold); background:#F4EDDD; }
  .pick { margin:12px 0; font-size:13px; }
  .pick summary { cursor:pointer; color:var(--gold); margin-bottom:8px; }
  .stage { border:1px solid var(--line); border-radius:10px; padding:12px 14px; margin-bottom:12px; background:#FEFCF8; }
  .stagehead { display:flex; align-items:baseline; gap:10px; margin-bottom:8px; }
  .card-text { min-height:200px; }
  .filediff { margin:10px 0; }
  .filediff summary { cursor:pointer; font-size:13px; }
  pre.diff, pre.out { margin:8px 0 0; padding:10px; border-radius:8px; background:#1F1D1A; color:#E8E2D6;
    font:12px/1.5 ui-monospace,Consolas,monospace; overflow:auto; max-height:420px; }
  pre.diff .add { color:#9BD08F; display:block; }
  pre.diff .del { color:#E39B9B; display:block; }
  pre.diff .ctx { color:#B9B2A4; display:block; }
  .tag { font-size:11px; color:var(--gold); border:1px solid rgba(168,132,46,.4);
         border-radius:999px; padding:0 6px; margin-left:6px; }
  .listbox li.muted { cursor:default; }
  .muted { color:var(--muted); }
  .small { font-size:12px; }
  .note { border-radius:9px; padding:10px 13px; font-size:13px; margin-bottom:14px; border:1px solid var(--line); }
  .note.warn { background:#FCF3E6; border-color:rgba(168,132,46,.35); }
  .note.ok { background:#F2F6EF; border-color:rgba(79,122,84,.3); }
  code { font-family:ui-monospace,Consolas,monospace; font-size:12px; background:#F4EFE4; padding:1px 5px; border-radius:4px; }
  footer.nav { display:flex; justify-content:space-between; margin-top:18px; }
</style>
</head>
<body data-game="${escapeHtml(options.session?.target_game ?? options.gameParam ?? DEFAULT_TARGET_GAME)}">
<div class="wrap">
  <header>
    <h1>差异结构化 · Intake</h1>
    <span class="root">项目根：${escapeHtml(options.projectRoot)}</span>
  </header>
  <nav class="stepper">${stepper(options.steps, options.step, options.session?.target_game ?? options.gameParam)}</nav>
  <div class="card">${body}</div>
  <footer class="nav">${footer}</footer>
</div>
<script>
(function () {
  var GAME = document.body.getAttribute("data-game") || "";

  function postJson(url, payload) {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); });
  }
  var game = document.getElementById("game");
  var hint = document.getElementById("hint");
  var picked = "";
  // 第 2 步：AI 拆解
  var analyzeBtn = document.getElementById("run-analyze");
  if (analyzeBtn) {
    analyzeBtn.addEventListener("click", function () {
      var overwrite = analyzeBtn.getAttribute("data-overwrite") === "1";
      if (overwrite && !confirm("重新生成会覆盖 atoms.md / modules / questions.md，包括你手改的内容。继续？")) return;
      var hintEl = document.getElementById("analyze-hint");
      analyzeBtn.disabled = true;
      if (hintEl) hintEl.textContent = "正在调用模型拆解，长文档可能要一两分钟…";
      postJson("/api/xspec/intake/analyze", { target_game: GAME, overwrite: overwrite })
        .then(function (res) {
          analyzeBtn.disabled = false;
          if (!res.ok) {
            if (hintEl) hintEl.textContent = (res.body && (res.body.message || res.body.error)) || "拆解失败";
            return;
          }
          var b = res.body;
          if (hintEl) {
            hintEl.textContent = "完成：" + b.atoms + " 条原子点 / " + b.modules + " 个模块稿 / " +
              b.questions + " 个问题（" + b.chunks + " 段，" + b.model + "）" +
              (b.problems && b.problems.length ? "；校验问题 " + b.problems.length + " 项" : "");
          }
          setTimeout(function () { location.reload(); }, 900);
        })
        .catch(function (e) { analyzeBtn.disabled = false; if (hintEl) hintEl.textContent = "请求失败：" + e.message; });
    });
  }

  // 第 2 步：保存 atoms.md（服务端先解析，再写盘）
  var saveAtomsBtn = document.getElementById("save-atoms");
  if (saveAtomsBtn) {
    saveAtomsBtn.addEventListener("click", function () {
      var area = document.getElementById("atoms-text");
      var hintEl = document.getElementById("atoms-hint");
      saveAtomsBtn.disabled = true;
      fetch("/api/xspec/intake/atoms", {
        method: "POST",
        headers: { "content-type": "application/json", "x-rule-studio": "1" },
        body: JSON.stringify({ target_game: GAME, text: area ? area.value : "" })
      })
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          saveAtomsBtn.disabled = false;
          if (!res.ok) { if (hintEl) hintEl.textContent = (res.body && (res.body.message || res.body.error)) || "保存失败"; return; }
          location.reload();
        })
        .catch(function (e) { saveAtomsBtn.disabled = false; if (hintEl) hintEl.textContent = "请求失败：" + e.message; });
    });
  }

  // 第 3 步：提交答复（只写 answers.json）
  var submitBtn = document.getElementById("submit-answers");
  if (submitBtn) {
    submitBtn.addEventListener("click", function () {
      var answers = {};
      var cards = document.querySelectorAll(".qcard:not(.done)");
      [].forEach.call(cards, function (card) {
        var id = card.getAttribute("data-qid");
        var rad = card.querySelector("input[type=radio]:checked");
        var acc = card.querySelector(".qacc");
        var cus = card.querySelector(".qcus");
        var entry = {};
        if (rad) entry.option = rad.value;
        if (acc && acc.checked) entry.accept = true;
        if (cus && cus.value.trim()) entry.custom = cus.value.trim();
        if (entry.option || entry.accept || entry.custom) answers[id] = entry;
      });
      if (!Object.keys(answers).length) {
        var h0 = document.getElementById("q-hint");
        if (h0) h0.textContent = "没有可提交的答复：选一个选项、勾「按建议」或填自定义";
        return;
      }
      submitBtn.disabled = true;
      fetch("/api/xspec/intake/answers", {
        method: "POST",
        headers: { "content-type": "application/json", "x-rule-studio": "1" },
        body: JSON.stringify({ target_game: GAME, answers: answers })
      })
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          submitBtn.disabled = false;
          var h = document.getElementById("q-hint");
          if (!res.ok) { if (h) h.textContent = (res.body && (res.body.message || res.body.error)) || "提交失败"; return; }
          if (h) h.textContent = "已提交 " + Object.keys(answers).length + " 条，刷新后按答案重算";
          setTimeout(function () { location.reload(); }, 600);
        })
        .catch(function (e) { submitBtn.disabled = false; var h = document.getElementById("q-hint"); if (h) h.textContent = "请求失败：" + e.message; });
    });
  }

  // 第 4 步：草稿 → 预览 diff → 确认写入
  var previewBtn = document.getElementById("preview-btn");
  if (previewBtn) {
    previewBtn.addEventListener("click", function () {
      var drafts = [];
      [].forEach.call(document.querySelectorAll(".card-text"), function (area) {
        drafts.push({ fileName: area.getAttribute("data-file"), text: area.value });
      });
      previewBtn.disabled = true;
      postJson("/api/xspec/intake/cards/preview", { target_game: GAME, drafts: drafts })
        .then(function (res) {
          previewBtn.disabled = false;
          if (!res.ok) { alert((res.body && (res.body.message || res.body.error)) || "预览失败"); return; }
          renderPreview(res.body.plan);
        })
        .catch(function (e) { previewBtn.disabled = false; alert("请求失败：" + e.message); });
    });
  }

  function renderPreview(plan) {
    var host = document.createElement("div");
    var head = document.createElement("div");
    head.className = "note " + (plan.problems.length ? "warn" : "ok");
    head.innerHTML = "<div><strong>" + (plan.problems.length ? "有 " + plan.problems.length + " 项问题，不能写入" : "将写入 " + plan.changedCount + " 个文件") + "</strong></div>";
    plan.problems.forEach(function (p) {
      var d = document.createElement("div");
      d.textContent = "· " + p.file + "：" + p.message;
      head.appendChild(d);
    });
    host.appendChild(head);

    plan.files.filter(function (f) { return f.changed; }).forEach(function (f) {
      var box = document.createElement("details");
      box.className = "filediff";
      box.open = true;
      var sum = document.createElement("summary");
      sum.textContent = f.path + (f.isNew ? "（新建）" : "");
      box.appendChild(sum);
      var pre = document.createElement("pre");
      pre.className = "diff";
      f.diff.forEach(function (h) {
        var span = document.createElement("span");
        span.className = h.kind;
        span.textContent = (h.kind === "add" ? "+ " : h.kind === "del" ? "- " : "  ") + h.text;
        pre.appendChild(span);
      });
      box.appendChild(pre);
      host.appendChild(box);
    });

    if (!plan.problems.length && plan.changedCount > 0) {
      var row = document.createElement("div");
      row.className = "row";
      var btn = document.createElement("button");
      btn.className = "btn gold";
      btn.type = "button";
      btn.textContent = "确认写入 knowledge/";
      btn.addEventListener("click", function () {
        btn.disabled = true;
        var drafts = [];
        [].forEach.call(document.querySelectorAll(".card-text"), function (area) {
          drafts.push({ fileName: area.getAttribute("data-file"), text: area.value });
        });
        postJson("/api/xspec/intake/cards/commit", { target_game: GAME, drafts: drafts, preview_id: plan.previewId, confirm: true })
          .then(function (res) {
            btn.disabled = false;
            if (!res.ok) { alert((res.body && (res.body.message || res.body.error)) || "写入失败"); return; }
            location.href = "/intake/commit?game=" + encodeURIComponent(GAME);
          })
          .catch(function (e) { btn.disabled = false; alert("请求失败：" + e.message); });
      });
      row.appendChild(btn);
      host.appendChild(row);
    }

    var old = document.getElementById("preview-host");
    if (old) old.remove();
    host.id = "preview-host";
    previewBtn.parentNode.parentNode.insertBefore(host, previewBtn.parentNode);
    host.scrollIntoView({ block: "start" });
  }

  // 第 4 步：按阶段懒加载候选基线卡
  [].forEach.call(document.querySelectorAll('button[data-cand]'), function (btn) {
    btn.addEventListener("click", function () {
      var stage = btn.getAttribute("data-cand");
      var host = document.querySelector('.cand-host[data-stage="' + stage + '"]');
      var hint = document.querySelector('[data-cand-hint="' + stage + '"]');
      btn.disabled = true;
      if (hint) hint.textContent = "正在运行 baseline-candidates.js…";
      fetch("/api/xspec/intake/candidates?game=" + encodeURIComponent(GAME) + "&stage=" + encodeURIComponent(stage))
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (!res.ok) { if (hint) hint.textContent = (res.body && (res.body.message || res.body.error)) || "生成失败"; return; }
          var rows = (res.body.candidates || []).map(function (c) {
            return "<tr><td><code>" + c.id + "</code></td><td>" + c.name + "</td><td>" + c.stage + "</td><td>" + c.matchedAtoms + "</td><td>" + c.score + "</td></tr>";
          }).join("");
          if (host) {
            host.innerHTML = res.body.ok
              ? (rows
                  ? "<details open><summary>候选 " + res.body.candidates.length + " 张</summary><table class='tbl'><thead><tr><th>基线卡</th><th>名称</th><th>阶段</th><th>命中原子点</th><th>分数</th></tr></thead><tbody>" + rows + "</tbody></table></details>"
                  : "<div class='note warn'>该阶段没有候选基线卡；若判断为「修改」，需转第 5 步说明。</div>")
              : "<div class='note warn'>脚本未通过：" + (res.body.error || "") + "</div>";
          }
          if (hint) hint.textContent = res.body.ok ? "已生成（" + (res.body.candidates || []).length + " 张）" : "脚本未通过";
        })
        .catch(function (e) { btn.disabled = false; if (hint) hint.textContent = "请求失败：" + e.message; });
    });
  });

  // 第 5 步：运行权威检查
  var checkBtn = document.getElementById("run-check");
  if (checkBtn) {
    checkBtn.addEventListener("click", function () {
      checkBtn.disabled = true;
      var hint = document.getElementById("check-hint");
      if (hint) hint.textContent = "正在运行 check-cards.js…";
      postJson("/api/xspec/intake/check", { target_game: GAME })
        .then(function (res) {
          checkBtn.disabled = false;
          if (!res.ok) { if (hint) hint.textContent = (res.body && (res.body.message || res.body.error)) || "检查失败"; return; }
          location.reload();
        })
        .catch(function (e) { checkBtn.disabled = false; if (hint) hint.textContent = "请求失败：" + e.message; });
    });
  }

  if (!document.getElementById("drop") && !document.getElementById("game")) return;

  var uploaded = document.getElementById("uploaded");
  var drop = document.getElementById("drop");
  var fileInput = document.getElementById("file");
  var gameInput = document.getElementById("game");

  /** 标记选中的原文（勾选与「下一步」由 updateChecks 统一刷新） */
  function markPicked(path) {
    picked = path || "";
    var all = document.querySelectorAll(".list [data-path]");
    [].forEach.call(all, function (el) { el.classList.remove("on"); });
    if (!picked) return;
    // 用逐一比对而不是拼选择器：路径里有中文与特殊字符，拼字符串容易出转义事故
    [].forEach.call(all, function (el) {
      if (el.getAttribute("data-path") === picked) el.classList.add("on");
    });
  }

  function selectFrom(el) {
    var path = el.getAttribute("data-path") || "";
    if (gameInput && !gameInput.value.trim()) {
      hint.textContent = "先填目标玩法，再选原文";
      gameInput.focus();
      return;
    }
    markPicked(path);
  }

  (function preselect() {
    var cur = document.querySelector(".list .src");
    if (cur) markPicked(cur.getAttribute("data-path"));
  })();

  if (uploaded) {
    uploaded.addEventListener("click", function (ev) {
      var el = ev.target.closest && ev.target.closest("[data-path]");
      if (el) selectFrom(el);
    });
  }

  /* ---------- 上传变体差异文档 ---------- */
  var alertBox = document.getElementById("upload-alert");
  var pendingFile = null;

  function clearAlert() { if (alertBox) alertBox.innerHTML = ""; }

  /** 文件名 → 默认玩法名：去掉扩展名与「差异/需求」这类后缀 */
  function gameFromFileName(name) {
    return String(name || "")
      .replace(/\.[^.]*$/, "")
      .replace(/[-_ ]?(差异|需求|文档|rules?|diff)$/i, "")
      .trim();
  }

  /** 目标玩法没填时给一条**看得见**的提示，并可一键用文件名当玩法名 */
  function askForGame(file) {
    if (!alertBox) { hint.textContent = "先填目标玩法目录名"; gameInput.focus(); return; }
    var guess = gameFromFileName(file && file.name);
    alertBox.innerHTML =
      '<div class="alert"><span>先填「目标玩法」（例如：桐庐麻将）再上传——文件要存到 <code>xtemp/&lt;玩法&gt;/source/</code>。</span>' +
      (guess ? '<button class="btn" type="button" id="use-name">用「' + guess.replace(/[<>&]/g, "") + '」作为玩法名并上传</button>' : "") +
      "</div>";
    gameInput.focus();
    var btn = document.getElementById("use-name");
    if (btn) {
      btn.addEventListener("click", function () {
        gameInput.value = guess;
        clearAlert();
        uploadFile(pendingFile || file);
      });
    }
  }

  async function uploadFile(file) {
    if (!file) return;
    pendingFile = file;
    var target = (gameInput.value || "").trim();
    if (!target) { askForGame(file); return; }
    clearAlert();
    hint.textContent = "正在上传 " + file.name + " …";
    try {
      var res = await fetch("/api/xspec/intake/upload?game=" + encodeURIComponent(target), {
        method: "POST",
        headers: { "x-rule-studio": "1", "x-filename": encodeURIComponent(file.name), "content-type": "text/markdown" },
        body: file
      });
      var body = await res.json();
      if (!res.ok) {
        hint.textContent = "";
        if (alertBox) {
          alertBox.innerHTML = '<div class="alert"><span>上传失败：' +
            String(body.message || body.error || "未知错误").replace(/[<>&]/g, "") + "</span></div>";
        }
        return;
      }
      // 记住目标玩法，刷新后不丢
      var url = new URL(location.href);
      url.searchParams.set("game", target);
      location.href = url.toString();
    } catch (e) {
      hint.textContent = "上传失败：" + e.message;
    }
  }

  if (drop) {
    drop.addEventListener("click", function () { fileInput && fileInput.click(); });
    ["dragenter", "dragover"].forEach(function (t) {
      drop.addEventListener(t, function (ev) { ev.preventDefault(); drop.classList.add("hot"); });
    });
    ["dragleave", "drop"].forEach(function (t) {
      drop.addEventListener(t, function (ev) { ev.preventDefault(); drop.classList.remove("hot"); });
    });
    drop.addEventListener("drop", function (ev) {
      var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      uploadFile(f);
    });
  }
  if (fileInput) {
    fileInput.addEventListener("change", function () {
      uploadFile(fileInput.files && fileInput.files[0]);
    });
  }

  // 全页拖拽兜底：不拦的话，拖到上传区外面浏览器会把 md 直接打开（页面就"跳走"了，
  // 用户看到的就是「拖进去没反应」）。这里统一拦掉，并把它当成本页上传。
  ["dragover", "drop"].forEach(function (t) {
    window.addEventListener(t, function (ev) {
      ev.preventDefault();
    }, false);
  });
  window.addEventListener("drop", function (ev) {
    if (drop && drop.contains(ev.target)) return; // 上传区自己的 Drop 处理器负责
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) uploadFile(f);
  });

  /* ---------- 三项条件与勾选 ---------- */
  var chkGame = document.getElementById("chk-game");
  var chkSource = document.getElementById("chk-source");
  var chkBase = document.getElementById("chk-base");
  var baseSelect = document.getElementById("base-select");
  var baseChain = document.getElementById("base-chain");
  var nextBtn = document.getElementById("go-next");

  function setCheck(el, ok) {
    if (!el) return;
    el.classList.toggle("ok", !!ok);
    el.textContent = ok ? "✓" : "";
    el.setAttribute("aria-hidden", ok ? "false" : "true");
  }

  /** 三项条件是否都满足；同时刷新勾选与「下一步」可用性 */
  function updateChecks() {
    var okGame = !!(gameInput && gameInput.value.trim());
    var okSource = !!picked;
    var okBase = !!(baseSelect && baseSelect.value);
    setCheck(chkGame, okGame);
    setCheck(chkSource, okSource);
    setCheck(chkBase, okBase);
    if (nextBtn) nextBtn.disabled = !(okGame && okSource && okBase && !busy);
    if (hint) {
      hint.textContent = !okGame
        ? "先填目标玩法"
        : !okSource
          ? "再上传（或选中）一份变体差异文档"
          : !okBase
            ? "再选一个基线知识库"
            : "三项齐了，点右下「下一步」";
    }
    return okGame && okSource && okBase;
  }

  if (gameInput) gameInput.addEventListener("input", updateChecks);
  if (baseSelect) {
    baseSelect.addEventListener("change", function () {
      var opt = baseSelect.options[baseSelect.selectedIndex];
      if (baseChain && opt) baseChain.textContent = "展开顺序：" + (opt.getAttribute("data-chain") || opt.value);
      updateChecks();
    });
  }
  updateChecks();

  /* ---------- 下一步：建会话 + 写基线，然后进第 2 步 ---------- */
  var busy = false;
  if (nextBtn) {
    nextBtn.addEventListener("click", function () {
      if (!updateChecks() || busy) return;
      busy = true;
      nextBtn.disabled = true;
      var target = (gameInput.value || "").trim();
      if (hint) hint.textContent = "正在准备第 2 步…";

      // 已有会话时后端会返回 409，这里视为「继续用现有会话」，不当成失败
      postJson("/api/xspec/intake/session", { source_path: picked, target_game: target })
        .then(function (res) {
          if (res.ok) return true;
          if (res.body && res.body.error === "session_exists") return true;
          return Promise.reject(new Error((res.body && (res.body.message || res.body.error)) || "创建会话失败"));
        })
        .then(function () {
          return postJson("/api/xspec/intake/baseline", { path: baseSelect.value, target_game: target, confirm: true });
        })
        .then(function (res) {
          if (!res.ok) throw new Error((res.body && (res.body.message || res.body.error)) || "写入基线失败");
          location.href = "/intake/atoms?game=" + encodeURIComponent(target);
        })
        .catch(function (e) {
          busy = false;
          if (hint) hint.textContent = e.message;
          updateChecks();
        });
    });
  }

  // 选中原文后立刻刷新勾选
  var origMarkPicked = markPicked;
  markPicked = function (path) {
    origMarkPicked(path);
    updateChecks();
  };
  updateChecks();
})();
</script>
</body>
</html>`;
}
