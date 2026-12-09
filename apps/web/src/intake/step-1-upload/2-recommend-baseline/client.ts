// 第 1 步里的「判定基线」客户端脚本（独立静态资源，避免塞进页面模板的转义地狱）
//
// 为什么单独一个文件：这段逻辑要操作 DOM + 调多个接口，塞进 intake.ts 的模板字符串会
// 被两层转义绞杀（之前试过一次，生成的 JS 直接语法错误）。这里用单引号字符串导出，
// 由 /intake-baseline.js 直接以 text/javascript 发出，页面只留一个占位容器 + script 标签。
//
// 命名空间：只在 window.__kbBaseline 下挂方法，不污染全局。
export const BASELINE_CLIENT_JS = `
(function () {
  'use strict';
  var host = document.getElementById('baseline-panel');
  if (!host) return;

  function toast(text) {
    var node = document.getElementById('toast');
    if (!node) return;
    node.textContent = text;
    node.classList.add('show');
    setTimeout(function () { node.classList.remove('show'); }, 2600);
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-rule-studio': '1' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; });
    });
  }

  function el(id) { return document.getElementById(id); }

  // 上传过的原文：优先用户勾选，否则取 inbox 第一篇。
  // 之前靠读 #sources 的 DOM 文本，但那份列表由页面另一个脚本渲染、结构没有 .n，
  // 取不到就误报「先上传原文」。这里直接读接口，唯一事实源。
  var inbox = [];

  function selectedDoc() {
    var radio = document.querySelector('input[name="doc"]:checked');
    if (radio) return radio.value;
    return inbox.length ? inbox[0].name : '';
  }

  function renderDocPicker() {
    var box = el('baseline-doc');
    if (!box) return;
    if (inbox.length === 0) {
      box.innerHTML = '<p class="empty">还没有上传原文：先在上面的拖拽区传一篇 .md</p>';
      return;
    }
    if (inbox.length === 1) {
      box.innerHTML = '<div class="item"><div class="muted" style="margin-bottom:4px">判定对象</div><div>' + inbox[0].name + '</div></div>';
      return;
    }
    box.innerHTML = '<div class="item"><div class="muted" style="margin-bottom:6px">判定对象（' + inbox.length + ' 篇，选一篇）</div>' +
      inbox.map(function (file, index) {
        return '<label style="display:flex;gap:8px;align-items:center;padding:4px 0">' +
          '<input type="radio" name="doc" value="' + file.name + '"' + (index === 0 ? ' checked' : '') + ' />' +
          '<span>' + file.name + '</span></label>';
      }).join('') + '</div>';
  }

  function loadInbox() {
    return fetch('/api/intake/inbox')
      .then(function (r) { return r.json(); })
      .then(function (data) { inbox = (data && data.files) || []; renderDocPicker(); })
      .catch(function () { inbox = []; renderDocPicker(); });
  }

  var recommendedPath = null;
  var optionsBox = el('baseline-options');
  var assetsBox = el('baseline-assets');
  var resultBox = el('baseline-result');

  function renderOptions(data) {
    if (!data || !data.ready) {
      var why = (data && data.problems && data.problems.length) ? data.problems.join('；') : 'knowledge/ 缺 index.md';
      assetsBox.innerHTML = '<p class="empty">还没有可用的知识库：' + why +
        ' <button class="btn" id="import-assets" type="button" style="padding:4px 10px;font-size:12px">从 xc-spec-clarify 拷一份进来</button></p>';
      var btn = el('import-assets');
      if (btn) btn.addEventListener('click', function () {
        btn.disabled = true;
        post('/api/intake/knowledge-import', {}).then(function (res) {
          btn.disabled = false;
          if (!res.ok) { toast('拷贝失败：' + (res.data.message || res.data.error)); return; }
          toast('已拷入 knowledge/ 与 .opencode/skills，正在刷新…');
          setTimeout(function () { location.reload(); }, 600);
        }).catch(function (e) { btn.disabled = false; toast('拷贝失败：' + e.message); });
      });
      optionsBox.innerHTML = '';
      return;
    }
    assetsBox.innerHTML = (data.assets && (!data.assets.skill || !data.assets.rules))
      ? '<p class="empty">缺少技能或差异口径：模型会退化到内置要点判定</p>'
      : '';
    var rows = data.options.map(function (option) {
      var kind = option.full ? '全文基线' : '差异库' + (option.basePath ? '（叠加在 ' + option.basePath + '/）' : '');
      return '<div>' + option.path + '/ · ' + option.title + ' · ' + kind + '</div>';
    }).join('');
    optionsBox.innerHTML = '<div class="item"><div class="muted" style="margin-bottom:4px">候选基线（来自 knowledge/）</div>' + rows + '</div>';
  }

  fetch('/api/intake/baseline/options')
    .then(function (r) { return r.json(); })
    .then(renderOptions)
    .catch(function () { renderOptions(null); });

  // 进入页面：先读已保存的 1.2/1.3 结果（刷新不丢、不重调模型）
  var restored = false;
  var restoreSaved = fetch('/api/intake/status').then(function (r) { return r.json(); }).then(function (d) {
    var subs = d && d.task && d.task.subs;
    if (!subs) return;
    var r12 = subs['1.2'] && subs['1.2'].result;
    var r13 = subs['1.3'] && subs['1.3'].result;
    if (r13 && (r13.workspaceName || r13.gameSlug)) {
      var wn = el('wsname'); var gs = el('game');
      if (wn && !wn.value) wn.value = r13.workspaceName || '';
      if (gs && !gs.value) gs.value = r13.gameSlug || '';
    }
    if (subs['1.2'] && subs['1.2'].status === 'done' && r12 && r12.recommended) {
      restored = true;
      renderRecommendation({
        recommended: { path: r12.recommended, title: r12.recommendedTitle || r12.recommended },
        why: r12.why || '',
        rejected: [],
        suggestedName: r12.suggestedName,
        suggestedGameSlug: r12.suggestedGameSlug,
        title: r12.title,
      });
      el('baseline-hint').textContent = '已恢复上次判定结果（换原文后点「重新判定」）';
    }
  }).catch(function () { /* 状态读不到就当没有，走自动判定 */ });

  // 自动判定：inbox 加载完、有原文、没有已存结果就跑一次。
  // 只自动跑这一次：失败/换原文后由用户点「重新判定」，不在后台反复调模型烧钱。
  var autoRan = false;
  Promise.all([loadInbox(), restoreSaved]).then(function () {
    if (autoRan || restored || inbox.length === 0 || recommendedPath) return;
    autoRan = true;
    startRecommend();
  });

  // 1.3 名称自动保存（防抖 500ms），写失败 toast
  var nameTimer = null;
  function saveNames() {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(function () {
      var wn = el('wsname'); var gs = el('game');
      // 第 1 步永远在确认前，任务就是 draft
      post('/api/intake/baseline/names', { workspaceName: wn ? wn.value : '', gameSlug: gs ? gs.value : '' })
        .then(function (res) { if (!res.ok && res.data.message) toast(res.data.message); })
        .catch(function () { /* 网络抖动不扰人 */ });
    }, 500);
  }
  ['wsname', 'game'].forEach(function (id) {
    var input = el(id);
    if (input) input.addEventListener('input', saveNames);
  });

  var runBtn = el('baseline-run');
  if (runBtn) runBtn.addEventListener('click', function () {
    // 用户可能刚上传完还没刷新：先同步一次 inbox 再判定
    loadInbox().then(function () { startRecommend(); });
  });

  // 判定结果渲染：新判定与恢复已存结果共用
  function renderRecommendation(d, doc) {
    if (!d.recommended) {
      resultBox.innerHTML = '<p class="empty">模型没有给出可用基线：' + ((d.problems || []).join('；') || '未知原因') + '</p>';
      return;
    }
    recommendedPath = d.recommended.path;
    var rejected = (d.rejected || []).map(function (r) { return r.name + '：' + r.why; }).join('<br>');
    resultBox.innerHTML =
      '<div class="item"><div><b>推荐：' + d.recommended.path + '/（' + d.recommended.title + '）</b></div>' +
      '<div style="margin-top:4px">' + (d.why || '（模型没写依据）') + '</div>' +
      (rejected ? '<div class="muted" style="margin-top:6px">不选其它库：<br>' + rejected + '</div>' : '') +
      '</div>';
    el('baseline-confirm').disabled = false;
    el('confirm-hint').textContent = '基线：' + d.recommended.path + '/；工作区名可改';
    var nameInput = el('wsname');
    var suggested = d.suggestedName || d.title || '';
    if (nameInput && !nameInput.value && suggested) nameInput.value = suggested;
    var game = el('game');
    if (game && !game.value) {
      // 玩法目录名也吃模型的建议（拼音/英文），没有就退到文件名 slug
      if (d.suggestedGameSlug) {
        game.value = d.suggestedGameSlug;
      } else if (doc) {
        var slug = doc.replace(/\.(md|txt)$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        if (/^[a-z][a-z0-9-]*$/.test(slug)) game.value = slug;
      }
    }
  }

  function startRecommend() {
    var doc = selectedDoc();
    if (!doc) { toast('先上传原文'); return; }
    runBtn.disabled = true;
    el('baseline-hint').textContent = '正在判定…';
    post('/api/intake/baseline/recommend', { file: doc }).then(function (res) {
      runBtn.disabled = false;
      if (!res.ok) {
        el('baseline-hint').textContent = '判定失败';
        resultBox.innerHTML = '<p class="empty">' + (res.data.message || res.data.error || '判定失败') + '</p>';
        return;
      }
      if (res.data.statusWarning) toast(res.data.statusWarning);
      el('baseline-hint').textContent = res.data.model ? '模型：' + res.data.model : '';
      renderRecommendation(res.data, doc);
    }).catch(function (e) {
      runBtn.disabled = false;
      el('baseline-hint').textContent = '判定失败';
      toast('判定失败：' + e.message);
    });
  }

  var confirmBtn = el('baseline-confirm');
  if (confirmBtn) confirmBtn.addEventListener('click', function () {
    if (inbox.length === 0) { toast('先上传原文'); return; }
    var doc = selectedDoc();
    var game = String(el('game').value || '').trim().toLowerCase();
    var displayName = String(el('wsname').value || '').trim();
    if (!doc) { toast('先上传原文'); return; }
    if (!displayName) { toast('请填工作区名称（工作区页显示的就是它）'); return; }
    if (!/^[a-z][a-z0-9-]*$/.test(game)) { toast('玩法名只能用小写字母、数字、连字符，且字母开头'); return; }
    if (!recommendedPath) { toast('先让模型判定基线'); return; }
    confirmBtn.disabled = true;
    post('/api/intake/baseline/confirm', { file: doc, game: game, baseline: recommendedPath, displayName: displayName }).then(function (res) {
      if (!res.ok) {
        confirmBtn.disabled = false;
        toast('确认失败：' + (res.data.message || res.data.error));
        return;
      }
      toast('已建玩法 ' + res.data.variant + '，进入拆解…');
      setTimeout(function () { location.href = '/intake/analyze?v=' + encodeURIComponent(res.data.variant); }, 500);
    }).catch(function (e) {
      confirmBtn.disabled = false;
      toast('确认失败：' + e.message);
    });
  });
})();
`;
