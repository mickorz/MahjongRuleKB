// xspec Intake 页面（P0：选择原文 + 五步骨架）
//
// 零构建 vanilla：服务端算好五步状态后整页渲染，前端只做当前步骤的交互。
// 与麻将版 intake.ts 的关系：布局与配色沿用同一套纸色视觉，但标签、数据源、门禁
// 全部换成 xspec；两个领域不共用 HTML 模板，避免一边改坏另一边。
import type { XspecStepState, XspecStep } from "./progress.ts";
import type { KnowledgeLibrary } from "./knowledge.ts";
import type { BaselineView } from "./baseline.ts";

export interface XspecPageOptions {
  step: XspecStep;
  steps: readonly XspecStepState[];
  libraries: readonly KnowledgeLibrary[];
  /** 已选中会话时的原文与目标 */
  session?: { source_path: string; target_game: string };
  /** 当前展示的知识库（用于列 Markdown） */
  activeLibrary?: { name: string; files: Array<{ name: string; path: string; bytes: number }> };
  /** 基线候选与建议（第 1 步的 Gate） */
  baseline?: BaselineView;
  /** 状态级问题（会话缺失、原文变更等） */
  problems?: readonly string[];
  localFonts?: boolean;
  projectRoot: string;
}

const GOLD = "#A8842E";

