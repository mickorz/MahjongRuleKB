const fs = require("node:fs");
const eolOf = (t) => (t.includes("\r\n") ? "\r\n" : "\n");

/* 1) workspaces-store：加 updatedAt（最近活动时间） */
let p = "apps/web/src/workspaces-store.ts";
let t = fs.readFileSync(p, "utf8");
const eol = eolOf(t);

t = t.replace(
  `  createdAt?: string;\n  /** 库内副本（可删除）还是外部登记（仅解除登记） */`,
  `  createdAt?: string;\n  /** 最近活动时间（ISO）：看几处关键目录/文件的 mtime，不递归扫全库 */\n  updatedAt?: string;\n  /** 库内副本（可删除）还是外部登记（仅解除登记） */`,
);

const anchor = "export function listWorkspaces(env: WorkspacesEnv): WorkspaceEntry[] {";
if (!t.includes(anchor)) throw new Error("list anchor");
const activity = [
  "/**",
  " * 最近活动时间：取几处关键位置的 mtime 最大值。",
  " * 递归扫全库在大工作区上太慢，这里只看「一改就会变」的那几层：",
  " * workspace.json、intake 进度、运行记录目录、documents/ 与 rulebook/specs/。",
  " */",
  "export function workspaceActivity(dir: string): string | undefined {",
  "  const probes = [",
  '    join(dir, WORKSPACE_META),',
  '    join(dir, ".rule-studio", "intake.json"),',
  '    join(dir, ".rule-studio", "assistant", "runs"),',
  '    join(dir, ".rule-studio"),',
  '    join(dir, "documents"),',
  '    join(dir, "rulebook", "specs"),',
  '    join(dir, "rulebook", "sources"),',
  "  ];",
  "  let newest = 0;",
  "  for (const probe of probes) {",
  "    try {",
  "      const stat = statSync(probe);",
  "      if (stat.mtimeMs > newest) newest = stat.mtimeMs;",
  "    } catch {",
  "      /* 不存在就跳过：新库可能还没有这些目录 */",
  "    }",
  "  }",
  "  return newest > 0 ? new Date(newest).toISOString() : undefined;",
  "}",
  "",
].join(eol);
t = t.replace(anchor, activity + anchor);

t = t.replace(
  `      variants: meta.variants,\n      ...(meta.createdAt ? { createdAt: meta.createdAt } : {}),`,
  `      variants: meta.variants,\n      ...(meta.createdAt ? { createdAt: meta.createdAt } : {}),\n      ...(workspaceActivity(abs) ? { updatedAt: workspaceActivity(abs) } : {}),`,
);
fs.writeFileSync(p, t);
console.log("store ok");

/* 2) 卡片：去掉路径，改显示最近更新时间 */
p = "apps/web/src/workspaces.ts";
t = fs.readFileSync(p, "utf8");
const oldBody = `        (managedBadge ? '<div class="badges">' + managedBadge + "</div>" : "") +
        '<div class="dir">' + w.dir + "</div>" +`;
if (!t.includes(oldBody)) throw new Error("card body anchor");
t = t.replace(
  oldBody,
  `        (managedBadge ? '<div class="badges">' + managedBadge + "</div>" : "") +
        '<div class="dir">' + (w.updatedAt ? "最近更新 " + fmtTime(w.updatedAt) : "还没有内容") + "</div>" +`,
);
// 时间格式化工具（卡片上方工具函数区）
const helperAnchor = `  var cardHtml = function (w, i) {`;
if (!t.includes(helperAnchor)) throw new Error("helper anchor");
t = t.replace(
  helperAnchor,
  `  // 卡片只显示「最近更新」；路径对用户没意义，留在 data-dir 里给按钮用
  var fmtTime = function (iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    var p2 = function (n) { return String(n).padStart(2, "0"); };
    var sameYear = d.getFullYear() === new Date().getFullYear();
    var md = p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    var hm = p2(d.getHours()) + ":" + p2(d.getMinutes());
    return (sameYear ? md : d.getFullYear() + "-" + md) + " " + hm;
  };

` + helperAnchor,
);
fs.writeFileSync(p, t);
console.log("card ok");
