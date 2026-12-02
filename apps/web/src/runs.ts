// 运行详情页（/runs）：列出本次工作区的 AI 运行，点开看事件时间线、Skill 步骤与产物预览。
//
// 边界：只读页面，数据来自 /api/assistant/runs 与 /api/assistant/artifact；
// 页面不接触文件系统，也不展示模型内部推理。
import { baseStyles } from "./viewer.ts";

export function runsHtml(options: { localFonts?: boolean } = {}): string {
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" />';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>AI 运行记录 - 规则知识库工作台</title>
${fontLink}
<style>
${baseStyles()}
  .rn-body { max-width: 1080px; margin: 0 auto; padding: 32px 32px 80px; }
  .rn-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
  .rn-head h1 { font-family: "Noto Serif SC", serif; font-size: 26px; }
  .rn-sub { color: #6b6154; font-size: 13px; }
  .rn-row { display: flex; gap: 12px; align-items: center; padding: 12px 14px; border: 1px solid rgba(34,29,22,.12); border-radius: 9px; background: #fff; margin-bottom: 8px; cursor: pointer; }
  .rn-row:hover { border-color: rgba(168,132,46,.45); }
  .rn-id { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #8C6C22; min-width: 150px; }
  .rn-main { flex: 1; min-width: 0; }
  .rn-meta { color: #7b7160; font-size: 12px; margin-top: 2px; }
  .rn-status { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(34,29,22,.18); }
  .rn-status.completed { border-color: #4F7A54; color: #4F7A54; }
  .rn-status.failed { border-color: #A34A3C; color: #A34A3C; }
  .rn-status.waiting_user { border-color: #9A6B1F; color: #9A6B1F; }
  .rn-detail { border: 1px solid rgba(34,29,22,.12); border-radius: 9px; background: #fff; padding: 14px 16px; margin: 0 0 16px; }
  .rn-detail h3 { font-size: 14px; margin-bottom: 8px; }
  .rn-event { display: grid; grid-template-columns: 88px 150px 1fr; gap: 10px; font-size: 12.5px; padding: 4px 0; border-top: 1px dashed rgba(34,29,22,.10); }
  .rn-event:first-child { border-top: none; }
  .rn-ts { color: #9d9384; font-family: ui-monospace, Consolas, monospace; }
  .rn-type { font-weight: 500; }
  .rn-type.skill_loaded, .rn-type.skill_step { color: #8C6C22; }
  .rn-type.tool_end.fail { color: #A34A3C; }
  .rn-msg { color: #33291e; overflow-wrap: anywhere; }
  .rn-art { margin-top: 4px; }
  .rn-art button { font-size: 12px; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(168,132,46,.5); background: #FEFCF8; color: #8C6C22; cursor: pointer; margin-right: 6px; }
  .rn-preview { margin-top: 8px; }
  .rn-preview pre { background: #FBF7EE; border: 1px solid rgba(34,29,22,.10); border-radius: 7px; padding: 10px; max-height: 420px; overflow: auto; font-size: 12px; white-space: pre-wrap; }
  .rn-empty { padding: 28px; text-align: center; color: #7b7160; border: 1px dashed rgba(34,29,22,.22); border-radius: 9px; }
</style>
</head>
<body>
<header class="sn-topbar" style="display:flex;gap:14px;padding:14px 40px;border-bottom:1px solid rgba(34,29,22,.10)">
  <a href="/workbench" style="color:#8C6C22;text-decoration:none;font-size:13px">← 返回工作台</a>
  <a href="/snapshots" style="color:#8C6C22;text-decoration:none;font-size:13px">版本快照</a>
</header>
<div class="rn-body">
  <div class="rn-head">
    <div>
      <div class="rn-sub">EXECUTION RUNS</div>
      <h1>AI 运行记录</h1>
    </div>
    <div class="rn-sub" id="rn-summary">加载中…</div>
  </div>
  <div id="rn-list"></div>
  <div id="rn-detail"></div>
</div>
<script>
(function () {
  "use strict";
  var listEl = document.getElementById("rn-list");
  var detailEl = document.getElementById("rn-detail");
  var summaryEl = document.getElementById("rn-summary");

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function fmtTime(iso) {
    if (!iso) return "-";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleTimeString("zh-CN", { hour12: false });
  }

  function eventLine(event) {
    var row = el("div", "rn-event");
    row.appendChild(el("span", "rn-ts", fmtTime(event.ts)));
    var type = event.type + (event.type === "tool_end" && event.ok === false ? " fail" : "");
    row.appendChild(el("span", "rn-type " + type, event.type));
    var parts = [];
    if (event.type === "skill_loaded") parts.push("加载 Skill：" + event.name + " v" + event.version);
    else if (event.type === "skill_step") parts.push("步骤 " + event.step_id + " → " + event.status + (event.title ? "（" + event.title + "）" : ""));
    else if (event.type === "skill_failed") parts.push("Skill 失败：" + (event.target || "") + " " + (event.code || "") + " " + (event.message || ""));
    else if (event.type === "skill_resource_read") parts.push("读取资源：" + event.name + " / " + event.path);
    else if (event.type === "tool_start") parts.push((event.name || "tool") + " " + JSON.stringify(event.args || {}).slice(0, 160));
    else if (event.type === "tool_end") parts.push((event.name || "tool") + (event.ok ? " 成功" : " 失败(" + (event.code || "") + ")") + (event.ms != null ? " " + event.ms + "ms" : ""));
    else if (event.type === "round") parts.push("第 " + event.round + " 轮");
    else if (event.type === "pending_question") parts.push("等待用户回答");
    else parts.push(event.message || JSON.stringify(event).slice(0, 160));
    row.appendChild(el("span", "rn-msg", parts.join(" ")));
    return row;
  }

  function previewArtifact(path) {
    var box = el("div", "rn-preview");
    box.appendChild(el("div", "rn-sub", "产物预览：" + path));
    fetch("/api/assistant/artifact?path=" + encodeURIComponent(path))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.ok) { box.appendChild(el("pre", null, data.message || data.error || "读取失败")); }
        else { box.appendChild(el("pre", null, data.text + (data.truncated ? "\\n…（已截断）" : ""))); }
      })
      .catch(function (e) { box.appendChild(el("pre", null, "读取失败：" + e.message)); });
    return box;
  }

  function loadDetail(runId) {
    detailEl.innerHTML = "";
    fetch("/api/assistant/runs/" + encodeURIComponent(runId))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.ok) { detailEl.appendChild(el("div", "rn-empty", data.error || "运行不存在")); return; }
        var box = el("div", "rn-detail");
        var head = el("h3", null, "运行 " + data.meta.run_id + " · " + data.meta.status + " · " + data.meta.events + " 事件");
        box.appendChild(head);
        if (data.meta.skills && data.meta.skills.length) box.appendChild(el("div", "rn-sub", "Skill：" + data.meta.skills.join("、")));
        var art = el("div", "rn-art");
        (data.meta.artifacts || []).forEach(function (path) {
          var btn = el("button", null, path.split("/").pop());
          btn.title = path;
          btn.addEventListener("click", function () {
            var old = box.querySelector(".rn-preview");
            if (old) old.remove();
            box.appendChild(previewArtifact(path));
          });
          art.appendChild(btn);
        });
        box.appendChild(art);
        (data.events || []).forEach(function (event) { box.appendChild(eventLine(event)); });
        detailEl.appendChild(box);
      })
      .catch(function (e) { detailEl.appendChild(el("div", "rn-empty", "读取失败：" + e.message)); });
  }

  function render(runs) {
    listEl.innerHTML = "";
    if (!runs.length) { listEl.appendChild(el("div", "rn-empty", "还没有运行记录。在工作台让 AI 跑一次任务后会出现在这里。")); return; }
    summaryEl.textContent = "共 " + runs.length + " 条（新 → 旧）";
    runs.forEach(function (run) {
      var row = el("div", "rn-row");
      row.appendChild(el("span", "rn-id", run.run_id));
      var main = el("div", "rn-main");
      main.appendChild(el("div", null, (run.variant || "") + " · " + (run.skills && run.skills.length ? "Skill：" + run.skills.join("、") : "未使用 Skill")));
      main.appendChild(el("div", "rn-meta", fmtTime(run.started_at) + " · " + run.events + " 事件 · " + run.tools + " 次工具" + (run.artifacts && run.artifacts.length ? " · " + run.artifacts.length + " 个产物" : "")));
      row.appendChild(main);
      row.appendChild(el("span", "rn-status " + run.status, run.status));
      row.addEventListener("click", function () { loadDetail(run.run_id); });
      listEl.appendChild(row);
    });
    var first = new URLSearchParams(location.search).get("run");
    if (first) loadDetail(first);
  }

  fetch("/api/assistant/runs")
    .then(function (r) { return r.json(); })
    .then(function (data) { render(data.runs || []); })
    .catch(function (e) { summaryEl.textContent = "读取失败：" + e.message; });
})();
</script>
</body>
</html>`;
}
