// /snapshots 页：工作区版本快照（列表 / 新建 / 看差异 / 恢复）
// 与 /workspaces 同风格（纸色 + 卡片），零构建 vanilla。
export function snapshotsHtml(options: { localFonts?: boolean } = {}): string {
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" />';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="cache-control" content="no-store" />
<title>版本快照 - 规则知识库工作台</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; }
  body { background: #FEFCF8; color: #221D16; min-height: 100vh; font-family: "Noto Sans SC", -apple-system, "Segoe UI", sans-serif; font-size: 13.5px; }
  .sn-topbar { display: flex; align-items: center; gap: 14px; padding: 14px 40px; border-bottom: 1px solid rgba(34,29,22,.10); }
  .sn-topbar a { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .sn-topbar a:hover { text-decoration: underline; }
  .sn-body { max-width: 980px; margin: 0 auto; padding: 40px 32px 80px; }
  .sn-kicker { font-size: 13px; color: #A8842E; letter-spacing: .12em; text-transform: uppercase; margin-bottom: 10px; }
  .sn-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; flex-wrap: wrap; margin-bottom: 10px; }
  .sn-head h1 { font-family: "Noto Serif SC", serif; font-size: 32px; font-weight: 600; }
  .sn-sub { color: #5E5447; font-size: 13px; margin-bottom: 24px; line-height: 1.7; }
  .sn-sub code { background: #F6EFDD; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
  .sn-new { padding: 10px 18px; border: none; border-radius: 8px; cursor: pointer; background: #221D16; color: #FEFCF8; font-size: 13.5px; }
  .sn-new:hover { background: #3A332B; }
  .sn-row {
    display: flex; align-items: center; gap: 14px; padding: 14px 16px; margin-bottom: 10px;
    background: #fff; border: 1px solid rgba(34,29,22,.10); border-radius: 9px;
  }
  .sn-row:hover { border-color: rgba(168,132,46,.4); }
  .sn-id { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; color: #8C6C22; min-width: 62px; }
  .sn-main { flex: 1; min-width: 0; }
  .sn-label { font-weight: 500; }
  .sn-meta { color: #7B7160; font-size: 12px; margin-top: 3px; }
  .sn-kind { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(34,29,22,.18); color: #5E5447; }
  .sn-kind.before-restore { border-color: #A8842E; color: #8C6C22; }
  .sn-actions { display: flex; gap: 6px; flex: none; }
  .sn-actions button { padding: 5px 12px; border: 1px solid rgba(34,29,22,.18); border-radius: 7px; background: #fff; cursor: pointer; font-size: 12.5px; }
  .sn-actions button:hover { background: #F8F4EB; }
  .sn-actions button.danger { color: #A34A3C; border-color: rgba(163,74,60,.35); }
  .sn-actions button.danger:hover { background: #FBF1EF; }
  .sn-empty { padding: 36px; text-align: center; color: #7B7160; border: 1px dashed rgba(34,29,22,.25); border-radius: 9px; }
  .sn-toast { position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%); max-width: calc(100vw - 32px); text-align: center; z-index: 100; background: #221D16; color: #FEFCF8; font-size: 13px; padding: 10px 20px; border-radius: 999px; }
  /* 同 workspaces：* { margin: 0 } 会顶掉 dialog 居中，显式写回 */
  dialog.sn-dialog {
    position: fixed; inset: 0; margin: auto;
    border: none; border-radius: 12px; padding: 22px;
    background: #FEFCF8; color: #221D16; min-width: 420px;
    max-width: min(760px, 92vw); max-height: calc(100vh - 48px); overflow: auto;
  }
  dialog.sn-dialog::backdrop { background: rgba(34,29,22,.42); }
  dialog.sn-dialog h3 { margin: 0 0 12px; font-size: 15.5px; }
  dialog.sn-dialog input { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid rgba(168,132,46,.4); border-radius: 7px; font-size: 13px; }
  dialog.sn-dialog .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  dialog.sn-dialog button { padding: 6px 14px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); background: #fff; cursor: pointer; font-size: 13px; }
  dialog.sn-dialog button.gold { background: #A8842E; border-color: #A8842E; color: #fff; }
  dialog.sn-dialog button.danger { background: #A34A3C; border-color: #A34A3C; color: #fff; }
  .sn-diff { max-height: 46vh; overflow: auto; margin-top: 6px; font-size: 12.5px; line-height: 1.9; }
  .sn-diff div { font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
  .sn-diff .add { color: #4F7A54; }
  .sn-diff .del { color: #A34A3C; }
  .sn-diff .mod { color: #9A6B1F; }
  .sn-diff .none { color: #7B7160; font-family: inherit; }
</style>
</head>
<body>
<header class="sn-topbar">
  <a href="/workbench">← 返回工作台</a>
  <a href="/">工作区</a>
  <a href="/snapshots">版本快照</a>
</header>
<div class="sn-body">
  <div class="sn-kicker">SNAPSHOTS</div>
  <div class="sn-head">
    <h1>版本快照</h1>
    <button class="sn-new" id="sn-new">＋ 新建快照</button>
  </div>
  <p class="sn-sub" id="sn-sub">加载中…</p>
  <div id="sn-list"></div>
</div>
<dialog class="sn-dialog" id="sn-dialog">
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
  var list = document.getElementById("sn-list");
  var sub = document.getElementById("sn-sub");
  var dialog = document.getElementById("sn-dialog");
  var dlgTitle = document.getElementById("dlg-title");
  var dlgBody = document.getElementById("dlg-body");
  var dlgOk = document.getElementById("dlg-ok");
  var dlgCancel = document.getElementById("dlg-cancel");

  var toast = function (text) {
    var t = document.createElement("div");
    t.className = "sn-toast";
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 4000);
  };
  var post = function (url, body) {
    return fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-rule-studio": "1" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (data) { return { status: r.status, data: data }; }); });
  };
  var openDialog = function (title, bodyHtml, okText, okClass) {
    return new Promise(function (resolve) {
      dlgTitle.textContent = title;
      dlgBody.innerHTML = bodyHtml;
      dlgOk.textContent = okText || "确定";
      dlgOk.className = okClass || "gold";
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
  var fmtTime = function (iso) {
    var d = new Date(iso);
    return d.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" });
  };
  var fmtSize = function (bytes) { return (bytes / 1024).toFixed(1) + " KB"; };

  var load = function () {
    fetch("/api/snapshots").then(function (r) { return r.json(); }).then(function (data) {
      var snaps = data.snapshots || [];
      var scope = (data.scope || []).join("、");
      sub.innerHTML = "快照覆盖 <code>" + scope + "</code>（规则事实源 + 文档产物）。" +
        "恢复前会自动把当前状态另存一份 <code>before-restore</code>，恢复错了可以再恢复回来。";
      if (snaps.length === 0) {
        list.innerHTML = '<div class="sn-empty">还没有快照。改规则前点右上角「新建快照」留个还原点。</div>';
        return;
      }
      list.innerHTML = snaps.map(function (s) {
        return '<div class="sn-row">' +
          '<span class="sn-id">' + s.id + "</span>" +
          '<div class="sn-main">' +
            '<div class="sn-label">' + s.label + "</div>" +
            '<div class="sn-meta">' + fmtTime(s.createdAt) + " · " + s.fileCount + " 文件 · " + fmtSize(s.totalBytes) +
              ' · <span class="sn-kind ' + s.kind + '">' + s.kind + "</span></div>" +
          "</div>" +
          '<div class="sn-actions">' +
            '<button data-act="diff" data-id="' + s.id + '">看差异</button>' +
            '<button data-act="restore" data-id="' + s.id + '" data-label="' + s.label.replace(/"/g, "&quot;") + '" class="danger">恢复</button>' +
          "</div>" +
        "</div>";
      }).join("");
      Array.prototype.forEach.call(list.querySelectorAll("button[data-act]"), function (btn) {
        btn.addEventListener("click", function () {
          var id = btn.getAttribute("data-id");
          if (btn.getAttribute("data-act") === "diff") {
            post("/api/snapshots/diff", { id: id }).then(function (r) {
              if (!r.data.ok) return toast("读取差异失败：" + (r.data.message || r.data.error));
              var d = r.data.diff;
              var rows = [];
              d.added.forEach(function (p) { rows.push('<div class="add">+ 恢复会写回：' + p + "</div>"); });
              d.removed.forEach(function (p) { rows.push('<div class="del">- 恢复会删除：' + p + "</div>"); });
              d.modified.forEach(function (p) { rows.push('<div class="mod">~ 恢复会覆盖：' + p + "</div>"); });
              if (rows.length === 0) rows.push('<div class="none">与当前工作区内容一致，没有差异。</div>');
              openDialog(id + " 与当前的差异", '<div class="sn-diff">' + rows.join("") + "</div>", "知道了", "");
            });
          } else {
            var label = btn.getAttribute("data-label");
            post("/api/snapshots/diff", { id: id }).then(function (r) {
              var changed = (r.data && r.data.changed) || 0;
              openDialog(
                "恢复到 " + id + "？",
                "<p>将把工作区恢复到「" + label + "」，涉及 <b>" + changed + "</b> 处改动。</p>" +
                  '<p style="margin-top:10px;color:#7B7160;font-size:12.5px">恢复前会自动保存当前状态（before-restore 快照），可再恢复回来。</p>',
                "确认恢复",
                "danger",
              ).then(function (yes) {
                if (!yes) return;
                post("/api/snapshots/restore", { id: id }).then(function (res) {
                  if (!res.data.ok) return toast("恢复失败：" + (res.data.message || res.data.error));
                  toast("已恢复：写回 " + res.data.written + " 个文件，删除 " + res.data.removed + " 个；安全快照 " + res.data.safetySnapshot);
                  load();
                });
              });
            });
          }
        });
      });
    }).catch(function () { toast("加载快照列表失败"); });
  };

  document.getElementById("sn-new").addEventListener("click", function () {
    openDialog("新建快照", '<label>标签<input id="dlg-label" placeholder="例如：改萧山拖底规则前"></label>').then(function (yes) {
      if (!yes) return;
      var label = (document.getElementById("dlg-label") || {}).value;
      label = (label || "").trim();
      if (!label) return toast("请填写快照标签");
      post("/api/snapshots/create", { label: label }).then(function (r) {
        if (!r.data.ok) return toast("创建失败：" + (r.data.message || r.data.error));
        toast("已创建 " + r.data.snapshot.id + "（" + r.data.snapshot.fileCount + " 文件）");
        load();
      });
    });
  });

  load();
})();
</script>
</body>
</html>`;
}
