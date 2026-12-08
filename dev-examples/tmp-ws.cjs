const fs = require("node:fs");

/* ---------- 1) workspaces-store：允许删除当前工作区，删完清空 kbDir ---------- */
let p = "apps/web/src/workspaces-store.ts";
let t = fs.readFileSync(p, "utf8");
const eol = t.includes("\r\n") ? "\r\n" : "\n";

const oldGuard = `  dir = resolve(dir);
  if (dir === resolve(env.currentKb)) throw new Error("不能删除当前使用中的工作区，请先切换到其他工作区");
  if (env.templateDir && resolve(env.templateDir) === dir) {`;
if (!t.includes(oldGuard)) throw new Error("delete guard anchor");
t = t.replace(
  oldGuard,
  `  dir = resolve(dir);
  // 当前工作区也允许删（用户明确要求）：删完把 kbDir 清空，而不是偷偷切到别的库。
  // 之后的可用性由服务端守卫处理：没有工作区时只放开 /workspaces，工作台要等新建/切换。
  const deletingCurrent = resolve(env.currentKb) === dir;
  if (env.templateDir && resolve(env.templateDir) === dir) {`,
);

const oldTail = `  delete registered[dir];
  config.workspaces = registered;
  writeConfig(env.userDataDir, config);
  return { ok: true, removedFiles: inLibrary, ...(trashPath ? { trashPath } : {}) };`;
if (!t.includes(oldTail)) throw new Error("delete tail anchor");
t = t.replace(
  oldTail,
  `  delete registered[dir];
  config.workspaces = registered;
  // 删的是当前库：清掉 kbDir，让 readConfigKbDir() 返回 undefined（服务端据此挡住工作台）
  if (deletingCurrent) config.kbDir = "";
  writeConfig(env.userDataDir, config);
  return {
    ok: true,
    removedFiles: inLibrary,
    ...(trashPath ? { trashPath } : {}),
    ...(deletingCurrent ? { clearedCurrent: true } : {}),
  };`,
);
fs.writeFileSync(p, t);

/* ---------- 2) index.ts：没有工作区也能启动，只放开 /workspaces ---------- */
p = "apps/web/src/index.ts";
t = fs.readFileSync(p, "utf8");
const eol2 = t.includes("\r\n") ? "\r\n" : "\n";
const oldBoot = `  if (!kbRoot) {
    console.error("[W3] 未找到工作区：设置 RULE_STUDIO_WORKSPACE 指向工作区目录（含 workspace.json），或在该目录内启动。");
    console.error("[W3] 初始化工作区：node apps/cli/src/init-workspace.ts --from <旧仓库根> --to <工作区目录>");
    process.exit(2);
  }`;
if (!t.includes(oldBoot)) throw new Error("boot anchor");
t = t.replace(
  oldBoot,
  `  // 没有工作区也照常起服务：/workspaces 里新建或导入一个即可（删光所有工作区后仍能自救）
  const hasWorkspace = Boolean(kbRoot);
  if (!kbRoot) kbRoot = process.cwd();`,
);
t = t.replace(
  `    console.log(\`[W3] 知识库根目录：\${kbRoot}\`);`,
  `    console.log(hasWorkspace ? \`[W3] 知识库根目录：\${kbRoot}\` : "[W3] 当前没有工作区：打开 /workspaces 新建或导入一个");`,
);
fs.writeFileSync(p, t);
console.log("ok");