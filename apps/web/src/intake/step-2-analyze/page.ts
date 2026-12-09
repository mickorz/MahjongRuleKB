// 第 2 步「analyze」的页面片段：HTML body + 本步内联 JS（原样从 intake.ts 搬出，逻辑未动）
// 内容保持原模板转义形态与缩进，由 intake/index.ts 的 shell 求值
export const BODY_2 = `
      <div class="row">
        <button class="btn gold" id="analyze">重新分析</button>
        <span class="muted" id="analyze-hint">会逐段调用模型，耗时约数十秒</span>
      </div>
      <div id="analysis" style="margin-top:16px"></div>
      <div id="progress" style="margin-top:14px"></div>
      <div id="detail" class="det"></div>`;
export const JS_2 = `  // ── 第 2 步：分析 ──
  if (STEP === "analyze") {
    var renderSummary = function (d) {
      el("analysis").innerHTML =
        '<div class="stats">' +
          '<span class="stat"><b>' + d.requirements + '</b>原子需求</span>' +
          '<span class="stat"><b>' + d.questions + '</b>待确认</span>' +
          '<span class="stat"><b>' + d.rejected + '</b>被拒</span>' +
          '<span class="stat"><b>' + d.chunks.processed + '/' + d.chunks.total + '</b>处理段落</span>' +
        "</div>" +
        '<p class="muted" style="margin-top:8px">模型：' + d.model + " · 结果已保存</p>";
    };
    /**
     * 渲染三类明细：原子需求、待确认、被拒。
     * 第二步只做展示（不在这里回答问题），回答在第三步。
     */
    var renderDetail = function (data) {
      var box = el("detail");
      if (!box) return;
      var reqs = (data.batch && data.batch.requirements) || [];
      var questions = data.questions || [];
      var rejected = data.rejected || [];

      var reqRows = reqs.map(function (r) {
        var ev = r.evidence_anchor || {};
        var loc = (ev.heading_path || []).join(" > ") + (ev.line_range ? " L" + ev.line_range[0] + "-" + ev.line_range[1] : "");
        return '<div class="det-row"><div>' + r.statement + "</div>" +
          '<div class="det-meta">' + metaHtml(r, loc) + "</div></div>";
      }).join("") || '<div class="det-empty">没有提取到需求</div>';

      var qRows = questions.map(function (q) {
        var opts = (q.options || []).map(function (o) { return '<span class="opt">' + o.label + "</span>"; }).join("");
        return '<div class="det-q"><div class="qt">' + (q.header ? "【" + q.header + "】" : "") + q.question + "</div>" +
          (opts ? "<div>" + opts + "</div>" : "") +
          (q.requirement_ids && q.requirement_ids.length ? '<div class="det-meta">关联 ' + q.requirement_ids.join("、") + "</div>" : "") +
          "</div>";
      }).join("") || '<div class="det-empty">没有问题需要确认</div>';

      var rejRows = rejected.map(function (r) {
        return '<div class="det-row"><div>' + (r.statement || "（无陈述）") + "</div>" +
          '<div class="det-rej">被拒原因：' + (r.reason || "") + "</div></div>";
      }).join("") || '<div class="det-empty">没有被拒条目</div>';

      box.innerHTML =
        '<details class="det-sec" open><summary>原子需求（' + reqs.length + '）</summary><div class="det-body">' + reqRows + "</div></details>" +
        '<details class="det-sec"' + (questions.length > 0 ? " open" : "") + '><summary>待确认（' + questions.length + '）</summary><div class="det-body">' + qRows + "</div></details>" +
        '<details class="det-sec"' + (rejected.length > 0 ? " open" : "") + '><summary>被拒（' + rejected.length + '）</summary><div class="det-body">' + rejRows + "</div></details>";
    };

    var loadExisting = function () {
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
        if (!res.ok) return;
        var d = res.data;
        var reqs = (d.batch && d.batch.requirements) || [];
        renderSummary({
          requirements: reqs.length,
          questions: (d.questions || []).length,
          rejected: (d.rejected || []).length,
          chunks: { processed: (d.candidateChunks || []).length || 1, total: (d.candidateChunks || []).length || 1 },
          model: d.model || "（上次分析结果）",
        });
        // 展示明细：需求 / 待确认 / 被拒
        renderDetail(d);
      });
    };
    // ── 进度日志：时间戳 + 一行一条，自动滚到末尾 ──
    var progressLines = [];
    var pushLog = function (text, kind) {
      var el2 = el("progress");
      if (!el2) return;
      var t = new Date();
      var pad = function (n) { return String(n).padStart(2, "0"); };
      var stamp = pad(t.getHours()) + ":" + pad(t.getMinutes()) + ":" + pad(t.getSeconds());
      var color = kind === "err" ? "#A34A3C" : kind === "ok" ? "#4F7A54" : kind === "warn" ? "#9A6B1F" : "#5E5447";
      // 多行文本：首行带时间戳，后续行缩进对齐
      var lines = String(text).split(String.fromCharCode(10));
      var html = "";
      lines.forEach(function (line, i) {
        var prefix = i === 0 ? '<span style="color:#938979">[' + stamp + "]</span> " : '<span style="color:#B8AFA2">          </span>';
        html += '<div style="color:' + color + '">' + prefix + line + "</div>";
      });
      progressLines.push(html);
      if (progressLines.length > 400) progressLines.shift();
      el2.innerHTML =
        '<div class="muted" style="margin-bottom:6px">处理日志</div>' +
        '<div id="progress-log" style="max-height:260px;overflow:auto;background:#FAF8F3;border:1px solid rgba(34,29,22,.10);' +
        'border-radius:7px;padding:8px 10px;font:12px/1.7 ui-monospace,monospace">' + progressLines.join("") + "</div>";
      var log = document.getElementById("progress-log");
      if (log) log.scrollTop = log.scrollHeight;
    };

    // 进入页面自动分析：已有有效结果就不重跑（模型调用要花钱），否则自动开始一次。
    // 与第 1 步自动判定同一套闸：autoRan 保证只自动跑一次，失败后用「重新分析」手动来。
    var autoRan = false;
    var runAnalyze = async function () {
      var btn = el("analyze");
      btn.disabled = true;
      el("analysis").innerHTML = "";
      progressLines = [];
      var pc = el("progress");
      if (pc) pc.innerHTML = "";
      el("analyze-hint").textContent = "分析中…";

      try {
        var srcRes = await api("/api/variant/" + encodeURIComponent(VARIANT) + "/sources");
        var files = (srcRes.data.files) || [];
        if (!files.length) {
          btn.disabled = false;
          el("analyze-hint").textContent = "";
          toast("先回到第 1 步导入资料");
          return;
        }
        var first = files[0];
        var m = /^CHG-(\d{3})-/.exec(first.name);
        var changeId = m ? "CHG-" + m[1] : "CHG-001";

        var res = await fetch("/api/variant/" + encodeURIComponent(VARIANT) + "/extract/stream", {
          method: "POST",
          headers: { "content-type": "application/json", "X-Rule-Studio": "1" },
          body: JSON.stringify({ change_id: changeId, source_path: first.path, source_record_id: "SRC-000001" }),
        });
        if (!res.ok || !res.body) {
          var errData = await res.json().catch(function () { return {}; });
          throw new Error(errData.message || errData.error || ("HTTP " + res.status));
        }

        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buffer = "";
        var SEP = String.fromCharCode(10, 10);
        var finalResult = null;
        for (;;) {
          var piece = await reader.read();
          if (piece.done) break;
          buffer += decoder.decode(piece.value, { stream: true });
          var cut = buffer.indexOf(SEP);
          while (cut >= 0) {
            var frame = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            cut = buffer.indexOf(SEP);
            if (frame.indexOf("data:") !== 0) continue;
            var evt;
            try { evt = JSON.parse(frame.slice(5).trim()); } catch (e2) { continue; }
            if (evt.type === "start") {
              pushLog("模型 " + evt.model + " · " + evt.chunks + " 段 · " + Math.round(evt.bytes / 1024) + " KB");
              if (evt.warning) pushLog("⚠ " + evt.warning, "err");
            } else if (evt.type === "chunk_start") {
              var where = (evt.headingPath || []).join(" > ") || "（无标题）";
              pushLog("第 " + (evt.index + 1) + "/" + evt.total + " 段：" + where + "（" + evt.chars + " 字符）");
              if (evt.preview) {
                pushLog("原文：" + evt.preview + (evt.chars > 200 ? " …" : ""));
              }
              if (evt.candidates && evt.candidates.length) {
                var candLines = ["候选基座卡（" + evt.candidates.length + " 张，供模型判断这条改的是哪张卡）："];
                evt.candidates.forEach(function (c, i) {
                  candLines.push("  " + (i + 1) + ". " + (c.name || "（无名称）") + "  [" + c.id + "]");
                });
                pushLog(candLines.join(String.fromCharCode(10)));
              }
            } else if (evt.type === "chunk_done") {
              // 三态：succeeded / partial（合法 JSON 但 0 条）/ failed（JSON 不合法）
              if (evt.outcome === "failed") {
                pushLog("　失败：模型返回不是合法 JSON（" + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）" + (evt.error ? "：" + evt.error : ""), "err");
              } else if (evt.outcome === "partial") {
                pushLog("　部分：模型返回合法 JSON 但没抽出需求（" + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）", "warn");
              } else {
                var doneLines = ["完成：+" + evt.requirements + " 条需求（模型返回 " + evt.rawLength + " 字符，耗时 " + evt.ms + " ms）"];
                if (evt.items && evt.items.length) {
                  evt.items.forEach(function (stmt, i) {
                    doneLines.push("  " + (i + 1) + ". " + stmt);
                  });
                  if (evt.requirements > evt.items.length) {
                    doneLines.push("  …（另有 " + (evt.requirements - evt.items.length) + " 条未在此展开）");
                  }
                }
                pushLog(doneLines.join(String.fromCharCode(10)), "ok");
              }
            } else if (evt.type === "chunk_error") {
              pushLog("　失败：" + evt.message + "（" + evt.ms + " ms）", "err");
            } else if (evt.type === "assembling") {
              pushLog("已收集 " + evt.totalItems + " 条原始条目，开始装配与校验");
            } else if (evt.type === "done") {
              var c = evt.chunks || {};
              var chunkNote = c.total ? "（" + c.succeeded + " 成功" + (c.partial ? " · " + c.partial + " 空" : "") + (c.failed ? " · " + c.failed + " 失败" : "") + " / " + c.total + " 段）" : "";
              pushLog("装配完成：" + evt.requirements + " 条需求 · " + evt.questions + " 个问题 · " + evt.rejected + " 条被拒" + chunkNote, c.failed || c.partial ? "warn" : "ok");
            } else if (evt.type === "result") {
              finalResult = evt;
            } else if (evt.type === "error") {
              pushLog("错误：" + evt.message, "err");
              throw new Error(evt.message);
            }
          }
        }

        btn.disabled = false;
        if (!finalResult) throw new Error("流结束但没有拿到汇总结果");
        el("analyze-hint").textContent = "分析完成，可以进入下一步";
        pushLog("全部完成，结果已保存", "ok");
        renderSummary(finalResult);
        // 详情要完整数据（含 rejected / evidence_anchor），重新拉一次
        loadExisting();
      } catch (e) {
        var b2 = el("analyze");
        if (b2) b2.disabled = false;
        el("analyze-hint").textContent = "";
        pushLog("分析失败：" + e.message, "err");
        toast("分析失败：" + e.message);
      }
    };
    el("analyze").addEventListener("click", runAnalyze);

    // 先看有没有现成结果：有就只展示，没有（且第 1 步已确认玩法）就自动跑
    // 上次分析被中断（服务进程重启）→ 不自动重跑，让人点「重新分析」：避免一进页面就烧钱
    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      if (res.ok && res.data && res.data.batch && res.data.batch.requirements) return; // 已有结果
      return fetch("/api/intake/status?task=" + encodeURIComponent(VARIANT)).then(function (r) { return r.json(); }).then(function (s) {
        var run = s && s.task && s.task.activeRun;
        if (run && run.status === "interrupted") {
          el("analyze-hint").textContent = "上次分析被中断（第 " + ((s.task.subs["2.2"].progress || {}).done || 0) + " 段），点「重新分析」从头开始";
          pushLog("上次分析在服务重启时中断，已完成分块的结果未保存，需重新开始", "warn");
          return true;
        }
        return false;
      });
    }).then(function (interrupted) {
      if (interrupted || autoRan) return;
      autoRan = true;
      runAnalyze();
    });
    loadExisting();
  }
`;
