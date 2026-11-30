// /intake 页：需求分析（新建/切换工作区后的第一站）
//
// 零构建 vanilla：本文件只产出 HTML 外壳与内嵌脚本，数据全部来自现有 API：
//   GET  /api/workspaces              → 当前工作区与变体列表
//   POST /api/variant/:v/intake       → 上传原始资料（raw body + ?filename=）
//   POST /api/variant/:v/extract      → 真实模型提取原子需求
//   GET  /api/variant/:v/extraction   → 读回提取结果
//   GET/POST /api/proposals           → 提案审阅
//
// 为什么单独一页：上传、提取、拷问、提案原来散在助手抽屉里（入口隐蔽且要 curl），
// 这里按「导入 → 分析 → 确认 → 产提案」的顺序摆成一条线。

export function intakeHtml(options: { localFonts?: boolean } = {}): string {
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" />';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="cache-control" content="no-store" />
<title>需求分析 - 规则知识库工作台</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #FEFCF8; color: #221D16; min-height: 100vh; font-family: "Noto Sans SC", -apple-system, "Segoe UI", sans-serif; }
  .nav { display: flex; align-items: center; gap: 16px; padding: 14px 40px; border-bottom: 1px solid rgba(34,29,22,.10); }
  .nav a { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .nav a:hover { text-decoration: underline; }
  .nav .brand { font-weight: 600; font-size: 14px; }
  .nav .spacer { flex: 1; }
  .wrap { max-width: 980px; margin: 0 auto; padding: 36px 40px 96px; }
  .kicker { font-size: 12px; color: #A8842E; letter-spacing: .12em; text-transform: uppercase; margin-bottom: 8px; }
  h1 { font-family: "Noto Serif SC", serif; font-size: 30px; font-weight: 600; }
  .sub { color: #5E5447; font-size: 14px; margin-top: 8px; }

  .step { margin-top: 32px; border: 1px solid rgba(34,29,22,.10); border-radius: 10px; background: #fff; }
  .step-head { display: flex; align-items: center; gap: 10px; padding: 14px 18px; border-bottom: 1px solid rgba(34,29,22,.08); }
  .step-no { width: 22px; height: 22px; border-radius: 999px; background: #221D16; color: #FEFCF8;
    font-size: 12px; display: grid; place-items: center; flex: 0 0 auto; }
  .step-title { font-weight: 600; font-size: 14px; }
  .step-hint { color: #7B7160; font-size: 12px; margin-left: auto; }
  .step-body { padding: 16px 18px; }

  .drop { border: 1.5px dashed rgba(168,132,46,.45); border-radius: 9px; padding: 26px; text-align: center;
    cursor: pointer; transition: background .15s, border-color .15s; }
  .drop:hover, .drop.over { background: #F8F4EB; border-color: #A8842E; }
  .drop .big { font-size: 14px; color: #5E5447; }
  .drop .small { font-size: 12px; color: #938979; margin-top: 6px; }

  .btn { padding: 8px 16px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); background: #fff;
    cursor: pointer; font-size: 13px; color: inherit; font-family: inherit; }
  .btn:hover { border-color: #A8842E; color: #8C6C22; }
  .btn.gold { background: #A8842E; border-color: #A8842E; color: #fff; }
  .btn.gold:hover { background: #8C6C22; color: #fff; }
  .btn:disabled { opacity: .45; cursor: default; border-color: rgba(34,29,22,.18); color: #938979; }
  .btn.sm { padding: 4px 10px; font-size: 12px; }

  .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .list { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
  .item { border: 1px solid rgba(34,29,22,.10); border-radius: 8px; padding: 9px 12px; font-size: 13px; }
  .item .path { font-family: ui-monospace, monospace; font-size: 11px; color: #7B7160; word-break: break-all; }
  .item .meta { color: #938979; font-size: 11px; margin-top: 3px; }
  .muted { color: #938979; font-size: 12px; }

  .stats { display: flex; gap: 22px; flex-wrap: wrap; padding: 4px 0 14px; }
  .stat { font-size: 13px; color: #5E5447; }
  .stat b { font-size: 19px; color: #221D16; margin-right: 4px; }

  .q { border: 1px solid rgba(168,132,46,.35); border-left-width: 3px; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
  .q-title { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
  .q-opts { display: flex; flex-direction: column; gap: 6px; }
  .q-opt { text-align: left; padding: 7px 10px; border: 1px solid rgba(34,29,22,.12); border-radius: 7px;
    background: #fff; cursor: pointer; font-size: 12px; font-family: inherit; color: inherit; }
  .q-opt:hover { background: #F8F4EB; }
  .q-opt.on { border-color: #A8842E; background: #F1E9DA; }
  .q-opt .d { color: #7B7160; font-size: 11px; display: block; margin-top: 2px; }
  .q-actions { display: flex; gap: 8px; margin-top: 10px; }

  .req { border-left: 2px solid rgba(34,29,22,.15); padding-left: 10px; font-size: 13px; margin-bottom: 10px; }
  .req .ev { font-size: 11px; color: #938979; margin-top: 3px; font-family: ui-monospace, monospace; }

  .toast { position: fixed; left: 50%; transform: translateX(-50%); bottom: 28px; opacity: 0; transition: opacity .2s;
    background: #221D16; color: #FEFCF8; font-size: 13px; padding: 10px 20px; border-radius: 999px; z-index: 100; pointer-events: none; }
  .toast.show { opacity: 1; }
  .empty { padding: 22px; text-align: center; color: #938979; font-size: 13px; }
  select { padding: 6px 10px; border-radius: 7px; border: 1px solid rgba(34,29,22,.18); font-size: 13px; font-family: inherit; }
</style>
</head>
<body>
<header class="nav">
  <a href="/workspaces">← 工作区</a>
  <span class="brand">需求分析</span>
  <span class="spacer"></span>
  <a href="/workbench">进入文档工作台 →</a>
</header>
<div class="wrap">
  <div class="kicker">INTAKE</div>
  <h1>需求分析</h1>
  <p class="sub">上传规则方的原始资料，AI 拆成原子需求，逐条与你确认后再生成规则卡提案。</p>

  <div class="step">
    <div class="step-head">
      <span class="step-no">1</span>
      <span class="step-title">选择玩法与导入资料</span>
      <span class="step-hint" id="ws-hint">加载中…</span>
    </div>
    <div class="step-body">
      <div class="row" style="margin-bottom:12px">
        <label class="muted" for="variant">目标玩法</label>
        <select id="variant"></select>
      </div>
      <div class="drop" id="drop">
        <div class="big">拖拽 Markdown 到这里，或点击选择文件</div>
        <div class="small">只接受 .md，单文件不超过 5MB；不覆盖已有文件，每次导入生成新的 Change</div>
      </div>
      <input type="file" id="file" accept=".md,text/markdown" hidden />
      <div class="list" id="sources"></div>
    </div>
  </div>

  <div class="step">
    <div class="step-head">
      <span class="step-no">2</span>
      <span class="step-title">让 AI 拆解需求</span>
      <span class="step-hint">需要已配置可用的模型</span>
    </div>
    <div class="step-body">
      <div class="row">
        <button class="btn gold" id="analyze">开始分析</button>
        <span class="muted" id="analyze-hint">会逐段调用模型，耗时约数十秒</span>
      </div>
      <div id="analysis" style="margin-top:16px"></div>
    </div>
  </div>

  <div class="step" id="step-confirm" hidden>
    <div class="step-head">
      <span class="step-no">3</span>
      <span class="step-title">确认待解决的问题</span>
      <span class="step-hint" id="confirm-hint"></span>
    </div>
    <div class="step-body" id="questions"></div>
  </div>

  <div class="step" id="step-reqs" hidden>
    <div class="step-head">
      <span class="step-no">4</span>
      <span class="step-title">原子需求清单</span>
      <span class="step-hint" id="reqs-hint"></span>
    </div>
    <div class="step-body" id="reqs"></div>
  </div>

  <div class="step" id="step-proposals" hidden>
    <div class="step-head">
      <span class="step-no">5</span>
      <span class="step-title">规则卡提案</span>
      <span class="step-hint">批准 → 应用才会写入规则库</span>
    </div>
    <div class="step-body" id="proposals"></div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
(function () {
  var state = { variant: "", sources: [], extraction: null };
  var el = function (id) { return document.getElementById(id); };
  var toastTimer = null;
  function toast(msg) {
    var t = el("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }
  function post(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Rule-Studio": "1" },
      body: JSON.stringify(body || {}),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
  }

  // ── 初始化：拿当前工作区与变体 ──
  fetch("/api/workspaces").then(function (r) { return r.json(); }).then(function (data) {
    var list = data.workspaces || [];
    var current = list.filter(function (w) { return w.current; })[0];
    var variants = (current && current.variants) || [];
    // 基座 hangzhou 不作为目标变体
    var targets = variants.filter(function (v) { return v !== "hangzhou"; });
    el("ws-hint").textContent = current ? ("工作区：" + (current.name || current.dir)) : "未选择工作区";
    var sel = el("variant");
    if (targets.length === 0) {
      sel.innerHTML = '<option value="">（工作区没有变体）</option>';
      return;
    }
    sel.innerHTML = targets.map(function (v) { return '<option value="' + v + '">' + v + "</option>"; }).join("");
    state.variant = targets[0];
    loadSources();
    loadExtraction();
    loadProposals();
  }).catch(function (e) { toast("加载工作区失败：" + e.message); });

  el("variant").addEventListener("change", function () {
    state.variant = el("variant").value;
    loadSources();
    loadExtraction();
  });

  // ── 源文件列表 ──
  function loadSources() {
    if (!state.variant) return;
    fetch("/api/variant/" + encodeURIComponent(state.variant) + "/extraction").then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function () { /* 仅探测，不影响源文件列表 */ });
    // 源文件列表复用 read_uploaded_source 的清单能力：直接走 intake 的 GET 由服务端扫描
    fetch("/api/variant/" + encodeURIComponent(state.variant) + "/sources").then(function (r) {
      return r.ok ? r.json() : { files: [] };
    }).then(function (data) {
      state.sources = data.files || [];
      renderSources();
    }).catch(function () { state.sources = []; renderSources(); });
  }

  function renderSources() {
    var box = el("sources");
    if (!state.sources.length) {
      box.innerHTML = '<p class="empty">还没有导入资料</p>';
      return;
    }
    box.innerHTML = state.sources.map(function (f) {
      return '<div class="item"><div>' + f.name + '</div><div class="path">' + f.path + "</div>" +
        '<div class="meta">' + Math.round(f.bytes / 1024) + " KB</div></div>";
    }).join("");
  }

  // ── 上传 ──
  var drop = el("drop");
  var fileInput = el("file");
  drop.addEventListener("click", function () { fileInput.click(); });
  drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("over");
    var f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) upload(f);
  });
  fileInput.addEventListener("change", function () {
    var f = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (f) upload(f);
  });

  function upload(file) {
    if (!state.variant) { toast("先选择目标玩法"); return; }
    if (!/\\.md$/i.test(file.name)) { toast("只接受 .md 文件"); return; }
    if (file.size > 5 * 1024 * 1024) { toast("文件超过 5MB"); return; }
    fetch("/api/variant/" + encodeURIComponent(state.variant) + "/intake?filename=" + encodeURIComponent(file.name), {
      method: "POST",
      headers: { "content-type": "text/markdown; charset=utf-8", "X-Rule-Studio": "1" },
      body: file,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
    }).then(function (res) {
      if (!res.ok) { toast("导入失败：" + (res.data.message || res.data.error || "未知错误")); return; }
      toast("已导入 " + res.data.source.path);
      loadSources();
    }).catch(function (e) { toast("导入失败：" + e.message); });
  }

  // ── 读回已有分析结果 ──
  function loadExtraction() {
    if (!state.variant) return;
    fetch("/api/variant/" + encodeURIComponent(state.variant) + "/extraction").then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (data) {
      if (!data) return;
      state.extraction = data;
      renderExtraction(data);
    }).catch(function () {});
  }

  // ── 开始分析 ──
  el("analyze").addEventListener("click", function () {
    if (!state.variant) { toast("先选择目标玩法"); return; }
    if (!state.sources.length) { toast("先导入资料"); return; }
    var first = state.sources[0];
    // change_id 从文件名前缀反推（CHG-002-xxx.md → CHG-002）
    var m = /^CHG-(\\d{3})-/.exec(first.name);
    var changeId = m ? "CHG-" + m[1] : "CHG-001";
    var btn = el("analyze");
    btn.disabled = true;
    el("analyze-hint").textContent = "正在调用模型，请稍候…";
    post("/api/variant/" + encodeURIComponent(state.variant) + "/extract", {
      change_id: changeId,
      source_path: first.path,
      source_record_id: "SRC-000001",
    }).then(function (res) {
      btn.disabled = false;
      if (!res.ok) {
        el("analyze-hint").textContent = "";
        toast("分析失败：" + (res.data.message || res.data.error || res.status));
        return;
      }
      el("analyze-hint").textContent = "分析完成";
      toast("分析完成：" + res.data.requirements + " 条需求，" + res.data.questions + " 个待确认");
      renderAnalysisSummary(res.data);
      loadExtraction();
    }).catch(function (e) {
      btn.disabled = false;
      el("analyze-hint").textContent = "";
      toast("分析失败：" + e.message);
    });
  });

  function renderAnalysisSummary(d) {
    el("analysis").innerHTML =
      '<div class="stats">' +
        '<span class="stat"><b>' + d.requirements + '</b>原子需求</span>' +
        '<span class="stat"><b>' + d.questions + '</b>待确认</span>' +
        '<span class="stat"><b>' + d.rejected + '</b>被拒</span>' +
        '<span class="stat"><b>' + d.chunks.processed + '/' + d.chunks.total + '</b>处理段落</span>' +
      "</div>" +
      '<p class="muted">模型：' + d.model + " · 结果已保存到 " + d.saved_to + "</p>";
  }

  function renderExtraction(data) {
    var batch = data.batch || {};
    var reqs = batch.requirements || [];
    var questions = data.questions || [];

    // 待确认问题
    var qbox = el("questions");
    el("step-confirm").hidden = questions.length === 0;
    el("confirm-hint").textContent = questions.length + " 个";
    qbox.innerHTML = questions.map(function (q, qi) {
      var opts = (q.options || []).map(function (o, oi) {
        return '<button class="q-opt" data-q="' + qi + '" data-o="' + oi + '">' + o.label +
          (o.description ? '<span class="d">' + o.description + "</span>" : "") + "</button>";
      }).join("");
      return '<div class="q" data-qi="' + qi + '">' +
        (q.header ? '<div class="muted" style="margin-bottom:4px">' + q.header + "</div>" : "") +
        '<div class="q-title">' + q.question + "</div>" +
        '<div class="q-opts">' + opts + "</div>" +
        '<div class="q-actions">' +
          '<button class="btn sm" data-skip="' + qi + '">跳过</button>' +
        "</div>" +
      "</div>";
    }).join("") || '<p class="empty">没有待确认的问题</p>';

    qbox.querySelectorAll(".q-opt").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var card = btn.closest(".q");
        card.querySelectorAll(".q-opt").forEach(function (b) { b.classList.remove("on"); });
        btn.classList.add("on");
        toast("已选择：" + btn.textContent.trim().slice(0, 30) + "（决定写入待接入，当前仅记录在界面）");
      });
    });
    qbox.querySelectorAll("[data-skip]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        btn.closest(".q").style.opacity = ".45";
        toast("已跳过该问题");
      });
    });

    // 原子需求
    el("step-reqs").hidden = reqs.length === 0;
    el("reqs-hint").textContent = reqs.length + " 条";
    el("reqs").innerHTML = reqs.map(function (r) {
      var ev = r.evidence_anchor || {};
      var loc = (ev.heading_path || []).join(" > ") + (ev.line_range ? " L" + ev.line_range[0] + "-" + ev.line_range[1] : "");
      return '<div class="req"><div>' + r.statement + "</div>" +
        '<div class="ev">' + r.requirement_id + " · " + r.category + " · " + r.change_intent +
        (r.confidence != null ? " · 置信 " + r.confidence : "") + (loc ? " · " + loc : "") + "</div></div>";
    }).join("") || '<p class="empty">没有提取到需求</p>';
  }

  // ── 提案 ──
  function loadProposals() {
    fetch("/api/proposals").then(function (r) { return r.json(); }).then(function (data) {
      var list = (data.proposals || []).filter(function (p) { return p.status === "ready" || p.status === "approved"; });
      el("step-proposals").hidden = list.length === 0;
      el("proposals").innerHTML = list.length === 0 ? "" : list.map(function (p) {
        var action = p.status === "ready"
          ? '<button class="btn sm" data-approve="' + p.id + '">批准</button>'
          : '<button class="btn sm gold" data-apply="' + p.id + '">应用</button>';
        return '<div class="item"><div>' + p.id + " · " + p.proposal_type + '</div><div class="path">' + p.target_path + "</div>" +
          '<div class="row" style="margin-top:6px">' + action + "</div></div>";
      }).join("");
      el("proposals").querySelectorAll("[data-approve]").forEach(function (btn) {
        btn.addEventListener("click", function () { proposalAct(btn.getAttribute("data-approve"), "approve", btn); });
      });
      el("proposals").querySelectorAll("[data-apply]").forEach(function (btn) {
        btn.addEventListener("click", function () { proposalAct(btn.getAttribute("data-apply"), "apply", btn); });
      });
    }).catch(function () {});
  }

  function proposalAct(id, action, btn) {
    btn.disabled = true;
    post("/api/proposals/" + id + "/" + action, action === "approve" ? { approved_by: "local-user" } : {}).then(function (res) {
      if (!res.ok) {
        toast((action === "approve" ? "批准失败：" : "应用失败：") + (res.data.message || res.data.error || res.status));
        btn.disabled = false;
        return;
      }
      toast(action === "approve" ? "已批准 " + id : "已应用 " + id);
      loadProposals();
    }).catch(function (e) { toast("操作失败：" + e.message); btn.disabled = false; });
  }
})();
</script>
</body>
</html>`;
}
