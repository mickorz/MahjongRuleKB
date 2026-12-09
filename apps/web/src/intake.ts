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
      <div class="drop" id="drop">
        <div class="big">拖拽 Markdown 到这里，或点击选择文件</div>
        <div class="small">只接受 .md，单文件不超过 5MB；不覆盖已有文件，每次导入生成新的 Change</div>
      </div>
      <input type="file" id="file" accept=".md,text/markdown" hidden />
      <div class="list" id="sources"></div>

      <div id="baseline-panel">
        <h3 class="bl-title">判定基线</h3>
        <p class="sub">按 <code>1-diff-baseline-skill</code> 的规则，对着工作区 <code>knowledge/</code> 判一次：这份原文集成哪个基线。</p>
        <div id="baseline-doc"></div>
        <div id="baseline-assets"></div>
        <div id="baseline-options"></div>
        <div class="row" style="margin-top:10px">
          <button class="btn gold" id="baseline-run" type="button">重新判定</button>
          <span class="muted" id="baseline-hint">进入页面自动判定；换原文后可点「重新判定」</span>
        </div>
        <div id="baseline-result"></div>
        <div class="row" style="margin-top:12px">
          <label class="muted" for="wsname">工作区名称</label>
          <input id="wsname" type="text" placeholder="例如：曲靖飞小鸡麻将" />
          <label class="muted" for="game">玩法目录名</label>
          <input id="game" type="text" placeholder="小写英文，如 tonglu" />
        </div>
        <div class="row" style="margin-top:10px">
          <button class="btn gold" id="baseline-confirm" type="button" disabled>确认并开始拆解 →</button>
          <span class="muted" id="confirm-hint">先判定基线；工作区页显示的名称用上面这一栏</span>
        </div>
      </div>
      <script src="/intake-baseline.js" defer></script>`,
    analyze: `
      <div class="row">
        <button class="btn gold" id="analyze">重新分析</button>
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
  /* 原文条目：左侧信息，右侧删除按钮 */
  .item.has-del { display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; }
  .item.has-del .doc-main { min-width: 0; }
  .item .doc-del { grid-row: 1 / span 3; grid-column: 2; border: 1px solid rgba(163,74,60,.28); background: #fff;
    color: #A34A3C; border-radius: 7px; width: 30px; height: 30px; display: grid; place-items: center; cursor: pointer; padding: 0; }
  .item .doc-del:hover { background: #FBF1EF; border-color: rgba(163,74,60,.5); }
  .item .doc-del:disabled { opacity: .5; cursor: not-allowed; }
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

  /* 确认对话框：与工作区页同一套样式（居中、纸色、金色主按钮） */
  dialog.kb-dialog {
    position: fixed; inset: 0; margin: auto;
    border: none; border-radius: 12px; padding: 24px; background: #FEFCF8; color: #221D16;
    min-width: 340px; max-width: min(560px, 92vw); max-height: calc(100vh - 48px); overflow: auto;
    box-shadow: 0 24px 60px -30px rgba(34,29,22,.5);
  }
  dialog.kb-dialog::backdrop { background: rgba(34,29,22,.42); }
  dialog.kb-dialog h3 { margin: 0 0 14px; font-size: 16px; }
  dialog.kb-dialog .dlg-body { font-size: 13px; line-height: 1.75; color: #5E5447; overflow-wrap: anywhere; }
  dialog.kb-dialog .dlg-body b { color: #221D16; }
  dialog.kb-dialog .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  dialog.kb-dialog button { padding: 6px 14px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18);
    background: #fff; cursor: pointer; font-size: 13px; font-family: inherit; }
  dialog.kb-dialog button.gold { background: #A8842E; border-color: #A8842E; color: #fff; }

  .toast { position: fixed; left: 50%; transform: translateX(-50%); bottom: 74px; opacity: 0; transition: opacity .2s;
    background: #221D16; color: #FEFCF8; font-size: 13px; padding: 10px 20px; border-radius: 999px; z-index: 100; pointer-events: none; }
  .toast.show { opacity: 1; }
  .empty { padding: 22px; text-align: center; color: #938979; font-size: 13px; }
  .bl-title { margin: 22px 0 6px; font-size: 14px; }
  #baseline-panel .sub { margin-bottom: 10px; }
  #baseline-panel input[type=text] { padding: 6px 10px; border: 1px solid rgba(168,132,46,.4); border-radius: 7px;
    font-size: 13px; font-family: inherit; background: #FEFCF8; color: inherit; }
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
<dialog class="kb-dialog" id="kb-dialog">
  <h3 id="kb-dialog-title"></h3>
  <div class="dlg-body" id="kb-dialog-body"></div>
  <div class="actions">
    <button id="kb-dialog-cancel" type="button">取消</button>
    <button id="kb-dialog-ok" class="gold" type="button">确定</button>
  </div>
</dialog>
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
  // 与工作区页一致的确认对话框：返回 Promise<boolean>，取消/Esc 都算 false
  function confirmDialog(title, bodyHtml, okText) {
    var box = el("kb-dialog");
    el("kb-dialog-title").textContent = title;
    el("kb-dialog-body").innerHTML = bodyHtml;
    el("kb-dialog-ok").textContent = okText || "确定";
    return new Promise(function (resolve) {
      var settle = function (value) {
        if (box.open) box.close();
        resolve(value);
      };
      el("kb-dialog-ok").onclick = function () { settle(true); };
      el("kb-dialog-cancel").onclick = function () { settle(false); };
      box.oncancel = function (event) { event.preventDefault(); settle(false); };
      box.showModal();
    });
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

  // ── 目标玩法输入框：已有就直接切；没有就建骨架再切 ──
  var variantInput = el("variant");
  var knownVariants = ${JSON.stringify(options.variants ?? [variant])};
  var ensureVariant = function (raw) {
    var name = String(raw || "").trim().toLowerCase();
    if (!name) {
      toast("请填写目标玩法");
      variantInput.value = VARIANT;
      return;
    }
    if (!/^[a-z][a-z0-9-]*$/.test(name)) {
      toast("只能用小写字母、数字、连字符，且字母开头");
      variantInput.value = VARIANT;
      return;
    }
    if (name === VARIANT) return;
    // 已有玩法：换玩法 = 换一整套数据，直接重载到第一步
    if (knownVariants.indexOf(name) >= 0) {
      location.href = "/intake/upload?v=" + encodeURIComponent(name);
      return;
    }
    variantInput.disabled = true;
    api("/api/workspaces/variant", { variant: name }).then(function (res) {
      variantInput.disabled = false;
      if (!res.ok) {
        toast("新建玩法失败：" + (res.data.message || res.data.error || res.status));
        variantInput.value = VARIANT;
        return;
      }
      toast("已创建玩法 " + name + "（继承杭州基座 " + res.data.base_version + "）");
      location.href = "/intake/upload?v=" + encodeURIComponent(name);
    }).catch(function (e) {
      variantInput.disabled = false;
      toast("新建玩法失败：" + e.message);
      variantInput.value = VARIANT;
    });
  };
  if (variantInput) {
    variantInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); ensureVariant(variantInput.value); }
    });
    variantInput.addEventListener("change", function () { ensureVariant(variantInput.value); });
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
      api("/api/intake/inbox").then(function (res) {
        state.sources = (res.data.files || []);
        var box = el("sources");
        if (!state.sources.length) { box.innerHTML = '<p class="empty">还没有上传原文</p>'; return; }
        var trash = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
        box.innerHTML = state.sources.map(function (f) {
          return '<div class="item has-del" data-file="' + f.name + '">' +
            '<div class="doc-main"><div>' + f.name + '</div><div class="path">' + f.path + '</div>' +
            '<div class="meta">' + Math.round(f.bytes / 1024) + ' KB</div></div>' +
            '<button class="doc-del" type="button" data-file="' + f.name + '" title="删除这篇原文">' + trash + '</button>' +
          '</div>';
        }).join("");
        // 删除原文：二次确认后删，删完只刷新列表（判定区的候选不受影响）
        box.querySelectorAll('.doc-del').forEach(function (btn) {
          btn.addEventListener('click', function (event) {
            event.stopPropagation();
            var name = btn.getAttribute('data-file');
            confirmDialog(
              "删除原文",
              "将从「已上传」里移除 <b>" + name + "</b>，不涉及规则资产。<br>删除后需要重新上传才能参与判定。",
              "删除",
            ).then(function (yes) {
              if (!yes) return;
              btn.disabled = true;
              api('/api/intake/inbox/delete', { file: name }).then(function (res) {
                if (!res.ok) { btn.disabled = false; toast('删除失败：' + (res.data.message || res.data.error)); return; }
                toast('已删除 ' + name);
                loadSources();
              }).catch(function (e) { btn.disabled = false; toast('删除失败：' + e.message); });
            });
          });
        });
      });
    };
    var upload = function (file) {
      if (!/\\.md$/i.test(file.name)) { toast("只接受 .md 文件"); return; }
      if (file.size > 5 * 1024 * 1024) { toast("文件超过 5MB"); return; }
      fetch("/api/intake/inbox", {
        method: "POST",
        headers: { "content-type": "text/markdown; charset=utf-8", "X-Rule-Studio": "1", "x-file-name": encodeURIComponent(file.name) },
        body: file,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (res) {
        if (!res.ok) { toast("导入失败：" + (res.data.message || res.data.error || "未知错误")); return; }
        // 刷新一次：服务端要重算进度条；顺手把文件名带回做提示
        location.href = "/intake/upload?v=" + encodeURIComponent(VARIANT) + "&uploaded=" + encodeURIComponent(file.name);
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
      var color = kind === "err" ? "#A34A3C" : kind === "ok" ? "#4F7A54" : kind === "warn" ? "#9A6B1F" : "#5E5447";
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

    // 进入页面自动分析：已有有效结果就不重跑（模型调用要花钱），否则自动开始一次。
    // 与第 1 步自动判定同一套闸：autoRan 保证只自动跑一次，失败后用「重新分析」手动来。
    var autoRan = false;
    var runAnalyze = async function () {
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
              // 三态：succeeded / partial（合法 JSON 但 0 条）/ failed（JSON 不合法）
              if (evt.outcome === "failed") {
                pushLog("　失败：模型返回不是合法 JSON（" + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）" + (evt.error ? "：" + evt.error : ""), "err");
              } else if (evt.outcome === "partial") {
                pushLog("　部分：模型返回合法 JSON 但没抽出需求（" + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）", "warn");
              } else {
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
              }
            } else if (evt.type === "chunk_error") {
              pushLog("　失败：" + evt.message + "（" + evt.ms + " ms）", "err");
            } else if (evt.type === "assembling") {
              pushLog("已收集 " + evt.totalItems + " 条原始条目，开始装配与校验");
            } else if (evt.type === "done") {
              var c = evt.chunks || {};
              var chunkNote = c.total ? "（" + c.succeeded + " 成功" + (c.partial ? " · " + c.partial + " 空" : "") + (c.failed ? " · " + c.failed + " 失败" : "") + " / " + c.total + " 段）" : "";
              pushLog("装配完成：" + evt.requirements + " 条需求 · " + evt.questions + " 个问题 · " + evt.rejected + " 条被拒" + chunkNote, c.failed || c.partial ? "warn" : "ok");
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
    };
    el("analyze").addEventListener("click", runAnalyze);

    // 先看有没有现成结果：有就只展示，没有（且第 1 步已确认玩法）就自动跑
    // 上次分析被中断（服务进程重启）→ 不自动重跑，让人点「重新分析」：避免一进页面就烧钱
    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      if (res.ok && res.data && res.data.batch && res.data.batch.requirements) return; // 已有结果
      return fetch("/api/intake/status?task=" + encodeURIComponent(VARIANT)).then(function (r) { return r.json(); }).then(function (s) {
        var run = s && s.task && s.task.activeRun;
        if (run && run.status === "interrupted") {
          el("analyze-hint").textContent = "上次分析被中断（第 " + ((s.task.subs["2.2"].progress || {}).done || 0) + " 段），点「重新分析」从头开始";
          pushLog("上次分析在服务重启时中断，已完成分块的结果未保存，需重新开始", "warn");
          return true;
        }
        return false;
      });
    }).then(function (interrupted) {
      if (interrupted || autoRan) return;
      autoRan = true;
      runAnalyze();
    });
    loadExisting();
  }

  // ── 第 3 步：确认问题 ──
  if (STEP === "confirm") {
    var confirmQuestions = [];
    var confirmAnswers = {};

    /** 底部「下一步」：未答完时显示还差几个，答完立刻变成可点链接 */
    var syncFooterNext = function () {
      var btn = document.querySelector(".foot .btn.gold");
      if (!btn) return;
      var total = confirmQuestions.length;
      var answered = Object.keys(confirmAnswers).length;
      if (total > 0 && answered >= total) {
        if (btn.tagName !== "A") {
          var a = document.createElement("a");
          a.className = "btn gold";
          a.href = "/intake/requirements?v=" + encodeURIComponent(VARIANT);
          a.textContent = "下一步 →";
          btn.replaceWith(a);
        }
      } else {
        var label = total === 0 ? "待加载" : "还有 " + (total - answered) + " 个待确认";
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

    /** 批量：一次处理掉所有未答问题（问题多了逐个点不现实） */
    var renderBulk = function () {
      var bar = el("confirm-bulk");
      if (!bar) return;
      var total = confirmQuestions.length;
      var left = confirmQuestions.filter(function (q, qi) { return !confirmAnswers[answerKeyOf(q, qi)]; });
      if (!left.length) { bar.innerHTML = ""; return; }
      bar.innerHTML =
        '<button class="btn" id="bulk-inherit" style="padding:4px 12px;font-size:12px">其余 ' + left.length + " 条全部沿用基座规则</button>" +
        '<button class="btn" id="bulk-skip" style="padding:4px 12px;font-size:12px">其余 ' + left.length + " 条全部跳过</button>" +
        '<span class="muted" style="font-size:12px">批量只影响还没答的 ' + left.length + " 条</span>";
      var doBulk = function (choice, skipped) {
        var pending = left.slice();
        var i = 0;
        var step = function () {
          if (i >= pending.length) {
            toast("已批量处理 " + pending.length + " 条");
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
            return;
          }
          var q = pending[i];
          var qi = confirmQuestions.indexOf(q);
          var key = answerKeyOf(q, qi);
          markAnswered(key, choice, skipped).then(function (ok) {
            if (ok) {
              confirmAnswers[key] = { choice: choice, skipped: skipped };
              var card = document.querySelector('[data-key="' + encodeURIComponent(key) + '"]');
              if (card) card.classList.add("done");
            }
            i++;
            step();
          });
        };
        step();
      };
      var bi = el("bulk-inherit");
      if (bi) bi.addEventListener("click", function () { doBulk("不要修改规则，沿用基座规则", false); });
      var bs = el("bulk-skip");
      if (bs) bs.addEventListener("click", function () { doBulk("", true); });
    };

    var renderConfirmProgress = function () {
      var box = el("confirm-progress");
      if (!box) return;
      var total = confirmQuestions.length;
      var answered = Object.keys(confirmAnswers).length;
      if (total === 0) { box.textContent = ""; return; }
      var pct = Math.round((answered / total) * 100);
      box.innerHTML =
        "已处理 <b>" + answered + "</b> / " + total + " 个问题" +
        (answered >= total
          ? ' <span class="pill ok">全部处理完，可以进入下一步</span>'
          : "（还有 " + (total - answered) + " 个；答完或跳过才能进入下一步）") +
        '<div style="height:4px;background:rgba(34,29,22,.10);border-radius:999px;margin-top:8px;overflow:hidden">' +
        '<div style="height:100%;width:' + pct + '%;background:#A8842E;transition:width .2s"></div></div>';
    };

    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      var box = el("questions");
      if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成第 2 步</p>'; return; }
      confirmQuestions = res.data.questions || [];
      confirmAnswers = res.data.answers || {};
      var questions = confirmQuestions;
      var answers = confirmAnswers;

      if (!questions.length) {
        box.innerHTML = '<p class="empty">没有问题需要确认，可以直接进入下一步</p>';
        syncFooterNext();
        return;
      }

      box.innerHTML = questions.map(function (q, qi) {
        var key = answerKeyOf(q, qi);
        var picked = answers[key];
        var pickedLabel = picked && !picked.skipped ? upgradeChoice(picked.choice) : "";
        var cls = "q" + (picked ? " done" : "");
        var badge = picked ? '<span class="pill ok">' + (picked.skipped ? "已跳过" : pickedLabel) + "</span>" : "";
        var opts = (q.options || []).map(function (o) {
          var on = pickedLabel && pickedLabel === o.label ? " on" : "";
          return '<button class="q-opt' + on + '" data-q="' + encodeURIComponent(key) + '" data-label="' + encodeURIComponent(o.label) + '">' +
            o.label + (o.description ? '<span class="d">' + o.description + "</span>" : "") + "</button>";
        }).join("");
        var ids = (q.requirement_ids || []);
        var idsLine = ids.length
          ? '<div class="muted" style="margin-top:4px;font-size:12px">涉及 ' + ids.length + " 条需求：" + ids.join("、") + "</div>"
          : "";
        // 自定义答案：已答内容不在预设选项里 → 回填输入框并标记选中
        var isCustom = pickedLabel && !(q.options || []).some(function (o) { return o.label === pickedLabel; });
        var customVal = isCustom ? pickedLabel : "";
        var customRow =
          '<div class="q-custom">' +
            '<input type="text" data-custom="' + encodeURIComponent(key) + '" maxlength="200" ' +
              'placeholder="其他（自己写，例如：底分改为 2）" value="' + escAttr(customVal) + '">' +
            '<button class="btn" data-custom-ok="' + encodeURIComponent(key) + '">确认</button>' +
          "</div>";
        return '<div class="' + cls + '" data-key="' + encodeURIComponent(key) + '">' +
          (q.header ? '<div class="muted" style="margin-bottom:4px">' + q.header + "</div>" : "") +
          '<div class="q-title">' + q.question + "</div>" + idsLine +
          '<div class="q-opts">' + opts + "</div>" + customRow +
          '<div class="q-actions"><button class="btn" data-skip="' + encodeURIComponent(key) + '" style="padding:4px 10px;font-size:12px">跳过</button>' + badge + "</div>" +
        "</div>";
      }).join("");

      renderConfirmProgress();
      syncFooterNext();
      renderBulk();

      box.querySelectorAll(".q-opt").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = decodeURIComponent(btn.getAttribute("data-q"));
          var label = decodeURIComponent(btn.getAttribute("data-label"));
          markAnswered(key, label, false).then(function (ok) {
            if (!ok) return;
            var card = btn.closest(".q");
            card.querySelectorAll(".q-opt").forEach(function (b) { b.classList.remove("on"); });
            btn.classList.add("on");
            card.classList.add("done");
            var ci = card.querySelector("[data-custom]");
            if (ci) ci.value = "";
            confirmAnswers[key] = { choice: label, skipped: false };
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
          });
        });
      });
      // 自定义答案：回车或点「确认」都提交
      var submitCustom = function (key) {
        var input = box.querySelector('[data-custom="' + encodeURIComponent(key) + '"]');
        if (!input) return;
        var text = String(input.value || "").trim();
        if (!text) { toast("还没填内容"); input.focus(); return; }
        markAnswered(key, text, false).then(function (ok) {
          if (!ok) return;
          var card = input.closest(".q");
          card.querySelectorAll(".q-opt").forEach(function (b) { b.classList.remove("on"); });
          card.classList.add("done");
          card.querySelectorAll(".q-actions .pill").forEach(function (n) { n.remove(); });
          var actions = card.querySelector(".q-actions");
          if (actions) {
            var pill = document.createElement("span");
            pill.className = "pill ok";
            pill.textContent = text;
            actions.appendChild(pill);
          }
          confirmAnswers[key] = { choice: text, skipped: false };
          renderConfirmProgress();
          syncFooterNext();
          renderBulk();
        });
      };
      box.querySelectorAll("[data-custom-ok]").forEach(function (btn) {
        btn.addEventListener("click", function () { submitCustom(decodeURIComponent(btn.getAttribute("data-custom-ok"))); });
      });
      box.querySelectorAll("[data-custom]").forEach(function (input) {
        input.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); submitCustom(decodeURIComponent(input.getAttribute("data-custom"))); }
        });
      });

      box.querySelectorAll("[data-skip]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = decodeURIComponent(btn.getAttribute("data-skip"));
          markAnswered(key, "", true).then(function (ok) {
            if (!ok) return;
            var card = btn.closest(".q");
            card.classList.add("done");
            confirmAnswers[key] = { choice: "", skipped: true };
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
          });
        });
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
        var gbtn = el("generate");
        if (gbtn) gbtn.disabled = plan.generatable === 0;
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
