// /intake/<step> 页：需求分析五步向导（新建/切换工作区后的第一站）
//
// 零构建 vanilla：服务端算好五步状态（done/current/pending/locked）后整页渲染，
// 前端只负责当前步骤的数据加载与交互。
//
// 与参考站 bishuxiezuo 的区别（见 dev-docs/design/2026-11-30-需求分析页五步向导改造方案.md）：
// - 它单页切 step；我们每步一个 URL（可书签、可后退、刷新不丢）
// - 它进度存 localStorage；我们存服务端 <ws>/.rule-studio/intake.json（可审计）
// - 它的步骤条不可点击；我们的已完成步骤是链接
import type { IntakeStep, StepState } from "./registry.ts";
import { BODY_1, JS_1 } from "./step-1-upload/page.ts";
import { BODY_2, JS_2 } from "./step-2-analyze/page.ts";
import { BODY_3, JS_3 } from "./step-3-confirm/page.ts";
import { BODY_4, JS_4 } from "./step-4-requirements/page.ts";
import { BODY_5, JS_5 } from "./step-5-proposals/page.ts";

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
    upload: `${BODY_1}`,
    analyze: `${BODY_2}`,
    confirm: `${BODY_3}`,
    requirements: `${BODY_4}`,
    proposals: `${BODY_5}`,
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
  /* AI 建议（只展示不预选；confidence < 0.5 标「把握不大」转灰） */
  .q-rec { font-size: 11px; color: #4F6E8C; margin-top: 6px; padding: 4px 8px;
    background: #F2F6FA; border-left: 2px solid #8FAEC9; border-radius: 0 4px 4px 0; }
  .q-rec.weak { color: #8C8272; background: #F7F5F0; border-left-color: #C9BFA8; }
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

${JS_1}
${JS_2}
${JS_3}
${JS_4}
${JS_5}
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
