// /settings 页：服务商与模型设置（挂载 settings-lib 预构建 bundle）
// 零构建：本文件只产出 HTML 外壳，React 关在 settings-lib.js 里
export function settingsHtml(options: { localFonts?: boolean; settingsWidget?: boolean; settingsWidgetVersion?: number } = {}): string {
  const settingsWidget = options.settingsWidget === true;
  const v = options.settingsWidgetVersion ?? 0;
  const fontLink = options.localFonts
    ? '<link rel="stylesheet" href="/fonts.css" />'
    : '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap" />';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="cache-control" content="no-store" />
<title>设置 - 策划工作台</title>
${fontLink}
<style>
  * { margin: 0; padding: 0; }
  body { background: #FEFCF8; color: #221D16; min-height: 100vh; }
  .settings-page-head {
    display: flex; align-items: center; gap: 14px;
    padding: 14px 22px; border-bottom: 1px solid rgba(34,29,22,.10); background: #FEFCF8;
  }
  .settings-page-head a { color: #8C6C22; text-decoration: none; font-size: 13px; }
  .settings-page-head a:hover { text-decoration: underline; }
  .settings-page-head .crumb { color: #7B7160; font-size: 13px; }
  .settings-fallback {
    max-width: 780px; margin: 40px auto; padding: 24px;
    border: 1px dashed rgba(34,29,22,.18); border-radius: 10px; color: #5E5447; font-size: 13.5px;
  }
  .settings-fallback code { background: #F6EFDD; padding: 1px 6px; border-radius: 4px; font-size: 12.5px; }
</style>
</head>
<body>
<header class="settings-page-head">
  <a href="/workbench">← 返回工作台</a>
  <span class="crumb">设置 / 服务商与模型</span>
</header>
<div id="settings-root"></div>
${
    settingsWidget
      ? `<link rel="stylesheet" href="/settings-widget/settings-lib.css?v=${v}" />
<script type="module">
  import { mountSettings } from "/settings-widget/settings-lib.js?v=${v}";
  mountSettings(document.getElementById("settings-root"), { cssUrl: "/settings-widget/settings-lib.css?v=${v}" });
</script>`
      : `<div class="settings-fallback">设置面板尚未构建：先运行 <code>node vendor/xc-chat/build.mjs</code> 产出 <code>apps/web/src/settings-widget/settings-lib.js</code>，重启服务后刷新本页。</div>`
  }
</body>
</html>`;
}
