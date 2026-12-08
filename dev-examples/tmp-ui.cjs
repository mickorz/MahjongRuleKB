const fs = require("node:fs");
const p = "apps/web/src/workspaces.ts";
let t = fs.readFileSync(p, "utf8");

const oldActions = `    // 当前使用中的工作区不给删除/解除登记（后端同样拒绝，但别给会失败的按钮）
    var actions = w.current
      ? ""
      : w.managed
        ? '<button data-act="delete" data-dir="' + w.dir + '">删除</button>'
        : '<button data-act="unregister" data-dir="' + w.dir + '">解除登记</button>';`;
const newActions = `    // 当前工作区也允许删除（用户要求）：删的是当前库时会给更强的确认提示与后果说明
    var actions = w.managed
      ? '<button data-act="delete" data-dir="' + w.dir + '" data-current="' + (w.current ? "1" : "0") + '">删除</button>'
      : '<button data-act="unregister" data-dir="' + w.dir + '" data-current="' + (w.current ? "1" : "0") + '">解除登记</button>';`;
if (!t.includes(oldActions)) throw new Error("actions anchor");
t = t.replace(oldActions, newActions);

const oldConfirm = `            confirmDialog("删除工作区", "将删除 <b>" + dir + "</b> 及其全部数据（含文档与规则资产），且无法恢复。建议先用「导出」留个包。").then(function (yes) {`;
if (!t.includes(oldConfirm)) throw new Error("confirm anchor");
t = t.replace(
  oldConfirm,
  `            var isCurrent = btn.getAttribute("data-current") === "1";
            var extra = isCurrent
              ? "<br><br><b>这是当前使用中的工作区</b>：删除后工作台会不可用，直到你在本页新建或导入一个工作区。"
              : "";
            confirmDialog("删除工作区", "将删除 <b>" + dir + "</b> 及其全部数据（含文档与规则资产），且无法恢复。建议先用「导出」留个包。" + extra).then(function (yes) {`,
);
fs.writeFileSync(p, t);
console.log("ok");