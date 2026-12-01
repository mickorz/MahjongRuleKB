// /intake/<step> 页：需求分析五步向导（新建/切换工作区后的第一站）
//
// 零构建 vanilla：服务端算好五步状态（done/current/pending/locked）后整页渲染，
// 前端只负责当前步骤的数据加载与交互。
//
// 与参考站 bishuxiezuo 的区别（见 dev-docs/design/2026-11-30-需求分析页五步向导改造方案.md）：
// - 它单页切 step；我们每步一个 URL（可书签、可后退、刷新不丢）
// - 它进度存 localStorage；我们存服务端 <ws>/.rule-studio/intake.json（可审计）
// - 它的步骤条不可点击；我们的已完成步骤是链接
import type { IntakeStep, StepState } from "./intake-progress.ts";

export interface IntakePageOptions {
  localFonts?: boolean;
  step: IntakeStep;
  states: readonly StepState[];
  variant: string;
  /** 工作区里全部非基座变体（下拉可切换） */
  variants?: string[];
  workspaceName?: string;
}

function stepNo(step: IntakeStep): number {
  return ["upload", "analyze", "confirm", "requirements", "proposals"].indexOf(step) + 1;
}

/** 顶部步骤条：已完成=金色勾且可点，当前=金色实心，未开始=灰，锁定=不可点 */
function renderStepper(states: readonly StepState[], current: IntakeStep): string {
  return states
    .map((s, index) => {
      const isCurrent = s.step === current;
      const cls = `si${s.kind === "done" ? " done" : ""}${isCurrent ? " on" : ""}${s.kind === "locked" ? " locked" : ""}`;
      const badge = s.kind === "done" ? "✓" : String(index + 1);
      const bar = index < states.length - 1 ? `<span class="sbar${s.kind === "done" ? " done" : ""}"></span>` : "";
      const title = s.reason ? ` title="${s.reason}"` : "";
      const inner = `<span class="sno">${badge}</span><span class="st">${s.label}</span>${bar}`;
      return s.visitable
        ? `<a class="${cls}" href="/intake/${s.step}"${title}>${inner}</a>`
        : `<span class="${cls}" aria-disabled="true"${title}>${inner}</span>`;
    })
    .join("");
}

/** 窄屏分段进度条 + 「3 / 5 · 步骤名」 */
function renderPhoneStepper(states: readonly StepState[], current: IntakeStep): string {
  const index = states.findIndex((s) => s.step === current);
  const currentLabel = states[index]?.label ?? "";
  const bars = states.map((s, i) => `<i class="${i <= index ? "on" : ""}"></i>`).join("");
  return `<span class="plabel">${index + 1} / ${states.length} · ${currentLabel}</span><span class="pbar" aria-hidden="true">${bars}</span>`;
}

/** 底部导航：上一步 / 下一步（下一步仅在前置满足时可用） */
function renderFooter(states: readonly StepState[], current: IntakeStep): string {
  const index = states.findIndex((s) => s.step === current);
  const prev = index > 0 ? states[index - 1] : undefined;
  const next = index >= 0 && index < states.length - 1 ? states[index + 1] : undefined;
  const prevHtml = prev
    ? `<a class="btn" href="/intake/${prev.step}">← 上一步</a>`
    : `<a class="btn" href="/workspaces">← 工作区</a>`;
  const nextHtml = next
    ? next.visitable
      ? `<a class="btn gold" href="/intake/${next.step}">下一步 →</a>`
      : `<span class="btn gold" aria-disabled="true" title="${next.reason ?? ""}">下一步 →</span>`
    : `<a class="btn gold" href="/workbench">进入文档工作台 →</a>`;
  return prevHtml + nextHtml;
}

