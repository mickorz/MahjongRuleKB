// 内容卡片样式（mg-*，结构对照原站 c-*）
// 首页（apps/web/src/viewer.ts）与形态总览（apps/web/src/gallery.ts）共用这一份，禁止各写一套。
export const CARD_CSS = `
  /* 面板 + 工具栏（原站 c-content-panel / c-content-toolbar） */
  .mg-panel {
    border: 1px solid var(--line); border-radius: 9px; background: var(--card);
    padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;
  }
  .mg-bar { display: flex; align-items: center; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--line-2); }
  .mg-bar-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .mg-bar-d { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-3); flex: none; }
  .mg-bar-d.gold { background: var(--gold-deep); }
  .mg-bar-d.terra { background: var(--terra); }
  .mg-bar-d.slate { background: oklch(0.62 0.04 250); }
  .mg-bar-t { font-family: var(--serif); font-size: 14.5px; font-weight: 600; color: var(--ink); }
  .mg-bar-c { font-family: var(--latin); font-style: italic; font-size: 12px; color: var(--gold-deep); }
  .mg-bar-acts { margin-left: auto; display: flex; align-items: center; gap: 6px; }
  .mg-panel-body { font-family: var(--serif); font-size: 13px; line-height: 1.8; color: var(--ink); }

  /* 身份卡（原站 c-character-identity-surface：姓名 + 信息条 + 行内编辑） */
  .mg-identity { display: flex; gap: 14px; align-items: flex-start; }
  .mg-avatar {
    width: 52px; height: 52px; border-radius: 8px; flex: none;
    display: grid; place-items: center; background: var(--gold-deep); color: #fff;
    font-family: var(--serif); font-size: 22px; font-weight: 600;
  }
  .mg-identity-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .mg-identity-name { display: flex; align-items: baseline; gap: 10px; }
  .mg-identity-name b { font-family: var(--serif); font-size: 19px; font-weight: 600; }
  .mg-identity-name span { font-size: 12px; color: var(--ink-3); }
  .mg-metabar { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
  .mg-mi { display: inline-flex; align-items: baseline; gap: 5px; font-size: 12px; }
  .mg-mi i { font-style: normal; color: var(--ink-3); font-size: 11.5px; }
  .mg-mi b { font-family: var(--serif); font-weight: 600; color: var(--ink); }

  /* 结构化列表（原站 c-structured-list：rows / key / value，grid 与 stack 两种布局） */
  .mg-rows { display: grid; gap: 8px 18px; }
  .mg-rows.grid { grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
  .mg-rows.stack { grid-template-columns: 1fr; }
  .mg-row { display: flex; gap: 10px; align-items: baseline; min-width: 0; }
  .mg-key { flex: none; width: 96px; font: 11.5px/1.6 var(--sans); color: var(--ink-3); }
  .mg-rows.stack .mg-key { width: 118px; }
  .mg-val { flex: 1; min-width: 0; font: 13px/1.6 var(--serif); color: var(--ink); }

  /* 配置面板：多配置项合成一张卡，列数按容器自适应（≤900px 强制单列） */
  .mg-config-grid {
    display: grid; gap: 8px 22px; margin: 2px 0 0;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  }
  @media (max-width: 900px) { .mg-config-grid { grid-template-columns: 1fr; } }
  /* 配置行改成两行式：第一行「键名 … 标注」，第二行「值」独占整行。
     避免长说明被挤成竖条，也保证各行的值左边缘对齐。 */
  .mg-config-grid .mg-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: baseline; }
  .mg-config-grid .mg-key { width: auto; min-width: 0; }
  .mg-config-grid .mg-val { grid-column: 1 / -1; }
  .mg-config-grid .mg-row-note { grid-column: 2; grid-row: 1; justify-self: end; }
  .mg-row-note { flex: none; font: 11px/1.5 var(--sans); color: var(--ink-3); }
  .mg-row-note.warn { color: var(--gold-deep); }
  .mg-val[contenteditable]:hover { background: var(--gold-wash); border-radius: 4px; }
  .mg-val[contenteditable]:focus { outline: none; background: var(--gold-wash); border-radius: 4px; box-shadow: 0 0 0 2px var(--gold-soft); }

  /* 规则卡：外壳 mg-panel + 内层瀑布分组，槽位行各自可编辑 */
  .rule-panel .mg-reader-group h3 .badge { margin-left: 6px; }
  .rule-panel .mg-reader-row + .seg-foot { margin-top: 2px; }
  .seg-foot.compact { padding-top: 2px; }
  .mg-reader-value[contenteditable] { display: block; }
  .mg-reader-value[contenteditable]:hover { background: var(--gold-wash); border-radius: 4px; }
  .mg-reader-value[contenteditable]:focus { outline: none; background: var(--gold-wash); border-radius: 4px; box-shadow: 0 0 0 2px var(--gold-soft); }

  /* 列表：带序号，可增删 / 编辑中 */
  .mg-list { display: flex; flex-direction: column; gap: 6px; }
  .mg-list-row {
    display: flex; align-items: center; gap: 10px; padding: 7px 10px;
    border: 1px solid var(--line); border-radius: 6px; background: var(--paper);
    font: 12.5px/1.6 var(--serif); color: var(--ink);
  }
  .mg-list-no { font-family: var(--latin); font-style: italic; font-size: 11.5px; color: var(--ink-3); flex: none; width: 18px; }
  .mg-x {
    margin-left: auto; width: 20px; height: 20px; flex: none; display: grid; place-items: center;
    border: none; background: none; color: var(--ink-3); cursor: pointer; border-radius: 4px; font: 14px/1 var(--sans);
  }
  .mg-x:hover { background: var(--paper-2); color: var(--terra); }
  .mg-list-row.editing { border-color: var(--gold-deep); background: var(--gold-wash); }
  .mg-list-row.editing input {
    flex: 1; min-width: 0; border: none; background: transparent; outline: none;
    font: 12.5px/1.6 var(--serif); color: var(--ink);
  }
  .mg-list-acts { display: flex; gap: 4px; flex: none; }

  /* 关系网络：中心节点 + 环绕节点（原站 c-character-rel-graph） */
  .mg-relgraph { position: relative; height: 300px; }
  .mg-relgraph > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .mg-relgraph line { stroke: var(--ink-3); stroke-width: 1.4; opacity: .5; vector-effect: non-scaling-stroke; }
  .mg-relgraph line.selected { stroke: var(--gold-deep); stroke-width: 2.4; opacity: .95; }
  .mg-relgraph line.hostile { stroke: var(--terra); stroke-width: 2; stroke-dasharray: 6 4; opacity: .8; }
  .mg-rel-center {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center;
  }
  .mg-rel-center b { font-family: var(--serif); font-size: 15px; font-weight: 600; color: var(--ink); }
  .mg-rel-center span { font: 10.5px/1.3 var(--sans); color: var(--ink-3); }
  .mg-rel-node {
    position: absolute; transform: translate(-50%, -50%); z-index: 3;
    display: flex; flex-direction: column; align-items: center; gap: 1px;
    min-width: 84px; padding: 6px 10px; border: 1.5px solid var(--line); border-radius: 10px;
    background: var(--card); cursor: pointer; font-family: inherit;
  }
  .mg-rel-node b { font: 600 12px/1.3 var(--sans); color: var(--ink); }
  .mg-rel-node span { font: 10px/1.3 var(--sans); color: var(--ink-3); }
  .mg-rel-node:hover, .mg-rel-node.selected { border-color: var(--gold); background: var(--gold-wash); }

  /* 信念卡：引文 + 来源 + 依据行 */
  .mg-belief-quote {
    margin: 0; padding: 12px 14px; border-left: 3px solid var(--gold-deep);
    background: var(--gold-wash); border-radius: 0 7px 7px 0;
    font: 600 13.5px/1.8 var(--serif); color: var(--ink);
  }
  .mg-belief-quote .badge { margin-left: 8px; vertical-align: 2px; }
  .mg-belief-src { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 10px; }
  .mg-belief-src .lab { font: 11px/1.5 var(--sans); color: var(--ink-3); margin-right: 4px; }
  .mg-belief-src .v { font: 12px/1.6 var(--serif); color: var(--ink-2); }

  /* 阅读卡：布局切换 + 分组 + 键值行 */
  .mg-reader-waterfall { display: flex; flex-direction: column; gap: 12px; }
  .mg-reader-group h3 {
    margin: 0 0 6px; font: 600 12.5px/1.5 var(--sans); color: var(--ink);
    display: flex; align-items: center; gap: 8px;
  }
  .mg-reader-group h3 span { font-family: var(--latin); font-style: italic; font-size: 11px; color: var(--ink-3); }
  .mg-reader-row { display: flex; gap: 10px; padding: 4px 0; border-top: 1px dashed var(--line-2); }
  .mg-reader-row:first-of-type { border-top: none; }
  .mg-reader-key { flex: none; width: 92px; font: 11.5px/1.6 var(--sans); color: var(--ink-3); }
  .mg-reader-value { flex: 1; min-width: 0; font: 12.5px/1.75 var(--serif); color: var(--ink); }

  /* 声音卡：左侧编号索引 + 右侧内容 */
  .mg-voice-body { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 14px; }
  .mg-voice-index { display: flex; flex-direction: column; gap: 4px; }
  .mg-voice-index button {
    display: flex; align-items: baseline; gap: 8px; padding: 7px 9px; text-align: left;
    border: 1px solid var(--line); border-radius: 6px; background: var(--card);
    font: 12px/1.4 var(--sans); color: var(--ink-2); cursor: pointer;
  }
  .mg-voice-index button.on { border-color: var(--gold-deep); background: var(--gold-wash); color: var(--ink); }
  .mg-voice-index .no { font-family: var(--latin); font-style: italic; font-size: 11px; color: var(--gold-deep); }
  .mg-voice-pane { display: flex; flex-direction: column; gap: 8px; }
  .mg-voice-quote {
    padding: 10px 12px; border: 1px dashed var(--line); border-radius: 7px;
    font: 13px/1.7 var(--serif); color: var(--ink);
  }
  .mg-voice-note { font: 11.5px/1.6 var(--sans); color: var(--ink-3); }

  /* 自由布局关系图谱（原站 .c-relationship-canvas / -edge / -edge-label / -mode） */
  .mg-relcanvas {
    position: relative; height: 320px; min-height: 300px; overflow: hidden;
    border: 1px solid var(--line); border-radius: 9px;
    background: radial-gradient(circle at 50% 46%, var(--paper-2), var(--card) 72%);
  }
  .mg-relcanvas > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .mg-rel-edge {
    stroke: var(--ink-3); stroke-width: 1.6; opacity: .52;
    vector-effect: non-scaling-stroke; transition: stroke .15s, stroke-width .15s, opacity .15s;
  }
  .mg-rel-edge.ally { stroke: var(--gold-deep); stroke-width: 2.2; opacity: .72; }
  .mg-rel-edge.hostile { stroke: var(--terra); stroke-width: 2.5; opacity: .78; }
  .mg-rel-edge.mixed { stroke: var(--terra); stroke-width: 2.3; stroke-dasharray: 8 4; opacity: .76; }
  .mg-rel-edge.secret { stroke: var(--gold); stroke-width: 2.1; stroke-dasharray: 5 4; opacity: .78; }
  .mg-rel-edge.selected { stroke-width: 2.8; opacity: 1; }

  /* 节点药丸（原站 .c-relationship-node） */
  .mg-rel-pill {
    position: absolute; z-index: 4; transform: translate(-50%, -50%);
    display: inline-flex; align-items: center; gap: 8px; max-width: 190px; min-width: 112px;
    padding: 5px; border: 1.5px solid var(--line); border-radius: 999px;
    background: var(--card); cursor: pointer; font-family: inherit; text-align: left;
  }
  .mg-rel-pill:hover, .mg-rel-pill.selected { border-color: var(--gold); }
  .mg-rel-av {
    display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: 50%;
    background: var(--ink-2); color: #fff; font: 500 12px/1 var(--serif);
  }
  .mg-rel-pill.selected .mg-rel-av { background: var(--gold-deep); }
  .mg-rel-copy { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
  .mg-rel-copy b { font: 12.5px/1.3 var(--sans); color: var(--ink); white-space: nowrap; }
  .mg-rel-copy small { font: 400 9.5px/1.25 var(--sans); color: var(--ink-3); white-space: nowrap; }

  /* 连线标签（原站 .c-relationship-edge-label） */
  .mg-rel-edge-label {
    position: absolute; z-index: 3; transform: translate(-50%, -50%); max-width: 142px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    padding: 3px 8px; border: 1px solid var(--line); border-radius: 6px;
    background: var(--card); color: var(--ink-2); font: 11px/1.4 var(--sans); cursor: pointer;
  }
  .mg-rel-edge-label:hover, .mg-rel-edge-label.selected { border-color: var(--gold); color: var(--gold-deep); }
  .mg-rel-edge-label.hostile { color: var(--terra); border-color: color-mix(in srgb, var(--terra) 35%, var(--line)); }
  .mg-rel-edge-label.ally { color: var(--gold-deep); border-color: var(--gold-soft); }
  .mg-rel-edge-label.mixed { color: var(--terra); border-color: color-mix(in srgb, var(--terra) 35%, var(--gold)); background: var(--gold-wash); }

  /* 图谱 / 列表 切换（原站 .c-relationship-mode 的圆角拼接） */
  .mg-relmode { display: inline-flex; align-items: center; gap: 0; }
  .mg-relmode .c-content-action { border-radius: 0; }
  .mg-relmode .c-content-action:first-child { border-radius: 5px 0 0 5px; }
  .mg-relmode .c-content-action:last-child { margin-left: -1px; border-radius: 0 5px 5px 0; }
  .mg-relmode .c-content-action.active { border-color: var(--gold-soft); background: var(--gold-wash); color: var(--gold-deep); }

  .mg-hint { font: 11.5px/1.6 var(--sans); color: var(--ink-3); }
`;
