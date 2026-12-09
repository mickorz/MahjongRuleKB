// 第 1 步「upload」的页面片段：HTML body + 本步内联 JS（原样从 intake.ts 搬出，逻辑未动）
// 内容保持原模板转义形态与缩进，由 intake/index.ts 的 shell 求值
export const BODY_1 = `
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
      <script src="/intake-baseline.js" defer></script>`;
export const JS_1 = `  // ── 第 1 步：上传 ──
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
`;