export function intakeHtml(options: IntakePageOptions): string {
  const { step, states, variant } = options;
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" />';
  const wsName = options.workspaceName ?? "";
  const currentState = states.find((s) => s.step === step);

  const bodyByStep: Record<IntakeStep, string> = {
    upload: `
      <div class="row" style="margin-bottom:14px">
        <label class="muted" for="variant">目标玩法</label>
        <select id="variant">${(options.variants ?? [variant])
          .map((v) => `<option value="${v}"${v === variant ? " selected" : ""}>${v}</option>`)
          .join("")}</select>
        <button class="btn" id="new-variant" type="button" style="padding:6px 12px">＋ 新建玩法</button>
        <span class="muted" id="new-variant-hint"></span>
      </div>
      <div class="drop" id="drop">
        <div class="big">拖拽 Markdown 到这里，或点击选择文件</div>
        <div class="small">只接受 .md，单文件不超过 5MB；不覆盖已有文件，每次导入生成新的 Change</div>
      </div>
      <input type="file" id="file" accept=".md,text/markdown" hidden />
      <div class="list" id="sources"></div>`,
    analyze: `
      <div class="row">
        <button class="btn gold" id="analyze">开始分析</button>
        <span class="muted" id="analyze-hint">会逐段调用模型，耗时约数十秒</span>
      </div>
      <div id="analysis" style="margin-top:16px"></div>
      <div id="progress" style="margin-top:14px"></div>
      <div id="detail" class="det"></div>`,
    confirm: `<div id="confirm-progress" class="muted" style="margin-bottom:10px"></div><div id="confirm-bulk" class="row" style="margin-bottom:14px;gap:8px"></div><div id="questions"></div>`,
    requirements: `<div id="reqs"></div>`,
    proposals: `<div id="plan"></div><div class="row" style="margin:16px 0">
        <button class="btn gold" id="generate">按确认结论生成提案</button>
        <span class="muted" id="generate-hint"></span>
      </div><div id="proposals"></div>`,
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="cache-control" content="no-store" />
<title>${currentState?.label ?? "需求分析"} - 规则知识库工作台</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #FEFCF8; color: #221D16; min-height: 100vh; font-family: "Noto Sans SC", -apple-system, "Segoe UI", sans-serif;
    display: flex; flex-direction: column; }

  /* 顶部：工作区 + 步骤条 */
  .top { border-bottom: 1px solid rgba(34,29,22,.10); padding: 0 32px; }
  .top-row { display: flex; align-items: center; gap: 14px; height: 52px; }
  .top-row a.back { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .top-row a.back:hover { text-decoration: underline; }
  .top-row .ws { font-weight: 600; font-size: 14px; }
  .top-row .vn { font-size: 12px; color: #938979; }

  .steps { display: flex; align-items: center; padding: 4px 0 14px; flex-wrap: wrap; gap: 0; }
  .si { display: flex; align-items: center; gap: 8px; color: #938979; text-decoration: none; font-size: 13px; }
  .si .sno { width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid rgba(34,29,22,.18);
    display: grid; place-items: center; font-size: 12px; font-weight: 600; flex: 0 0 auto; }
  .si .sbar { width: 40px; height: 1.5px; background: rgba(34,29,22,.15); margin: 0 14px; }
  .si.done { color: #5E5447; }
  .si.done .sno { border-color: #A8842E; background: #F1E9DA; color: #8C6C22; }
  .si.done .sbar.done { background: #D8C08A; }
  .si.on { color: #221D16; }
  .si.on .sno { border-color: #A8842E; background: #A8842E; color: #fff; }
  .si.locked { color: #B8AFA2; cursor: not-allowed; }
  .si.locked .sno { border-color: rgba(34,29,22,.10); }
  a.si:hover .st { text-decoration: underline; }

  .phone-steps { display: none; padding: 0 0 12px; }
  .phone-steps .plabel { font-size: 12px; color: #5E5447; }
  .phone-steps .pbar { display: flex; gap: 4px; margin-top: 6px; }
  .phone-steps .pbar i { flex: 1; height: 3px; border-radius: 999px; background: rgba(34,29,22,.12); }
  .phone-steps .pbar i.on { background: #A8842E; }

  /* 主体 */
  .main { flex: 1; }
  .wrap { max-width: 880px; margin: 0 auto; padding: 32px 32px 40px; width: 100%; }
  h1 { font-family: "Noto Serif SC", serif; font-size: 26px; font-weight: 600; }
  .sub { color: #5E5447; font-size: 13px; margin-top: 6px; }
  .hint { color: #938979; font-size: 12px; }

  .card { margin-top: 22px; border: 1px solid rgba(34,29,22,.10); border-radius: 10px; background: #fff; padding: 18px; }

  .drop { border: 1.5px dashed rgba(168,132,46,.45); border-radius: 9px; padding: 28px; text-align: center;
    cursor: pointer; transition: background .15s, border-color .15s; }
  .drop:hover, .drop.over { background: #F8F4EB; border-color: #A8842E; }
  .drop .big { font-size: 14px; color: #5E5447; }
  .drop .small { font-size: 12px; color: #938979; margin-top: 6px; }

  .btn { padding: 8px 16px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); background: #fff;
    cursor: pointer; font-size: 13px; color: inherit; font-family: inherit; text-decoration: none; display: inline-block; }
  .btn:hover { border-color: #A8842E; color: #8C6C22; }
  .btn.gold { background: #A8842E; border-color: #A8842E; color: #fff; }
  .btn.gold:hover { background: #8C6C22; color: #fff; }
  /* 普通按钮禁用：半透明灰，够表达"不可点" */
  .btn[aria-disabled="true"], .btn:disabled { opacity: .45; cursor: not-allowed; border-color: rgba(34,29,22,.18); color: #938979; }
  /* 金色按钮禁用：不能沿用上面的灰字 —— 灰字压在金底上再加半透明几乎看不见。
     改成浅米底 + 深一点的灰字，明确"存在但未解锁"。 */
  .btn.gold[aria-disabled="true"], .btn.gold:disabled {
    /* #7A7164 on #EDE6D8 ≈ 3.6:1，过 WCAG 3:1；#9A9184 只有 2.4:1 偏弱 */
    background: #EDE6D8; border-color: rgba(34,29,22,.12); color: #7A7164; opacity: 1;
  }
  /* 禁用态不响应 hover 变色（否则看着像可点） */
  .btn.gold[aria-disabled="true"]:hover, .btn.gold:disabled:hover {
    background: #EDE6D8; border-color: rgba(34,29,22,.12); color: #7A7164;
  }
  .btn[aria-disabled="true"]:hover, .btn:disabled:hover { border-color: rgba(34,29,22,.18); color: #938979; }

  .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .list { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
  .item { border: 1px solid rgba(34,29,22,.10); border-radius: 8px; padding: 9px 12px; font-size: 13px; }
  .item .path { font-family: ui-monospace, monospace; font-size: 11px; color: #7B7160; word-break: break-all; }
  .item .meta { color: #938979; font-size: 11px; margin-top: 3px; }
  .muted { color: #938979; font-size: 12px; }

  .stats { display: flex; gap: 22px; flex-wrap: wrap; }
  /* 第二步的结果详情：三段折叠面板 */
  .det { margin-top: 18px; }
  .det-sec { border: 1px solid rgba(34,29,22,.10); border-radius: 8px; margin-bottom: 10px; background: #fff; }
  .det-sec > summary { padding: 10px 14px; cursor: pointer; font-size: 13px; font-weight: 600; list-style: none; }
  .det-sec > summary::-webkit-details-marker { display: none; }
  .det-sec > summary::before { content: '▸'; margin-right: 8px; color: #938979; }
  .det-sec[open] > summary::before { content: '▾'; }
  .det-sec > .det-body { padding: 0 14px 12px; }
  .det-row { padding: 7px 0; border-top: 1px solid rgba(34,29,22,.06); font-size: 12.5px; line-height: 1.6; }
  .det-row:first-child { border-top: none; }
  .det-meta { color: #938979; font-size: 11px; font-family: ui-monospace, monospace; }
  .det-rej { color: #A34A3C; font-size: 11px; margin-top: 2px; }
  .det-q { padding: 8px 0; border-top: 1px solid rgba(34,29,22,.06); }
  .det-q:first-child { border-top: none; }
  .det-q .qt { font-size: 12.5px; margin-bottom: 4px; }
  .det-q .opt { display: inline-block; font-size: 11px; padding: 2px 8px; margin: 2px 4px 2px 0;
    border: 1px solid rgba(34,29,22,.12); border-radius: 999px; color: #5E5447; }
  .det-empty { color: #938979; font-size: 12px; padding: 6px 0; }
  .stat { font-size: 13px; color: #5E5447; }
  .stat b { font-size: 19px; color: #221D16; margin-right: 4px; }

  .q { border: 1px solid rgba(168,132,46,.35); border-left-width: 3px; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
  .q.done { border-color: rgba(34,29,22,.12); border-left-color: #4F7A54; background: #FAFAF7; }
  .q-title { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
  .q-opts { display: flex; flex-direction: column; gap: 6px; }
  .q-opt { text-align: left; padding: 7px 10px; border: 1px solid rgba(34,29,22,.12); border-radius: 7px;
    background: #fff; cursor: pointer; font-size: 12px; font-family: inherit; color: inherit; }
  .q-opt:hover { background: #F8F4EB; }
  .q-opt.on { border-color: #A8842E; background: #F1E9DA; }
  .q-opt .d { color: #7B7160; font-size: 11px; display: block; margin-top: 2px; }
  .q-actions { display: flex; gap: 8px; margin-top: 10px; align-items: center; flex-wrap: wrap; }
  /* 第 3 步：分组卡片 */
  .prog { height: 4px; background: rgba(34,29,22,.10); border-radius: 999px; margin-top: 8px; overflow: hidden; }
  .prog div { height: 100%; background: #A8842E; transition: width .2s; }
  .grp { border: 1px solid rgba(168,132,46,.35); border-left-width: 3px; border-radius: 8px; margin-bottom: 14px; overflow: hidden; }
  .grp-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px;
    padding: 10px 14px; background: #FAF6EC; border-bottom: 1px solid rgba(168,132,46,.22); }
  .grp-title { font-size: 13px; font-weight: 600; }
  .grp-count { font-size: 11px; color: #8C8272; }
  .grp-hint { padding: 8px 14px; font-size: 12px; color: #7B7160; border-bottom: 1px dashed rgba(34,29,22,.10); }
  .ri { padding: 10px 14px; border-bottom: 1px solid rgba(34,29,22,.07); }
  .ri:last-child { border-bottom: none; }
  .ri.done { background: #FBFAF6; }
  .ri-head { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
  .ri-text { font-size: 13px; }
  .ri-id { font-size: 11px; color: #B8AFA2; font-family: ui-monospace, monospace; flex-shrink: 0; }
  .ri-base { font-size: 11px; color: #8C8272; margin-top: 3px; }
  .ri-rec { font-size: 11px; color: #4F6E8C; margin-top: 4px; padding: 4px 8px;
    background: #F2F6FA; border-left: 2px solid #8FAEC9; border-radius: 0 4px 4px 0; }
  .ri-rec.weak { color: #8C8272; background: #F7F5F0; border-left-color: #C9BFA8; }
  .ri-ev { margin-top: 5px; font-size: 11px; color: #938979; }
  .ri-ev summary { cursor: pointer; }
  .ri-quote { margin-top: 5px; padding: 6px 8px; background: #F6F2E9; border-radius: 5px;
    font-family: ui-monospace, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-all; }
  .ri-acts { display: flex; gap: 6px; align-items: center; margin-top: 9px; flex-wrap: wrap; }
  .ri-acts-label { font-size: 11px; color: #B8AFA2; margin-right: 2px; }
  .opt { padding: 5px 11px; font-size: 12px; font-family: inherit; color: inherit; cursor: pointer;
    background: #fff; border: 1px solid rgba(34,29,22,.14); border-radius: 6px; }
  .opt:hover { background: #F8F4EB; }
  .opt.on { background: #F1E9DA; border-color: #A8842E; font-weight: 600; }
  .aux { padding: 3px 8px; font-size: 11px; font-family: inherit; color: #938979; cursor: pointer;
    background: transparent; border: 1px dashed rgba(34,29,22,.20); border-radius: 5px; }
  .aux:hover { color: #6B6255; border-color: rgba(34,29,22,.35); }
  .note { display: flex; gap: 8px; margin-top: 8px; }
  .note input { flex: 1; min-width: 0; padding: 6px 10px; font-size: 12px; font-family: inherit;
    color: inherit; background: #FEFCF8; border: 1px solid rgba(34,29,22,.18); border-radius: 6px; }
  .note input:focus { outline: none; border-color: #A8842E; }
  .note button { padding: 6px 12px; font-size: 12px; }
  .pill.warn { background: #FFF4E0; color: #9A6B1F; }

  .q-custom { display: flex; gap: 8px; margin-top: 8px; }
  .q-custom input { flex: 1; min-width: 0; padding: 6px 10px; font-size: 12px; font-family: inherit;
    color: inherit; background: #FEFCF8; border: 1px solid rgba(34,29,22,.18); border-radius: 7px; }
  .q-custom input:focus { outline: none; border-color: #A8842E; }
  .q-custom button { padding: 6px 12px; font-size: 12px; }
  .pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #F1E9DA; color: #8C6C22; }
  .pill.ok { background: #E8F0E8; color: #4F7A54; }

  .req { border-left: 2px solid rgba(34,29,22,.15); padding-left: 10px; font-size: 13px; margin-bottom: 12px; }
  .req .ev { font-size: 11px; color: #938979; margin-top: 3px; font-family: ui-monospace, monospace; }

  /* 底部固定导航 */
  .foot { border-top: 1px solid rgba(34,29,22,.10); background: #FEFCF8; padding: 12px 32px;
    display: flex; align-items: center; justify-content: space-between; gap: 12px; position: sticky; bottom: 0; }

  .toast { position: fixed; left: 50%; transform: translateX(-50%); bottom: 74px; opacity: 0; transition: opacity .2s;
    background: #221D16; color: #FEFCF8; font-size: 13px; padding: 10px 20px; border-radius: 999px; z-index: 100; pointer-events: none; }
  .toast.show { opacity: 1; }
  .empty { padding: 22px; text-align: center; color: #938979; font-size: 13px; }
  select { padding: 6px 10px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); font-size: 13px; font-family: inherit; }

  @media (max-width: 720px) {
    .steps { display: none; }
    .phone-steps { display: block; }
    .top { padding: 0 18px; }
    .wrap { padding: 22px 18px 32px; }
    .foot { padding: 10px 18px; }
  }
</style>
</head>
<body>
<header class="top">
  <div class="top-row">
    <a class="back" href="/workspaces">← 工作区</a>
    <span class="ws">${wsName || "需求分析"}</span>
    <span class="vn">${variant}</span>
  </div>
  <nav class="steps" aria-label="需求分析步骤">${renderStepper(states, step)}</nav>
  <div class="phone-steps" aria-hidden="true">${renderPhoneStepper(states, step)}</div>
</header>

<main class="main">
  <div class="wrap">
    <h1>${stepNo(step)}. ${currentState?.label ?? ""}</h1>
    <p class="sub" id="step-sub">${stepSubtitle(step)}</p>
    <div class="card">${bodyByStep[step]}</div>
  </div>
</main>

<footer class="foot">
  ${renderFooter(states, step)}
</footer>
<div class="toast" id="toast"></div>
<script>
(function () {
  var STEP = ${JSON.stringify(step)};
  var VARIANT = ${JSON.stringify(variant)};
  var state = { sources: [], extraction: null };
  var el = function (id) { return document.getElementById(id); };
  var toastTimer = null;
  function toast(msg) {
    var t = el("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }
  function api(url, body) {
    var opts = body === undefined ? {} : {
      method: "POST",
      headers: { "content-type": "application/json", "X-Rule-Studio": "1" },
      body: JSON.stringify(body || {}),
    };
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
    });
  }
  // ── 字段格式化：契约里是枚举与 0-1 小数，界面要说人话 ──
  var CATEGORY_LABEL = {
    rule: "判定", config: "配置", formula: "公式",
    settlement: "结算", timing: "时序", ui: "界面",
  };
  var INTENT_LABEL = {
    inherit: "沿用基座", modify: "修改基座", add: "新增规则",
    not_applicable: "本玩法不适用", unknown: "待判定",
  };
  var INTENT_HINT = {
    inherit: "与杭州一致，不需要改动",
    modify: "改变了杭州已有规则",
    add: "杭州没有这条规则",
    not_applicable: "本玩法没有这个机制",
    unknown: "提取时无法判断，会在第 3 步问你",
  };
  /**
   * AI 鉴定率（契约字段 confidence）：0-1 小数对人没有意义，改成分档 + 百分比 + 颜色。
   * <50% 的条目一定会进第 3 步的待确认列表（契约里强制 change_intent=unknown）。
   */
  var confidenceHtml = function (c) {
    if (typeof c !== "number") return "";
    var pct = Math.round(c * 100);
    var level = c >= 0.8 ? "高" : c >= 0.5 ? "中" : "低";
    var color = c >= 0.8 ? "#4F7A54" : c >= 0.5 ? "#8C6C22" : "#A34A3C";
    var extra = c < 0.5 ? "（需确认）" : "";
    return '<span style="color:' + color + '" title="AI 对自己这条提取结果的把握程度">AI鉴定率 ' + level + " " + pct + "%" + extra + "</span>";
  };
  /**
   * 元信息行：ID · 类型 · 变更意图 · AI鉴定率 · 基座卡 · 证据位置
   * 变更意图用中文 + title 解释；unknown 直接写成「待判定」并说明原因。
   */
  var metaHtml = function (r, loc) {
    var parts = [];
    parts.push(r.requirement_id);
    parts.push(CATEGORY_LABEL[r.category] || r.category || "未知类型");
    var intent = r.change_intent || "unknown";
    parts.push(
      '<span title="' + (INTENT_HINT[intent] || "") + '">' + (INTENT_LABEL[intent] || intent) + "</span>",
    );
    if (r.base_rule_refs && r.base_rule_refs.length) parts.push("基座 " + r.base_rule_refs[0]);
    var out = parts.join(" · ");
    var conf = confidenceHtml(r.confidence);
    if (conf) out += " · " + conf;
    if (loc) out += " · " + loc;
    return out;
  };

  // HTML 属性转义：输入框回填用人写的文本，不能用 URL 编码
  function escAttr(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // 选项文案改过一轮（沿用杭州 → 不要修改规则，沿用基座规则 等）。
  // 已存的老答案按这张表升级后再回显，否则会被当成「自定义输入」，
  // 输入框里出现一句旧的选项文案。
  var LEGACY_CHOICE = {
    "沿用杭州": "不要修改规则，沿用基座规则",
    "修改杭州": "覆盖基座规则",
    "新增规则": "新增变体玩法规则",
    "本玩法不适用": "玩法规则有误，不纳入当前变体",
  };
  function upgradeChoice(v) { return LEGACY_CHOICE[v] || v; }

  // 答案键：与 intake-progress.ts 的 answerKeyOf 同规则
  function answerKeyOf(q, index) {
    var first = (q.requirement_ids || [])[0];
    if (first) return first;
    var text = String(q.question || "").slice(0, 24);
    return text ? "q:" + text : "idx:" + index;
  }

  function markAnswered(key, label, skipped) {
    return api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/answer", {
      key: key, choice: skipped ? "" : label, skipped: !!skipped,
    }).then(function (res) {
      if (!res.ok) { toast("保存失败：" + (res.data.message || res.data.error || res.status)); return false; }
      toast(skipped ? "已跳过该问题" : "已记录：" + label);
      return true;
    });
  }

  // ── 变体切换与新建（第 1 步的玩法下拉） ──
  var variantSelect = el("variant");
  if (variantSelect) {
    variantSelect.addEventListener("change", function () {
      // 换玩法 = 换一整套数据，直接重载到第一步
      location.href = "/intake/upload?v=" + encodeURIComponent(variantSelect.value);
    });
  }
  var newVariantBtn = el("new-variant");
  if (newVariantBtn) {
    newVariantBtn.addEventListener("click", function () {
      var name = prompt("新玩法目录名（小写英文，如 tonglu / chunan / shaoxing）：");
      if (!name) return;
      name = name.trim().toLowerCase();
      if (!/^[a-z][a-z0-9-]*$/.test(name)) { toast("只能用小写字母、数字、连字符，且字母开头"); return; }
      newVariantBtn.disabled = true;
      api("/api/workspaces/variant", { variant: name }).then(function (res) {
        newVariantBtn.disabled = false;
        if (!res.ok) {
          toast("新建玩法失败：" + (res.data.message || res.data.error || res.status));
          return;
        }
        toast("已创建玩法 " + name + "（继承杭州基座 " + res.data.base_version + "）");
        location.href = "/intake/upload?v=" + encodeURIComponent(name);
      }).catch(function (e) { newVariantBtn.disabled = false; toast("新建玩法失败：" + e.message); });
    });
  }

  // ── 第 1 步：上传 ──
  if (STEP === "upload") {
    // 上传后刷新回来时给提示（刷新会清掉 toast，所以用 URL 参数带回）
    var uploadedName = new URLSearchParams(location.search).get("uploaded");
    if (uploadedName) {
      setTimeout(function () { toast("已导入 " + uploadedName + "，可以点「下一步」了"); }, 200);
    }
    var drop = el("drop");
    var fileInput = el("file");
    var loadSources = function () {
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/sources").then(function (res) {
        state.sources = (res.data.files || []);
        var box = el("sources");
        if (!state.sources.length) { box.innerHTML = '<p class="empty">还没有导入资料</p>'; return; }
        box.innerHTML = state.sources.map(function (f) {
          return '<div class="item"><div>' + f.name + '</div><div class="path">' + f.path + "</div>" +
            '<div class="meta">' + Math.round(f.bytes / 1024) + " KB</div></div>";
        }).join("");
      });
    };
    var upload = function (file) {
      if (!/\\.md$/i.test(file.name)) { toast("只接受 .md 文件"); return; }
      if (file.size > 5 * 1024 * 1024) { toast("文件超过 5MB"); return; }
      fetch("/api/variant/" + encodeURIComponent(VARIANT) + "/intake?filename=" + encodeURIComponent(file.name), {
        method: "POST",
        headers: { "content-type": "text/markdown; charset=utf-8", "X-Rule-Studio": "1" },
        body: file,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (res) {
        if (!res.ok) { toast("导入失败：" + (res.data.message || res.data.error || "未知错误")); return; }
        // 服务端要重算 stepper 与「下一步」可用性，必须刷新一次；
        // 只 loadSources() 只更新文件列表，按钮状态是服务端渲染的，不会变。
        var q = "?v=" + encodeURIComponent(VARIANT) + "&uploaded=" + encodeURIComponent(file.name);
        location.href = "/intake/upload" + q;
      }).catch(function (e) { toast("导入失败：" + e.message); });
    };
    if (drop) {
      drop.addEventListener("click", function () { fileInput.click(); });
      drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
      drop.addEventListener("drop", function (e) {
        e.preventDefault(); drop.classList.remove("over");
        var f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) upload(f);
      });
    }
    if (fileInput) fileInput.addEventListener("change", function () {
      var f = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (f) upload(f);
    });
    loadSources();
  }

  // ── 第 2 步：分析 ──
  if (STEP === "analyze") {
    var renderSummary = function (d) {
      el("analysis").innerHTML =
        '<div class="stats">' +
          '<span class="stat"><b>' + d.requirements + '</b>原子需求</span>' +
          '<span class="stat"><b>' + d.questions + '</b>待确认</span>' +
          '<span class="stat"><b>' + d.rejected + '</b>被拒</span>' +
          '<span class="stat"><b>' + d.chunks.processed + '/' + d.chunks.total + '</b>处理段落</span>' +
        "</div>" +
        '<p class="muted" style="margin-top:8px">模型：' + d.model + " · 结果已保存</p>";
    };
    /**
     * 渲染三类明细：原子需求、待确认、被拒。
     * 第二步只做展示（不在这里回答问题），回答在第三步。
     */
    var renderDetail = function (data) {
      var box = el("detail");
      if (!box) return;
      var reqs = (data.batch && data.batch.requirements) || [];
      var questions = data.questions || [];
      var rejected = data.rejected || [];

      var reqRows = reqs.map(function (r) {
        var ev = r.evidence_anchor || {};
        var loc = (ev.heading_path || []).join(" > ") + (ev.line_range ? " L" + ev.line_range[0] + "-" + ev.line_range[1] : "");
        return '<div class="det-row"><div>' + r.statement + "</div>" +
          '<div class="det-meta">' + metaHtml(r, loc) + "</div></div>";
      }).join("") || '<div class="det-empty">没有提取到需求</div>';

      var qRows = questions.map(function (q) {
        var opts = (q.options || []).map(function (o) { return '<span class="opt">' + o.label + "</span>"; }).join("");
        return '<div class="det-q"><div class="qt">' + (q.header ? "【" + q.header + "】" : "") + q.question + "</div>" +
          (opts ? "<div>" + opts + "</div>" : "") +
          (q.requirement_ids && q.requirement_ids.length ? '<div class="det-meta">关联 ' + q.requirement_ids.join("、") + "</div>" : "") +
          "</div>";
      }).join("") || '<div class="det-empty">没有问题需要确认</div>';

      var rejRows = rejected.map(function (r) {
        return '<div class="det-row"><div>' + (r.statement || "（无陈述）") + "</div>" +
          '<div class="det-rej">被拒原因：' + (r.reason || "") + "</div></div>";
      }).join("") || '<div class="det-empty">没有被拒条目</div>';

      box.innerHTML =
        '<details class="det-sec" open><summary>原子需求（' + reqs.length + '）</summary><div class="det-body">' + reqRows + "</div></details>" +
        '<details class="det-sec"' + (questions.length > 0 ? " open" : "") + '><summary>待确认（' + questions.length + '）</summary><div class="det-body">' + qRows + "</div></details>" +
        '<details class="det-sec"' + (rejected.length > 0 ? " open" : "") + '><summary>被拒（' + rejected.length + '）</summary><div class="det-body">' + rejRows + "</div></details>";
    };

    var loadExisting = function () {
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
        if (!res.ok) return;
        var d = res.data;
        var reqs = (d.batch && d.batch.requirements) || [];
        renderSummary({
          requirements: reqs.length,
          questions: (d.questions || []).length,
          rejected: (d.rejected || []).length,
          chunks: { processed: (d.candidateChunks || []).length || 1, total: (d.candidateChunks || []).length || 1 },
          model: d.model || "（上次分析结果）",
        });
        // 展示明细：需求 / 待确认 / 被拒
        renderDetail(d);
      });
    };
    // ── 进度日志：时间戳 + 一行一条，自动滚到末尾 ──
    var progressLines = [];
    var pushLog = function (text, kind) {
      var el2 = el("progress");
      if (!el2) return;
      var t = new Date();
      var pad = function (n) { return String(n).padStart(2, "0"); };
      var stamp = pad(t.getHours()) + ":" + pad(t.getMinutes()) + ":" + pad(t.getSeconds());
      var color = kind === "err" ? "#A34A3C" : kind === "ok" ? "#4F7A54" : "#5E5447";
      // 多行文本：首行带时间戳，后续行缩进对齐
      var lines = String(text).split(String.fromCharCode(10));
      var html = "";
      lines.forEach(function (line, i) {
        var prefix = i === 0 ? '<span style="color:#938979">[' + stamp + "]</span> " : '<span style="color:#B8AFA2">          </span>';
        html += '<div style="color:' + color + '">' + prefix + line + "</div>";
      });
      progressLines.push(html);
      if (progressLines.length > 400) progressLines.shift();
      el2.innerHTML =
        '<div class="muted" style="margin-bottom:6px">处理日志</div>' +
        '<div id="progress-log" style="max-height:260px;overflow:auto;background:#FAF8F3;border:1px solid rgba(34,29,22,.10);' +
        'border-radius:7px;padding:8px 10px;font:12px/1.7 ui-monospace,monospace">' + progressLines.join("") + "</div>";
      var log = document.getElementById("progress-log");
      if (log) log.scrollTop = log.scrollHeight;
    };

    el("analyze").addEventListener("click", async function () {
      var btn = el("analyze");
      btn.disabled = true;
      el("analysis").innerHTML = "";
      progressLines = [];
      var pc = el("progress");
      if (pc) pc.innerHTML = "";
      el("analyze-hint").textContent = "分析中…";

      try {
        var srcRes = await api("/api/variant/" + encodeURIComponent(VARIANT) + "/sources");
        var files = (srcRes.data.files) || [];
        if (!files.length) {
          btn.disabled = false;
          el("analyze-hint").textContent = "";
          toast("先回到第 1 步导入资料");
          return;
        }
        var first = files[0];
        var m = /^CHG-(\d{3})-/.exec(first.name);
        var changeId = m ? "CHG-" + m[1] : "CHG-001";

        var res = await fetch("/api/variant/" + encodeURIComponent(VARIANT) + "/extract/stream", {
          method: "POST",
          headers: { "content-type": "application/json", "X-Rule-Studio": "1" },
          body: JSON.stringify({ change_id: changeId, source_path: first.path, source_record_id: "SRC-000001" }),
        });
        if (!res.ok || !res.body) {
          var errData = await res.json().catch(function () { return {}; });
          throw new Error(errData.message || errData.error || ("HTTP " + res.status));
        }

        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buffer = "";
        var SEP = String.fromCharCode(10, 10);
        var finalResult = null;
        for (;;) {
          var piece = await reader.read();
          if (piece.done) break;
          buffer += decoder.decode(piece.value, { stream: true });
          var cut = buffer.indexOf(SEP);
          while (cut >= 0) {
            var frame = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            cut = buffer.indexOf(SEP);
            if (frame.indexOf("data:") !== 0) continue;
            var evt;
            try { evt = JSON.parse(frame.slice(5).trim()); } catch (e2) { continue; }
            if (evt.type === "start") {
              pushLog("模型 " + evt.model + " · " + evt.chunks + " 段 · " + Math.round(evt.bytes / 1024) + " KB");
              if (evt.warning) pushLog("⚠ " + evt.warning, "err");
            } else if (evt.type === "chunk_start") {
              var where = (evt.headingPath || []).join(" > ") || "（无标题）";
              pushLog("第 " + (evt.index + 1) + "/" + evt.total + " 段：" + where + "（" + evt.chars + " 字符）");
              if (evt.preview) {
                pushLog("原文：" + evt.preview + (evt.chars > 200 ? " …" : ""));
              }
              if (evt.candidates && evt.candidates.length) {
                var candLines = ["候选基座卡（" + evt.candidates.length + " 张，供模型判断这条改的是哪张卡）："];
                evt.candidates.forEach(function (c, i) {
                  candLines.push("  " + (i + 1) + ". " + (c.name || "（无名称）") + "  [" + c.id + "]");
                });
                pushLog(candLines.join(String.fromCharCode(10)));
              }
            } else if (evt.type === "chunk_done") {
              var doneLines = ["完成：+" + evt.requirements + " 条需求（模型返回 " + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）"];
              if (evt.items && evt.items.length) {
                evt.items.forEach(function (stmt, i) {
                  doneLines.push("  " + (i + 1) + ". " + stmt);
                });
                if (evt.requirements > evt.items.length) {
                  doneLines.push("  …（另有 " + (evt.requirements - evt.items.length) + " 条未在此展开）");
                }
              }
              pushLog(doneLines.join(String.fromCharCode(10)), "ok");
            } else if (evt.type === "chunk_error") {
              pushLog("　失败：" + evt.message + "（" + evt.ms + " ms）", "err");
            } else if (evt.type === "assembling") {
              pushLog("已收集 " + evt.totalItems + " 条原始条目，开始装配与校验");
            } else if (evt.type === "done") {
              pushLog("装配完成：" + evt.requirements + " 条需求 · " + evt.questions + " 个问题 · " + evt.rejected + " 条被拒", "ok");
            } else if (evt.type === "result") {
              finalResult = evt;
            } else if (evt.type === "error") {
              pushLog("错误：" + evt.message, "err");
              throw new Error(evt.message);
            }
          }
        }

        btn.disabled = false;
        if (!finalResult) throw new Error("流结束但没有拿到汇总结果");
        el("analyze-hint").textContent = "分析完成，可以进入下一步";
        pushLog("全部完成，结果已保存", "ok");
        renderSummary(finalResult);
        // 详情要完整数据（含 rejected / evidence_anchor），重新拉一次
        loadExisting();
      } catch (e) {
        var b2 = el("analyze");
        if (b2) b2.disabled = false;
        el("analyze-hint").textContent = "";
        pushLog("分析失败：" + e.message, "err");
        toast("分析失败：" + e.message);
      }
    });
    loadExisting();
  }

  // ── 第 3 步：确认问题 ──
  //
  // 界面结构：按原文段落分组的卡片，卡片内每条需求独立决策。
  // 动作由按钮决定（不再从自然语言里猜），文字只作补充说明。
  if (STEP === "confirm") {
    var confirmQuestions = [];
    var confirmAnswers = {};
    var confirmReqs = {};
    var ruleTitles = {};

    // 四个主选项：label 只用于回显，action 才是事实源
    var MAIN_OPTIONS = [
      { action: "inherit", label: "沿用杭州现有规则", short: "沿用", desc: "与杭州完全一致，不改动" },
      { action: "modify", label: "修改杭州现有规则", short: "修改", desc: "改了条件、数值或结果" },
      { action: "add", label: "新增本玩法规则", short: "新增", desc: "杭州没有这项规则" },
      { action: "not_applicable", label: "本玩法不采用这项规则", short: "不采用", desc: "本玩法不启用这项机制" },
    ];
    // 补充说明输入框的提示，按动作变化
    var NOTE_HINT = {
      modify: "请说明与杭州相比具体修改了什么（例如：底分改为 2）",
      add: "请补充新增玩法的规则说明（留空则生成待补骨架）",
      not_applicable: "请说明不采用的原因",
      rewrite: "请指出错误位置及正确内容",
    };

    var keyOf = function (q, index) { return answerKeyOf(q, index); };
    var answerOf = function (q, index) {
      var ans = confirmAnswers[keyOf(q, index)];
      if (!ans) return null;
      // 旧答案没有 action，按 choice 文案推断一次（只影响回显）
      if (!ans.action) {
        ans = Object.assign({}, ans, { action: legacyAction(ans.choice, ans.skipped) });
      }
      return ans;
    };

    /** 旧数据兜底：文案 → 动作（与 intake-proposals.ts 的映射保持一致） */
    function legacyAction(choice, skipped) {
      if (skipped) return "pending";
      var c = String(choice || "").trim();
      var map = {
        "沿用杭州": "inherit",
        "修改杭州": "modify",
        "新增规则": "add",
        "本玩法不适用": "not_applicable",
        "沿用杭州现有规则": "inherit",
        "修改杭州现有规则": "modify",
        "新增本玩法规则": "add",
        "本玩法不采用这项规则": "not_applicable",
        "新增变体玩法规则": "add",
        "覆盖基座规则": "modify",
        "不要修改规则，沿用基座规则": "inherit",
        "玩法规则有误，不纳入当前变体": "not_applicable",
        "原文有误，需要修正": "rewrite",
        "暂不判断": "pending",
      };
      if (map[c]) return map[c];
      if (c.indexOf("不要修改") >= 0 || c.indexOf("沿用") >= 0) return "inherit";
      if (c.indexOf("覆盖") >= 0 || c.indexOf("修改") >= 0) return "modify";
      if (c.indexOf("新增") >= 0) return "add";
      if (c.indexOf("不适用") >= 0 || c.indexOf("不纳入") >= 0) return "not_applicable";
      return "pending";
    }

    /** 分组：同 group.key 的问题合成一张卡片 */
    var groupedQuestions = function () {
      var groups = [];
      var index = {};
      confirmQuestions.forEach(function (q, qi) {
        var g = q.group || { key: "misc", title: "待确认", heading_path: [], line_range: [0, 0], size: 1 };
        if (index[g.key] === undefined) {
          index[g.key] = groups.length;
          groups.push({ meta: g, items: [] });
        }
        groups[index[g.key]].items.push({ q: q, index: qi });
      });
      return groups;
    };

    var answeredCount = function () {
      var n = 0;
      confirmQuestions.forEach(function (q, qi) { if (confirmAnswers[keyOf(q, qi)]) n++; });
      return n;
    };

    var syncFooterNext = function () {
      var btn = document.querySelector(".foot .btn.gold");
      if (!btn) return;
      var total = confirmQuestions.length;
      var answered = answeredCount();
      if (total === 0 || answered >= total) {
        if (btn.tagName !== "A") {
          var link = document.createElement("a");
          link.className = "btn gold";
          link.href = "/intake/requirements?v=" + encodeURIComponent(VARIANT);
          link.textContent = "下一步 →";
          btn.replaceWith(link);
        }
      } else {
        var label = total === 0 ? "待加载" : "还有 " + (total - answered) + " 项待确认";
        if (btn.tagName === "A") {
          var sp = document.createElement("span");
          sp.className = "btn gold";
          sp.setAttribute("aria-disabled", "true");
          sp.title = label;
          sp.textContent = label;
          btn.replaceWith(sp);
        } else {
          btn.textContent = label;
          btn.title = label;
        }
      }
    };

    var renderProgress = function () {
      var box = el("confirm-progress");
      if (!box) return;
      var total = confirmQuestions.length;
      var answered = answeredCount();
      if (total === 0) { box.textContent = ""; return; }
      var groups = groupedQuestions().length;
      var pct = Math.round((answered / total) * 100);
      box.innerHTML =
        "已确认 <b>" + answered + "</b> / " + total + " 项，共 " + groups + " 组" +
        (answered >= total
          ? ' <span class="pill ok">全部确认完，可以进入下一步</span>'
          : "（逐项选完才能进入下一步）") +
        '<div class="prog"><div style="width:' + pct + '%"></div></div>';
    };

    /** 单条需求的渲染 */
    var itemHtml = function (q, qi) {
      var key = keyOf(q, qi);
      var ans = answerOf(q, qi);
      var req = (q.requirement_ids || []).map(function (id) { return confirmReqs[id]; }).filter(Boolean)[0];
      var statement = req ? req.statement : q.question;
      var reqId = req ? req.requirement_id : (q.requirement_ids || [])[0] || "";
      // 配置类看 base_config_refs，其余看 base_rule_refs：两类不混用
      var isConfig = req && req.category === "config";
      var refs = req ? (isConfig ? (req.base_config_refs || []) : (req.base_rule_refs || [])) : [];
      if (isConfig && !refs.length && req && req.base_rule_refs && req.base_rule_refs.length) {
        // 提取阶段误填到规则卡上的配置 ID：界面不采信，提示未定义
        refs = [];
      }
      var baseText = refs.length
        ? refs.map(function (r) {
            var info = ruleTitles[r];
            if (!info) return r;
            var v = info.kind === "config" && info.value !== undefined ? " = " + JSON.stringify(info.value) : "";
            return info.name + v + "（" + r + "）";
          }).join("、")
        : (isConfig ? "杭州未定义该配置项" : "杭州没有对应规则");
      var ev = req && req.evidence_anchor ? req.evidence_anchor : null;
      var evText = ev
        ? (ev.heading_path || []).join(" > ") + (ev.line_range ? " · 第 " + ev.line_range[0] + "-" + ev.line_range[1] + " 行" : "")
        : "";
      var excerpt = ev && ev.excerpt ? ev.excerpt : "";

      var picked = ans ? ans.action : "";
      var opts = MAIN_OPTIONS.map(function (o) {
        var on = picked === o.action ? " on" : "";
        return '<button class="opt' + on + '" data-act="' + o.action + '" data-key="' + encodeURIComponent(key) + '" title="' + o.desc + '">' + o.short + "</button>";
      }).join("");

      var noteHint = NOTE_HINT[picked] || "";
      var noteVal = ans && ans.note ? ans.note : "";
      var noteRow = noteHint
        ? '<div class="note"><input type="text" data-note="' + encodeURIComponent(key) + '" maxlength="500" placeholder="' + noteHint + '" value="' + escAttr(noteVal) + '">' +
          '<button class="btn" data-note-ok="' + encodeURIComponent(key) + '">保存说明</button></div>'
        : "";

      var aux = "";
      if (picked === "rewrite" || picked === "pending") {
        var auxLabel = picked === "rewrite" ? "原文有误" : "暂不判断";
        aux = '<span class="pill warn">' + auxLabel + "</span>";
      }

      // AI 建议：只展示，不预选。判断不了就没有这一行。
      var rec = q.recommendation;
      var recRow = "";
      if (rec) {
        var recLabel = { inherit: "沿用", modify: "修改", add: "新增", not_applicable: "不采用" }[rec.action] || rec.action;
        var weak = rec.confidence < 0.5;
        recRow = '<div class="ri-rec' + (weak ? " weak" : "") + '">' +
          "AI 建议：<b>" + recLabel + "</b> · " + rec.reason +
          (weak ? ' <span class="pill warn">把握不大</span>' : "") +
          "</div>";
      }

      return '<div class="ri' + (picked ? " done" : "") + '" data-key="' + encodeURIComponent(key) + '">' +
        '<div class="ri-head"><span class="ri-text">' + statement + "</span>" +
        '<span class="ri-id">' + reqId + "</span></div>" +
        '<div class="ri-base">杭州基座：' + baseText + "</div>" +
        recRow +
        (evText ? '<details class="ri-ev"><summary>原文证据</summary><div>' + evText + "</div>" +
          (excerpt ? '<div class="ri-quote">' + escAttr(excerpt.slice(0, 300)) + "</div>" : "") + "</details>" : "") +
        '<div class="ri-acts"><span class="ri-acts-label">处理方式</span>' + opts +
          '<button class="aux" data-act="rewrite" data-key="' + encodeURIComponent(key) + '">原文有误</button>' +
          '<button class="aux" data-act="pending" data-key="' + encodeURIComponent(key) + '">暂不判断</button>' +
          aux + "</div>" +
        noteRow +
        "</div>";
    };

    var renderAll = function () {
      var box = el("questions");
      if (!box) return;
      if (!confirmQuestions.length) {
        box.innerHTML = '<p class="empty">没有问题需要确认，可以直接进入下一步</p>';
        renderProgress();
        syncFooterNext();
        return;
      }
      box.innerHTML = groupedQuestions().map(function (g) {
        var confirmed = g.items.filter(function (it) { return confirmAnswers[keyOf(it.q, it.index)]; }).length;
        var hint = g.meta.title.indexOf("找不到") >= 0
          ? "AI 无法确定这些需求对应杭州的哪张卡，请逐项指定。"
          : g.meta.title.indexOf("是否纳入") >= 0
            ? "这段原文没有提取出原子需求，请确认是否纳入本次玩法。"
            : "AI 从这段原文识别出 " + g.meta.size + " 项，请逐项确认与杭州基座的关系。";
        return '<div class="grp">' +
          '<div class="grp-head"><span class="grp-title">' + g.meta.title + "</span>" +
          '<span class="grp-count">' + g.items.length + " 项 · 已确认 " + confirmed + "</span></div>" +
          '<div class="grp-hint">' + hint + "</div>" +
          g.items.map(function (it) { return itemHtml(it.q, it.index); }).join("") +
          "</div>";
      }).join("");
      renderProgress();
      syncFooterNext();
    };

    /** 保存一条决策 */
    var saveAnswer = function (key, action, choice, note, skipped) {
      return api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/answer", {
        key: key,
        action: action,
        choice: choice || "",
        note: note || "",
        skipped: !!skipped,
      }).then(function (res) {
        if (!res.ok) {
          toast("保存失败：" + (res.data.message || res.data.error || res.status));
          return false;
        }
        return true;
      });
    };

    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      var box = el("questions");
      if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成第 2 步</p>'; return; }
      confirmQuestions = res.data.questions || [];
      confirmAnswers = res.data.answers || {};
      ruleTitles = res.data.base_rule_titles || {};
      (res.data.batch && res.data.batch.requirements || []).forEach(function (r) { confirmReqs[r.requirement_id] = r; });

      renderAll();

      box.addEventListener("click", function (e) {
        var target = e.target.closest("button[data-act]");
        if (target) {
          var key = decodeURIComponent(target.getAttribute("data-key"));
          var action = target.getAttribute("data-act");
          var opt = null;
          MAIN_OPTIONS.forEach(function (o) { if (o.action === action) opt = o; });
          var label = opt ? opt.label : action === "rewrite" ? "原文有误，需要修正" : "暂不判断";
          var prev = confirmAnswers[key];
          var note = prev && prev.note ? prev.note : "";
          // 换成需要说明的动作时清空旧说明，避免「沿用」的说明留在「新增」上
          if (prev && prev.action !== action) note = "";
          saveAnswer(key, action, label, note, action === "pending").then(function (ok) {
            if (!ok) return;
            confirmAnswers[key] = { action: action, choice: label, note: note, skipped: action === "pending" };
            renderAll();
          });
          return;
        }
        var ok = e.target.closest("button[data-note-ok]");
        if (ok) {
          var nk = decodeURIComponent(ok.getAttribute("data-note-ok"));
          var input = box.querySelector('[data-note="' + encodeURIComponent(nk) + '"]');
          var val = input ? String(input.value || "").trim() : "";
          var cur = confirmAnswers[nk] || {};
          saveAnswer(nk, cur.action, cur.choice, val, cur.action === "pending").then(function (good) {
            if (!good) return;
            confirmAnswers[nk] = Object.assign({}, cur, { note: val });
            toast("说明已保存");
            renderAll();
          });
        }
      });

      box.addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        var input = e.target.closest("[data-note]");
        if (!input) return;
        e.preventDefault();
        var nk = decodeURIComponent(input.getAttribute("data-note"));
        var btn = box.querySelector('[data-note-ok="' + encodeURIComponent(nk) + '"]');
        if (btn) btn.click();
      });
    }).catch(function (e) { toast("加载失败：" + e.message); });
  }

  // ── 第 4 步：需求清单 ──
  if (STEP === "requirements") {
    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      var box = el("reqs");
      if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成第 2 步</p>'; return; }
      var reqs = (res.data.batch && res.data.batch.requirements) || [];
      if (!reqs.length) { box.innerHTML = '<p class="empty">没有提取到需求</p>'; return; }
      box.innerHTML = reqs.map(function (r) {
        var ev = r.evidence_anchor || {};
        var loc = (ev.heading_path || []).join(" > ") + (ev.line_range ? " L" + ev.line_range[0] + "-" + ev.line_range[1] : "");
        return '<div class="req"><div>' + r.statement + "</div>" +
          '<div class="ev">' + metaHtml(r, loc) + "</div></div>";
      }).join("");
    }).catch(function (e) { toast("加载失败：" + e.message); });
  }

  // ── 第 5 步：提案 ──
  if (STEP === "proposals") {
    var loadProposals = function () {
      api("/api/proposals").then(function (res) {
        var box = el("proposals");
        var list = (res.data.proposals || []).filter(function (p) {
          return p.target_variant === VARIANT && (p.status === "ready" || p.status === "approved" || p.status === "applied");
        });
        if (!list.length) {
          box.innerHTML = '<p class="empty">还没有生成过提案。先看下方「生成计划」——确认结论里需要新提案的条目会列在那里，点「生成提案」即可。</p>';
          return;
        }
        box.innerHTML = list.map(function (p) {
          var action = p.status === "ready"
            ? '<button class="btn" data-approve="' + p.id + '" style="padding:4px 12px;font-size:12px">批准</button>' +
              '<button class="btn" data-edit="' + p.id + '" style="padding:4px 12px;font-size:12px">编辑正文</button>'
            : p.status === "approved"
              ? '<button class="btn gold" data-apply="' + p.id + '" style="padding:4px 12px;font-size:12px">应用</button>'
              : '<span class="pill ok">已应用</span>';
          return '<div class="item" data-item="' + p.id + '"><div>' + p.id + " · " + p.proposal_type + " · " + p.status + "</div>" +
            '<div class="muted" id="cnt-' + p.id + '"></div>' +
            '<div class="path">' + p.target_path + "</div>" +
            '<div class="row" style="margin-top:6px">' + action + "</div>" +
            '<div class="editor" id="ed-' + p.id + '" hidden style="margin-top:8px">' +
              '<textarea id="ta-' + p.id + '" rows="14" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid rgba(34,29,22,.18);border-radius:7px;font:12px/1.6 ui-monospace,monospace;color:inherit;background:#FEFCF8"></textarea>' +
              '<div class="row" style="margin-top:6px">' +
                '<button class="btn" data-save="' + p.id + '" style="padding:4px 12px;font-size:12px">保存正文</button>' +
                '<button class="btn" data-cancel="' + p.id + '" style="padding:4px 12px;font-size:12px">取消</button>' +
                '<span class="muted" id="hint-' + p.id + '"></span>' +
              "</div>" +
            "</div></div>";
        }).join("");
        box.querySelectorAll("[data-approve]").forEach(function (btn) {
          btn.addEventListener("click", function () { act(btn.getAttribute("data-approve"), "approve", btn); });
        });
        box.querySelectorAll("[data-apply]").forEach(function (btn) {
          btn.addEventListener("click", function () { act(btn.getAttribute("data-apply"), "apply", btn); });
        });

        // 编辑正文：拉取当前 body 预填，保存走 POST .../body
        // 逐条补齐「N 个槽位待补」（body 不在列表接口里，单独拉）
        list.forEach(function (p) {
          if (p.status !== "ready") return;
          api("/api/proposals/" + p.id + "/body").then(function (r) {
            if (!r.ok) return;
            var n = ((r.data.body || "").match(/（待补）/g) || []).length;
            var cnt = document.getElementById("cnt-" + p.id);
            if (cnt) cnt.textContent = n > 0 ? n + " 个槽位待补" : "槽位已填完";
          });
        });

        box.querySelectorAll("[data-edit]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-edit");
            var wrap = document.getElementById("ed-" + id);
            var ta = document.getElementById("ta-" + id);
            if (!wrap.hidden) { wrap.hidden = true; return; }
            api("/api/proposals/" + id + "/body").then(function (res) {
              if (!res.ok) { toast("拉取正文失败：" + (res.data.error || res.status)); return; }
              ta.value = res.data.body || "";
              wrap.hidden = false;
              ta.focus();
            });
          });
        });
        box.querySelectorAll("[data-cancel]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            document.getElementById("ed-" + btn.getAttribute("data-cancel")).hidden = true;
          });
        });
        box.querySelectorAll("[data-save]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-save");
            var ta = document.getElementById("ta-" + id);
            var hint = document.getElementById("hint-" + id);
            btn.disabled = true;
            api("/api/proposals/" + id + "/body", { body: ta.value }).then(function (res) {
              btn.disabled = false;
              if (!res.ok) {
                hint.textContent = "保存失败：" + (res.data.message || res.data.error || res.status);
                return;
              }
              hint.textContent = "已保存（" + (ta.value.match(/（待补）/g) || []).length + " 个槽位仍待补）";
              toast("已保存 " + id + " 的正文");
            });
          });
        });
      });
    };
    var act = function (id, action, btn) {
      btn.disabled = true;
      api("/api/proposals/" + id + "/" + action, action === "approve" ? { approved_by: "local-user" } : {}).then(function (res) {
        if (!res.ok) {
          toast((action === "approve" ? "批准失败：" : "应用失败：") + (res.data.message || res.data.error || res.status));
          btn.disabled = false;
          return;
        }
        toast(action === "approve" ? "已批准 " + id : "已应用 " + id);
        loadProposals();
      });
    };
    // 计划：先展示「哪些会生成、哪些被跳过、为什么」
    var loadPlan = function () {
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/plan").then(function (res) {
        var box = el("plan");
        if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成前几步</p>'; return; }
        var plan = res.data;
        var items = plan.items || [];
        var skipped = plan.skipped || [];
        if (!items.length && !skipped.length) {
          box.innerHTML = '<p class="empty">第 2 步还没有提取出需求，请先回到「AI 拆解」。</p>';
          return;
        }
        var rows = items.map(function (i) {
          var why = i.blocked
            ? '<span class="pill" style="background:#FDECEA;color:#A34A3C">待补：' + i.blocked + "</span>"
            : '<span class="pill ok">可生成</span>';
          return '<div class="item"><div>' + i.statement + "</div>" +
            '<div class="path">' + i.requirement_id + (i.rule_id ? " → " + i.rule_id : "") +
            (i.proposal_operation ? " · " + i.proposal_operation : "") + (i.base_rule_ref ? " · 基座 " + i.base_rule_ref : "") + "</div>" +
            '<div class="row" style="margin-top:6px"><span class="muted">' + i.basis + "</span>" +
            (i.pendingSlots ? '<span class="pill" style="background:#FFF4E0;color:#9A6B1F">' + i.pendingSlots + " 个槽位待补</span>" : "") +
            why + "</div></div>";
        }).join("");
        var skipRows = skipped.map(function (i) {
          return '<div class="item" style="opacity:.65"><div>' + i.statement + "</div>" +
            '<div class="meta">' + i.requirement_id + " · " + (i.blocked || "不生成") + "</div></div>";
        }).join("");
        // 把「不生成」拆开：未处理 / 沿用无需提案 / 其他阻塞。
        // 只说「当前没有可直接生成的条目」等于不说原因，人会以为是坏了。
        var unanswered = 0, noNeed = 0, otherBlocked = 0;
        skipped.forEach(function (i) {
          var b = i.blocked || "";
          if (b.indexOf("还没有在") === 0) unanswered++;
          else if (b.indexOf("无需生成提案") >= 0) noNeed++;
          else otherBlocked++;
        });
        box.innerHTML =
          '<div class="stats" style="margin-bottom:12px">' +
            '<span class="stat"><b>' + plan.generatable + "</b>可生成</span>" +
            (unanswered ? '<span class="stat" style="color:#A34A3C"><b>' + unanswered + "</b>还没确认</span>" : "") +
            (noNeed ? '<span class="stat"><b>' + noNeed + "</b>沿用无需提案</span>" : "") +
            (otherBlocked ? '<span class="stat"><b>' + otherBlocked + "</b>其他原因</span>" : "") +
          "</div>" + rows +
          (skipRows ? '<div class="muted" style="margin:14px 0 6px">不生成提案的条目</div>' + skipRows : "");

        if (plan.generatable > 0) {
          el("generate-hint").textContent = "将生成 " + plan.generatable + " 条提案";
        } else if (unanswered > 0) {
          el("generate-hint").innerHTML =
            "还有 <b>" + unanswered + "</b> 条没在第 3 步确认，" +
            '<a href="/intake/confirm?v=' + encodeURIComponent(VARIANT) + '">去处理</a>' +
            (noNeed ? "；另有 " + noNeed + " 条沿用基座规则，无需提案" : "");
        } else if (noNeed > 0) {
          el("generate-hint").textContent =
            "全部 " + noNeed + " 条都选了「沿用基座规则」，没有需要生成的新提案";
        } else {
          el("generate-hint").textContent = "没有需要生成提案的条目（下方列了原因）";
        }
        // 灰按钮必须说明为什么灰：只置 disabled 会让人以为功能坏了
        var gbtn = el("generate");
        if (gbtn) {
          gbtn.disabled = plan.generatable === 0;
          gbtn.textContent = plan.generatable === 0
            ? "无需生成提案"
            : "按确认结论生成提案" + (plan.generatable ? "（" + plan.generatable + " 条）" : "");
          gbtn.title = plan.generatable === 0
            ? "本轮没有需要新增或修改的规则，所以没有提案可生成"
            : "";
        }
      });
    };

    var genBtn = el("generate");
    if (genBtn) genBtn.addEventListener("click", function () {
      genBtn.disabled = true;
      el("generate-hint").textContent = "生成中…";
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/generate", {}).then(function (res) {
        genBtn.disabled = false;
        if (!res.ok) {
          el("generate-hint").textContent = "";
          toast("生成失败：" + (res.data.message || res.data.error || res.status));
          return;
        }
        var d = res.data;
        toast("已生成 " + d.created.length + " 条提案" + (d.failed.length ? "，" + d.failed.length + " 条失败" : ""));
        el("generate-hint").textContent = "已生成 " + d.created.length + " 条";
        loadPlan();
        loadProposals();
      });
    });

    loadPlan();
    loadProposals();
  }
})();
</script>
</body>
</html>`;
}

function stepSubtitle(step: IntakeStep): string {
  switch (step) {
    case "upload":
      return "上传规则方的原始资料。同一个文件重复上传会被拒，同名不同内容会生成新的版本。";
    case "analyze":
      return "把资料按标题分段交给模型，拆成「一条只表达一件事」的原子需求，并标出原文位置。";
    case "confirm":
      return "AI 拆出来的需求里有不确定的地方，逐条确认后才会进入规则卡生成。";
    case "requirements":
      return "已提取的原子需求清单，每条都带原文证据（标题路径与行号）。";
    case "proposals":
      return "按确认结论生成的规则卡提案。批准 → 应用才会真正写入规则库。";
  }
}
