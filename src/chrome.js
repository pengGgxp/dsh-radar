/* DSH Radar chrome: shell.overlay Frame + alert toasts + in-app mini capsule.
   Classic JS, React.createElement only.
   createRadarChrome(React) -> { Frame, Alerts, Mini }.

   Contracts kept from 0.1.x:
     Frame({ onClose, storageError, children })   modal shell, Esc + backdrop close.
     Alerts({ alerts, onOpen, onRead, onHide })   <=3 toasts, same callbacks/semantics.
   Added:
     Alerts({ mini })                             lifts the stack above the capsule.
     Mini({ counts, onOpen, onClose })            bottom-right capsule + own close.

   Every selector is scoped under rdc-* roots, so the stylesheet stays inside the
   overlay subtree and never restyles the host app. */
var createRadarChrome = (function () {
  'use strict';

  var T = {
    dialog: 'DSH Radar', close: '隐藏提醒', unnamed: '未命名会话',
    storage: '偏好设置未能保存，本次改动只在当前窗口生效。',
    needsYou: '需要我', running: '运行中', newResult: '新结果', idle: '空闲',
    total: '共', watched: '个关注会话',
    brand: '雷达', openMini: '打开会话雷达', closeMini: '隐藏悬浮胶囊',
    quiet: '暂无关注会话', hint: '点击打开会话雷达', drag: '可拖动位置',
    dragSaved: '位置已保存 · 不会拖出屏幕', dragUnsaved: '位置已调整 · 未能保存',
    agents: '协作', agentsAria: '执行中的子智能体',
    teamsHead: '执行中的协作会话', teamMore: '个未展开', unnamedTeam: '未命名协作'
  };

  /* Dark night-console palette. Declared only on our own roots: nothing leaks out. */
  var TOKENS =
    '--rdc-bg:#080f19;--rdc-surface:#0b1523;--rdc-surface-2:#101c2c;' +
    '--rdc-ink:#e6f2ff;--rdc-dim:#97abc1;' +
    '--rdc-amber:#f5b14c;--rdc-ice:#62e3ff;--rdc-mint:#67e8c4;--rdc-gray:#8b9db1;--rdc-danger:#ff7d8d;' +
    '--rdc-violet:#a98bff;' +
    '--rdc-line:rgba(151,171,193,.16);--rdc-line-strong:rgba(151,171,193,.3);';

  /* Host children inside the frame (the Radar board) read DSH alias tokens. Re-point
     them at the console palette for this subtree only, so any host-styled content
     stays legible on #080f19 and still follows the app theme outside the overlay. */
  var ALIASES =
    '--dsw-alias-bg-base:var(--rdc-bg);' +
    '--dsw-alias-bg-layer-1:var(--rdc-surface);' +
    '--dsw-alias-bg-layer-2:var(--rdc-surface-2);' +
    '--dsw-alias-label-primary:var(--rdc-ink);' +
    '--dsw-alias-label-secondary:var(--rdc-dim);' +
    '--dsw-alias-border-l1:var(--rdc-line);' +
    '--dsw-alias-border-l2:var(--rdc-line-strong);' +
    '--dsw-alias-brand-primary:var(--rdc-ice);' +
    '--dsw-alias-state-warn-primary:var(--rdc-amber);' +
    '--dsw-alias-state-success-primary:var(--rdc-mint);' +
    '--dsw-alias-state-error-primary:var(--rdc-danger);' +
    '--dsw-alias-state-idle-primary:var(--rdc-gray);';

  var CSS_FRAME = [
    '.rdc-scrim{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;pointer-events:auto;' +
      'background:radial-gradient(120% 78% at 50% -8%,rgba(32,78,116,.46),rgba(5,11,18,.9) 56%,rgba(2,6,11,.95));' +
      '-webkit-backdrop-filter:blur(3px) saturate(.9);backdrop-filter:blur(3px) saturate(.9)}',
    '.rdc-frame{' + TOKENS + ALIASES +
      'position:relative;display:flex;flex-direction:column;width:min(1160px,100%);height:min(780px,100%);min-width:0;min-height:0;overflow:hidden;' +
      'border:1px solid var(--rdc-line-strong);border-radius:16px;background:var(--rdc-bg);color:var(--rdc-ink);' +
      'box-shadow:0 36px 92px rgba(0,0,0,.66),0 0 0 1px rgba(98,227,255,.06),inset 0 1px 0 rgba(230,242,255,.06);outline:none}',
    '.rdc-frame:focus-visible{outline:2px solid var(--rdc-ice);outline-offset:-2px}',
    '.rdc-frame__grid{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.72;' +
      'background-image:linear-gradient(rgba(151,171,193,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(151,171,193,.05) 1px,transparent 1px);' +
      'background-size:46px 46px,46px 46px;' +
      '-webkit-mask-image:radial-gradient(118% 88% at 50% 0%,#000 0%,rgba(0,0,0,.5) 48%,transparent 76%);' +
      'mask-image:radial-gradient(118% 88% at 50% 0%,#000 0%,rgba(0,0,0,.5) 48%,transparent 76%)}',
    '.rdc-frame__rail{position:absolute;top:0;left:0;right:0;height:2px;z-index:2;pointer-events:none;' +
      'background:linear-gradient(90deg,transparent,rgba(151,171,193,.3),transparent)}',
    '.rdc-frame[data-accent=needsYou] .rdc-frame__rail{background:linear-gradient(90deg,transparent,rgba(245,177,76,.9) 32%,rgba(245,177,76,.3) 78%,transparent)}',
    '.rdc-frame[data-accent=running] .rdc-frame__rail{background:linear-gradient(90deg,transparent,rgba(98,227,255,.9) 32%,rgba(103,232,196,.4) 78%,transparent)}',
    '.rdc-frame[data-accent=newResult] .rdc-frame__rail{background:linear-gradient(90deg,transparent,rgba(103,232,196,.85) 32%,rgba(98,227,255,.34) 78%,transparent)}',
    '.rdc-frame[data-accent=idle] .rdc-frame__rail{background:linear-gradient(90deg,transparent,rgba(139,157,177,.55) 34%,transparent)}',
    '.rdc-frame__sheen{position:absolute;top:0;left:-36%;width:34%;height:2px;z-index:3;pointer-events:none;opacity:0;' +
      'background:linear-gradient(90deg,transparent,rgba(230,242,255,.92),transparent)}',
    '.rdc-frame[data-busy="1"] .rdc-frame__sheen{opacity:.85;animation:rdc-sheen 5s ease-in-out infinite}',
    '@keyframes rdc-sheen{0%{left:-36%}60%,100%{left:112%}}',
    '.rdc-frame__body{position:relative;z-index:1;display:flex;flex-direction:column;flex:1 1 auto;min-height:0}',
    '.rdc-note{flex:none;display:flex;align-items:flex-start;gap:8px;padding:9px 16px;' +
      'border-bottom:1px solid rgba(245,177,76,.26);background:rgba(245,177,76,.09);color:#ffd79a;font-size:12px;line-height:18px}',
    '.rdc-note::before{content:"";flex:none;width:6px;height:6px;margin-top:6px;border-radius:50%;background:var(--rdc-amber);box-shadow:0 0 8px rgba(245,177,76,.8)}',
    '@media (max-width:720px){.rdc-scrim{padding:12px}.rdc-frame{border-radius:12px}}',
    '@media (max-width:480px){.rdc-scrim{padding:8px}.rdc-frame{border-radius:10px}}',
    '@media (max-height:560px){.rdc-scrim{padding:8px}}',
    '@media (prefers-reduced-motion:reduce){.rdc-frame__sheen{display:none}.rdc-scrim{-webkit-backdrop-filter:none;backdrop-filter:none}' +
      '.rdc-frame,.rdc-frame *{animation:none!important;transition:none!important}}'
  ].join('');

  var CSS_ALERTS = [
    '.rdc-alerts{' + TOKENS +
      'position:fixed;right:18px;bottom:18px;z-index:999;display:flex;flex-direction:column;gap:8px;' +
      'width:min(344px,calc(100vw - 32px));max-height:calc(100vh - 40px);overflow:auto;overscroll-behavior:contain;pointer-events:auto;scrollbar-width:thin}',
    /* Raised while the mini capsule is on screen: clears the capsule plus its close chip. */
    '.rdc-alerts--mini{bottom:84px;max-height:calc(100vh - 190px)}',
    '.rdc-alert{--rdc-tone:var(--rdc-mint);position:relative;display:flex;align-items:flex-start;gap:2px;padding:10px 6px 10px 13px;' +
      'border:1px solid var(--rdc-line);border-left:2px solid var(--rdc-tone);border-radius:12px;' +
      'background:linear-gradient(180deg,#0d1a29,#090f19 78%);color:var(--rdc-ink);' +
      'box-shadow:0 14px 34px rgba(0,0,0,.5);animation:rdc-alert-in .22s ease-out both}',
    '.rdc-alert[data-kind=needsYou]{--rdc-tone:var(--rdc-amber);box-shadow:0 14px 34px rgba(0,0,0,.5),0 0 22px rgba(245,177,76,.1)}',
    '.rdc-alert[data-kind=newResult]{--rdc-tone:var(--rdc-mint)}',
    '.rdc-alert:hover{border-color:var(--rdc-line-strong);border-left-color:var(--rdc-tone)}',
    '@keyframes rdc-alert-in{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}',
    ':where(.rdc-alerts) :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:left}',
    '.rdc-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px}',
    '.rdc-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600;line-height:18px;color:var(--rdc-ink)}',
    '.rdc-main:hover .rdc-name{color:#fff;text-decoration:underline;text-underline-offset:2px;text-decoration-color:var(--rdc-line-strong)}',
    '.rdc-meta{display:flex;align-items:center;gap:7px;min-width:0;font-size:11px;line-height:16px;color:var(--rdc-dim)}',
    '.rdc-tag{flex:none;display:inline-flex;align-items:center;gap:5px;height:18px;padding:0 7px;' +
      'border:1px solid rgba(151,171,193,.24);border-radius:999px;background:rgba(151,171,193,.08);' +
      'font-size:10.5px;line-height:1;color:var(--rdc-tone)}',
    '.rdc-tag::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}',
    '.rdc-proj{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rdc-dim)}',
    '.rdc-x{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin-top:-2px;' +
      'border-radius:6px;font-size:14px;line-height:1;color:var(--rdc-dim);transition:color .12s ease,background .12s ease}',
    '.rdc-x:hover{color:var(--rdc-ink);background:rgba(151,171,193,.12)}',
    ':where(.rdc-alerts) :where(button:focus-visible){outline:2px solid var(--rdc-ice);outline-offset:1px;border-radius:6px}',
    '@media (max-width:480px){.rdc-alerts{right:12px;bottom:12px;width:calc(100vw - 24px)}.rdc-alerts--mini{bottom:78px}}',
    '@media (prefers-reduced-motion:reduce){.rdc-alert{animation:none}.rdc-alerts *{transition:none!important;animation:none!important}}'
  ].join('');

  var CSS_MINI = [
    '.rdc-mini{' + TOKENS +
      'position:fixed;right:18px;bottom:18px;z-index:998;display:flex;align-items:flex-end;pointer-events:auto;' +
      'animation:rdc-rise .26s ease-out both}',
    '@keyframes rdc-rise{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}',
    /* Once a position is known the inline left/top take over from right/bottom, and the
       entrance rise is over: it must never be re-armed later. `data-drag` turns the animation
       off for the whole gesture, so dropping the drag used to switch it back on and replay
       the 10px rise from scratch - the pill visibly jumped at the moment the pointer let go,
       every single drag. A placed capsule is never "rising" again, so it opts out for good. */
    '.rdc-mini[data-placed="1"]{right:auto;bottom:auto;animation:none}',
    /* A placed capsule also stops shrink-to-fit sizing. With left set and right:auto a fixed
       element's available width is "viewport - left", so the pill gets narrower the further
       right it is dragged; the clamp reads that narrower width, allows a larger x, which
       narrows it again - the two feed each other for as long as the pointer keeps pushing
       toward the edge. The collaboration gauge widens the pill, which is when the content
       starts exceeding the remaining space and the loop becomes reachable in normal use.
       width:max-content depends on the content and the media queries only, never on
       left/top; the percentage cap resolves against the viewport (the fixed element's
       containing block), so a narrow window still keeps the pill on screen. */
    '.rdc-mini[data-placed="1"]{width:max-content;max-width:calc(100% - 24px)}',
    '.rdc-mini[data-drag="1"] .rdc-pill{cursor:grabbing;transition:none}',
    '.rdc-mini[data-drag="1"]{animation:none}',
    '.rdc-pill{touch-action:none;-webkit-user-select:none;user-select:none;cursor:grab}',
    ':where(.rdc-mini) :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer}',
    '.rdc-pill{display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 16px;' +
      'border:1px solid var(--rdc-line-strong);border-radius:999px;' +
      'background:linear-gradient(180deg,#0e1b2a,#080f19 72%);color:var(--rdc-ink);' +
      'font-size:12px;line-height:1;letter-spacing:.01em;' +
      'box-shadow:0 14px 34px rgba(0,0,0,.55),inset 0 1px 0 rgba(230,242,255,.06);' +
      'transition:transform .16s ease,border-color .16s ease,opacity .16s ease}',
    '.rdc-pill:hover{transform:translateY(-1px);border-color:rgba(98,227,255,.45)}',
    '.rdc-pill:focus-visible{outline:2px solid var(--rdc-ice);outline-offset:2px}',
    '.rdc-mini[data-state=needsYou] .rdc-pill{border-color:rgba(245,177,76,.42);animation:rdc-breathe 3.4s ease-in-out infinite}',
    '.rdc-mini[data-state=running] .rdc-pill{border-color:rgba(98,227,255,.36)}',
    '.rdc-mini[data-state=newResult] .rdc-pill{border-color:rgba(103,232,196,.36)}',
    '.rdc-mini[data-empty="1"] .rdc-pill{opacity:.7}',
    '.rdc-mini[data-empty="1"]:hover .rdc-pill,.rdc-mini[data-empty="1"]:focus-within .rdc-pill{opacity:1}',
    '.rdc-mini[data-open="1"] .rdc-pill{border-color:rgba(98,227,255,.55)}',
    '@keyframes rdc-breathe{' +
      '0%,100%{box-shadow:0 14px 34px rgba(0,0,0,.55),0 0 0 1px rgba(245,177,76,.14),0 0 18px rgba(245,177,76,.1)}' +
      '50%{box-shadow:0 14px 34px rgba(0,0,0,.55),0 0 0 1px rgba(245,177,76,.34),0 0 26px rgba(245,177,76,.24)}}',
    '.rdc-brand{position:relative;width:18px;height:18px;flex:none;border-radius:50%;' +
      'border:1px solid rgba(98,227,255,.36);background:radial-gradient(circle at 50% 50%,rgba(98,227,255,.22),transparent 72%)}',
    '.rdc-brand__core{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:var(--rdc-ice);opacity:.8}',
    '.rdc-brand__scan{position:absolute;inset:-1px;border-radius:50%;opacity:0;' +
      'background:conic-gradient(from 0deg,rgba(98,227,255,.6),transparent 44%);' +
      '-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 0);' +
      'mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 0)}',
    '.rdc-mini[data-running="1"] .rdc-brand{border-color:rgba(98,227,255,.62);box-shadow:0 0 10px rgba(98,227,255,.26)}',
    '.rdc-mini[data-running="1"] .rdc-brand__scan{opacity:1;animation:rdc-spin 1.7s linear infinite}',
    '@keyframes rdc-spin{to{transform:rotate(360deg)}}',
    '.rdc-brandname{flex:none;font-size:11.5px;font-weight:600;letter-spacing:.14em;color:var(--rdc-dim)}',
    '.rdc-stats{display:inline-flex;align-items:center;gap:11px}',
    '.rdc-stat{display:inline-flex;align-items:center;gap:5px;color:var(--rdc-gray);font-variant-numeric:tabular-nums}',
    '.rdc-stat__n{font-size:12.5px;font-weight:600;line-height:1;color:currentColor}',
    '.rdc-stat__k{font-size:11px;line-height:1;color:inherit;opacity:.86;white-space:nowrap}',
    '.rdc-stat--needsYou{color:var(--rdc-amber)}',
    '.rdc-stat--running{color:var(--rdc-ice)}',
    '.rdc-stat--newResult{color:var(--rdc-mint)}',
    /* Zero counts stay visible for the at-a-glance scan but drop to muted grey. */
    '.rdc-stat[data-zero="1"]{color:var(--rdc-gray);opacity:.72}',
    '.rdc-dot{width:6px;height:6px;flex:none;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}',
    '.rdc-stat[data-zero="1"] .rdc-dot{box-shadow:none;opacity:.75}',
    '.rdc-sep{width:1px;height:16px;flex:none;background:var(--rdc-line-strong)}',
    /* Collaboration: violet is reserved for executing subagents, so it never reads as
       one of the three session states. */
    '.rdc-stat--agents{color:var(--rdc-violet)}',
    '.rdc-mini[data-agents="1"] .rdc-stat--agents .rdc-dot{animation:rdc-pulse 2.2s ease-in-out infinite}',
    '.rdc-total{display:inline-flex;align-items:center;gap:4px;color:var(--rdc-dim);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.rdc-total b{color:var(--rdc-ink);font-weight:600;font-size:12.5px}',
    '.rdc-stat--needsYou .rdc-dot{animation:rdc-pulse 2.4s ease-in-out infinite}',
    '.rdc-mini[data-running="1"] .rdc-stat--running .rdc-dot{animation:rdc-pulse 2.6s ease-in-out infinite}',
    '.rdc-mini[data-new-result="1"] .rdc-stat--newResult .rdc-dot{animation:rdc-ping 2.6s ease-out infinite}',
    '@keyframes rdc-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.42;transform:scale(.8)}}',
    '@keyframes rdc-ping{0%{box-shadow:0 0 0 0 rgba(103,232,196,.6)}70%{box-shadow:0 0 0 5px rgba(103,232,196,0)}100%{box-shadow:0 0 0 0 rgba(103,232,196,0)}}',
    /* Independent close chip: visible at rest, full strength on hover/focus. */
    '.rdc-pill__close{position:absolute;top:-7px;right:-7px;display:inline-flex;align-items:center;justify-content:center;' +
      'width:18px;height:18px;border:1px solid var(--rdc-line-strong);border-radius:50%;background:#0b1523;' +
      'font-size:11px;line-height:1;color:var(--rdc-dim);opacity:.4;' +
      'transition:opacity .14s ease,color .14s ease,border-color .14s ease,background .14s ease}',
    '.rdc-mini:hover .rdc-pill__close,.rdc-mini:focus-within .rdc-pill__close{opacity:1}',
    '.rdc-pill__close:hover{color:var(--rdc-ink);border-color:rgba(255,125,141,.7);background:#141d2b}',
    '.rdc-pill__close:focus-visible{outline:2px solid var(--rdc-ice);outline-offset:1px;opacity:1}',
    '.rdc-tip{position:absolute;right:0;bottom:calc(100% + 12px);min-width:200px;max-width:min(300px,calc(100vw - 36px));' +
      'padding:9px 11px 8px;border:1px solid var(--rdc-line-strong);border-radius:10px;' +
      'background:linear-gradient(180deg,#0d1a29,#0a1220);color:var(--rdc-ink);' +
      'font-size:11.5px;line-height:17px;text-align:left;box-shadow:0 16px 38px rgba(0,0,0,.62);' +
      'opacity:0;visibility:hidden;transform:translateY(4px);pointer-events:none;' +
      'transition:opacity .14s ease,transform .14s ease,visibility .14s ease}',
    '.rdc-mini:hover .rdc-tip,.rdc-mini:focus-within .rdc-tip{opacity:1;visibility:visible;transform:translateY(0)}',
    '.rdc-tip::after{content:"";position:absolute;right:17px;top:100%;width:0;height:0;' +
      'border:6px solid transparent;border-top-color:rgba(151,171,193,.3)}',
    '.rdc-tip__row{display:flex;align-items:center;justify-content:space-between;gap:10px}',
    '.rdc-tip__row + .rdc-tip__row{margin-top:2px}',
    '.rdc-tip__k{display:inline-flex;align-items:center;gap:6px;color:var(--rdc-dim)}',
    '.rdc-tip__v{font-weight:600;font-variant-numeric:tabular-nums;color:var(--rdc-ink)}',
    '.rdc-tip__hint{margin-top:7px;padding-top:6px;border-top:1px solid var(--rdc-line);color:var(--rdc-dim);font-size:11px}',
    '.rdc-tip__sect{margin-top:7px;padding-top:6px;border-top:1px solid var(--rdc-line);color:var(--rdc-dim);font-size:11px;line-height:16px}',
    '.rdc-tip__team{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:3px;line-height:16px}',
    '.rdc-tip__teamname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rdc-ink);opacity:.9}',
    '.rdc-tip__teamn{flex:none;font-weight:600;color:var(--rdc-violet);font-variant-numeric:tabular-nums}',
    '@media (max-width:560px){' +
      '.rdc-mini{right:12px;bottom:12px}' +
      '.rdc-brandname,.rdc-stat__k{display:none}' +
      '.rdc-pill{padding:0 12px;gap:8px}' +
      '.rdc-stats{gap:8px}}',
    /* The collaboration gauge is the first thing to shed on narrow windows: its number
       survives (still readable), only the label text and the extra gap go. */
    '@media (max-width:460px){.rdc-stat--agents .rdc-stat__k{display:none}.rdc-stats{gap:7px}}',
    '@media (max-width:380px){.rdc-total__k{display:none}}',
    '@media (prefers-reduced-motion:reduce){' +
      '.rdc-mini{animation:none}' +
      '.rdc-mini *,.rdc-mini *::before,.rdc-mini *::after{animation:none!important;transition:none!important}' +
      '.rdc-tip{transform:none}}'
  ].join('');

  /* shell.overlay parents render pointer-events:none; these roots opt back in explicitly. */
  var PTR = { pointerEvents: 'auto' };
  var TONE = {
    needsYou: 'var(--rdc-amber)',
    running: 'var(--rdc-ice)',
    newResult: 'var(--rdc-mint)',
    idle: 'var(--rdc-gray)',
    agents: 'var(--rdc-violet)'
  };

  function str(value, fallback) {
    var s = value == null ? '' : String(value).trim();
    return s || fallback || '';
  }
  function num(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  /* Keeps Tab inside the modal, without depending on a focus-trap library. */
  function focusables(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    var nodes = root.querySelectorAll(
      'a[href],button,input,select,textarea,[tabindex]'
    );
    var out = [];
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!node || node.disabled || node.getAttribute('aria-hidden') === 'true') continue;
      if (node.getAttribute('tabindex') === '-1') continue;
      out.push(node);
    }
    return out;
  }
  function editable(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = String(node.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (node.isContentEditable === true) return true;
    return String((node.getAttribute && node.getAttribute('contenteditable')) || '').toLowerCase() === 'true';
  }
  /* Esc inside an editor (alias field, add-session search) belongs to that component:
     it cancels the edit. Climbing from the event target also covers IME composition
     and the field's own wrapper elements. */
  function ownsEscape(event, root) {
    var node = event && event.target;
    if (event && (event.isComposing || event.keyCode === 229)) return true;
    for (var depth = 0; node && depth < 12; depth += 1) {
      if (editable(node)) return true;
      if (!root || node === root) return false;
      node = node.parentNode;
    }
    return false;
  }

  /* Capsule position memory. Bounds and the drag threshold come only from the shared
     RadarPosition pure functions; when that module is absent the capsule keeps its CSS
     bottom-right anchor and dragging stays off rather than growing a second clamp. */
  var POS_KEY = 'dsh-radar:mini-position:v1';
  function positionApi() {
    var api = typeof RadarPosition !== 'undefined' ? RadarPosition : null;
    if (!api || typeof api.clamp !== 'function' || typeof api.moved !== 'function') return null;
    return api;
  }
  function memory() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_e) { return null; }
  }
  function readPos() {
    var store = memory();
    if (!store) return null;
    try {
      var raw = store.getItem(POS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      var x = Number(parsed && parsed.x), y = Number(parsed && parsed.y);
      return isFinite(x) && isFinite(y) ? { x: x, y: y } : null;
    } catch (_e) { return null; }
  }
  function writePos(pos) {
    var store = memory();
    if (!store || !pos) return false;
    try {
      store.setItem(POS_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }));
      return true;
    } catch (_e) { return false; }
  }

  function createRadarChrome(React) {
    if (!React || !React.createElement) throw new Error('createRadarChrome requires React');
    var h = React.createElement;
    // Rendered in-tree, so React unmounts the stylesheet with the component: no global leftovers.
    function sheet(css, key) { return h('style', { key: key }, css); }

    function accentOf(counts) {
      if (!counts) return 'idle';
      if (num(counts.needsYou)) return 'needsYou';
      if (num(counts.running)) return 'running';
      if (num(counts.newResult)) return 'newResult';
      return 'idle';
    }

    /* Toasts sit bottom-right, clear of DSH's top bar and its window controls.
       `mini` raises the stack so it never overlaps the floating capsule. */
    function Alerts(props) {
      var p = props || {};
      var limit = num(p.max) || 3;
      var list = Array.isArray(p.alerts) ? p.alerts.slice(0, limit) : [];
      if (!list.length) return null;
      return h('div', {
        className: 'rdc-alerts' + (p.mini ? ' rdc-alerts--mini' : ''),
        'aria-live': 'polite', 'aria-label': T.dialog, style: PTR
      },
        sheet(CSS_ALERTS, 'rdc-alerts-css'),
        list.map(function (item, i) {
          var id = item && (item.id || item.sessionId);
          var name = str(item && (item.displayName || item.title || id), T.unnamed);
          var project = str(item && (item.project || item.projectName));
          var kind = item && (item.needsYou === true || item.column === 'needsYou') ? 'needsYou' : 'newResult';
          var tag = kind === 'needsYou' ? T.needsYou : T.newResult;
          return h('div', { key: str(id, i), className: 'rdc-alert', role: 'status', 'data-kind': kind },
            h('button', {
              type: 'button', className: 'rdc-main', title: name,
              onClick: function () {
                if (!id) return;
                var opened = typeof p.onOpen === 'function' ? p.onOpen(id) : false;
                if (opened !== false && typeof p.onRead === 'function') p.onRead(id);
              }
            },
              h('span', { className: 'rdc-name' }, name),
              h('span', { className: 'rdc-meta' },
                h('span', { className: 'rdc-tag' }, tag),
                project ? h('span', { className: 'rdc-proj' }, project) : null)),
            h('button', {
              type: 'button', className: 'rdc-x', title: T.close, 'aria-label': T.close + '：' + name,
              onClick: function () { if (id && typeof p.onHide === 'function') p.onHide(id); }
            }, '\u00d7'));
        }));
    }

    /* Modal console shell: Esc and backdrop click close; focus returns to the opener;
       Tab is kept inside the dialog. Size is 1160x780 but always fits a smaller window. */
    function Frame(props) {
      var p = props || {};
      var counts = p.counts || null;
      var box = React.useRef ? React.useRef(null) : { current: null };
      var latest = React.useRef ? React.useRef(p.onClose) : { current: p.onClose };
      latest.current = p.onClose;
      if (React.useEffect) React.useEffect(function () {
        var doc = typeof document !== 'undefined' ? document : null;
        if (!doc) return undefined;
        var opener = doc.activeElement;
        if (box.current && box.current.focus) { try { box.current.focus(); } catch (_e) {} }
        function onKey(event) {
          var key = event.key;
          if (key === 'Escape' || event.keyCode === 27) {
            // An open editor cancels itself; the shell must not also close.
            if (ownsEscape(event, box.current)) return;
            event.preventDefault();
            event.stopPropagation();
            if (typeof latest.current === 'function') latest.current();
            return;
          }
          if (key !== 'Tab' && event.keyCode !== 9) return;
          var root = box.current;
          if (!root) return;
          var nodes = focusables(root);
          if (!nodes.length) {
            event.preventDefault();
            if (root.focus) root.focus();
            return;
          }
          var first = nodes[0], last = nodes[nodes.length - 1], active = doc.activeElement;
          if (event.shiftKey) {
            if (active === first || active === root || nodes.indexOf(active) < 0) {
              event.preventDefault();
              last.focus();
            }
          } else if (active === last || active === root) {
            event.preventDefault();
            first.focus();
          }
        }
        doc.addEventListener('keydown', onKey, true);
        return function () {
          doc.removeEventListener('keydown', onKey, true);
          try { if (opener && opener.isConnected && opener.focus) opener.focus(); } catch (_e) {}
        };
      }, []);
      var storageNote = p.storageError
        ? h('div', { className: 'rdc-note', role: 'alert' },
          typeof p.storageError === 'string' ? p.storageError : T.storage)
        : null;
      return h('div', {
        className: 'rdc-scrim', style: PTR,
        onMouseDown: function (event) {
          if (event.target === event.currentTarget && typeof p.onClose === 'function') p.onClose();
        }
      },
        h('div', {
          className: 'rdc-frame', ref: box, role: 'dialog', tabIndex: -1,
          'aria-modal': 'true', 'aria-label': str(p.label, T.dialog),
          'data-accent': accentOf(counts), 'data-busy': counts && num(counts.running) ? '1' : '0'
        },
          sheet(CSS_FRAME, 'rdc-frame-css'),
          h('span', { className: 'rdc-frame__rail', 'aria-hidden': 'true' }),
          h('span', { className: 'rdc-frame__sheen', 'aria-hidden': 'true' }),
          h('span', { className: 'rdc-frame__grid', 'aria-hidden': 'true' }),
          storageNote,
          h('div', { className: 'rdc-frame__body' }, p.children)));
    }

    /* In-app floating capsule, bottom right. Click opens the board; the close chip
       hides the capsule itself (independent from the board's close button). */
    function Mini(props) {
      var p = props || {};
      var api = positionApi();
      var root = React.useRef ? React.useRef(null) : { current: null };
      var dropState = React.useState ? React.useState(null) : [null, function () {}];
      var drop = dropState[0];
      var setDrop = dropState[1];
      var dragState = React.useState ? React.useState(false) : [false, function () {}];
      var dragging = dragState[0];
      var setDragging = dragState[1];
      var savedState = React.useState ? React.useState(false) : [false, function () {}];
      var saved = savedState[0];
      var setSaved = savedState[1];
      // The stored position is what the first render already shows, before any clamp runs.
      var placed = readPos();
      // Mutable gesture bookkeeping: pointer id, grab offset, origin and "did it move".
      var gesture = React.useRef ? React.useRef(null) : { current: null };
      /* The last geometry this capsule actually published. A fixed pill reports a new
         box on every pointer event and on every content change (the collaboration gauge
         appears/disappears), so diffing against what is already on screen is what keeps
         dragging and resizing from re-rendering on unchanged coordinates. A ref, not the
         state value: the window-level release handler closes over a stale render. */
      var pushed = React.useRef ? React.useRef(placed) : { current: placed };
      // A drag must not be followed by the synthetic click that opens the board.
      var swallow = React.useRef ? React.useRef(false) : { current: false };
      function setPos(next) {
        var last = pushed.current;
        // Clearing back to the CSS anchor is a real change; an already-unplaced capsule is not.
        if (!next) {
          if (!last) return false;
          pushed.current = null;
          setDrop(null);
          return true;
        }
        if (last && last.x === next.x && last.y === next.y) return false;
        pushed.current = next;
        setDrop(next);
        return true;
      }

      function box() {
        var node = root.current;
        if (!node || typeof node.getBoundingClientRect !== 'function') return null;
        return node.getBoundingClientRect();
      }
      function viewport() {
        var doc = typeof document !== 'undefined' ? document.documentElement : null;
        var win = typeof window !== 'undefined' ? window : null;
        var w = doc && doc.clientWidth || win && win.innerWidth || 0;
        var h = doc && doc.clientHeight || win && win.innerHeight || 0;
        return { width: w, height: h };
      }
      function settle(x, y) {
        var rect = box();
        var vp = viewport();
        if (!rect || !vp.width || !vp.height) return { x: x, y: y };
        return api.clamp(x, y, rect.width, rect.height, vp.width, vp.height);
      }
      function onPointerDown(event) {
        if (!api || p.draggable === false) return;
        if (event.button != null && event.button !== 0) return;
        // Clear any stale guard so a suppressed click never eats the next real one.
        swallow.current = false;
        var rect = box();
        if (!rect) return;
        gesture.current = {
          id: event.pointerId, startX: event.clientX, startY: event.clientY,
          baseX: rect.left, baseY: rect.top, moved: false, x: rect.left, y: rect.top
        };
        var target = event.currentTarget;
        if (target && target.setPointerCapture && event.pointerId != null) {
          try { target.setPointerCapture(event.pointerId); } catch (_e) {}
        }
      }
      function onPointerMove(event) {
        var g = gesture.current;
        if (!g || g.id !== event.pointerId) return;
        var dx = event.clientX - g.startX;
        var dy = event.clientY - g.startY;
        if (!g.moved && !api.moved(dx, dy)) return;
        g.moved = true;
        if (event.cancelable) event.preventDefault();
        // Unconditional: this closure can be stale once a release fires on window.
        setDragging(true);
        var next = settle(g.baseX + dx, g.baseY + dy);
        // Gesture bookkeeping always advances; only the render is skipped below.
        g.x = next.x;
        g.y = next.y;
        // A pointer that keeps firing at the same clamped edge must not re-render per event:
        // only a real change repositions the capsule.
        setPos(next);
      }
      function finish(event) {
        var g = gesture.current;
        if (!g || g.id !== event.pointerId) return;
        gesture.current = null;
        if (g.moved) {
          swallow.current = true;
          // Only claim the position is saved when the write actually succeeded.
          setSaved(writePos({ x: g.x, y: g.y }) ? 'ok' : 'failed');
          // The move already published this exact point; repeating it would only re-render.
          setPos({ x: g.x, y: g.y });
        }
        setDragging(false);
      }
      function onPointerCancel(event) {
        var g = gesture.current;
        if (!g || g.id !== event.pointerId) return;
        gesture.current = null;
        setDragging(false);
      }
      function onPillClick() {
        if (swallow.current) { swallow.current = false; return; }
        if (typeof p.onOpen === 'function') p.onOpen();
      }
      // A drag ends outside the capsule, so the release is caught on the window too.
      if (React.useEffect) React.useEffect(function () {
        if (typeof window === 'undefined') return undefined;
        function up(event) { if (gesture.current && gesture.current.id === event.pointerId) finish(event); }
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        return function () {
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
        };
      }, []);
      // Re-clamp on resize so a window shrink can never strand the capsule off-screen.
      if (React.useEffect) React.useEffect(function () {
        if (!api || typeof window === 'undefined') return undefined;
        function fit() {
          var g = gesture.current;
          var here = g && g.moved ? { x: g.x, y: g.y } : readPos();
          // No stored position: the capsule keeps its CSS anchor, so there is nothing to fit.
          if (!here) { setPos(null); return; }
          var rect = box();
          var vp = viewport();
          if (!rect || !vp.width || !vp.height) return;
          var next = api.clamp(here.x, here.y, rect.width, rect.height, vp.width, vp.height);
          // setPos drops an unchanged result, which is what stops the observer from
          // re-arming itself on every fire of a resize.
          setPos(next);
          // Persist only when the clamp actually pulled it back in, so a small window
          // does not rewrite storage on every mount.
          if (!g && (next.x !== here.x || next.y !== here.y)) writePos(next);
        }
        // Mount-time pass: a capsule restored from a larger window must be pulled back
        // in immediately, not only once the next resize fires.
        fit();
        // The capsule grows/shrinks when the collaboration gauge appears, which moves its
        // right edge. Re-fit on the observed width, not just on window resize.
        var seen = '';
        var observer = null;
        function onShrink() {
          var node = root.current;
          if (!node || typeof node.getBoundingClientRect !== 'function') return;
          // Height matters too: on a narrow window the gauge wraps and the pill gets
          // taller, which moves its bottom edge exactly like a width change moves the right.
          var rect = node.getBoundingClientRect();
          if (!rect || !rect.width) return;
          var signature = rect.width + 'x' + rect.height;
          if (signature === seen) return;
          seen = signature;
          fit();
        }
        if (typeof ResizeObserver === 'function' && root.current) {
          try {
            observer = new ResizeObserver(onShrink);
            observer.observe(root.current);
          } catch (_e) { observer = null; }
        }
        // Without ResizeObserver, a window resize is the only signal that the capsule
        // width may have changed; never double-fire when the observer is live.
        var watchWidth = !observer && typeof window !== 'undefined';
        if (watchWidth) window.addEventListener('resize', onShrink);
        window.addEventListener('resize', fit);
        return function () {
          window.removeEventListener('resize', fit);
          if (watchWidth) window.removeEventListener('resize', onShrink);
          if (observer) { try { observer.disconnect(); } catch (_e) {} }
        };
      }, []);
      if (p.visible === false) return null;
      var counts = p.counts || {};
      var needsYou = num(counts.needsYou);
      var running = num(counts.running);
      var newResult = num(counts.newResult);
      var total = counts.total == null ? needsYou + running + newResult : num(counts.total);
      var state = needsYou ? 'needsYou' : running ? 'running' : newResult ? 'newResult' : total ? 'idle' : 'empty';
      /* Collaboration is opt-in by data: only a real executing total shows the violet
         gauge, so a swarm-free session keeps the capsule exactly as it was. */
      var agents = num(counts.agents);
      var teams = [];
      if (Array.isArray(counts.teams)) {
        counts.teams.forEach(function (team) {
          if (!team || typeof team !== 'object') return;
          var busy = num(team.running);
          if (!busy) return;
          teams.push({ name: str(team.name, T.unnamedTeam), running: busy });
        });
      }
      // A per-session breakdown with running entries is execution even when the flat
      // total is absent, so the gauge follows whichever source proves activity.
      if (teams.length) {
        var listed = teams.reduce(function (sum, team) { return sum + team.running; }, 0);
        if (listed > agents) agents = listed;
      }
      var collab = agents > 0;

      var label = total
        ? T.dialog + '：' + T.needsYou + ' ' + needsYou + '，' + T.running + ' ' + running + '，' +
          T.newResult + ' ' + newResult + '，' + T.total + ' ' + total + T.watched +
          (collab ? '，' + T.agentsAria + ' ' + agents : '') + '。' + T.openMini
        : T.dialog + '：' + T.quiet + '。' + T.openMini;

      var stats = [
        { key: 'needsYou', label: T.needsYou, value: needsYou, cls: 'rdc-stat--needsYou', tone: TONE.needsYou },
        { key: 'running', label: T.running, value: running, cls: 'rdc-stat--running', tone: TONE.running },
        { key: 'newResult', label: T.newResult, value: newResult, cls: 'rdc-stat--newResult', tone: TONE.newResult }
      ];
      if (collab) stats.push({ key: 'agents', label: T.agents, value: agents, cls: 'rdc-stat--agents', tone: TONE.agents });

      var expanded = typeof p.open === 'boolean' ? { 'aria-expanded': !!p.open } : {};
      var here = drop || placed;
      var position = here && api
        ? { left: Math.round(here.x) + 'px', top: Math.round(here.y) + 'px' }
        : null;

      return h('div', {
        className: 'rdc-mini', ref: root,
        style: position ? { position: 'fixed', left: position.left, top: position.top, pointerEvents: 'auto' } : PTR,
        'data-placed': position ? '1' : '0',
        'data-drag': dragging ? '1' : '0',
        'data-state': state,
        'data-needs-you': needsYou ? '1' : '0',
        'data-running': running ? '1' : '0',
        'data-new-result': newResult ? '1' : '0',
        'data-agents': collab ? '1' : '0',
        'data-empty': total ? '0' : '1',
        'data-open': p.open ? '1' : '0'
      },
        sheet(CSS_MINI, 'rdc-mini-css'),
        h('button', Object.assign({
          type: 'button', className: 'rdc-pill', 'aria-label': label,
          'aria-haspopup': 'dialog',
          onPointerDown: onPointerDown,
          onPointerMove: onPointerMove,
          onPointerUp: finish,
          onPointerCancel: onPointerCancel,
          onClick: onPillClick
        }, expanded),
          h('span', { className: 'rdc-pill__inner', 'aria-hidden': 'true' },
            h('span', { className: 'rdc-brand' },
              h('span', { className: 'rdc-brand__scan' }),
              h('span', { className: 'rdc-brand__core' })),
            h('span', { className: 'rdc-brandname' }, T.brand),
            h('span', { className: 'rdc-stats' }, stats.map(function (entry) {
              return h('span', {
                key: entry.key, className: 'rdc-stat ' + entry.cls,
                'data-zero': entry.value ? '0' : '1'
              },
                h('span', { className: 'rdc-dot' }),
                h('b', { className: 'rdc-stat__n' }, String(entry.value)),
                h('span', { className: 'rdc-stat__k' }, entry.label));
            })),
            h('span', { className: 'rdc-sep' }),
            h('span', { className: 'rdc-total' },
              h('span', { className: 'rdc-total__k' }, T.total),
              h('b', null, String(total))))),
        typeof p.onClose === 'function'
          ? h('button', {
            type: 'button', className: 'rdc-pill__close', title: T.closeMini, 'aria-label': T.closeMini,
            onClick: function () { p.onClose(); }
          }, '\u00d7')
          : null,
        h('span', { className: 'rdc-tip', role: 'tooltip', 'aria-hidden': 'true' },
          stats.map(function (entry) {
            return h('span', { key: entry.key, className: 'rdc-tip__row' },
              h('span', { className: 'rdc-tip__k' },
                h('span', { className: 'rdc-dot', style: { color: entry.tone } }),
                entry.label),
              h('span', { className: 'rdc-tip__v' }, String(entry.value)));
          }),
          h('span', { className: 'rdc-tip__row' },
            h('span', { className: 'rdc-tip__k' }, T.total + T.watched),
            h('span', { className: 'rdc-tip__v' }, String(total))),
          collab ? h('span', { className: 'rdc-tip__sect' }, T.teamsHead,
            teams.slice(0, 4).map(function (team, index) {
              return h('span', { className: 'rdc-tip__team', key: 'team-' + index },
                h('span', { className: 'rdc-tip__teamname', title: team.name }, team.name),
                h('span', { className: 'rdc-tip__teamn' }, String(team.running)));
            }),
            teams.length > 4
              ? h('span', { className: 'rdc-tip__team' },
                h('span', { className: 'rdc-tip__teamname' }, '+' + (teams.length - 4) + ' ' + T.teamMore))
              : null) : null,
          h('span', { className: 'rdc-tip__hint' },
            total ? T.hint : T.quiet + ' · ' + T.hint),
          api ? h('span', { className: 'rdc-tip__hint' },
            saved === 'ok' ? T.dragSaved : saved === 'failed' ? T.dragUnsaved : T.drag) : null));
    }

    return { Frame: Frame, Alerts: Alerts, Mini: Mini };
  }

  return createRadarChrome;
})();
