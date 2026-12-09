// 第 4 步「requirements」的页面片段：HTML body + 本步内联 JS（原样从 intake.ts 搬出，逻辑未动）
// 内容保持原模板转义形态与缩进，由 intake/index.ts 的 shell 求值
export const BODY_4 = `<div id="reqs"></div>`;
export const JS_4 = `  // ── 第 4 步：需求清单 ──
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
`;
