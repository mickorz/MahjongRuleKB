// Intake 前置页「判定基线」：上传原文 → 按 1-diff-baseline-skill 让模型推荐基线 → 确认后建玩法
//
// 为什么单独一页：第 1 步只上传，玩法与基线是判定结果而不是用户先验输入；
// 这页不写任何规则资产，确认后才建玩法骨架（由 /api/intake/baseline/confirm 做）。
import { INBOX_DIR, type BaselineOption, type InboxFile } from "./intake-baseline.ts";

export interface BaselinePageOptions {
  inbox: InboxFile[];
  options: BaselineOption[];
  /** 知识库/技能是否就绪 */
  assets: { knowledge: boolean; skill: boolean; rules: boolean };
  problems: string[];
  workspaceName?: string;
  sourceRoot?: string;
  localFonts?: boolean;
}

const esc = (value: string): string =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function baselineHtml(page: BaselinePageOptions): string {
  const fontLink = page.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap" />';

  const options = page.options
    .map(
      (option) =>
        `<li><code>${esc(option.path)}/</code> · ${esc(option.title)} · ${option.full ? "全文基线" : "差异库"}${
          option.basePath ? ` · 叠加在 <code>${esc(option.basePath)}/</code>` : ""
        }</li>`,
    )
    .join("");

  const inbox = page.inbox.length
    ? page.inbox
        .map(
          (file) =>
            `<label class="doc"><input type="radio" name="doc" value="${esc(file.name)}"${page.inbox.length === 1 ? " checked" : ""} />` +
            `<span class="n">${esc(file.name)}</span><span class="m">${Math.round(file.bytes / 1024)} KB</span></label>`,
        )
        .join("")
    : '<p class="empty">还没有上传原文。先回 <a href="/intake/upload">第 1 步</a> 拖一篇 .md。</p>';

  const missing = [
    !page.assets.knowledge ? "knowledge/" : "",
    !page.assets.skill ? ".opencode/skills/xspec-structure-diff/1-diff-baseline-skill/SKILL.md" : "",
    !page.assets.rules ? ".opencode/skills/xspec-structure-diff/references/rules.md" : "",
  ].filter(Boolean);

  const assetsBanner = missing.length
    ? `<div class="warn">工作区缺少判定依据：${missing.map((m) => `<code>${esc(m)}</code>`).join("、")}。
        <button id="import-assets" type="button">从 xc-spec-clarify 拷一份进来</button>
        <div class="muted" id="import-hint">默认源：${esc(page.sourceRoot ?? "E:\\WorkProjects\\xc-spec-clarify")}（只拷贝，不改源工程）</div></div>`
    : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>判定基线 - 需求分析</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #FEFCF8; color: #221D16; font-family: "Noto Sans SC", -apple-system, "Segoe UI", sans-serif; font-size: 13.5px; }
  .top { display: flex; align-items: center; gap: 14px; padding: 14px 32px; border-bottom: 1px solid rgba(34,29,22,.10); }
  .top a { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .top .ws { font-weight: 600; }
  .wrap { max-width: 920px; margin: 0 auto; padding: 28px 32px 80px; }
  h1 { font-family: "Noto Serif SC", serif; font-size: 24px; margin-bottom: 6px; }
  .sub { color: #5E5447; margin-bottom: 18px; }
  .card { background: #fff; border: 1px solid rgba(34,29,22,.10); border-radius: 10px; padding: 18px; margin-bottom: 16px; }
  .card h2 { font-size: 14px; margin-bottom: 10px; }
  .muted { color: #7B7160; font-size: 12px; }
  .empty { color: #938979; font-size: 13px; padding: 8px 0; }
  .doc { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid rgba(34,29,22,.12); border-radius: 8px; margin-bottom: 8px; cursor: pointer; }
  .doc:hover { background: #F8F4EB; }
  .doc .n { flex: 1; }
  .doc .m { color: #938979; font-size: 12px; }
  ul.options { margin-left: 18px; color: #5E5447; line-height: 1.9; }
  ul.options code, .warn code { background: #F6EFDD; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
  .warn { border: 1px solid rgba(168,132,46,.45); background: #FBF7EC; border-radius: 9px; padding: 12px 14px; margin-bottom: 14px; line-height: 1.8; }
  .warn button { margin-left: 8px; padding: 4px 10px; border-radius: 7px; border: 1px solid rgba(168,132,46,.5); background: #fff; cursor: pointer; font-size: 12px; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  button.btn { padding: 8px 16px; border-radius: 8px; border: 1px solid rgba(34,29,22,.18); background: #fff; cursor: pointer; font-size: 13px; font-family: inherit; }
  button.btn.gold { background: #A8842E; border-color: #A8842E; color: #fff; }
  button.btn:disabled { opacity: .5; cursor: not-allowed; }
  input[type=text] { padding: 7px 10px; border: 1px solid rgba(168,132,46,.4); border-radius: 7px; font-size: 13px; font-family: inherit; background: #FEFCF8; color: inherit; }
  .rec { border-left: 3px solid #A8842E; padding: 10px 14px; background: #FBF7EC; border-radius: 0 8px 8px 0; margin-bottom: 12px; }
  .rec b { color: #8C6C22; }
  .rej { margin-top: 8px; font-size: 12.5px; color: #5E5447; }
  .problems { color: #A34A3C; font-size: 12.5px; margin-top: 8px; white-space: pre-wrap; }
  .toast { position: fixed; left: 50%; transform: translateX(-50%); bottom: 30px; background: #221D16; color: #FEFCF8; padding: 10px 20px; border-radius: 999px; font-size: 13px; opacity: 0; transition: opacity .2s; }
  .toast.show { opacity: 1; }
</style>
</head>
<body>
<header class="top">
  <a href="/intake/upload">← 第 1 步：上传原文</a>
  <span class="ws">${esc(page.workspaceName || "需求分析")}</span>
  <span class="muted">判定基线</span>
</header>
<div class="wrap">
  <h1>判定基线</h1>
  <p class="sub">按 <code>1-diff-baseline-skill</code> 的规则，对着工作区 <code>knowledge/</code> 判一次：这份原文的玩法，集成的基线是哪一个。</p>

  ${assetsBanner}

  <div class="card">
    <h2>1. 选原文</h2>
    <div id="docs">${inbox}</div>
    <div class="muted" style="margin-top:6px">上传目录：<code>${esc(INBOX_DIR)}/</code></div>
  </div>

  <div class="card">
    <h2>2. 候选基线（来自工作区 knowledge/）</h2>
    ${options ? `<ul class="options">${options}</ul>` : '<p class="empty">没有可用的基线库</p>'}
    ${page.problems.length ? `<div class="problems">${esc(page.problems.join("\n"))}</div>` : ""}
    <div class="row" style="margin-top:12px">
      <button class="btn gold" id="recommend" type="button">让模型判定</button>
      <span class="muted" id="rec-hint">候选由代码给出，模型只在候选里挑一个并写依据</span>
    </div>
    <div id="recommendation"></div>
  </div>

  <div class="card">
    <h2>3. 确认并建玩法</h2>
    <div class="row">
      <label class="muted" for="game">玩法目录名</label>
      <input id="game" type="text" placeholder="小写英文，如 tonglu" value="" />
      <span class="muted">确认后建玩法骨架，并把原文移进 <code>rulebook/sources/&lt;玩法&gt;/</code></span>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn gold" id="confirm" type="button" disabled>确认并开始拆解 →</button>
      <span class="muted" id="confirm-hint">先完成第 2 步判定</span>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
(function () {
  "use strict";
  var chosen = ${JSON.stringify(page.sourceRoot ?? "")};
  var recommended = null;
  var toastEl = document.getElementById("toast");
  var toast = function (text) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  };
  var post = function (url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-rule-studio": "1" },
      body: JSON.stringify(body || {}),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); });
  };
  var selectedDoc = function () {
    var input = document.querySelector('input[name="doc"]:checked');
    return input ? input.value : "";
  };

  var importBtn = document.getElementById("import-assets");
  if (importBtn) importBtn.addEventListener("click", function () {
    importBtn.disabled = true;
    post("/api/intake/knowledge-import", {}).then(function (res) {
      importBtn.disabled = false;
      if (!res.ok) { toast("拷贝失败：" + (res.data.message || res.data.error)); return; }
      toast("已拷入 knowledge/ 与 .opencode/skills，正在刷新…");
      setTimeout(function () { location.reload(); }, 700);
    }).catch(function (e) { importBtn.disabled = false; toast("拷贝失败：" + e.message); });
  });

  document.getElementById("recommend").addEventListener("click", function () {
    var doc = selectedDoc();
    if (!doc) { toast("先选一篇原文"); return; }
    var btn = this;
    btn.disabled = true;
    document.getElementById("rec-hint").textContent = "正在判定…";
    post("/api/intake/baseline/recommend", { file: doc }).then(function (res) {
      btn.disabled = false;
      var box = document.getElementById("recommendation");
      if (!res.ok) {
        document.getElementById("rec-hint").textContent = "判定失败";
        box.innerHTML = '<div class="problems">' + (res.data.message || res.data.error || "判定失败") + "</div>";
        return;
      }
      var d = res.data;
      document.getElementById("rec-hint").textContent = d.model ? "模型：" + d.model : "";
      if (!d.recommended) {
        box.innerHTML = '<div class="problems">模型没有给出可用基线\\n' + ((d.problems || []).join("\\n") || "") + "</div>";
        return;
      }
      recommended = d.recommended.path;
      var rejected = (d.rejected || []).map(function (r) { return "- " + r.name + "：" + r.why; }).join("<br>");
      box.innerHTML =
        '<div class="rec" style="margin-top:12px"><b>推荐：' + d.recommended.path + '/（' + d.recommended.title + '）</b>' +
        "<div style=\\"margin-top:6px\\">" + (d.why || "(模型没写依据)") + "</div></div>" +
        (rejected ? '<div class="rej">不选其它库：<br>' + rejected + "</div>" : "") +
        ((d.problems && d.problems.length) ? '<div class="problems">' + d.problems.join("\\n") + "</div>" : "");
      var confirmBtn = document.getElementById("confirm");
      confirmBtn.disabled = false;
      document.getElementById("confirm-hint").textContent = "基线：" + d.recommended.path + "/";
      // 玩法名预填：文件名是纯英文小写就用它，否则留空等人填
      var game = document.getElementById("game");
      if (!game.value) {
        var base = doc.replace(/\\.(md|txt)$/i, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
        if (/^[a-z][a-z0-9-]*$/.test(base)) game.value = base;
      }
    }).catch(function (e) {
      btn.disabled = false;
      document.getElementById("rec-hint").textContent = "判定失败";
      toast("判定失败：" + e.message);
    });
  });

  document.getElementById("confirm").addEventListener("click", function () {
    var doc = selectedDoc();
    var game = document.getElementById("game").value.trim().toLowerCase();
    if (!doc) { toast("先选一篇原文"); return; }
    if (!/^[a-z][a-z0-9-]*$/.test(game)) { toast("玩法名只能用小写字母、数字、连字符，且字母开头"); return; }
    if (!recommended) { toast("先让模型判定基线"); return; }
    var btn = this;
    btn.disabled = true;
    post("/api/intake/baseline/confirm", { file: doc, game: game, baseline: recommended }).then(function (res) {
      if (!res.ok) {
        btn.disabled = false;
        toast("确认失败：" + (res.data.message || res.data.error));
        return;
      }
      toast("已建玩法 " + res.data.variant + "，正在进入拆解…");
      setTimeout(function () { location.href = "/intake/analyze?v=" + encodeURIComponent(res.data.variant); }, 700);
    }).catch(function (e) { btn.disabled = false; toast("确认失败：" + e.message); });
  });
})();
</script>
</body>
</html>`;
}
