const fs = require("node:fs");
const eolOf = (t) => (t.includes("\r\n") ? "\r\n" : "\n");

/* A) 第 1 步：加「工作区名称」输入框 */
let p = "apps/web/src/intake.ts";
let t = fs.readFileSync(p, "utf8");
const eol = eolOf(t);
const oldRow = `        <div class="row" style="margin-top:12px">
          <label class="muted" for="game">玩法目录名</label>
          <input id="game" type="text" placeholder="小写英文，如 tonglu" />
          <button class="btn gold" id="baseline-confirm" type="button" disabled>确认并开始拆解 →</button>
          <span class="muted" id="confirm-hint">先判定基线</span>
        </div>`;
if (!t.includes(oldRow)) throw new Error("row anchor");
t = t.replace(
  oldRow,
  [
    '        <div class="row" style="margin-top:12px">',
    '          <label class="muted" for="wsname">工作区名称</label>',
    '          <input id="wsname" type="text" placeholder="例如：曲靖飞小鸡麻将" />',
    '          <label class="muted" for="game">玩法目录名</label>',
    '          <input id="game" type="text" placeholder="小写英文，如 tonglu" />',
    '        </div>',
    '        <div class="row" style="margin-top:10px">',
    '          <button class="btn gold" id="baseline-confirm" type="button" disabled>确认并开始拆解 →</button>',
    '          <span class="muted" id="confirm-hint">先判定基线；工作区名会用上面填的名称</span>',
    '        </div>',
  ].join(eol),
);
fs.writeFileSync(p, t);
console.log("page ok");

/* B) 推荐结果带上原文标题；客户端预填工作区名并提交 displayName */
p = "apps/web/src/intake-baseline.ts";
t = fs.readFileSync(p, "utf8");
t = t.replace(
  `  return { recommended: matched, why, rejected, options, problems, model, raw };`,
  `  return { recommended: matched, why, rejected, options, problems, title, model, raw };`,
);
fs.writeFileSync(p, t);
console.log("baseline ok");

p = "apps/web/src/intake-baseline-client.ts";
t = fs.readFileSync(p, "utf8");
const eol2 = eolOf(t);
// 推荐成功后：预填工作区名
t = t.replace(
  `      el('baseline-confirm').disabled = false;`,
  [
    "      el('baseline-confirm').disabled = false;",
    "      var nameInput = el('wsname');",
    "      if (nameInput && !nameInput.value && d.title) nameInput.value = d.title;",
  ].join(eol2),
);
// 确认时带上 displayName；只有名称缺失才要求填
t = t.replace(
  `    var game = String(el('game').value || '').trim().toLowerCase();
    if (!doc) { toast('先上传原文'); return; }`,
  [
    "    var game = String(el('game').value || '').trim().toLowerCase();",
    "    var displayName = String(el('wsname').value || '').trim();",
    "    if (!doc) { toast('先上传原文'); return; }",
    "    if (!displayName) { toast('请填工作区名称（工作区页显示的就是它）'); return; }",
  ].join(eol2),
);
t = t.replace(
  `post('/api/intake/baseline/confirm', { file: doc, game: game, baseline: recommendedPath })`,
  `post('/api/intake/baseline/confirm', { file: doc, game: game, baseline: recommendedPath, displayName: displayName })`,
);
fs.writeFileSync(p, t);
console.log("client ok");