function stepper(steps: readonly XspecStepState[], current: XspecStep): string {
  return steps
    .map((s, index) => {
      const isCurrent = s.step === current;
      const cls = `si${s.kind === "done" ? " done" : ""}${isCurrent ? " on" : ""}${s.kind === "locked" ? " locked" : ""}`;
      const badge = s.kind === "done" ? "✓" : String(index + 1);
      const bar = index < steps.length - 1 ? `<span class="sbar${s.kind === "done" ? " done" : ""}"></span>` : "";
      const title = s.reason ? ` title="${escapeHtml(s.reason)}"` : "";
      const inner = `<span class="sno">${badge}</span><span class="st">${escapeHtml(s.label)}</span>${bar}`;
      return s.visitable
        ? `<a class="${cls}" href="/intake/${s.step}"${title}>${inner}</a>`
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

function libraryOptions(libraries: readonly KnowledgeLibrary[], selected?: string): string {
  return libraries
    .map(
      (lib) =>
        `<option value="${escapeHtml(lib.name)}"${lib.name === selected ? " selected" : ""}>${escapeHtml(lib.title)}${lib.full ? "（全文基线）" : lib.basePath ? `（差异库 · 基线 ${escapeHtml(lib.basePath)}）` : "（不可用）"}</option>`,
    )
    .join("");
}

/** 第 1 步内容：选库 → 选文件 → 填目标玩法 */
function selectBody(options: XspecPageOptions): string {
  const problems = options.problems ?? [];
  const problemHtml = problems.length
    ? `<div class="note warn">${problems.map((p) => `<div>${escapeHtml(p)}</div>`).join("")}</div>`
    : "";
  const files = options.activeLibrary?.files ?? [];
  const fileRows = files.length
    ? files
        .map((f) => {
          // 会话已选定的原文默认选中：避免刷新后误选别的文件当原文
          const current = options.session?.source_path === f.path;
          return `<li data-path="${escapeHtml(f.path)}" data-current="${current ? "1" : "0"}"><span class="fname">${escapeHtml(f.name)}${current ? ' <span class="tag">当前原文</span>' : ""}</span><span class="muted">${(f.bytes / 1024).toFixed(1)} KB</span></li>`;
        })
        .join("")
    : `<li class="muted">该库没有 Markdown 文件</li>`;

  const sessionNote = options.session
    ? `<div class="note ok">当前会话：原文 <code>${escapeHtml(options.session.source_path)}</code> → 目标 <code>knowledge/${escapeHtml(options.session.target_game)}/</code></div>`
    : "";

  return `
  ${problemHtml}${sessionNote}
  <div class="row">
    <label class="muted" for="lib">知识库</label>
    <select id="lib">${libraryOptions(options.libraries, options.activeLibrary?.name)}</select>
    <label class="muted" for="game" style="margin-left:8px">目标玩法</label>
    <input id="game" type="text" placeholder="如：萧山麻将" value="${escapeHtml(options.session?.target_game ?? "")}" />
  </div>
  <p class="muted small">原文来自 <code>knowledge/</code>；目标写到 <code>knowledge/&lt;玩法&gt;/</code>，过程稿写 <code>xtemp/&lt;玩法&gt;/diff/</code>。目标不能等于原文所在库。</p>
  <div class="listbox"><ul id="files">${fileRows}</ul></div>
  <div class="row">
    <button class="btn gold" id="start" type="button" disabled>用选中文件开始</button>
    <span class="muted small" id="hint">先选一个 Markdown 文件</span>
  </div>
  ${options.session ? baselineBody(options) : ""}`;
}

/** 基线 Gate 区块：只列可用候选，确认后第 2 步才解锁 */
function baselineBody(options: XspecPageOptions): string {
  const view = options.baseline;
  if (!view) return "";
  if (view.current?.status === "confirmed" && view.current.recommendedPath) {
    return `
    <hr class="sep" />
    <div class="note ok">基线已确认：<code>${escapeHtml(view.current.recommendedPath)}</code>
      （${escapeHtml(view.current.name ?? "")}）。如需更换，从下面重新选择并确认。</div>
    ${candidateList(view, view.current.recommendedPath)}`;
  }
  const problems = view.problems.length
    ? `<div class="note warn">${view.problems.map((p) => `<div>${escapeHtml(p)}</div>`).join("")}</div>`
    : "";
  const suggest = view.suggestion
    ? `<p class="muted small">建议：<code>${escapeHtml(view.suggestion.path)}</code>
        （${escapeHtml(view.suggestion.name)}）。确认后才会拆原子点——这是 xspec 第 1 步的硬门。</p>`
    : "";
  return `
  <hr class="sep" />
  <h2 class="sec">确认基线<span class="muted small">（Gate：未确认不能进入第 2 步）</span></h2>
  ${problems}${suggest}
  ${candidateList(view, view.current?.recommendedPath ?? view.suggestion?.path)}`;
}

function candidateList(view: BaselineView, checked?: string): string {
  const rows = view.candidates
    .map((c) => {
      const chain = c.chain.map((x) => escapeHtml(x.name)).join(" → ");
      return `<li><label><input type="radio" name="base" value="${escapeHtml(c.path)}"${c.path === checked ? " checked" : ""} />
        <span class="bname">${escapeHtml(c.name)}</span>
        <code>${escapeHtml(c.path)}</code>
        <span class="muted small">展开：${chain}</span></label></li>`;
    })
    .join("");
  const noCandidates = view.candidates.length === 0 ? `<li class="muted">没有可用候选（知识库缺少全文基线或基线链有问题）</li>` : "";
  const rejected = view.rejected.length
    ? `<details class="muted small"><summary>不可用的库（${view.rejected.length}）</summary><ul>${view.rejected
        .map((r) => `<li>${escapeHtml(r.name)}：${escapeHtml(r.reasons.join("；"))}</li>`)
        .join("")}</ul></details>`
    : "";
  return `<div class="listbox bases"><ul>${rows}${noCandidates}</ul></div>${rejected}
  <div class="row">
    <button class="btn gold" id="confirm-base" type="button"${checked ? "" : " disabled"}>确认该基线</button>
    <span class="muted small" id="base-hint">${checked ? "" : "先选一个候选基线"}</span>
  </div>`;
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
      : options.steps.find((s) => s.step === options.step)?.done
        ? placeholderBody(options.step)
        : placeholderBody(options.step);

  const currentIndex = options.steps.findIndex((s) => s.step === options.step);
  const prev = currentIndex > 0 ? options.steps[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 && currentIndex < options.steps.length - 1 ? options.steps[currentIndex + 1] : undefined;
  const footer = [
    prev ? `<a class="btn" href="/intake/${prev.step}">← 上一步</a>` : `<span class="btn" aria-disabled="true">← 上一步</span>`,
    next
      ? next.visitable
        ? `<a class="btn gold" href="/intake/${next.step}">下一步 →</a>`
        : `<span class="btn gold" aria-disabled="true" title="${escapeHtml(next.reason ?? "")}">下一步 →</span>`
      : "",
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
<body>
<div class="wrap">
  <header>
    <h1>差异结构化 · Intake</h1>
    <span class="root">项目根：${escapeHtml(options.projectRoot)}</span>
  </header>
  <nav class="stepper">${stepper(options.steps, options.step)}</nav>
  <div class="card">${body}</div>
  <footer class="nav">${footer}</footer>
</div>
<script>
(function () {
  var lib = document.getElementById("lib");
  var game = document.getElementById("game");
  var files = document.getElementById("files");
  var start = document.getElementById("start");
  var hint = document.getElementById("hint");
  var picked = "";
  if (!lib || !files || !start) return;

  // 会话已定的原文自动选中（按钮直接可用）
  (function preselect() {
    var cur = files.querySelector('li[data-current="1"]');
    if (cur) selectFile(cur);
  })();

  function selectFile(li) {
    [].forEach.call(files.querySelectorAll("li[data-path]"), function (x) { x.classList.remove("on"); });
    li.classList.add("on");
    picked = li.getAttribute("data-path") || "";
    start.disabled = !picked;
    hint.textContent = picked ? "将使用 " + picked : "先选一个 Markdown 文件";
  }

  files.addEventListener("click", function (ev) {
    var li = ev.target.closest && ev.target.closest("li[data-path]");
    if (li) selectFile(li);
  });

  lib.addEventListener("change", function () {
    var url = new URL(location.href);
    url.searchParams.set("lib", lib.value);
    location.href = url.toString();
  });

  start.addEventListener("click", function () {
    if (!picked) return;
    var target = (game.value || "").trim();
    if (!target) { hint.textContent = "请填写目标玩法目录名"; game.focus(); return; }
    start.disabled = true;
    fetch("/api/xspec/intake/session", {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify({ source_path: picked, target_game: target })
    })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (res) {
        if (!res.ok) {
          start.disabled = false;
          hint.textContent = (res.body && (res.body.message || res.body.error)) || "创建会话失败";
          return;
        }
        location.href = "/intake/select?game=" + encodeURIComponent(res.body.session.target_game);
      })
      .catch(function (e) { start.disabled = false; hint.textContent = "请求失败：" + e.message; });
  });

  // 基线 Gate：选候选 → 确认 → 第 2 步解锁
  var confirmBtn = document.getElementById("confirm-base");
  var baseHint = document.getElementById("base-hint");
  if (confirmBtn) {
    var radios = [].slice.call(document.querySelectorAll('input[name="base"]'));
    radios.forEach(function (r) {
      r.addEventListener("change", function () {
        confirmBtn.disabled = false;
        if (baseHint) baseHint.textContent = "将写入 " + r.value + " 并标记已确认";
      });
    });
    confirmBtn.addEventListener("click", function () {
      var checked = document.querySelector('input[name="base"]:checked');
      if (!checked) return;
      confirmBtn.disabled = true;
      var target = (game.value || "").trim();
      fetch("/api/xspec/intake/baseline", {
        method: "POST",
        headers: { "content-type": "application/json", "x-rule-studio": "1" },
        body: JSON.stringify({ path: checked.value, target_game: target, confirm: true })
      })
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          if (!res.ok) {
            confirmBtn.disabled = false;
            if (baseHint) baseHint.textContent = (res.body && (res.body.message || res.body.error)) || "写入失败";
            return;
          }
          location.href = "/intake/atoms?game=" + encodeURIComponent(target);
        })
        .catch(function (e) { confirmBtn.disabled = false; if (baseHint) baseHint.textContent = "请求失败：" + e.message; });
    });
  }
})();
</script>
</body>
</html>`;
}
