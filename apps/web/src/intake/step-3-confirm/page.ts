// 第 3 步「confirm」的页面片段：HTML body + 本步内联 JS（原样从 intake.ts 搬出，逻辑未动）
// 内容保持原模板转义形态与缩进，由 intake/index.ts 的 shell 求值
export const BODY_3 = `<div id="confirm-progress" class="muted" style="margin-bottom:10px"></div><div id="confirm-bulk" class="row" style="margin-bottom:14px;gap:8px"></div><div id="questions"></div>`;
export const JS_3 = `  // ── 第 3 步：确认问题 ──
  if (STEP === "confirm") {
    var confirmQuestions = [];
    var confirmAnswers = {};

    /** 底部「下一步」：未答完时显示还差几个，答完立刻变成可点链接 */
    var syncFooterNext = function () {
      var btn = document.querySelector(".foot .btn.gold");
      if (!btn) return;
      var total = confirmQuestions.length;
      var answered = Object.keys(confirmAnswers).length;
      if (total > 0 && answered >= total) {
        if (btn.tagName !== "A") {
          var a = document.createElement("a");
          a.className = "btn gold";
          a.href = "/intake/requirements?v=" + encodeURIComponent(VARIANT);
          a.textContent = "下一步 →";
          btn.replaceWith(a);
        }
      } else {
        var label = total === 0 ? "待加载" : "还有 " + (total - answered) + " 个待确认";
        if (btn.tagName === "A") {
          var sp = document.createElement("span");
          sp.className = "btn gold";
          sp.setAttribute("aria-disabled", "true");
          sp.title = label;
          sp.textContent = label;
          btn.replaceWith(sp);
        } else {
          btn.textContent = label;
          btn.title = label;
        }
      }
    };

    /** 批量：一次处理掉所有未答问题（问题多了逐个点不现实） */
    var renderBulk = function () {
      var bar = el("confirm-bulk");
      if (!bar) return;
      var total = confirmQuestions.length;
      var left = confirmQuestions.filter(function (q, qi) { return !confirmAnswers[answerKeyOf(q, qi)]; });
      if (!left.length) { bar.innerHTML = ""; return; }
      bar.innerHTML =
        '<button class="btn" id="bulk-inherit" style="padding:4px 12px;font-size:12px">其余 ' + left.length + " 条全部沿用基座规则</button>" +
        '<button class="btn" id="bulk-skip" style="padding:4px 12px;font-size:12px">其余 ' + left.length + " 条全部跳过</button>" +
        '<span class="muted" style="font-size:12px">批量只影响还没答的 ' + left.length + " 条</span>";
      var doBulk = function (choice, skipped) {
        var pending = left.slice();
        var i = 0;
        var step = function () {
          if (i >= pending.length) {
            toast("已批量处理 " + pending.length + " 条");
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
            return;
          }
          var q = pending[i];
          var qi = confirmQuestions.indexOf(q);
          var key = answerKeyOf(q, qi);
          markAnswered(key, choice, skipped).then(function (ok) {
            if (ok) {
              confirmAnswers[key] = { choice: choice, skipped: skipped };
              var card = document.querySelector('[data-key="' + encodeURIComponent(key) + '"]');
              if (card) card.classList.add("done");
            }
            i++;
            step();
          });
        };
        step();
      };
      var bi = el("bulk-inherit");
      if (bi) bi.addEventListener("click", function () { doBulk("不要修改规则，沿用基座规则", false); });
      var bs = el("bulk-skip");
      if (bs) bs.addEventListener("click", function () { doBulk("", true); });
    };

    var renderConfirmProgress = function () {
      var box = el("confirm-progress");
      if (!box) return;
      var total = confirmQuestions.length;
      var answered = Object.keys(confirmAnswers).length;
      if (total === 0) { box.textContent = ""; return; }
      var pct = Math.round((answered / total) * 100);
      box.innerHTML =
        "已处理 <b>" + answered + "</b> / " + total + " 个问题" +
        (answered >= total
          ? ' <span class="pill ok">全部处理完，可以进入下一步</span>'
          : "（还有 " + (total - answered) + " 个；答完或跳过才能进入下一步）") +
        '<div style="height:4px;background:rgba(34,29,22,.10);border-radius:999px;margin-top:8px;overflow:hidden">' +
        '<div style="height:100%;width:' + pct + '%;background:#A8842E;transition:width .2s"></div></div>';
    };

    api("/api/variant/" + encodeURIComponent(VARIANT) + "/extraction").then(function (res) {
      var box = el("questions");
      if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成第 2 步</p>'; return; }
      confirmQuestions = res.data.questions || [];
      confirmAnswers = res.data.answers || {};
      var questions = confirmQuestions;
      var answers = confirmAnswers;

      if (!questions.length) {
        box.innerHTML = '<p class="empty">没有问题需要确认，可以直接进入下一步</p>';
        syncFooterNext();
        return;
      }

      box.innerHTML = questions.map(function (q, qi) {
        var key = answerKeyOf(q, qi);
        var picked = answers[key];
        var pickedLabel = picked && !picked.skipped ? upgradeChoice(picked.choice) : "";
        var cls = "q" + (picked ? " done" : "");
        var badge = picked ? '<span class="pill ok">' + (picked.skipped ? "已跳过" : pickedLabel) + "</span>" : "";
        var opts = (q.options || []).map(function (o) {
          var on = pickedLabel && pickedLabel === o.label ? " on" : "";
          return '<button class="q-opt' + on + '" data-q="' + encodeURIComponent(key) + '" data-label="' + encodeURIComponent(o.label) + '">' +
            o.label + (o.description ? '<span class="d">' + o.description + "</span>" : "") + "</button>";
        }).join("");
        var ids = (q.requirement_ids || []);
        var idsLine = ids.length
          ? '<div class="muted" style="margin-top:4px;font-size:12px">涉及 ' + ids.length + " 条需求：" + ids.join("、") + "</div>"
          : "";
        // AI 建议：只展示，不预选。判断不了就没有这一行。
        var rec = q.recommendation;
        var recRow = "";
        if (rec) {
          var recLabel = { inherit: "沿用", modify: "修改", add: "新增", not_applicable: "不采用" }[rec.action] || rec.action;
          var weak = rec.confidence < 0.5;
          recRow = '<div class="q-rec' + (weak ? " weak" : "") + '">' +
            "AI 建议：<b>" + recLabel + "</b> · " + rec.reason +
            (weak ? ' <span class="pill">把握不大</span>' : "") +
            "</div>";
        }
        // 自定义答案：已答内容不在预设选项里 → 回填输入框并标记选中
        var isCustom = pickedLabel && !(q.options || []).some(function (o) { return o.label === pickedLabel; });
        var customVal = isCustom ? pickedLabel : "";
        var customRow =
          '<div class="q-custom">' +
            '<input type="text" data-custom="' + encodeURIComponent(key) + '" maxlength="200" ' +
              'placeholder="其他（自己写，例如：底分改为 2）" value="' + escAttr(customVal) + '">' +
            '<button class="btn" data-custom-ok="' + encodeURIComponent(key) + '">确认</button>' +
          "</div>";
        return '<div class="' + cls + '" data-key="' + encodeURIComponent(key) + '">' +
          (q.header ? '<div class="muted" style="margin-bottom:4px">' + q.header + "</div>" : "") +
          '<div class="q-title">' + q.question + "</div>" + idsLine + recRow +
          '<div class="q-opts">' + opts + "</div>" + customRow +
          '<div class="q-actions"><button class="btn" data-skip="' + encodeURIComponent(key) + '" style="padding:4px 10px;font-size:12px">跳过</button>' + badge + "</div>" +
        "</div>";
      }).join("");

      renderConfirmProgress();
      syncFooterNext();
      renderBulk();

      box.querySelectorAll(".q-opt").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = decodeURIComponent(btn.getAttribute("data-q"));
          var label = decodeURIComponent(btn.getAttribute("data-label"));
          markAnswered(key, label, false).then(function (ok) {
            if (!ok) return;
            var card = btn.closest(".q");
            card.querySelectorAll(".q-opt").forEach(function (b) { b.classList.remove("on"); });
            btn.classList.add("on");
            card.classList.add("done");
            var ci = card.querySelector("[data-custom]");
            if (ci) ci.value = "";
            confirmAnswers[key] = { choice: label, skipped: false };
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
          });
        });
      });
      // 自定义答案：回车或点「确认」都提交
      var submitCustom = function (key) {
        var input = box.querySelector('[data-custom="' + encodeURIComponent(key) + '"]');
        if (!input) return;
        var text = String(input.value || "").trim();
        if (!text) { toast("还没填内容"); input.focus(); return; }
        markAnswered(key, text, false).then(function (ok) {
          if (!ok) return;
          var card = input.closest(".q");
          card.querySelectorAll(".q-opt").forEach(function (b) { b.classList.remove("on"); });
          card.classList.add("done");
          card.querySelectorAll(".q-actions .pill").forEach(function (n) { n.remove(); });
          var actions = card.querySelector(".q-actions");
          if (actions) {
            var pill = document.createElement("span");
            pill.className = "pill ok";
            pill.textContent = text;
            actions.appendChild(pill);
          }
          confirmAnswers[key] = { choice: text, skipped: false };
          renderConfirmProgress();
          syncFooterNext();
          renderBulk();
        });
      };
      box.querySelectorAll("[data-custom-ok]").forEach(function (btn) {
        btn.addEventListener("click", function () { submitCustom(decodeURIComponent(btn.getAttribute("data-custom-ok"))); });
      });
      box.querySelectorAll("[data-custom]").forEach(function (input) {
        input.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); submitCustom(decodeURIComponent(input.getAttribute("data-custom"))); }
        });
      });

      box.querySelectorAll("[data-skip]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = decodeURIComponent(btn.getAttribute("data-skip"));
          markAnswered(key, "", true).then(function (ok) {
            if (!ok) return;
            var card = btn.closest(".q");
            card.classList.add("done");
            confirmAnswers[key] = { choice: "", skipped: true };
            renderConfirmProgress();
            syncFooterNext();
            renderBulk();
          });
        });
      });
    }).catch(function (e) { toast("加载失败：" + e.message); });
  }
`;
