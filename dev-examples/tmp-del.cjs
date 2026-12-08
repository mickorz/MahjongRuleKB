const fs = require("node:fs");
const eolOf = (t) => (t.includes("\r\n") ? "\r\n" : "\n");

/* 1) intake.ts：每条原文右侧加垃圾桶删除按钮（行内 SVG，不用 emoji） */
let p = "apps/web/src/intake.ts";
let t = fs.readFileSync(p, "utf8");
const eol = eolOf(t);

// CSS：item 变成两列（内容 + 删除按钮）
t = t.replace(
  "  .item { border: 1px solid rgba(34,29,22,.10); border-radius: 8px; padding: 9px 12px; font-size: 13px; }",
  [
    "  .item { border: 1px solid rgba(34,29,22,.10); border-radius: 8px; padding: 9px 12px; font-size: 13px; }",
    "  /* 原文条目：左侧信息，右侧删除按钮 */",
    "  .item.has-del { display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; }",
    "  .item.has-del .doc-main { min-width: 0; }",
    "  .item .doc-del { grid-row: 1 / span 3; grid-column: 2; border: 1px solid rgba(163,74,60,.28); background: #fff;",
    "    color: #A34A3C; border-radius: 7px; width: 30px; height: 30px; display: grid; place-items: center; cursor: pointer; }",
    "  .item .doc-del:hover { background: #FBF1EF; border-color: rgba(163,74,60,.5); }",
    "  .item .doc-del:disabled { opacity: .5; cursor: not-allowed; }",
  ].join(eol),
);

// 条目模板 + 删除事件
const oldRender = `        box.innerHTML = state.sources.map(function (f) {
          return '<div class="item"><div>' + f.name + '</div><div class="path">' + f.path + "</div>" +
            '<div class="meta">' + Math.round(f.bytes / 1024) + " KB</div></div>";
        }).join("");`;
if (!t.includes(oldRender)) throw new Error("render anchor");
const newRender = [
  "        var trash = '<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">' +",
  "          '<path d=\"M3 6h18\"/><path d=\"M8 6V4h8v2\"/><path d=\"M19 6l-1 14H6L5 6\"/><path d=\"M10 11v6\"/><path d=\"M14 11v6\"/></svg>';",
  "        box.innerHTML = state.sources.map(function (f) {",
  "          return '<div class=\"item has-del\" data-file=\"' + f.name + '\">' +",
  "            '<div class=\"doc-main\"><div>' + f.name + '</div><div class=\"path\">' + f.path + '</div>' +",
  "            '<div class=\"meta\">' + Math.round(f.bytes / 1024) + ' KB</div></div>' +",
  "            '<button class=\"doc-del\" type=\"button\" data-file=\"' + f.name + '\" title=\"删除这篇原文\">' + trash + '</button>' +",
  "          '</div>';",
  "        }).join(\"\");",
  "        // 删除原文：二次确认后再删，删完重拉列表（判定区的候选不受影响）",
  "        box.querySelectorAll('.doc-del').forEach(function (btn) {",
  "          btn.addEventListener('click', function (event) {",
  "            event.stopPropagation();",
  "            var name = btn.getAttribute('data-file');",
  "            if (!window.confirm('删除这篇原文？\n' + name + '\n\n只从“已上传”里移除，不会动规则资产。')) return;",
  "            btn.disabled = true;",
  "            api('/api/intake/inbox/delete', { file: name }).then(function (res) {",
  "              if (!res.ok) { btn.disabled = false; toast('删除失败：' + (res.data.message || res.data.error)); return; }",
  "              toast('已删除 ' + name);",
  "              loadSources();",
  "            }).catch(function (e) { btn.disabled = false; toast('删除失败：' + e.message); });",
  "          });",
  "        });",
].join(eol);
t = t.replace(oldRender, newRender);
fs.writeFileSync(p, t);
console.log("intake ok");

/* 2) app.ts：POST /api/intake/inbox/delete */
p = "apps/web/src/app.ts";
t = fs.readFileSync(p, "utf8");
const eol2 = eolOf(t);
const routeAnchor = `  if (pathname === "/api/intake/inbox") return { kind: "intake-inbox" };`;
if (!t.includes(routeAnchor)) throw new Error("route anchor");
t = t.replace(routeAnchor, routeAnchor + `\n  if (pathname === "/api/intake/inbox/delete") return { kind: "intake-inbox-delete" };`);
t = t.replace(
  `  | { kind: "intake-inbox" }`,
  `  | { kind: "intake-inbox" }\n  | { kind: "intake-inbox-delete" }`,
);

const jsonAnchor = `  // 判定基线：模型只从候选里挑一个`;
if (!t.includes(jsonAnchor)) throw new Error("json anchor");
const handler = [
  "  // 删除 _inbox 里的一篇原文（第 1 步列表右侧垃圾桶）",
  '  if (ctx.url.pathname === "/api/intake/inbox/delete") {',
  '    const file = typeof body.file === "string" ? body.file : "";',
  '    if (!file) return json(res, 400, { error: "bad_file", message: "缺少 file" });',
  "    try {",
  "      removeInboxDoc(ctx.kbRoot, file);",
  "      return json(res, 200, { ok: true, file });",
  "    } catch (e) {",
  '      return json(res, 400, { error: "delete_failed", message: (e as Error).message });',
  "    }",
  "  }",
  "",
].join(eol2);
t = t.replace(jsonAnchor, handler + jsonAnchor);

t = t.replace(
  `  listInbox,`,
  `  listInbox,\n  removeInboxDoc,`,
);
fs.writeFileSync(p, t);
console.log("app ok");
