// /workspaces 页：知识库工作区管理（书架式卡片，参考 bishuxiezuo 书架交互，REF：thirdparties/bishuxiezuo）
// 零构建 vanilla：本文件只产出 HTML 外壳与内嵌脚本，卡片数据来自 /api/workspaces
export function workspacesHtml(options: { localFonts?: boolean } = {}): string {
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" />';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="cache-control" content="no-store" />
<title>策划PRD工作区 - 规则知识库工作台</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; }
  body { background: #FEFCF8; color: #221D16; min-height: 100vh; font-family: "Noto Sans SC", -apple-system, "Segoe UI", sans-serif; }
  .ws-topbar { display: flex; align-items: center; gap: 14px; padding: 14px 40px; border-bottom: 1px solid rgba(34,29,22,.10); }
  .ws-topbar a { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .ws-topbar a:hover { text-decoration: underline; }
  .ws-brand { font-weight: 600; font-size: 14px; }
  /* 顶栏右侧：与工作台一致的胶囊按钮（服务商与模型、快照、运行） */
  .ws-nav { margin-left: auto; display: flex; gap: 8px; align-items: center; }
  .ws-nav a { font-size: 12.5px; padding: 3px 10px; border: 1px solid rgba(168,132,46,.35); border-radius: 999px; }
  .ws-nav a:hover { background: #F8F4EB; text-decoration: none; }
  .ws-brand-en { color: #938979; font-size: 11px; letter-spacing: .14em; }
  .ws-body { max-width: 1200px; margin: 0 auto; padding: 40px 56px 80px; }
  .ws-kicker { font-size: 13px; color: #A8842E; letter-spacing: .12em; text-transform: uppercase; margin-bottom: 10px; }
  .ws-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; flex-wrap: wrap; margin-bottom: 32px; }
  .ws-head h1 { font-family: "Noto Serif SC", serif; font-size: 36px; font-weight: 600; letter-spacing: -.01em; }
  .ws-sub { color: #5E5447; font-size: 15px; margin-top: 10px; }
  .ws-new {
    padding: 12px 20px; font-size: 14px; border: none; border-radius: 8px; cursor: pointer;
    background: #221D16; color: #FEFCF8; display: inline-flex; align-items: center; gap: 8px;
  }
  .ws-new:hover { background: #3A332B; }
  .ws-ghost { padding: 11px 16px; font-size: 13px; border: 1px solid rgba(34,29,22,.18); border-radius: 8px;
    background: #fff; color: #5E5447; cursor: pointer; }
  .ws-ghost:hover { border-color: #A8842E; color: #8C6C22; }
  .ws-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 20px; }
  .ws-card {
    background: #fff; border: 1px solid rgba(34,29,22,.10); border-radius: 9px; overflow: hidden;
    display: flex; flex-direction: column; cursor: pointer; user-select: none;
    transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
  }
  .ws-card:hover { transform: translateY(-4px); box-shadow: 0 22px 50px -32px rgba(34,29,22,.5); border-color: rgba(168,132,46,.4); }
  .ws-cover {
    height: 150px; position: relative; display: grid; place-items: center;
    background: linear-gradient(150deg, oklch(0.72 0.13 72), oklch(0.58 0.14 45));
  }
  .ws-cover.slate { background: linear-gradient(150deg, oklch(0.6 0.05 250), oklch(0.42 0.05 255)); }
  .ws-cover.terra { background: linear-gradient(150deg, oklch(0.62 0.15 38), oklch(0.5 0.13 28)); }
  .ws-cover .cover-name {
    /* 横排显示：占满封面宽度、居中、最多两行，超出省略 */
    color: rgba(255,255,255,.96); font-family: "Noto Serif SC", serif;
    font-size: 22px; font-weight: 600; letter-spacing: .04em; text-shadow: 0 2px 12px rgba(0,0,0,.3);
    line-height: 1.25; max-width: 100%; padding: 0 18px; text-align: center;
    overflow: hidden; text-overflow: ellipsis; display: -webkit-box;
    -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word;
  }
  .ws-cover .cover-current {
    position: absolute; top: 10px; left: 10px; font-size: 11px; padding: 2px 9px;
    background: rgba(254,252,248,.92); border-radius: 999px; color: #221D16;
  }
  .ws-cover .cover-actions {
    position: absolute; bottom: 10px; left: 10px; right: 10px; display: flex; gap: 6px;
    opacity: 0; transform: translateY(4px); transition: opacity .2s, transform .2s;
  }
  .ws-card:hover .cover-actions, .ws-card:focus-within .cover-actions { opacity: 1; transform: none; }
  .cover-actions button {
    flex: 1; padding: 5px 0; border: none; border-radius: 6px; cursor: pointer;
    background: rgba(254,252,248,.92); color: #221D16; font-size: 12px;
  }
  .cover-actions button:hover { background: #fff; }
  .cover-actions button.danger { color: #A34A3C; }
  .ws-card-body { padding: 16px 18px; flex: 1; }
  .ws-card-body .badges { display: flex; gap: 6px; margin-bottom: 9px; flex-wrap: wrap; }
  .badge { font-size: 11px; padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(34,29,22,.18); color: #5E5447; }
  .badge.gold { border-color: #A8842E; color: #8C6C22; }
  .ws-card-body .dir { font-size: 12px; color: #7B7160; font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
  /* 五段进度条 */
  .ws-steps { display: flex; gap: 3px; margin-top: 4px; }
  .ws-steps .seg { flex: 1; height: 5px; border-radius: 3px; background: rgba(34,29,22,.10); cursor: pointer; }
  .ws-steps .seg.done { background: #4F7A54; }
  .ws-steps .seg.cur { background: #A8842E; box-shadow: 0 0 0 2px rgba(168,132,46,.22); }
  .ws-steps .seg.locked { background: rgba(34,29,22,.08); cursor: not-allowed; }
  .ws-steps .seg:hover:not(.locked) { filter: brightness(1.15); }
  .ws-card-new {
    border: 1.5px dashed rgba(34,29,22,.25); border-radius: 9px; min-height: 260px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
    color: #7B7160; cursor: pointer; transition: border-color .2s, color .2s;
  }
  .ws-card-new:hover { border-color: #A8842E; color: #8C6C22; }
  /* 拖入需求文档：整块可拖可点，拖动悬停时高亮 */
  .ws-drop { grid-column: span 2; min-height: 168px; border-style: dashed; }
  .ws-drop.dragging { border-color: #A8842E; background: #F8F4EB; color: #8C6C22; }
  @media (max-width: 720px) { .ws-drop { grid-column: span 1; } }
  .ws-card-new .circle { width: 52px; height: 52px; border-radius: 50%; border: 1.5px solid currentColor; display: grid; place-items: center; font-size: 22px; }
  .ws-card-new .t { font-size: 14px; font-weight: 500; }
  .ws-card-new .d { font-size: 12px; max-width: 180px; text-align: center; }
  .ws-toast {
    position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%);
    max-width: calc(100vw - 32px); text-align: center; z-index: 100;
    background: #221D16; color: #FEFCF8; font-size: 13px; padding: 10px 20px; border-radius: 999px;
  }
  .ws-empty { padding: 40px; text-align: center; color: #7B7160; border: 1px dashed rgba(34,29,22,.25); border-radius: 9px; }
  /* 页面里有 * { margin: 0 }，会把 dialog 的 UA 居中（inset:0 + margin:auto）顶掉，这里显式写回 */
  dialog.ws-dialog {
    position: fixed; inset: 0; margin: auto;
    border: none; border-radius: 12px; padding: 24px;
    background: #FEFCF8; color: #221D16; min-width: 340px;
    max-width: min(560px, 92vw); max-height: calc(100vh - 48px); overflow: auto;
  }
  dialog.ws-dialog::backdrop { background: rgba(34,29,22,.42); }
  dialog.ws-dialog h3 { margin: 0 0 14px; font-size: 16px; }
  dialog.ws-dialog input { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid rgba(168,132,46,.4); border-radius: 7px; font-size: 13px; margin-top: 4px; }
  dialog.ws-dialog .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  dialog.ws-dialog button { padding: 6px 14px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); background: #fff; cursor: pointer; font-size: 13px; }
  dialog.ws-dialog button.gold { background: #A8842E; border-color: #A8842E; color: #fff; }
</style>
</head>
<body>
<header class="ws-topbar">
  <a href="/workbench">进入工作台 →</a>
  <span class="ws-brand">规则知识库</span>
  <span class="ws-brand-en">RULE STUDIO</span>
  <nav class="ws-nav">
    <a href="/runs" title="AI 运行记录与产物">运行</a>
    <a href="/snapshots" title="版本快照">快照</a>
    <a href="/settings" title="服务商与模型">服务商与模型</a>
  </nav>
</header>
<div class="ws-body">
  <div class="ws-kicker">WORKSPACES</div>
  <div class="ws-head">
    <div>
      <h1>策划PRD工作区</h1>
      <p class="ws-sub" id="ws-sub">加载中…</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <button class="ws-ghost" id="ws-settings">工作区设置</button>
      <button class="ws-new" id="ws-new">＋ 新建工作区</button>
    </div>
  </div>
  <div class="ws-grid" id="ws-grid"></div>
  <input type="file" id="zip-picker" accept=".zip,application/zip" hidden />
  <input type="file" id="doc-picker" accept=".md,.txt,text/markdown,text/plain" hidden />
  <p class="ws-empty" id="ws-empty" hidden>还没有工作区。点右上角「新建工作区」从内置模板开始，或选虚线卡「导入本地目录」。</p>
</div>
<dialog class="ws-dialog" id="ws-dialog">
  <h3 id="dlg-title"></h3>
  <div id="dlg-body"></div>
  <div class="actions">
    <button id="dlg-cancel">取消</button>
    <button id="dlg-ok" class="gold">确定</button>
  </div>
</dialog>
<script>
(function () {
  "use strict";
  var grid = document.getElementById("ws-grid");
  var empty = document.getElementById("ws-empty");
  var sub = document.getElementById("ws-sub");
  var dialog = document.getElementById("ws-dialog");
  var dlgTitle = document.getElementById("dlg-title");
  var dlgBody = document.getElementById("dlg-body");
  var dlgOk = document.getElementById("dlg-ok");
  var dlgCancel = document.getElementById("dlg-cancel");
  var post = function (url, body) {
    return fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-rule-studio": "1" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (data) { return { status: r.status, data: data }; }); });
  };
  var tint = function (i) { return ["", "slate", "terra"][i % 3]; };
  var toast = function (text) {
    var t = document.createElement("div");
    t.className = "ws-toast";
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3600);
  };
  var confirmDialog = function (title, bodyHtml, okText, cancelText) {
    return new Promise(function (resolve) {
      dlgTitle.textContent = title;
      dlgBody.innerHTML = bodyHtml;
      dlgOk.textContent = okText || "确定";
      dlgCancel.textContent = cancelText || "取消";
      dialog.showModal();
      var done = function (value) {
        dialog.close();
        dlgOk.onclick = dlgCancel.onclick = null;
        resolve(value);
      };
      dlgOk.onclick = function () { done(true); };
      dlgCancel.onclick = function () { done(false); };
    });
  };
  var nameDialog = function (title, placeholder, defaultValue) {
    return new Promise(function (resolve) {
      dlgTitle.textContent = title;
      dlgBody.innerHTML = '<label>名称<input id="dlg-name" placeholder="' + placeholder + '" value="' + (defaultValue || "") + '"></label>';
      dialog.showModal();
      var input = document.getElementById("dlg-name");
      input.focus();
      input.select(); // 预填值直接全选，输入即覆盖
      var done = function (value) {
        dialog.close();
        dlgOk.onclick = dlgCancel.onclick = null;
        resolve(value ? (input.value.trim() || null) : null);
      };
      dlgOk.onclick = function () { done(true); };
      dlgCancel.onclick = function () { done(false); };
    });
  };
  var dirDialog = function (title) {
    return new Promise(function (resolve) {
      dlgTitle.textContent = title;
      dlgBody.innerHTML = '<label>工作区目录的绝对路径<input id="dlg-dir" placeholder="E:\\\\KBWorkspaces\\\\my-kb"></label>';
      dialog.showModal();
      var input = document.getElementById("dlg-dir");
      input.focus();
      var done = function (value) {
        dialog.close();
        dlgOk.onclick = dlgCancel.onclick = null;
        resolve(value ? (input.value.trim().replace(/^"|"$/g, "") || null) : null);
      };
      dlgOk.onclick = function () { done(true); };
      dlgCancel.onclick = function () { done(false); };
    });
  };

  var act = function (url, body, doneMsg) {
    return post(url, body).then(function (r) {
      if (!r.data.ok) { toast("操作失败：" + (r.data.message || r.data.error || r.status)); return false; }
      toast(doneMsg); // 热切换：立即生效（服务端每请求解析工作区）
      return true;
    });
  };

  // 卡片只显示「最近更新」；按钮与卡片都用 data-key（目录哈希），不把绝对路径写进 HTML
  var fmtTime = function (iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    var p2 = function (n) { return String(n).padStart(2, "0"); };
    var sameYear = d.getFullYear() === new Date().getFullYear();
    var md = p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    var hm = p2(d.getHours()) + ":" + p2(d.getMinutes());
    return (sameYear ? md : d.getFullYear() + "-" + md) + " " + hm;
  };

  // 五段进度条：done 绿 / 当前金 / locked 灰；每段可点直接去那一步（受 canVisit 约束）
  var stepBar = function (entry, w) {
    if (!entry || !entry.steps || !entry.steps.length || entry.kind !== "intake") return "";
    var segs = entry.steps.map(function (s) {
      var cls = s.status === "done" ? "seg done" : s.status === "locked" ? "seg locked" : "seg cur";
      var label = "第 " + s.n + " 步 " + s.label + "（" + s.done + "/" + s.total + "）";
      return '<span class="' + cls + '" title="' + label + '" data-step="' + s.n + '" data-key="' + w.key + '"></span>';
    }).join("");
    return '<div class="ws-steps" role="img" aria-label="需求分析进度">' + segs + "</div>";
  };

  var cardHtml = function (w, i) {
    var coverName = w.name || w.key;
    var managedBadge = w.managed ? "" : '<span class="badge">外部</span>';
    var exportBtn = '<button data-act="export" data-key="' + w.key + '">导出</button>';
    // 当前工作区也允许删除（客户端给更强确认）；不再有「切换」按钮——点卡片就是进去
    var currentAttr = w.current ? ' data-current="1"' : "";
    var actions = w.managed
      ? '<button data-act="delete" data-key="' + w.key + '"' + currentAttr + '>删除</button>'
      : '<button data-act="unregister" data-key="' + w.key + '"' + currentAttr + '>解除登记</button>';
    // 卡片标题说实话：intake 没走完显示「继续需求分析」，走完才是「进入工作台」
    var inIntake = w.entry && w.entry.kind === "intake";
    return '<div class="ws-card" tabindex="0" role="link" data-key="' + w.key + '" title="' + (inIntake ? "继续需求分析" : "进入工作台") + '">' +
      '<div class="ws-cover ' + tint(i) + '">' +
        (w.current ? '<span class="cover-current">● 当前</span>' : "") +
        '<span class="cover-name">' + coverName + "</span>" +
        '<div class="cover-actions">' + actions + exportBtn +
        "</div>" +
      "</div>" +
      '<div class="ws-card-body">' +
        (managedBadge ? '<div class="badges">' + managedBadge + "</div>" : "") +
        '<div class="dir">' + (w.updatedAt ? "最近更新 " + fmtTime(w.updatedAt) : "还没有内容") + "</div>" +
        (inIntake && w.entry.steps && w.entry.steps.length ? stepBar(w.entry, w) : "") +
        (inIntake ? '<div class="dir" style="color:#8C6C22;margin-top:4px">' + (w.entry.summary || "需求分析：尚未完成") + "</div>" : "") +
      "</div>" +
    "</div>";
  };
  var cardIndex = 0;

  // 压缩包导入：选文件 → 原始字节 POST（服务端不走 JSON 解析）
  var picker = document.getElementById("zip-picker");
  picker.addEventListener("change", function () {
    var file = picker.files && picker.files[0];
    if (!file) return;
    toast("正在导入 " + file.name + "（" + (file.size / 1024).toFixed(0) + " KB）…");
    fetch("/api/workspaces/import-zip", {
      method: "POST",
      headers: { "x-rule-studio": "1", "content-type": "application/zip" },
      body: file,
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.ok) return toast("导入失败：" + (data.message || data.error));
        toast("已导入「" + data.workspace.name + "」");
        load();
      })
      .catch(function () { toast("导入失败（网络或包损坏）"); });
  });

  // 导出：服务端直接存盘到 <应用数据>/exports/，再给「打开所在文件夹」
  // （浏览器 blob 下载在 Windows 上会留 .tmp 半成品，本地应用没必要绕这一圈）
  var exportWorkspace = function (workspaceKeyValue) {
    toast("正在打包…");
    post("/api/workspaces/export", { key: workspaceKeyValue })
      .then(function (r) {
        if (!r.data.ok) return toast("导出失败：" + (r.data.message || r.data.error || r.status));
        var info = r.data;
        var kb = (info.bytes / 1024).toFixed(0);
        confirmDialog(
          "已导出",
          "<p>文件：<b>" + info.fileName + "</b>（" + info.fileCount + " 个文件 / " + kb + " KB）</p>" +
            '<p style="margin-top:8px;color:#5E5447;font-size:12.5px;overflow-wrap:anywhere">保存位置：' + info.path + "</p>" +
            '<p style="margin-top:8px;color:#7B7160;font-size:12.5px">把这个 .zip 发给别人：拖到「拖入需求文档」区域即可导入（.zip 也认）。</p>',
          "打开所在文件夹",
          "关闭",
        ).then(function (open) {
          if (!open) return;
          post("/api/workspaces/reveal", { path: info.path }).then(function (res) {
            if (!res.data.ok) toast("无法打开文件夹：" + (res.data.message || res.data.error));
          });
        });
      })
      .catch(function () { toast("导出失败（网络错误）"); });
  };

  // ── 工作区设置：库目录 + 内置模板（浏览器直启时没有 Electron 传环境变量） ──
  var settingsDialog = document.createElement("dialog");
  settingsDialog.className = "ws-dialog";
  settingsDialog.innerHTML =
    "<h3>工作区设置</h3>" +
    '<p class="ws-sub" style="margin:0 0 14px;font-size:12px">新建工作区时从这里拷贝模板、并放到库目录下。留空则用默认值。</p>' +
    '<label style="font-size:12px;color:#5E5447">工作区库目录<input id="set-dir" placeholder="默认 ~/KBWorkspaces" /></label>' +
    '<div style="font-size:11px;color:#938979;margin:4px 0 12px" id="set-dir-src"></div>' +
    '<label style="font-size:12px;color:#5E5447">内置模板目录<input id="set-tpl" placeholder="默认当前工作区" /></label>' +
    '<div style="font-size:11px;color:#938979;margin:4px 0 0" id="set-tpl-src"></div>' +
    '<div class="actions"><button id="set-cancel">取消</button><button class="gold" id="set-save">保存</button></div>';
document.body.appendChild(settingsDialog);

var sourceLabel = function (s) { return s === "env" ? "（来自环境变量）" : s === "config" ? "（已保存的配置）" : "（默认）"; };

var openSettings = function () {
  fetch("/api/workspaces/settings").then(function (r) { return r.json(); }).then(function (d) {
    document.getElementById("set-dir").value = d.workspacesDir || "";
    document.getElementById("set-tpl").value = d.templateDir || "";
    document.getElementById("set-dir-src").textContent = (d.sources && d.sources.workspacesDir) ? sourceLabel(d.sources.workspacesDir) : "";
    document.getElementById("set-tpl-src").textContent = (d.sources && d.sources.templateDir) ? sourceLabel(d.sources.templateDir) : "";
    settingsDialog.showModal();
  }).catch(function (e) { toast("读取设置失败：" + e.message); });
};

document.getElementById("ws-settings").addEventListener("click", openSettings);
document.getElementById("set-cancel").addEventListener("click", function () { settingsDialog.close(); });
document.getElementById("set-save").addEventListener("click", function () {
  post("/api/workspaces/settings", {
    workspacesDir: document.getElementById("set-dir").value,
    templateDir: document.getElementById("set-tpl").value,
  }).then(function (r) {
    if (!r.data.ok) { toast("保存失败：" + (r.data.message || r.data.error || r.status)); return; }
    toast("设置已保存");
    settingsDialog.close();
    load();
  });
});

  var load = function () {
    fetch("/api/workspaces").then(function (r) { return r.json(); }).then(function (data) {
      var list = data.workspaces || [];
      cardIndex = 0;
      grid.innerHTML = list.map(cardHtml).join("") +
        '<div class="ws-card-new ws-drop" id="card-drop-doc">' +
          '<div class="circle">＋</div>' +
          '<div class="t">拖入需求文档</div>' +
          '<div class="d">把 .md / .txt 拖到这里（或点击选择）：自动新建工作区，并把文档放进原始资料</div>' +
        '</div>';
      empty.hidden = list.length > 0;
      var current = list.filter(function (w) { return w.current; })[0];
      sub.textContent = list.length + " 个工作区" + (current ? " · 当前：" + current.name : "");
      // 卡片事件
      var openWorkspace = function (key, name) {
        // 点卡片 = 回到这个工作区该在的地方：intake 没走完回 intake，走完才进工作台
        var w = list.filter(function (x) { return x.key === key; })[0];
        var url = (w && w.entry && w.entry.url) || "/workbench";
        if (w && w.current) { location.href = url; return; }
        toast("正在进入「" + (name || "工作区") + "」…");
        act("/api/workspaces/switch", { key: key }).then(function (ok) {
          if (ok) setTimeout(function () { location.href = url; }, 400);
        });
      };
      // 按钮：导出 / 删除 / 解除登记（都用 key，不暴露绝对路径）
      grid.querySelectorAll("[data-act]").forEach(function (btn) {
        btn.addEventListener("click", function (event) {
          event.stopPropagation();
          var key = btn.getAttribute("data-key");
          var actName = btn.getAttribute("data-act");
          var w = list.filter(function (x) { return x.key === key; })[0];
          var label = w ? w.name : key;
          if (actName === "delete") {
            var extra = btn.getAttribute("data-current") === "1"
              ? "<br><br><b>这是当前使用中的工作区</b>：删除后工作台会不可用，直到你在本页新建或导入一个工作区。"
              : "";
            confirmDialog("删除工作区", "将删除 <b>" + label + "</b> 及其全部数据（含文档与规则资产），且无法恢复。建议先用「导出」留个包。" + extra).then(function (yes) {
              if (!yes) return;
              act("/api/workspaces/delete", { key: key }, "已删除").then(load);
            });
          } else if (actName === "unregister") {
            act("/api/workspaces/delete", { key: key }, "已解除登记").then(load);
          } else if (actName === "export") {
            exportWorkspace(key);
          }
        });
      });
      // 点整张卡片（或在卡片上按回车）= 回到 resume 位置
      grid.querySelectorAll(".ws-card:not(.ws-card-new)").forEach(function (card) {
        var key = card.getAttribute("data-key");
        var w = list.filter(function (x) { return x.key === key; })[0];
        card.addEventListener("click", function () { openWorkspace(key, w ? w.name : ""); });
        card.addEventListener("keydown", function (event) {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openWorkspace(key, w ? w.name : ""); }
        });
        // 点进度条某一段 = 直接去那一步（locked 段不可点；点击不冒泡到卡片）
        card.querySelectorAll(".ws-steps .seg:not(.locked)").forEach(function (seg) {
          seg.addEventListener("click", function (event) {
            event.stopPropagation();
            var n = seg.getAttribute("data-step");
            var stepId = ["", "upload", "analyze", "confirm", "requirements", "proposals"][Number(n)];
            // 从 entry.url 推基础路径与 query：不用正则（模板字符串会把转义吃掉）
            var entryUrl = (w && w.entry && w.entry.url) || "";
            var qIdx = entryUrl.indexOf("?");
            var path = qIdx >= 0 ? entryUrl.slice(0, qIdx) : entryUrl;
            var query = qIdx >= 0 ? entryUrl.slice(qIdx) : "";
            var slash = path.lastIndexOf("/");
            var base = slash > 0 ? path.slice(0, slash) : "/intake";
            var go = function () { location.href = base + "/" + stepId + query; };
            // 不是当前库：先切再进
            if (w && !w.current) act("/api/workspaces/switch", { key: key }).then(function (ok) { if (ok) go(); });
            else go();
          });
        });
      });
      var dropCard = document.getElementById("card-drop-doc");
      var docPicker = document.getElementById("doc-picker");
      var postDoc = function (file) {
        if (!file) return;
        if (!/\.(md|txt)$/i.test(file.name)) { toast("只支持 .md / .txt 需求文档"); return; }
        toast("正在新建工作区并导入「" + file.name + "」…");
        fetch("/api/workspaces/from-doc", {
          method: "POST",
          headers: { "x-rule-studio": "1", "content-type": "text/markdown", "x-file-name": encodeURIComponent(file.name) },
          body: file,
        })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (!data.ok) return toast("导入失败：" + (data.message || data.error));
            toast("已新建「" + data.workspace.name + "」，文档在 " + data.relativePath);
            setTimeout(function () { location.href = "/intake/upload"; }, 700);
          })
          .catch(function () { toast("导入失败（网络中断或文档过大）"); });
      };
      var postZip = function (file) {
        fetch("/api/workspaces/import-zip", {
          method: "POST",
          headers: { "x-rule-studio": "1", "content-type": "application/zip" },
          body: file,
        })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (!data.ok) return toast("导入失败：" + (data.message || data.error));
            toast("已导入「" + data.workspace.name + "」");
            load();
          })
          .catch(function () { toast("导入失败（网络或包损坏）"); });
      };
      if (dropCard) {
        dropCard.addEventListener("click", function () {
          docPicker.value = "";
          docPicker.click();
        });
        // 拖入：文档走 from-doc，整包 .zip 仍走导入（不再有卡片，但保留能力）
        ["dragenter", "dragover"].forEach(function (name) {
          dropCard.addEventListener(name, function (event) {
            event.preventDefault();
            dropCard.classList.add("dragging");
          });
        });
        ["dragleave", "drop"].forEach(function (name) {
          dropCard.addEventListener(name, function () { dropCard.classList.remove("dragging"); });
        });
        dropCard.addEventListener("drop", function (event) {
          event.preventDefault();
          var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
          if (!file) return;
          if (/\.zip$/i.test(file.name)) return postZip(file);
          postDoc(file);
        });
      }
      if (docPicker) docPicker.addEventListener("change", function () { postDoc(docPicker.files && docPicker.files[0]); });
      var zipPicker = document.getElementById("zip-picker");
      if (zipPicker) zipPicker.addEventListener("change", function () { postZip(zipPicker.files && zipPicker.files[0]); });
    }).catch(function () { toast("加载工作区列表失败"); });
  };

  document.getElementById("ws-new").addEventListener("click", function () {
    // 默认名走「xx麻将」格式（不带「杭州-」前缀），用户可直接改
    nameDialog("新建工作区", "例如：湖州麻将", "新玩法麻将").then(function (name) {
      if (!name) return;
      toast("正在创建工作区（保留规则卡，不继承原始资料）…");
      act("/api/workspaces/create", { name: name }, "已创建并切换，正在打开需求分析…").then(function (ok) {
        if (ok) setTimeout(function () { location.href = "/intake"; }, 700);
        else load();
      });
    });
  });

  load();
})();
</script>
</body>
</html>`;
}
