# MOD-009 SDD — 音频

> SDD — 音频实现事实（源码 SOUND 10393-10722 / 解锁与开关 CONTROLS 13648-13670）· 证据 B 级（源码直读）
> 需求见 MODULE_SPEC §2/§4A 与 08-audio-animation/AUDIO_SPEC.md；数据结构（cc-music 键）见 SDD_DATA_MODEL §2.3。行号实测。

## 1. 结构：两个组件（SOUND 段 10393-10722）

- **Music**（IIFE，10402-10641）：Web Audio 实时合成 BGM，无音频文件。构建约束：源码在 audio/bgm.js，由 tools/bgm-inline.mjs 复制进此段，**副本过期构建失败**（10394-10396 注释）。内部：16 分音符时钟（1 ant step @1x，S16=π/18，~86bpm 10409）、C 大调音阶/五声修正（10410-10413）、HARM 八色和弦库（10421-10430）、动机 ASK/ANS/ANSUP（10433-10435）、LIGHT/SOFT 两种编排（10440-10449）、PRE 章节预设（10450 起，每章 -1 LU 内对齐）。接口 `Music.create(ctx,dest,{volume,probe})` → play/pause/accent(kind)/set({mode,ch,tension})（10399 注释）。
- **Sound**（10647-10722）：单例，SFX（blip/chomp/pop/crack/whoosh/idle 等，经 master gain）+ BGM 挂载。`init()` 10649-10654：懒建 AudioContext + master + 噪声 buffer + 蟋蟀环境声定时器 + `bgm=Music.create(...,probe)`；try-catch 失败置 ctx=null（全静音降级）。音量 SFX_VOL=2.5/MUSIC_VOL=0.56（响度实测记录见声明前注释 10643-10646）。

## 2. 状态跟随（probe 10661-10664）

Music 每 250ms 轮询 `Sound.probe()`：回放/求解/静默回放时返回 null（保持现状）；`{mode:'menu'|'level'|'win'|'lose', ch:floor(li/20)+1, tension}`——tension=1 当槽全占或仅剩一槽且有盒无可吃（10661-10663）。一切切换走交叉淡入淡出，从不硬切（10398）。

## 3. 开关、解锁与降级

- 解锁：浏览器手势策略——`pointerdown/pointerup/keydown` capture 级监听 `Sound.init()`（13669，全文档任何首次交互）。
- 开关：SFX `Sound.set`（10655）；音乐 `Sound.setMusic`（10656）写 `cc-music`（'1'/'0'）；菜单按钮 `musicBtnSync` 13664-13666 + onclick（13666）；音效按钮 13662。
- 线程寿命 `sync()` 10668 起：`held`（页面隐藏 visibilitychange 13867 或广告 pause）时淡出并完全停音频线程；恢复即续。
- 失败降级：无 AudioContext/构造异常 → ctx=null 全静音；probe 异常由 Music 侧消化。广告钩子 `GAME_AD_HOOKS.pause/resume` 调 `Sound.idle(true/false)`（13688-13691）。

## 4. 调用点（消费方全景）

takeBox（锁定/入槽 blip，11291-11334）、step（出盒/连体琶音/吃食 chomp/pop/crack，11527-11570）、showWin/showLose（结算音型 13346/13353）、advance（rush 提示 11522）、drawRewind（回退音 13395）、tapHint、adYes、以及 introOk 等交互确认音。`Music.accent`（10665）由灯笼/爆米花触发（accent 调用点在机制 Sync 内）。

## 5. 依赖

被几乎所有交互模块调用（无反向依赖游戏状态——只经 probe 轮询读取全局 screen/li/slots/over）；构建链依赖 tools/bgm-inline.mjs 同步；`Music.accent`（10665）由灯笼/爆米花机制触发；持久化仅 cc-music 一个键。
