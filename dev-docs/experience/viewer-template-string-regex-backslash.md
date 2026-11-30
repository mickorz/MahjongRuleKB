# viewer.ts 模板字符串内嵌 JS 的正则反斜杠被吃

- 日期：2026-11-30
- 关键词：模板字符串、正则转义、MINGW64 heredoc、静默语法错误

## 问题现象

`apps/web/src/viewer.ts` 的 `viewerHtml()` 把整页 JS 放在模板字符串里。在其中新增含正则字面量的代码（如 `/^https?:\/\//i`、`/\r?\n/`）后，页面**整个 script 静默瘫痪**：无 console 报错（仅有资源 404），所有顶层函数 `typeof` 均为 undefined，onboarding 弹窗不弹。

用 `new Function(scriptText)` 离线检测才暴露：`Invalid regular expression: missing /`。

## 根因

两层转义叠加：

1. **模板字符串**：源文件里的 `\/` 在模板求值后变成 `/`，生成的 HTML 里正则变成 `/^https?:///i`（提前终止字面量）。`\r`、`\n` 更隐蔽——变成实际控制字符，正则字面量含换行直接语法错误。
2. **修复时写文件的工具链**：
   - edit 工具的 JSON 参数：`\\/` 解码后是 `\/`（还差一层）
   - **MINGW64 bash 带引号 heredoc（`<< 'EOF'`）仍然吞 `\\` → `\`**（MSYS 特有行为，违反 POSIX 预期），python/node 脚本里的转义写几层都会被吃掉一层

第二次踩坑：修复 `https?:` 正则时漏了同一批新增的 `split(/\r?\n/)`——同一批新增代码要**逐个正则检查**，不是只修报错那个。

## 解决方案

在 bash 里改这类文件时用 `chr(92)`（Python）/ `String.fromCharCode(92)` 构造反斜杠，完全绕开 heredoc 转义：

```bash
python << 'PYEOF'
B = chr(92)
old = '...{1,64}' + B + '/[A-Za...'   # 单反斜杠版本
new = '...{1,64}' + B + B + '/[A-Za...'  # 双反斜杠版本（模板求值后还原为 \/）
PYEOF
```

写完后必须离线验证语法（一条命令）：

```bash
node -e "const {viewerHtml} = await import('./apps/web/src/viewer.ts');
const code = viewerHtml({}).match(/<script>([\s\S]*?)<\/script>/)[1];
try { new Function(code); console.log('OK'); } catch(e) { console.log('BROKEN:', e.message); }"
```

## 预防

1. **viewer.ts 模板字符串里新增任何正则，源文件里反斜杠一律双写**；写完立即跑上面的语法检测
2. 同一次新增的多处正则要全部检查（语法错误只有第一个，后面的不报）
3. 症状记忆：页面 HTML 正常但所有交互失效 + `typeof 函数名 === "undefined"` → 先查内嵌脚本语法
4. bash 改文件遇反斜杠一律 `chr(92)`，不要跟 heredoc 转义搏斗
