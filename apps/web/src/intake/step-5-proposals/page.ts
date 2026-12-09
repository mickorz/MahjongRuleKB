// 第 5 步「proposals」的页面片段：HTML body + 本步内联 JS（原样从 intake.ts 搬出，逻辑未动）
// 内容保持原模板转义形态与缩进，由 intake/index.ts 的 shell 求值
export const BODY_5 = `<div id="plan"></div><div class="row" style="margin:16px 0">
        <button class="btn gold" id="generate">按确认结论生成提案</button>
        <span class="muted" id="generate-hint"></span>
      </div><div id="proposals"></div>`;
export const JS_5 = `  // ── 第 5 步：提案 ──
  if (STEP === "proposals") {
    var loadProposals = function () {
      api("/api/proposals").then(function (res) {
        var box = el("proposals");
        var list = (res.data.proposals || []).filter(function (p) {
          return p.target_variant === VARIANT && (p.status === "ready" || p.status === "approved" || p.status === "applied");
        });
        if (!list.length) {
          box.innerHTML = '<p class="empty">还没有生成过提案。先看下方「生成计划」——确认结论里需要新提案的条目会列在那里，点「生成提案」即可。</p>';
          return;
        }
        box.innerHTML = list.map(function (p) {
          var action = p.status === "ready"
            ? '<button class="btn" data-approve="' + p.id + '" style="padding:4px 12px;font-size:12px">批准</button>' +
              '<button class="btn" data-edit="' + p.id + '" style="padding:4px 12px;font-size:12px">编辑正文</button>'
            : p.status === "approved"
              ? '<button class="btn gold" data-apply="' + p.id + '" style="padding:4px 12px;font-size:12px">应用</button>'
              : '<span class="pill ok">已应用</span>';
          return '<div class="item" data-item="' + p.id + '"><div>' + p.id + " · " + p.proposal_type + " · " + p.status + "</div>" +
            '<div class="muted" id="cnt-' + p.id + '"></div>' +
            '<div class="path">' + p.target_path + "</div>" +
            '<div class="row" style="margin-top:6px">' + action + "</div>" +
            '<div class="editor" id="ed-' + p.id + '" hidden style="margin-top:8px">' +
              '<textarea id="ta-' + p.id + '" rows="14" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid rgba(34,29,22,.18);border-radius:7px;font:12px/1.6 ui-monospace,monospace;color:inherit;background:#FEFCF8"></textarea>' +
              '<div class="row" style="margin-top:6px">' +
                '<button class="btn" data-save="' + p.id + '" style="padding:4px 12px;font-size:12px">保存正文</button>' +
                '<button class="btn" data-cancel="' + p.id + '" style="padding:4px 12px;font-size:12px">取消</button>' +
                '<span class="muted" id="hint-' + p.id + '"></span>' +
              "</div>" +
            "</div></div>";
        }).join("");
        box.querySelectorAll("[data-approve]").forEach(function (btn) {
          btn.addEventListener("click", function () { act(btn.getAttribute("data-approve"), "approve", btn); });
        });
        box.querySelectorAll("[data-apply]").forEach(function (btn) {
          btn.addEventListener("click", function () { act(btn.getAttribute("data-apply"), "apply", btn); });
        });

        // 编辑正文：拉取当前 body 预填，保存走 POST .../body
        // 逐条补齐「N 个槽位待补」（body 不在列表接口里，单独拉）
        list.forEach(function (p) {
          if (p.status !== "ready") return;
          api("/api/proposals/" + p.id + "/body").then(function (r) {
            if (!r.ok) return;
            var n = ((r.data.body || "").match(/（待补）/g) || []).length;
            var cnt = document.getElementById("cnt-" + p.id);
            if (cnt) cnt.textContent = n > 0 ? n + " 个槽位待补" : "槽位已填完";
          });
        });

        box.querySelectorAll("[data-edit]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-edit");
            var wrap = document.getElementById("ed-" + id);
            var ta = document.getElementById("ta-" + id);
            if (!wrap.hidden) { wrap.hidden = true; return; }
            api("/api/proposals/" + id + "/body").then(function (res) {
              if (!res.ok) { toast("拉取正文失败：" + (res.data.error || res.status)); return; }
              ta.value = res.data.body || "";
              wrap.hidden = false;
              ta.focus();
            });
          });
        });
        box.querySelectorAll("[data-cancel]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            document.getElementById("ed-" + btn.getAttribute("data-cancel")).hidden = true;
          });
        });
        box.querySelectorAll("[data-save]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-save");
            var ta = document.getElementById("ta-" + id);
            var hint = document.getElementById("hint-" + id);
            btn.disabled = true;
            api("/api/proposals/" + id + "/body", { body: ta.value }).then(function (res) {
              btn.disabled = false;
              if (!res.ok) {
                hint.textContent = "保存失败：" + (res.data.message || res.data.error || res.status);
                return;
              }
              hint.textContent = "已保存（" + (ta.value.match(/（待补）/g) || []).length + " 个槽位仍待补）";
              toast("已保存 " + id + " 的正文");
            });
          });
        });
      });
    };
    var act = function (id, action, btn) {
      btn.disabled = true;
      api("/api/proposals/" + id + "/" + action, action === "approve" ? { approved_by: "local-user" } : {}).then(function (res) {
        if (!res.ok) {
          toast((action === "approve" ? "批准失败：" : "应用失败：") + (res.data.message || res.data.error || res.status));
          btn.disabled = false;
          return;
        }
        toast(action === "approve" ? "已批准 " + id : "已应用 " + id);
        loadProposals();
      });
    };
    // 计划：先展示「哪些会生成、哪些被跳过、为什么」
    var loadPlan = function () {
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/plan").then(function (res) {
        var box = el("plan");
        if (!res.ok) { box.innerHTML = '<p class="empty">还没有分析结果，请先完成前几步</p>'; return; }
        var plan = res.data;
        var items = plan.items || [];
        var skipped = plan.skipped || [];
        if (!items.length && !skipped.length) {
          box.innerHTML = '<p class="empty">第 2 步还没有提取出需求，请先回到「AI 拆解」。</p>';
          return;
        }
        var rows = items.map(function (i) {
          var why = i.blocked
            ? '<span class="pill" style="background:#FDECEA;color:#A34A3C">待补：' + i.blocked + "</span>"
            : '<span class="pill ok">可生成</span>';
          return '<div class="item"><div>' + i.statement + "</div>" +
            '<div class="path">' + i.requirement_id + (i.rule_id ? " → " + i.rule_id : "") +
            (i.proposal_operation ? " · " + i.proposal_operation : "") + (i.base_rule_ref ? " · 基座 " + i.base_rule_ref : "") + "</div>" +
            '<div class="row" style="margin-top:6px"><span class="muted">' + i.basis + "</span>" +
            (i.pendingSlots ? '<span class="pill" style="background:#FFF4E0;color:#9A6B1F">' + i.pendingSlots + " 个槽位待补</span>" : "") +
            why + "</div></div>";
        }).join("");
        var skipRows = skipped.map(function (i) {
          return '<div class="item" style="opacity:.65"><div>' + i.statement + "</div>" +
            '<div class="meta">' + i.requirement_id + " · " + (i.blocked || "不生成") + "</div></div>";
        }).join("");
        // 把「不生成」拆开：未处理 / 沿用无需提案 / 其他阻塞。
        // 只说「当前没有可直接生成的条目」等于不说原因，人会以为是坏了。
        var unanswered = 0, noNeed = 0, otherBlocked = 0;
        skipped.forEach(function (i) {
          var b = i.blocked || "";
          if (b.indexOf("还没有在") === 0) unanswered++;
          else if (b.indexOf("无需生成提案") >= 0) noNeed++;
          else otherBlocked++;
        });
        box.innerHTML =
          '<div class="stats" style="margin-bottom:12px">' +
            '<span class="stat"><b>' + plan.generatable + "</b>可生成</span>" +
            (unanswered ? '<span class="stat" style="color:#A34A3C"><b>' + unanswered + "</b>还没确认</span>" : "") +
            (noNeed ? '<span class="stat"><b>' + noNeed + "</b>沿用无需提案</span>" : "") +
            (otherBlocked ? '<span class="stat"><b>' + otherBlocked + "</b>其他原因</span>" : "") +
          "</div>" + rows +
          (skipRows ? '<div class="muted" style="margin:14px 0 6px">不生成提案的条目</div>' + skipRows : "");

        if (plan.generatable > 0) {
          el("generate-hint").textContent = "将生成 " + plan.generatable + " 条提案";
        } else if (unanswered > 0) {
          el("generate-hint").innerHTML =
            "还有 <b>" + unanswered + "</b> 条没在第 3 步确认，" +
            '<a href="/intake/confirm?v=' + encodeURIComponent(VARIANT) + '">去处理</a>' +
            (noNeed ? "；另有 " + noNeed + " 条沿用基座规则，无需提案" : "");
        } else if (noNeed > 0) {
          el("generate-hint").textContent =
            "全部 " + noNeed + " 条都选了「沿用基座规则」，没有需要生成的新提案";
        } else {
          el("generate-hint").textContent = "没有需要生成提案的条目（下方列了原因）";
        }
        var gbtn = el("generate");
        if (gbtn) gbtn.disabled = plan.generatable === 0;
      });
    };

    var genBtn = el("generate");
    if (genBtn) genBtn.addEventListener("click", function () {
      genBtn.disabled = true;
      el("generate-hint").textContent = "生成中…";
      api("/api/variant/" + encodeURIComponent(VARIANT) + "/intake/generate", {}).then(function (res) {
        genBtn.disabled = false;
        if (!res.ok) {
          el("generate-hint").textContent = "";
          toast("生成失败：" + (res.data.message || res.data.error || res.status));
          return;
        }
        var d = res.data;
        toast("已生成 " + d.created.length + " 条提案" + (d.failed.length ? "，" + d.failed.length + " 条失败" : ""));
        el("generate-hint").textContent = "已生成 " + d.created.length + " 条";
        loadPlan();
        loadProposals();
      });
    });

    loadPlan();
    loadProposals();
  }`;
