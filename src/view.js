/* DSH Radar view half. Pure classic JS + React.createElement; no deps, no globals.
   Loaded before runtime.js inside the same built IIFE, which reads `createRadarViews`.
   Skin: night signal desk — #080f19 base, restrained glow, fine grid, compact on narrow screens.
   The radar / matrix panes are drawn by `createRadarScopes(React)` (src/scopes.js); this file only
   owns the frame, the header switch, record rendering, board/list fallbacks and the empty state. */
const createRadarViews = (function () {
  'use strict';

  var TEXT = {
    title: '会话雷达',
    kicker: 'LOCAL SIGNAL DESK',
    cols: { needsYou: '需要我', running: '运行中', newResult: '新结果' },
    legend: { pending: '待处理', running: '运行中', result: '结果', idle: '空闲' },
    views: { radar: '雷达', matrix: '矩阵', board: '看板', list: '列表' },
    viewTitles: { radar: '状态雷达', matrix: '项目矩阵', board: '看板', list: '列表' },
    viewLabel: '切换视图',
    switchTo: '切换到',
    mini: '悬浮', miniOn: '退出悬浮条', miniOff: '切到悬浮条',
    idle: '空闲', add: '关注会话', close: '收起', search: '搜索本机会话…', go: '搜索',
    empty: '还没有关注任何会话。从任意项目挑一个会话加入雷达。',
    emptyHead: '雷达正在扫描',
    emptyHint: '右键任意项目里的会话 →「关注到会话雷达」，信号就会出现在这里。',
    emptyCol: '暂无', allQuiet: '全部空闲', loading: '搜索中…', noHit: '没有匹配的会话',
    clearFilter: '清除筛选',
    dismiss: '关闭',
    filter: '筛选已关注的会话',
    added: '已关注', open: '打开', read: '标记已阅', unread: '设为未阅',
    addFail: '未能加入关注：该会话可能已不存在或当前不可用。',
    closeBoard: '关闭会话雷达',
    alias: '别名', remove: '移除', save: '保存', cancel: '取消',
    clear: '清空', clearAlias: '清空别名，恢复原生标题',
    fail: '无法打开该会话（目标可能已不存在），可移除关注',
    unknown: '待确认', expand: '展开直达',
    swarm: {
      title: '协作团队', detail: '协作详情', show: '展开协作详情', hide: '收起协作详情',
      running: '执行中', waiting: '等待', idle: '驻留', done: '完成', error: '异常', unknown: '待确认',
      history: '历史团队', count: ' 名成员',
      tally: '成员状态', none: '暂无执行中的子体'
    },
    scope: {
      radarTitle: 'RADAR · 状态雷达',
      matrixTitle: 'MATRIX · 项目矩阵',
      radarHint: '按状态环带定位信号，点击回到会话',
      matrixHint: '按项目分列，点击方块回到会话',
      missing: '信号组件尚未就绪，可先用看板或列表继续处理。',
      toBoard: '切回看板',
      projects: '项目',
      fail: '未能打开该会话（目标可能已不存在）；可切到看板移除关注。'
    }
  };

  /* One palette for every signal in the plugin: amber waits, ice cyan runs,
     mint brings a result, grey stays quiet. Fixed hex matches src/scopes.js tone table so the
     framed legend and the scope's own legend read as one instrument. */
  var C = {
    text: '#e6f2ff', muted: '#97abc1', dim: '#66809a',
    pending: '#f5b14c', running: '#62e3ff', result: '#67e8c4', idle: '#8b9db1',
    // Offline is not a failure: it shares the scope's grey so a sleeping session never
    // reads as an error. Only real errors keep the rose danger tone.
    offline: '#7f93a8', danger: '#ff8f85'
  };
  // Swarm is a brand channel, not a state: violet (--rd-swarm) stays distinct from every
  // status tone, so a team badge can never be read as "running" or "error".

  var CSS = [
    /* ---- tokens + base ---- */
    /* Same hexes as src/scopes.js TONES, so frame and scope share one instrument palette. */
    '.dsh-radar{--rd-bg:#080f19;--rd-line:rgba(120,168,212,.2);--rd-line-soft:rgba(120,168,212,.1);--rd-text:#e6f2ff;--rd-muted:#97abc1;--rd-dim:#66809a;--rd-hover:rgba(120,168,212,.09);--rd-pending:#f5b14c;--rd-running:#62e3ff;--rd-result:#67e8c4;--rd-idle:#8b9db1;--rd-danger:#ff8f85;--rd-swarm:#a78bfa;--rd-swarm-soft:rgba(167,139,250,.14);--rd-swarm-line:rgba(167,139,250,.34);--rd-radius:10px;--rd-radius-lg:14px;',
    'position:relative;isolation:isolate;display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;font-size:13px;line-height:20px;color:var(--rd-text);',
    'background-color:var(--rd-bg);background-image:radial-gradient(120% 80% at 8% -12%,rgba(36,86,124,.34),transparent 58%),radial-gradient(80% 60% at 108% -4%,rgba(58,44,104,.26),transparent 62%),linear-gradient(180deg,#0a1322 0%,#080f19 54%,#050a12 100%);',
    '-webkit-font-smoothing:antialiased}',
    '.dsh-radar::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background-image:linear-gradient(to right,rgba(120,168,212,.05) 1px,transparent 1px),linear-gradient(to bottom,rgba(120,168,212,.05) 1px,transparent 1px);background-size:34px 34px;',
    '-webkit-mask-image:radial-gradient(120% 100% at 50% 0,#000 0%,rgba(0,0,0,.5) 58%,transparent 100%);mask-image:radial-gradient(120% 100% at 50% 0,#000 0%,rgba(0,0,0,.5) 58%,transparent 100%)}',
    '.dsh-radar>*{position:relative;z-index:1}',
    '.dsh-radar *,.dsh-radar *::before,.dsh-radar *::after{box-sizing:border-box}',
    /* Zero-specificity reset, so every component rule below can size its own control. */
    ':where(.dsh-radar) :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer}',
    '.dsh-radar button:focus-visible,.dsh-radar input:focus-visible{outline:2px solid rgba(87,214,242,.72);outline-offset:2px}',

    /* ---- header ---- */
    '.dsh-radar__bar{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap;padding:13px 18px 11px;border-bottom:1px solid var(--rd-line-soft);background:linear-gradient(180deg,rgba(16,30,46,.72),rgba(9,17,27,.28))}',
    '.dsh-radar__brand{display:flex;align-items:baseline;gap:9px;min-width:0}',
    '.dsh-radar__title{margin:0;font-size:15px;font-weight:600;line-height:22px;letter-spacing:.04em;color:var(--rd-text);white-space:nowrap}',
    '.dsh-radar__title::before{content:"";display:inline-block;width:6px;height:6px;margin-right:8px;border-radius:50%;background:var(--rd-running);box-shadow:0 0 9px var(--rd-running);vertical-align:middle}',
    '.dsh-radar__kicker{font-size:9.5px;line-height:14px;letter-spacing:.22em;color:var(--rd-dim);white-space:nowrap}',
    '.dsh-radar__stat{font-size:11.5px;line-height:18px;color:var(--rd-muted);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.dsh-radar__statAlert{color:var(--rd-pending)}',
    '.dsh-radar__gap{flex:1 1 auto;min-width:0}',
    '.dsh-radar__field{display:flex;align-items:center;flex:1 1 168px;max-width:280px;height:30px;padding:0 9px;border:1px solid var(--rd-line);border-radius:9px;background:rgba(6,13,22,.72);transition:border-color .16s ease,box-shadow .16s ease}',
    '.dsh-radar__field:focus-within{border-color:rgba(87,214,242,.5);box-shadow:0 0 0 3px rgba(87,214,242,.09)}',
    '.dsh-radar__field input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font:inherit;font-size:12.5px;color:var(--rd-text)}',
    '.dsh-radar__field input:focus-visible{outline:0}',
    '.dsh-radar__field input::placeholder{color:var(--rd-dim)}',
    '.dsh-radar__seg{display:flex;align-items:center;gap:1px;padding:2px;border:1px solid var(--rd-line);border-radius:9px;background:rgba(7,14,24,.66)}',
    '.dsh-radar__seg button{height:24px;padding:0 10px;border-radius:7px;font-size:12px;letter-spacing:.02em;color:var(--rd-muted);transition:color .16s ease,background .16s ease,box-shadow .16s ease}',
    '.dsh-radar__seg button:hover{color:var(--rd-text);background:var(--rd-hover)}',
    '.dsh-radar__seg button[aria-pressed=true]{color:#effaff;background:linear-gradient(180deg,rgba(87,214,242,.2),rgba(87,214,242,.07));box-shadow:inset 0 0 0 1px rgba(87,214,242,.32),0 0 14px rgba(87,214,242,.14)}',
    '.dsh-radar__segSplit{width:1px;height:14px;margin:0 2px;background:var(--rd-line)}',
    '.dsh-radar__btn{height:28px;padding:0 11px;border:1px solid transparent;border-radius:8px;font-size:12px;color:var(--rd-muted);transition:color .16s ease,background .16s ease,border-color .16s ease}',
    '.dsh-radar__btn:hover{color:var(--rd-text);background:var(--rd-hover);border-color:var(--rd-line)}',
    /* Ice-cyan primary: the only filled control in the header, kept dim enough to stay quiet. */
    '.dsh-radar__btn--primary{border-color:rgba(87,214,242,.4);background:linear-gradient(180deg,rgba(87,214,242,.2),rgba(87,214,242,.06));color:#e7fbff;box-shadow:0 8px 22px -16px rgba(87,214,242,.9)}',
    '.dsh-radar__btn--primary:hover{background:linear-gradient(180deg,rgba(87,214,242,.3),rgba(87,214,242,.1));color:#fff;border-color:rgba(87,214,242,.55)}',
    '.dsh-radar__btn:disabled{opacity:.38;cursor:default}',
    '.dsh-radar__btn:disabled:hover{background:none;border-color:transparent;color:var(--rd-muted)}',
    '.dsh-radar__close{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border:1px solid transparent;border-radius:8px;font-size:15px;line-height:1;color:var(--rd-muted);transition:color .16s ease,background .16s ease}',
    '.dsh-radar__close:hover{color:var(--rd-text);background:var(--rd-hover)}',
    /* Mini/dock toggle: a quiet pill that lights up only while the floating bar is on. */
    '.dsh-radar__mini{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid var(--rd-line);border-radius:8px;font-size:12px;color:var(--rd-muted);transition:color .16s ease,border-color .16s ease,background .16s ease}',
    '.dsh-radar__mini:hover{color:var(--rd-text);background:var(--rd-hover)}',
    '.dsh-radar__miniDot{width:7px;height:7px;border-radius:2px;background:var(--rd-dim);transition:background .16s ease,box-shadow .16s ease}',
    '.dsh-radar__mini[aria-pressed=true]{color:#effaff;border-color:rgba(87,214,242,.4);background:rgba(87,214,242,.12)}',
    '.dsh-radar__mini[aria-pressed=true] .dsh-radar__miniDot{background:var(--rd-running);box-shadow:0 0 9px var(--rd-running)}',
    '.dsh-radar__mini:disabled{opacity:.38;cursor:default}',
    '.dsh-radar__mini:disabled:hover{background:none;color:var(--rd-muted)}',

    /* ---- add panel ---- */
    '.dsh-radar__add{flex:none;margin:10px 18px 0;padding:10px;border:1px solid var(--rd-line);border-radius:var(--rd-radius-lg);background:linear-gradient(180deg,rgba(17,31,46,.9),rgba(10,19,30,.9));box-shadow:0 24px 48px -34px rgba(0,0,0,.95),inset 0 1px 0 rgba(160,205,235,.06)}',
    '.dsh-radar__row{display:flex;align-items:center;gap:6px}',
    '.dsh-radar__hint{padding:2px;font-size:11.5px;line-height:18px;color:var(--rd-dim)}',
    '.dsh-radar__hits{display:flex;flex-direction:column;gap:1px;max-height:220px;overflow:auto;margin-top:6px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(120,168,212,.28) transparent}',
    '.dsh-radar__hit{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:7px}',
    '.dsh-radar__hit:hover{background:var(--rd-hover)}',
    '.dsh-radar__hitname{flex:1;min-width:0;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-radar__hitproj{flex:none;max-width:9em;font-size:11px;color:var(--rd-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-radar__err{margin-top:6px;font-size:11.5px;line-height:18px;color:var(--rd-danger)}',

    /* ---- scroll ---- */
    '.dsh-radar__scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:12px 18px 14px;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:rgba(120,168,212,.28) transparent}',
    '.dsh-radar__scroll::-webkit-scrollbar{width:10px;height:10px}',
    '.dsh-radar__scroll::-webkit-scrollbar-track{background:transparent}',
    '.dsh-radar__scroll::-webkit-scrollbar-thumb{background:rgba(120,168,212,.2);border:3px solid transparent;border-radius:9px;background-clip:content-box}',
    '.dsh-radar__scroll::-webkit-scrollbar-thumb:hover{background:rgba(120,168,212,.36);background-clip:content-box}',
    '.dsh-radar__page{width:100%;max-width:1180px;margin:0 auto}',

    /* ---- board ---- */
    '.dsh-radar__board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;gap:12px;width:100%;max-width:1180px;margin:0 auto}',
    '.dsh-radar__col{display:flex;flex-direction:column;min-width:0;border:1px solid var(--rd-line);border-radius:var(--rd-radius-lg);background:linear-gradient(180deg,rgba(15,27,42,.72),rgba(9,17,27,.82));overflow:hidden;box-shadow:inset 0 1px 0 rgba(160,205,235,.05)}',
    '.dsh-radar__colhead{display:flex;align-items:center;gap:7px;flex:none;height:32px;padding:0 10px;border-bottom:1px solid var(--rd-line-soft);background:rgba(8,16,26,.5)}',
    '.dsh-radar__dot{width:6px;height:6px;flex:none;border-radius:50%;box-shadow:0 0 7px currentColor}',
    '.dsh-radar__dot--live{animation:rdr-breathe 2.8s ease-in-out infinite}',
    '.dsh-radar__colname{margin:0;font-size:11.5px;font-weight:600;line-height:18px;letter-spacing:.06em;color:var(--rd-muted)}',
    '.dsh-radar__count{margin-left:auto;font-size:11px;line-height:18px;color:var(--rd-dim);font-variant-numeric:tabular-nums}',
    '.dsh-radar__cards{display:flex;flex-direction:column;gap:6px;padding:8px}',

    /* ---- card ---- */
    '.dsh-radar__card{position:relative;display:flex;flex-direction:column;gap:3px;padding:9px 10px;border:1px solid var(--rd-line-soft);border-radius:var(--rd-radius);background:linear-gradient(180deg,rgba(19,33,49,.88),rgba(11,20,32,.9));transition:border-color .16s ease,box-shadow .16s ease}',
    '.dsh-radar__card:hover{border-color:rgba(120,168,212,.34);box-shadow:0 14px 30px -22px rgba(0,0,0,.95),inset 0 1px 0 rgba(160,205,235,.08)}',
    '.dsh-radar__name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;text-align:left;font-size:13px;font-weight:500;line-height:18px;color:var(--rd-text)}',
    '.dsh-radar__name:hover{text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(120,168,212,.5)}',
    '.dsh-radar__meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;line-height:17px;color:var(--rd-dim)}',
    '.dsh-radar__proj{max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rd-muted)}',
    '.dsh-radar__tag{display:inline-flex;align-items:center;gap:4px;height:18px;padding:0 7px;border:1px solid var(--rd-line-soft);border-radius:999px;background:rgba(120,168,212,.08);font-size:11px;line-height:16px;color:var(--rd-muted)}',
    '.dsh-radar__tag::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}',
    '.dsh-radar__sum{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;margin:0;font-size:12px;line-height:17px;color:var(--rd-muted)}',
    '.dsh-radar__acts{display:flex;align-items:center;gap:2px;flex-wrap:wrap;margin:2px 0 0 -6px;opacity:.66;transition:opacity .16s ease}',
    '.dsh-radar__rowacts{display:flex;align-items:center;gap:2px;flex:none;opacity:.66;transition:opacity .16s ease}',
    '.dsh-radar__card:hover .dsh-radar__acts,.dsh-radar__card:focus-within .dsh-radar__acts,.dsh-radar__rowitem:hover .dsh-radar__acts,.dsh-radar__rowitem:focus-within .dsh-radar__acts{opacity:1}',
    '.dsh-radar__act{height:22px;padding:0 7px;border-radius:6px;font-size:11.5px;line-height:22px;white-space:nowrap;color:var(--rd-muted);transition:color .16s ease,background .16s ease}',
    '.dsh-radar__act:hover{background:var(--rd-hover);color:var(--rd-text)}',
    '.dsh-radar__alias{display:flex;align-items:center;gap:4px;padding:2px 0}',
    '.dsh-radar__alias input{flex:1;min-width:0;height:24px;padding:0 6px;border:1px solid var(--rd-line);border-radius:6px;background:rgba(6,13,22,.8);color:var(--rd-text);font:inherit;font-size:12px;outline:0}',
    /* One shared editor strip for every view: list rows, idle chips, radar and matrix.
       It sits under the header and outside the scroller, so opening it never jumps the body. */
    '.dsh-radar__aliasbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none;margin:10px 18px 0;padding:8px 10px;border:1px solid rgba(87,214,242,.3);border-radius:10px;background:rgba(10,21,33,.88)}',
    '.dsh-radar__aliasbar .dsh-radar__alias{flex:1 1 240px;min-width:0;padding:0}',
    '.dsh-radar__aliaslabel{flex:none;max-width:15em;font-size:11.5px;line-height:18px;color:var(--rd-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-radar__aliaslabel::before{content:"别名 · ";color:var(--rd-dim)}',

    /* ---- list ---- */
    '.dsh-radar__list{display:flex;flex-direction:column;gap:16px;align-items:stretch;width:100%;max-width:760px;margin:0 auto}',
    '.dsh-radar__group{display:flex;flex-direction:column;gap:2px}',
    '.dsh-radar__group .dsh-radar__colhead{height:26px;padding:0 2px;border-bottom:0;background:none}',
    '.dsh-radar__rowitem{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-height:38px;padding:4px 8px;border:1px solid transparent;border-radius:9px;transition:background .14s ease,border-color .14s ease}',
    '.dsh-radar__rowitem:hover{background:var(--rd-hover);border-color:var(--rd-line-soft)}',
    '.dsh-radar__rowitem.is-editing{border-color:rgba(87,214,242,.34);background:rgba(87,214,242,.08)}',
    '.dsh-radar__rowswarm{flex:1 1 100%;min-width:0}',
    '.dsh-radar__rowmain{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center}',
    '.dsh-radar__rowname{text-align:left;font-size:13px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rd-text)}',
    '.dsh-radar__rowname:hover{text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(120,168,212,.5)}',
    '.dsh-radar__rowsub{font-size:11px;line-height:16px;color:var(--rd-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',

    /* ---- idle shelf ---- */
    '.dsh-radar__shelf{flex:none;width:100%;max-width:1180px;margin:0 auto;border:1px solid var(--rd-line-soft);border-radius:var(--rd-radius-lg);background:linear-gradient(180deg,rgba(14,25,38,.6),rgba(8,15,24,.72));overflow:hidden}',
    '.dsh-radar__shelfhead{display:flex;align-items:center;gap:7px;width:100%;height:34px;padding:0 12px;text-align:left;font-size:11.5px;color:var(--rd-muted);transition:background .14s ease}',
    '.dsh-radar__shelfhead:hover{background:var(--rd-hover)}',
    '.dsh-radar__chev{flex:none;width:12px;font-size:9px;line-height:12px;color:var(--rd-dim);transition:transform .16s ease}',
    '.dsh-radar__shelfhead[aria-expanded=true] .dsh-radar__chev{transform:rotate(90deg)}',
    '.dsh-radar__shelfbody{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;padding:0 12px 12px}',
    '.dsh-radar__chipwrap{display:flex;flex-direction:column;gap:4px;max-width:100%;min-width:0}',
    '.dsh-radar__chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;height:25px;padding:0 9px;border:1px solid var(--rd-line-soft);border-radius:999px;background:rgba(10,19,30,.8);font-size:11.5px;color:var(--rd-muted);transition:color .14s ease,background .14s ease,border-color .14s ease}',
    '.dsh-radar__chip:hover{background:var(--rd-hover);color:var(--rd-text);border-color:var(--rd-line)}',
    '.dsh-radar__chip.is-editing{border-color:rgba(87,214,242,.45);background:rgba(87,214,242,.1);color:var(--rd-text)}',
    '.dsh-radar__chipmain{display:inline-flex;align-items:center;gap:6px;min-width:0;height:100%;font:inherit;color:inherit}',
    '.dsh-radar__chipact{flex:none;padding:0 2px;font-size:11px;line-height:16px;color:var(--rd-dim);border-radius:4px}',
    '.dsh-radar__chipact:hover{color:var(--rd-text);background:var(--rd-hover)}',
    '.dsh-radar__chip--edit{gap:2px;padding-right:3px}',
    '.dsh-radar__chipname{max-width:14em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',

    /* ---- empty state + decorative scan ---- */
    '.dsh-radar__blank{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:320px;padding:36px 24px;text-align:center;color:var(--rd-muted)}',
    '.dsh-radar__blankTitle{margin:0;font-size:15px;font-weight:600;line-height:22px;letter-spacing:.04em;color:var(--rd-text)}',
    '.dsh-radar__blankText{margin:0;max-width:34em;font-size:12.5px;line-height:20px}',
    '.dsh-radar__blankActs{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:2px}',
    '.dsh-radar__blankHint{margin:0;font-size:11.5px;line-height:18px;color:var(--rd-dim)}',
    '.dsh-radar__scope{position:relative;flex:none;width:168px;height:168px;margin:2px 0 4px;border:1px solid var(--rd-line);border-radius:50%;background:radial-gradient(circle at 50% 50%,rgba(87,214,242,.09),transparent 64%),repeating-radial-gradient(circle at 50% 50%,transparent 0 25px,rgba(120,168,212,.13) 25px 26px)}',
    '.dsh-radar__scope::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(87,214,242,.3),rgba(87,214,242,.05) 46deg,transparent 92deg);animation:rdr-sweep 6.4s linear infinite}',
    '.dsh-radar__scope::after{content:"";position:absolute;inset:26px;border:1px solid rgba(120,168,212,.12);border-radius:50%;box-shadow:inset 0 0 26px rgba(87,214,242,.06)}',
    '.dsh-radar__scope--sm{width:132px;height:132px}',
    '.dsh-radar__axis{position:absolute;inset:0;border-radius:50%;pointer-events:none;background:linear-gradient(to right,transparent calc(50% - .5px),rgba(120,168,212,.16) calc(50% - .5px),rgba(120,168,212,.16) calc(50% + .5px),transparent calc(50% + .5px)),linear-gradient(to bottom,transparent calc(50% - .5px),rgba(120,168,212,.16) calc(50% - .5px),rgba(120,168,212,.16) calc(50% + .5px),transparent calc(50% + .5px))}',
    '.dsh-radar__blip{position:absolute;width:6px;height:6px;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 9px currentColor;animation:rdr-pulse 3.8s ease-in-out infinite}',

    /* ---- states ---- */
    '.dsh-radar__none{margin:7px;padding:12px 8px;border:1px dashed rgba(120,168,212,.22);border-radius:var(--rd-radius);text-align:center;font-size:11.5px;line-height:18px;color:var(--rd-dim)}',
    '.dsh-radar__notice{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid rgba(255,122,134,.34);border-radius:10px;background:rgba(255,122,134,.08);font-size:11.5px;line-height:18px;color:#ffd9dd}',
    '.dsh-radar__noticeText{flex:1;min-width:0;overflow-wrap:anywhere}',
    '.dsh-radar__notice .dsh-radar__act{flex:none;color:#ffd9dd}',

    /* ---- radar / matrix frame (content is drawn by createRadarScopes) ---- */
    '.dsh-radar__view{position:relative;display:flex;flex-direction:column;width:100%;border:1px solid var(--rd-line);border-radius:var(--rd-radius-lg);background:linear-gradient(180deg,rgba(14,26,40,.9),rgba(8,15,24,.94));overflow:hidden;box-shadow:0 30px 70px -48px rgba(0,0,0,.95),inset 0 1px 0 rgba(160,205,235,.06)}',
    '.dsh-radar__view::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(to right,rgba(120,168,212,.045) 1px,transparent 1px),linear-gradient(to bottom,rgba(120,168,212,.045) 1px,transparent 1px);background-size:30px 30px;',
    '-webkit-mask-image:radial-gradient(120% 90% at 50% 0,#000,rgba(0,0,0,.35) 62%,transparent);mask-image:radial-gradient(120% 90% at 50% 0,#000,rgba(0,0,0,.35) 62%,transparent)}',
    '.dsh-radar__viewHead{position:relative;z-index:1;display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:36px;padding:0 14px;border-bottom:1px solid var(--rd-line-soft)}',
    '.dsh-radar__viewName{font-size:11px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--rd-muted);white-space:nowrap}',
    '.dsh-radar__viewHint{font-size:11.5px;color:var(--rd-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-radar__viewStat{margin-left:auto;display:flex;align-items:center;gap:12px;font-size:11px;color:var(--rd-muted);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.dsh-radar__legend{display:inline-flex;align-items:center;gap:5px}',
    '.dsh-radar__viewBody{position:relative;z-index:1;display:flex;min-height:clamp(300px,54vh,540px)}',
    '.dsh-radar__viewBody>*{flex:1;min-width:0}',
    '.dsh-radar__viewFallback{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:28px 20px;text-align:center;color:var(--rd-muted)}',
    '.dsh-radar__viewFallback p{margin:0;max-width:30em;font-size:12.5px;line-height:20px}',
    /* Embedded in our frame: the outer viewHead already carries the title, the legend with
       per-state counts and the failure notice, so hide the scope's own status bar. */
    '.dsh-radar__view .rds-head{display:none}',

    /* ---- swarm (collaboration) ---- */
    /* Violet is the brand channel for teams: never reused for a session state, so a swarm
       badge cannot be misread as "running" or "error" at a glance. */
    '.dsh-radar__swarm{display:flex;flex-direction:column;gap:6px;margin-top:2px;padding-top:6px;border-top:1px solid var(--rd-line-soft)}',
    '.dsh-radar__swarmToggle{display:inline-flex;align-items:center;gap:5px;align-self:flex-start;max-width:100%;height:20px;padding:0 7px;border:1px solid var(--rd-swarm-line);border-radius:999px;background:var(--rd-swarm-soft);font-size:11px;line-height:18px;color:var(--rd-swarm)}',
    '.dsh-radar__swarmToggle:hover{background:rgba(167,139,250,.22);color:#d8ccff}',
    '.dsh-radar__swarmChev{flex:none;font-size:8px;line-height:10px;color:inherit;transition:transform .16s ease}',
    '.dsh-radar__swarmToggle[aria-expanded=true] .dsh-radar__swarmChev{transform:rotate(90deg)}',
    '.dsh-radar__swarmDot{flex:none;width:5px;height:5px;border-radius:50%;background:var(--rd-swarm);box-shadow:0 0 7px var(--rd-swarm)}',
    '.dsh-radar__swarmText{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dsh-radar__swarmPanel{display:flex;flex-direction:column;gap:5px;padding:7px 8px;border:1px solid var(--rd-swarm-line);border-radius:8px;background:rgba(167,139,250,.07)}',
    /* Members scroll on their own so a large team never stretches the card or the row. */
    '.dsh-radar__swarmList{display:flex;flex-direction:column;gap:3px;max-height:132px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(167,139,250,.36) transparent}',
    '.dsh-radar__swarmList::-webkit-scrollbar{width:8px}',
    '.dsh-radar__swarmList::-webkit-scrollbar-thumb{background:rgba(167,139,250,.3);border:2px solid transparent;border-radius:6px;background-clip:content-box}',
    '.dsh-radar__swarmMember{display:flex;align-items:center;gap:6px;min-width:0;font-size:11.5px;line-height:17px}',
    '.dsh-radar__swarmName{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rd-text)}',
    '.dsh-radar__swarmState{flex:none;padding:0 5px;border-radius:999px;background:rgba(120,168,212,.1);font-size:10.5px;line-height:15px;color:var(--rd-muted);font-variant-numeric:tabular-nums}',
    '.dsh-radar__swarmState[data-state=running]{color:var(--rd-running)}',
    '.dsh-radar__swarmState[data-state=waiting]{color:var(--rd-pending)}',
    '.dsh-radar__swarmState[data-state=done]{color:var(--rd-result)}',
    '.dsh-radar__swarmState[data-state=error]{color:var(--rd-danger)}',
    '.dsh-radar__swarmState[data-state=idle]{color:var(--rd-idle)}',
    '.dsh-radar__swarmState[data-state=unknown]{color:var(--rd-dim)}',
    '.dsh-radar__swarmHead{display:flex;align-items:center;gap:6px;font-size:10.5px;line-height:15px;color:var(--rd-muted)}',
    '.dsh-radar__swarmHead b{font-weight:600;color:var(--rd-swarm)}',
    '.dsh-radar__swarmNote{font-size:10.5px;line-height:15px;color:var(--rd-dim)}',
    '.dsh-radar__swarmHist{display:flex;align-items:center;gap:6px;font-size:10.5px;line-height:15px;color:var(--rd-dim)}',

    /* ---- motion ---- */
    '@keyframes rdr-sweep{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
    '@keyframes rdr-breathe{0%,100%{opacity:.55}50%{opacity:1}}',
    '@keyframes rdr-pulse{0%,100%{opacity:.4}50%{opacity:1}}',

    /* ---- compact / narrow ---- */
    '@media (max-width:860px){',
    '.dsh-radar__bar{padding:10px 12px 9px;gap:6px}',
    '.dsh-radar__kicker{display:none}',
    '.dsh-radar__field{flex:1 1 100%;max-width:none;order:6}',
    '.dsh-radar__scroll{padding:10px 12px 12px;gap:10px}',
    '.dsh-radar__board{grid-template-columns:minmax(0,1fr)}',
    '.dsh-radar__viewHead{padding:0 10px;gap:6px}',
    '.dsh-radar__viewHint{display:none}',
    '.dsh-radar__viewStat{gap:8px}',
    '.dsh-radar__viewBody{min-height:320px}',
    '.dsh-radar__scope{width:138px;height:138px}',
    /* A long member name must not push the state chip out of the row on a phone width. */
    '.dsh-radar__swarmName{max-width:60%}',
    '.dsh-radar__swarmList{max-height:112px}',
    '.dsh-radar__chipwrap{flex:1 1 100%}',
    '}',
    '@media (max-width:560px){',
    '.dsh-radar__stat{display:none}',
    '.dsh-radar__mini{padding:0 8px}',
    '.dsh-radar__miniText{display:none}',
    '.dsh-radar__seg button{height:22px;padding:0 7px;font-size:11.5px}',
    '.dsh-radar__viewStat .dsh-radar__legend{display:none}',
    '.dsh-radar__blank{min-height:260px;padding:26px 16px}',
    '.dsh-radar__swarmToggle{max-width:100%;font-size:10.5px}',
    '.dsh-radar__swarmList{max-height:96px}',
    '}',
    '@media (prefers-reduced-motion:reduce){.dsh-radar *,.dsh-radar *::before,.dsh-radar *::after{animation:none!important;transition:none!important}}'
  ].join('');

  var COLUMNS = [
    { key: 'needsYou', label: TEXT.cols.needsYou, color: C.pending },
    { key: 'running', label: TEXT.cols.running, color: C.running },
    { key: 'newResult', label: TEXT.cols.newResult, color: C.result }
  ];
  var IDLE_COLOR = C.idle;
  var VIEW_ORDER = ['radar', 'matrix', 'board', 'list'];

  function readState(state) {
    if (!state) return {};
    if (typeof state.getSnapshot === 'function') return state.getSnapshot() || {};
    return state;
  }
  function idOf(item) {
    if (!item) return '';
    return String(item.sessionId || item.id || '');
  }
  function nameOf(item) {
    if (!item) return '';
    return String(item.alias || item.displayName || item.title || idOf(item));
  }
  function projectOf(item) {
    if (!item) return '';
    return String(item.project || item.projectName || item.projectPath || '');
  }
  function when(ts) {
    var n = Number(ts);
    if (!n || !isFinite(n)) return '';
    var delta = Date.now() - n;
    if (delta < 0) delta = 0;
    if (delta < 60000) return '刚刚';
    if (delta < 3600000) return Math.floor(delta / 60000) + ' 分钟前';
    if (delta < 86400000) return Math.floor(delta / 3600000) + ' 小时前';
    var d = new Date(n);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function badgeOf(item) {
    var a = (item && item.attention) || {};
    if (a.pending) return TEXT.cols.needsYou;
    if (a.error) return '错误';
    if (a.offline) return '离线';
    if (a.unread) return TEXT.cols.newResult;
    if (a.running) return TEXT.cols.running;
    return TEXT.idle;
  }
  /* The raw native status is shown only when it tells the reader something the badge
     does not: an unrecognized state, or one that differs from the column it sits in. */
  function rawStatusOf(item) {
    var raw = String(item && item.rawStatus || '').trim();
    if (!raw) return '';
    if (badgeOf(item) === raw) return '';
    return raw;
  }
  function colorOf(item) {
    var a = (item && item.attention) || {};
    if (a.pending) return C.pending;
    if (a.error) return C.danger;
    if (a.offline) return C.offline;
    if (a.unread) return C.result;
    if (a.running) return C.running;
    return C.idle;
  }
  function matches(item, query) {
    if (!query) return true;
    var hay = (nameOf(item) + ' ' + projectOf(item) + ' ' + (item.summary || '') + ' ' + (item.rawStatus || '')).toLowerCase();
    return hay.indexOf(query) >= 0;
  }
  function viewModeOf(snap) {
    var mode = String(snap && snap.viewMode || '');
    return VIEW_ORDER.indexOf(mode) >= 0 ? mode : 'board';
  }
  /* Radar and matrix both want every followed session, idle included, in one flat list.
     The store may expose it as `items`; otherwise the columns plus the idle shelf are folded. */
  function collectItems(snap) {
    var out = [], seen = {};
    function push(item) {
      var id = idOf(item);
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push(item);
    }
    if (snap && Array.isArray(snap.items)) snap.items.forEach(push);
    else {
      var columns = (snap && snap.columns) || {};
      ['needsYou', 'running', 'newResult'].forEach(function (key) {
        (columns[key] || []).forEach(push);
      });
    }
    if (snap && Array.isArray(snap.idle)) snap.idle.forEach(push);
    return out;
  }
  function switchTo(actions, mode) {
    if (actions && typeof actions.setViewMode === 'function') actions.setViewMode(mode);
  }

  /* Swarm payload, exactly as the v0.3.0 contract states it:
     null | { running, waiting, members: [{ id, label, status }] } where `running` and
     `waiting` are non-negative member COUNTS (0, 1, 2, …), not booleans. They are therefore
     compared with > 0 everywhere; `true` is tolerated as 1 so a stale payload cannot break
     the view. `running` counts sub-agents only — it says nothing about the parent session,
     so nothing here ever renders "the lead is working/waiting". Anything unexpected degrades
     to "no swarm" instead of rendering guesses: no percentage, phase or synthetic member. */
  var MEMBER_STATES = { running: 1, waiting: 1, idle: 1, done: 1, error: 1, unknown: 1 };
  function countOf(value) {
    if (value === true) return 1;
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
  }
  function memberStateOf(value) {
    var s = String(value == null ? '' : value).toLowerCase();
    return MEMBER_STATES[s] ? s : 'unknown';
  }
  function swarmOf(item) {
    var raw = item && item.swarm;
    if (!raw || typeof raw !== 'object') return null;
    var members = Array.isArray(raw.members) ? raw.members : [];
    var list = [];
    for (var i = 0; i < members.length; i += 1) {
      var m = members[i];
      if (!m || typeof m !== 'object') continue;
      var label = String(m.label == null ? '' : m.label).trim();
      var id = String(m.id == null ? '' : m.id);
      if (!label && !id) continue;
      list.push({ id: id, label: label || id, state: memberStateOf(m.status) });
    }
    return {
      running: countOf(raw.running),
      waiting: countOf(raw.waiting),
      members: list
    };
  }
  /* A swarm with no member records has nothing to show: every caller hides entirely. */
  function hasSwarm(item) {
    var swarm = swarmOf(item);
    return !!(swarm && swarm.members.length);
  }
  /* Counts are of real member records only — there is deliberately no progress figure. */
  function swarmCounts(swarm) {
    var out = { total: 0, running: 0, waiting: 0, idle: 0, done: 0, error: 0, unknown: 0 };
    (swarm && swarm.members || []).forEach(function (m) {
      out.total += 1;
      out[m.state] = (out[m.state] || 0) + 1;
    });
    return out;
  }
  function swarmStateLabel(state) {
    return TEXT.swarm[state] || TEXT.swarm.unknown;
  }
  /* Head line: the payload's own sub-agent counts (running / waiting) plus the member total.
     Counts are shown as-is; there is no percentage, no progress bar and no claim about the
     parent session. A swarm with running > 0 reads as "正在协作", nothing stronger. */
  function swarmSummary(swarm) {
    if (!swarm) return '';
    var c = swarmCounts(swarm);
    var parts = [];
    if (swarm.running > 0) parts.push(TEXT.swarm.running + ' ' + swarm.running);
    if (swarm.waiting > 0) parts.push(TEXT.swarm.waiting + ' ' + swarm.waiting);
    if (c.total) parts.push(c.total + TEXT.swarm.count);
    return parts.join(' · ');
  }

  return function createRadarViews(React) {
    var h = React.createElement;
    // Built once here, not per render: the scope components keep whatever state they need.
    // scopes.js arrives later in the bundle, so this is resolved at call time and simply
    // stays null when the build did not include it — the panel then shows a fallback.
    const Scope = (function () {
      if (typeof createRadarScopes !== 'function') return null;
      try { return createRadarScopes(React); } catch (_) { return null; }
    })();

    function useSnapshot(state) {
      var pair = React.useState(function () { return readState(state); });
      var snap = pair[0], set = pair[1];
      React.useEffect(function () {
        set(readState(state));
        if (!state || typeof state.subscribe !== 'function') return undefined;
        return state.subscribe(function () { set(readState(state)); });
      }, [state]);
      return snap;
    }

    function AliasEditor(props) {
      var actions = props.actions, id = props.id, initial = props.initial, onClose = props.onClose;
      var valueState = React.useState(initial || '');
      var value = valueState[0], setValue = valueState[1];
      function commit() {
        // An empty box saves '' on purpose: the store then falls back to the native title.
        if (typeof actions.setAlias === 'function') actions.setAlias(id, String(value).trim());
        onClose();
      }
      /* IME guard: while a Chinese/Japanese input method is composing, Enter picks a
         candidate — it must never save. Some drivers report keyCode 229 instead of
         isComposing, so both are checked (and Esc stays a cancel during composition). */
      function composing(e) {
        var native = e && e.nativeEvent;
        return !!(e && (e.isComposing || e.keyCode === 229)) ||
          !!(native && (native.isComposing || native.keyCode === 229));
      }
      /* Esc here only cancels the edit: the shell's own Esc handler skips events whose target
         sits inside an input (see chrome.js ownsEscape), so the panel stays open. */
      return h('div', { className: 'dsh-radar__alias' },
        h('input', {
          value: value, autoFocus: true, placeholder: TEXT.alias, 'aria-label': TEXT.alias,
          onChange: function (e) { setValue(e.target.value); },
          onKeyDown: function (e) {
            if (composing(e)) return;
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') onClose();
          }
        }),
        h('button', {
          type: 'button', className: 'dsh-radar__act', title: TEXT.clearAlias,
          onClick: function () { setValue(''); if (typeof actions.setAlias === 'function') actions.setAlias(id, ''); onClose(); }
        }, TEXT.clear),
        h('button', { type: 'button', className: 'dsh-radar__act', onClick: commit }, TEXT.save),
        h('button', { type: 'button', className: 'dsh-radar__act', onClick: onClose }, TEXT.cancel));
    }

    /* Swarm detail block, shared by board cards, list rows and idle chips.
       Rules it enforces: nothing at all when the session has no swarm payload or no members;
       its own toggle button (never nested inside another control); member list scrolls on its
       own; and every number shown comes straight from the payload — no invented progress,
       percentage or phase, and never a claim about the parent session's own state
       (`running`/`waiting` count sub-agents). `history` marks a team kept on an idle session. */
    function SwarmDetail(props) {
      var swarm = props.swarm || null;
      var openState = React.useState(false), open = openState[0], setOpen = openState[1];
      var history = !!props.history;
      if (!swarm || !swarm.members.length) return null;
      var counts = swarmCounts(swarm);
      var summary = swarmSummary(swarm);
      var label = history ? TEXT.swarm.history : TEXT.swarm.title;
      var toggleText = (history ? label : TEXT.swarm.detail) + ' · ' + swarm.members.length + TEXT.swarm.count;
      return h('div', { className: 'dsh-radar__swarm', 'data-slot': 'dsh-radar.swarm' },
        h('button', {
          type: 'button', className: 'dsh-radar__swarmToggle', 'aria-expanded': open,
          title: open ? TEXT.swarm.hide : TEXT.swarm.show, 'aria-label': open ? TEXT.swarm.hide : TEXT.swarm.show,
          onClick: function (e) {
            // Independent control: never bubbles into the card/row switches above it.
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            setOpen(!open);
          }
        },
          h('span', { className: 'dsh-radar__swarmChev', 'aria-hidden': 'true' }, '▶'),
          h('span', { className: 'dsh-radar__swarmDot', 'aria-hidden': 'true' }),
          h('span', { className: 'dsh-radar__swarmText' }, toggleText)),
        open ? h('div', { className: 'dsh-radar__swarmPanel' },
          h('div', { className: 'dsh-radar__swarmHead' },
            h('b', null, label),
            h('span', null, summary),
            counts.error ? h('span', { className: 'dsh-radar__swarmNote' }, TEXT.swarm.error + ' ' + counts.error) : null),
          h('div', { className: 'dsh-radar__swarmList' }, swarm.members.map(function (member, index) {
            var key = member.id || ('m-' + index);
            return h('div', { key: key, className: 'dsh-radar__swarmMember' },
              h('span', { className: 'dsh-radar__swarmName', title: member.label }, member.label),
              h('span', { className: 'dsh-radar__swarmState', 'data-state': member.state }, swarmStateLabel(member.state)));
          })),
          /* Footer tallies the SUB-AGENTS by their own status. `swarm.running` counts members,
             so it must never be phrased as the parent session working or waiting; the footer
             simply has nothing to add when no member is active right now. */
          h('div', { className: 'dsh-radar__swarmHist' },
            counts.running || counts.waiting
              ? TEXT.swarm.tally + '：' + [
                counts.running ? TEXT.swarm.running + ' ' + counts.running : '',
                counts.waiting ? TEXT.swarm.waiting + ' ' + counts.waiting : '',
                counts.error ? TEXT.swarm.error + ' ' + counts.error : ''
              ].filter(Boolean).join(' · ')
              : TEXT.swarm.none))
        : null);
    }

    function useCardActions(actions, onOpen, onDismiss) {
      var editingState = React.useState(false);
      var alertState = React.useState('');
      return {
        editing: editingState[0], setEditing: editingState[1],
        error: alertState[0], setError: alertState[1],
        open: function (item) {
          var ok = typeof onOpen === 'function' ? onOpen(idOf(item)) : undefined;
          if (ok === false) {
            alertState[1](TEXT.fail);
            return false;
          }
          alertState[1]('');
          if (item && item.attention && item.attention.unread && typeof actions.markRead === 'function') actions.markRead(idOf(item));
          return true;
        },
        remove: function (item) {
          if (typeof onDismiss === 'function') onDismiss(idOf(item));
          else if (typeof actions.removeSession === 'function') actions.removeSession(idOf(item));
          else if (typeof actions.unwatch === 'function') actions.unwatch(idOf(item));
        },
        markRead: function (item) {
          if (typeof actions.markRead === 'function') actions.markRead(idOf(item));
        },
        markUnread: function (item) {
          if (typeof actions.markUnread === 'function') actions.markUnread(idOf(item));
        },
        setAlias: function () { editingState[1](true); }
      };
    }

    function dot(color, live) {
      return h('span', {
        className: 'dsh-radar__dot' + (live ? ' dsh-radar__dot--live' : ''),
        style: { background: color, color: color }, 'aria-hidden': 'true'
      });
    }

    function Card(props) {
      var item = props.item, actions = props.actions || {}, api = useCardActions(actions, props.onOpen, props.onDismiss);
      var unread = !!(item.attention && item.attention.unread);
      var swarm = swarmOf(item);
      var meta = h('div', { className: 'dsh-radar__meta' },
        h('span', { className: 'dsh-radar__tag', style: { color: colorOf(item) } }, badgeOf(item)),
        projectOf(item) ? h('span', { className: 'dsh-radar__proj', title: projectOf(item) }, projectOf(item)) : null,
        when(item.lastSeenAt) ? h('span', null, when(item.lastSeenAt)) : null,
        rawStatusOf(item) ? h('span', { title: '原生状态' }, rawStatusOf(item)) : null);
      var actionsRow = h('div', { className: 'dsh-radar__acts' },
        h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.open(item); } }, TEXT.open),
        unread && typeof actions.markRead === 'function'
          ? h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.markRead(item); } }, TEXT.read) : null,
        !unread && typeof actions.markUnread === 'function'
          ? h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.markUnread(item); } }, TEXT.unread) : null,
        h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.setEditing(true); } }, TEXT.alias),
        h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.remove(item); } }, TEXT.remove));
      return h('div', { className: 'dsh-radar__card' },
        h('button', { type: 'button', className: 'dsh-radar__name', title: nameOf(item), onClick: function () { api.open(item); } }, nameOf(item)),
        meta,
        item.summary ? h('p', { className: 'dsh-radar__sum', title: item.summary }, item.summary) : null,
        h(SwarmDetail, { swarm: swarm }),
        api.editing ? h(AliasEditor, { actions: actions, id: idOf(item), initial: item.alias, onClose: function () { api.setEditing(false); } }) : null,
        actionsRow,
        api.error ? h('p', { className: 'dsh-radar__err', role: 'alert' }, api.error) : null);
    }

    function RowItem(props) {
      var item = props.item, actions = props.actions || {}, api = useCardActions(actions, props.onOpen, props.onDismiss);
      var sub = [projectOf(item), badgeOf(item), when(item.lastSeenAt)].filter(Boolean).join(' · ');
      var editing = typeof props.onEditAlias === 'function' && String(props.editingId || '') === idOf(item);
      var swarm = swarmOf(item);
      /* In a row the layout is horizontal, so the detail block needs the full width below. */
      return h('div', { className: 'dsh-radar__rowitem' + (editing ? ' is-editing' : '') },
        h('div', { className: 'dsh-radar__rowmain' },
          h('button', { type: 'button', className: 'dsh-radar__rowname', title: nameOf(item), onClick: function () { api.open(item); } }, nameOf(item)),
          h('span', { className: 'dsh-radar__rowsub', title: sub }, sub)),
        h('div', { className: 'dsh-radar__rowacts' },
          item.attention && item.attention.unread && typeof actions.markRead === 'function'
            ? h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.markRead(item); } }, TEXT.read)
            : null,
          /* Edit is offered on every row; it opens the panel's shared editor, never the session. */
          typeof props.onEditAlias === 'function'
            ? h('button', {
              type: 'button', className: 'dsh-radar__act', title: TEXT.alias,
              'aria-pressed': editing,
              onClick: function (e) {
                if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                // Toggling the same row closes the editor; another row moves it.
                // (The panel itself already toggles on a repeated id; same result either way.)
                props.onEditAlias(idOf(item));
              }
            }, TEXT.alias)
            : h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.setEditing(true); } }, TEXT.alias),
          h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.open(item); } }, TEXT.open),
          h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { api.remove(item); } }, TEXT.remove)),
        /* Fallback when the panel did not supply a shared editor: keep the row's own inline one. */
        typeof props.onEditAlias === 'function' ? null
          : api.editing ? h(AliasEditor, { actions: actions, id: idOf(item), initial: item.alias, onClose: function () { api.setEditing(false); } }) : null,
        hasSwarm(item)
          ? h('div', { className: 'dsh-radar__rowswarm' }, h(SwarmDetail, { swarm: swarm }))
          : null,
        api.error ? h('p', { className: 'dsh-radar__err', role: 'alert' }, api.error) : null);
    }

    function IdleShelf(props) {
      var items = props.items, onOpen = props.onOpen, onEditAlias = props.onEditAlias, editingId = props.editingId || '';
      var openState = React.useState(false), open = openState[0], setOpen = openState[1];
      // Opening the alias editor should reveal the shelf it edits, not a collapsed header.
      React.useEffect(function () { if (editingId) setOpen(true); }, [editingId]);
      if (!items.length) return null;
      return h('section', { className: 'dsh-radar__shelf', 'aria-label': TEXT.idle },
        h('button', {
          type: 'button', className: 'dsh-radar__shelfhead', 'aria-expanded': open,
          onClick: function () { setOpen(!open); }
        },
          h('span', { className: 'dsh-radar__chev', 'aria-hidden': 'true' }, '▶'),
          dot(IDLE_COLOR, false),
          h('span', null, TEXT.idle),
          h('span', { className: 'dsh-radar__count' }, items.length),
          h('span', { className: 'dsh-radar__gap' }),
          h('span', { className: 'dsh-radar__hint' }, open ? TEXT.close : TEXT.expand)),
        open ? h('div', { className: 'dsh-radar__shelfbody' }, items.map(function (item) {
          var id = idOf(item);
          var editing = typeof onEditAlias === 'function' && editingId === id;
          /* A sleeping session can still carry a team it just finished: show it as history,
             collapsed by default, and keep the chip itself open/edit-alias capable. */
          var swarm = swarmOf(item);
          /* The chip is a container, not a button, so the trailing edit control can be a real
             button without nesting one inside another (invalid and click-ambiguous). */
          return h('div', { key: id, className: 'dsh-radar__chipwrap' },
            h('span', {
              className: 'dsh-radar__chip' + (editing ? ' is-editing' : '') + (typeof onEditAlias === 'function' ? ' dsh-radar__chip--edit' : ''),
              title: [nameOf(item), projectOf(item)].filter(Boolean).join(' · ')
            },
              h('button', {
                type: 'button', className: 'dsh-radar__chipmain',
                onClick: function () { if (typeof onOpen === 'function') onOpen(id); }
              },
                h('span', { className: 'dsh-radar__chipname' }, nameOf(item)),
                projectOf(item) ? h('span', { className: 'dsh-radar__count' }, projectOf(item)) : null),
              typeof onEditAlias === 'function'
                ? h('button', {
                  type: 'button', className: 'dsh-radar__chipact', title: TEXT.alias, 'aria-label': TEXT.alias + '：' + nameOf(item),
                  onClick: function (e) { if (e && typeof e.stopPropagation === 'function') e.stopPropagation(); onEditAlias(id); }
                }, '✎')
                : null),
            hasSwarm(item) ? h(SwarmDetail, { swarm: swarm, history: true }) : null);
        })) : null);
    }

    function AddPanel(props) {
      var snap = props.snap, actions = props.actions || {}, radar = props.radar || {};
      var adding = snap.adding || {};
      var queryState = React.useState(adding.query || ''), query = queryState[0], setQuery = queryState[1];
      var noticeState = React.useState(''), notice = noticeState[0], setNotice = noticeState[1];
      // Marked locally the moment addSession accepts, so the row flips to 已关注 even
      // before the store round-trip; the persisted watched list below stays authoritative.
      var addedState = React.useState({}), addedNow = addedState[0], setAddedNow = addedState[1];
      var results = Array.isArray(adding.results) ? adding.results : [];
      var watched = (snap.prefs && Array.isArray(snap.prefs.watched)) ? snap.prefs.watched : [];
      // Switching the radar menu (view tab) starts a fresh search context: drop stale feedback.
      React.useEffect(function () { setNotice(''); }, [snap.viewMode]);
      function isWatched(result) {
        var id = idOf(result);
        if (!id) return !!result.alreadyAdded;
        return !!result.alreadyAdded || addedNow[id] === true || watched.indexOf(id) >= 0;
      }
      function search() {
        var fn = typeof actions.searchAdd === 'function' ? actions.searchAdd : radar.searchAdd;
        setNotice('');
        if (typeof fn === 'function') fn(query);
      }
      function add(result) {
        var fn = typeof actions.addSession === 'function' ? actions.addSession : radar.addSession;
        var ok;
        if (typeof fn === 'function') ok = fn(result);
        else if (typeof actions.watch === 'function') ok = actions.watch(result);
        if (ok === false) {
          setNotice(TEXT.addFail);
          return;
        }
        var id = idOf(result);
        if (id) { var next = {}; next[id] = true; setAddedNow(function (prev) { return Object.assign({}, prev, next); }); }
        setNotice('');
      }
      function close() {
        setNotice('');
        setAddedNow({});
        if (typeof actions.closeAdd === 'function') actions.closeAdd();
        else if (typeof actions.setAdding === 'function') actions.setAdding({ open: false });
      }
      return h('div', { className: 'dsh-radar__add' },
        h('div', { className: 'dsh-radar__row' },
          h('div', { className: 'dsh-radar__field', style: { maxWidth: 'none', flex: '1 1 auto' } },
            h('input', {
              value: query, autoFocus: true, placeholder: TEXT.search, 'aria-label': TEXT.search,
              onChange: function (e) { setQuery(e.target.value); setNotice(''); },
              onKeyDown: function (e) {
                if (e.key === 'Enter') search();
                else if (e.key === 'Escape') close();
              }
            })),
          h('button', { type: 'button', className: 'dsh-radar__btn dsh-radar__btn--primary', disabled: !!adding.loading, onClick: search }, TEXT.go),
          h('button', { type: 'button', className: 'dsh-radar__btn', onClick: close }, TEXT.close)),
        adding.loading ? h('p', { className: 'dsh-radar__hint' }, TEXT.loading) : null,
        adding.error ? h('p', { className: 'dsh-radar__err', role: 'alert' }, String(adding.error)) : null,
        notice ? h('p', { className: 'dsh-radar__err', role: 'alert' }, notice) : null,
        results.length ? h('div', { className: 'dsh-radar__hits' }, results.map(function (result, index) {
          var id = idOf(result) || 'hit-' + index;
          var project = result.project || result.projectName || result.projectPath || '';
          var followed = isWatched(result);
          return h('div', { className: 'dsh-radar__hit', key: id },
            h('span', { className: 'dsh-radar__hitname', title: result.title || id }, result.title || id),
            project ? h('span', { className: 'dsh-radar__hitproj', title: project }, project) : null,
            followed
              ? h('span', { className: 'dsh-radar__hint' }, TEXT.added)
              : h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { add(result); } }, TEXT.add));
        })) : null,
        !adding.loading && !adding.error && adding.query && !results.length ? h('p', { className: 'dsh-radar__hint' }, TEXT.noHit) : null);
    }

    /* Decorative scope: CSS-only sweep and rings, so it keeps its shape at any size and
       honours the reduced-motion preference without JS timers. */
    function scopeDecor(extraClass) {
      var blips = [
        { left: '64%', top: '33%', color: C.pending },
        { left: '38%', top: '64%', color: C.running },
        { left: '71%', top: '69%', color: C.result }
      ];
      return h('div', { className: 'dsh-radar__scope' + (extraClass ? ' ' + extraClass : ''), 'aria-hidden': 'true' },
        h('span', { key: 'axis', className: 'dsh-radar__axis' }),
        blips.map(function (blip, index) {
          return h('span', {
            key: 'blip-' + index, className: 'dsh-radar__blip',
            style: {
              left: blip.left, top: blip.top, background: blip.color, color: blip.color,
              animationDelay: (index * 0.8) + 's'
            }
          });
        }));
    }

    function ViewTabs(props) {
      var mode = props.mode, actions = props.actions;
      var out = [];
      VIEW_ORDER.forEach(function (key) {
        if (key === 'board') out.push(h('span', { key: 'split', className: 'dsh-radar__segSplit', 'aria-hidden': 'true' }));
        out.push(h('button', {
          key: key, type: 'button', 'aria-pressed': mode === key,
          title: TEXT.switchTo + (TEXT.viewTitles[key] || TEXT.views[key]),
          onClick: function () { switchTo(actions, key); }
        }, TEXT.views[key]));
      });
      return h('div', { className: 'dsh-radar__seg', role: 'group', 'aria-label': TEXT.viewLabel }, out);
    }

    function ScopeFallback(props) {
      return h('div', { className: 'dsh-radar__viewFallback' },
        scopeDecor('dsh-radar__scope--sm'),
        h('p', null, props.message),
        h('div', { className: 'dsh-radar__blankActs' },
          h('button', {
            type: 'button', className: 'dsh-radar__btn dsh-radar__btn--primary',
            onClick: function () { if (typeof props.onSwitch === 'function') props.onSwitch(); }
          }, TEXT.scope.toBoard),
          typeof props.onAdd === 'function'
            ? h('button', { type: 'button', className: 'dsh-radar__btn', onClick: props.onAdd }, '+ ' + TEXT.add)
            : null));
    }

    /* The radar / matrix shell: name, live legend, per-project count, then the scope pane.
       Only these props cross into `createRadarScopes`: mode, the filtered item list, onOpen,
       and onEditAlias (the scope reports the picked session; the panel owns the one editor). */
    function ScopePane(props) {
      var mode = props.mode, items = props.items || [], Scope = props.Scope;
      var onEditAlias = typeof props.onEditAlias === 'function' ? props.onEditAlias : null;
      var counts = { pending: 0, running: 0, result: 0, idle: 0 };
      var projects = {};
      items.forEach(function (item) {
        var a = (item && item.attention) || {};
        if (a.pending || a.error || a.offline) counts.pending += 1;
        else if (a.unread) counts.result += 1;
        else if (a.running) counts.running += 1;
        else counts.idle += 1;
        // Unlabeled sessions group under one honest bucket, not an invented project name.
        var project = projectOf(item) || '\u0000';
        projects[project] = (projects[project] || 0) + 1;
      });
      var legend = [
        { key: 'pending', label: TEXT.legend.pending, color: C.pending },
        { key: 'running', label: TEXT.legend.running, color: C.running },
        { key: 'result', label: TEXT.legend.result, color: C.result },
        { key: 'idle', label: TEXT.legend.idle, color: C.idle }
      ];
      var title = mode === 'matrix' ? TEXT.scope.matrixTitle : TEXT.scope.radarTitle;
      var hint = mode === 'matrix' ? TEXT.scope.matrixHint : TEXT.scope.radarHint;
      return h('section', { className: 'dsh-radar__view', 'data-view': mode, role: 'region', 'aria-label': title },
        h('div', { className: 'dsh-radar__viewHead' },
          h('span', { className: 'dsh-radar__viewName' }, title),
          h('span', { className: 'dsh-radar__viewHint' }, hint),
          h('div', { className: 'dsh-radar__viewStat' },
            legend.map(function (entry) {
              return h('span', { key: entry.key, className: 'dsh-radar__legend' },
                dot(entry.color, entry.key === 'running'),
                h('span', null, entry.label + ' ' + counts[entry.key]));
            }),
            mode === 'matrix'
              ? h('span', { className: 'dsh-radar__legend', title: TEXT.scope.projects },
                Object.keys(projects).filter(function (key) { return key !== '\u0000'; }).length + ' ' + TEXT.scope.projects)
              : null)),
        h('div', { className: 'dsh-radar__viewBody' },
          items.length
            ? (Scope
              ? h(Scope, {
                mode: mode, items: items, onOpen: props.onOpen,
                // Alias editing is shared with the rest of the panel: the scope only reports
                // which session was picked, the panel owns the single editor.
                onEditAlias: onEditAlias || undefined
              })
              : h(ScopeFallback, { message: TEXT.scope.missing, onSwitch: props.onSwitch, onAdd: props.onAdd }))
            : h('div', { className: 'dsh-radar__viewFallback' },
              scopeDecor('dsh-radar__scope--sm'),
              h('p', null, TEXT.noHit),
              typeof props.onClearFilter === 'function'
                ? h('div', { className: 'dsh-radar__blankActs' },
                  h('button', {
                    type: 'button', className: 'dsh-radar__btn dsh-radar__btn--primary',
                    onClick: props.onClearFilter
                  }, TEXT.clearFilter))
                : null)));
    }

    function EmptyState(props) {
      return h('div', { className: 'dsh-radar__blank' },
        scopeDecor(''),
        h('p', { className: 'dsh-radar__blankTitle' }, TEXT.emptyHead),
        h('p', { className: 'dsh-radar__blankText' }, TEXT.empty),
        h('div', { className: 'dsh-radar__blankActs' },
          h('button', { type: 'button', className: 'dsh-radar__btn dsh-radar__btn--primary', onClick: props.onAdd }, '+ ' + TEXT.add)),
        h('p', { className: 'dsh-radar__blankHint' }, TEXT.emptyHint));
    }

    function RadarPanel(props) {
      var radar = props.radar || {};
      var state = props.state || (radar.state || null);
      var actions = props.actions || radar.actions || {};
      var onOpen = typeof props.onOpenSession === 'function' ? props.onOpenSession : radar.openSession;
      var onDismiss = typeof props.onDismiss === 'function' ? props.onDismiss : null;
      var onClose = typeof props.closeBoard === 'function' ? props.closeBoard : null;
      var snap = useSnapshot(state);
      var scopeErrorState = React.useState('');
      var scopeError = scopeErrorState[0], setScopeError = scopeErrorState[1];
      // One alias editor for the whole panel; the value is the session id being edited.
      var aliasState = React.useState('');
      var editingAliasId = aliasState[0], setEditingAliasId = aliasState[1];
      var columns = snap.columns || {};
      var query = String(snap.query || '').trim().toLowerCase();
      var counts = snap.counts || {};
      var total = Number(counts.total || 0);
      var viewMode = viewModeOf(snap);
      var scopeMode = viewMode === 'radar' || viewMode === 'matrix' ? viewMode : '';
      var open = !!(snap.adding && snap.adding.open);
      // Runtime owns the flag; fall back to prefs so an older store still reads honestly.
      var mini = !!(snap.mini || (snap.prefs && snap.prefs.mini));
      var idle = (snap.idle || []).filter(function (item) { return matches(item, query); });
      var pending = Number(counts.needsYou || 0) + Number(counts.newResult || 0);
      var running = Number(counts.running || 0);
      var allItems = collectItems(snap);
      var allById = {};
      allItems.forEach(function (item) { var id = idOf(item); if (id) allById[id] = item; });
      var scopeItems = allItems.filter(function (item) { return matches(item, query); });

      function toggleAdd() {
        if (open) {
          if (typeof actions.closeAdd === 'function') actions.closeAdd();
          else if (typeof actions.setAdding === 'function') actions.setAdding({ open: false });
        } else if (typeof actions.openAdd === 'function') actions.openAdd();
        else if (typeof actions.setAdding === 'function') actions.setAdding({ open: true });
      }
      // Shared jump for the radar/matrix panes: a failed jump says so and stays put;
      // a successful jump clears the unread marker so the record settles to read.
      function openFromScope(id) {
        var item = allById[String(id || '')];
        // No handler at all means the jump cannot happen: say so instead of pretending it did.
        if (typeof onOpen !== 'function') {
          setScopeError(TEXT.scope.fail);
          return false;
        }
        var ok = onOpen(id);
        if (ok === false) {
          setScopeError(TEXT.scope.fail);
          return false;
        }
        setScopeError('');
        if (item && item.attention && item.attention.unread && typeof actions.markRead === 'function') actions.markRead(idOf(item));
        return true;
      }
      function goBoard() {
        setScopeError('');
        switchTo(actions, 'board');
      }
      function clearFilter() {
        setScopeError('');
        if (typeof actions.setQuery === 'function') actions.setQuery('');
      }
      /* Shared alias entry point for every view. It resolves the id against the complete
         item set (not just the filtered/scoped one) and only ever opens the editor —
         it never opens a session. An empty id closes the editor. */
      function editAlias(id) {
        var key = String(id || '');
        if (!key) { setEditingAliasId(''); return; }
        if (!allById[key] && !(snap.idle || []).some(function (item) { return idOf(item) === key; })) {
          setEditingAliasId('');
          return;
        }
        // Same target picked again = close; a different one = move the single editor there.
        setEditingAliasId(editingAliasId === key ? '' : key);
      }
      var aliasItem = editingAliasId ? allById[editingAliasId] : null;
      if (!aliasItem && editingAliasId) {
        aliasItem = (snap.idle || []).filter(function (item) { return idOf(item) === editingAliasId; })[0] || null;
      }

      var bar = h('header', { className: 'dsh-radar__bar' },
        h('div', { className: 'dsh-radar__brand' },
          h('h1', { className: 'dsh-radar__title' }, TEXT.title),
          h('span', { className: 'dsh-radar__kicker' }, TEXT.kicker)),
        h('span', { className: 'dsh-radar__stat' },
          pending ? h('span', { key: 'alert', className: 'dsh-radar__statAlert' }, pending + ' 待查看') : null,
          pending ? h('span', { key: 'sep' }, ' · ') : null,
          h('span', { key: 'total' }, total + ' 关注'),
          running ? h('span', { key: 'run' }, ' · ' + running + ' 运行中') : null,
          total && !pending && !running ? h('span', { key: 'quiet' }, ' · ' + TEXT.allQuiet) : null),
        h('span', { className: 'dsh-radar__gap' }),
        h('div', { className: 'dsh-radar__field' },
          h('input', {
            type: 'search', value: snap.query || '', placeholder: TEXT.filter, 'aria-label': TEXT.filter,
            onChange: function (e) { if (typeof actions.setQuery === 'function') actions.setQuery(e.target.value); }
          })),
        h(ViewTabs, { mode: viewMode, actions: actions }),
        h('button', {
          type: 'button', className: 'dsh-radar__mini', 'aria-pressed': mini,
          disabled: typeof actions.setMini !== 'function',
          title: mini ? TEXT.miniOn : TEXT.miniOff, 'aria-label': mini ? TEXT.miniOn : TEXT.miniOff,
          onClick: function () { if (typeof actions.setMini === 'function') actions.setMini(!mini); }
        },
          h('span', { className: 'dsh-radar__miniDot', 'aria-hidden': 'true' }),
          h('span', { className: 'dsh-radar__miniText' }, TEXT.mini)),
        h('button', { type: 'button', className: 'dsh-radar__btn dsh-radar__btn--primary', onClick: toggleAdd }, open ? TEXT.close : '+ ' + TEXT.add),
        onClose ? h('button', {
          type: 'button', className: 'dsh-radar__close', title: TEXT.closeBoard, 'aria-label': TEXT.closeBoard,
          onClick: function () { onClose(); }
        }, '\u00d7') : null);

      var body;
      if (!total) {
        body = h(EmptyState, { onAdd: toggleAdd });
      } else if (scopeMode) {
        body = h('div', { className: 'dsh-radar__page' },
          h(ScopePane, {
            mode: scopeMode, items: scopeItems, Scope: Scope,
            onOpen: openFromScope, onSwitch: goBoard, onAdd: toggleAdd, onClearFilter: clearFilter,
            onEditAlias: editAlias
          }));
      } else if (viewMode === 'list') {
        body = h('div', { className: 'dsh-radar__list' }, COLUMNS.map(function (column) {
          var items = (columns[column.key] || []).filter(function (item) { return matches(item, query); });
          return h('section', { className: 'dsh-radar__group', key: column.key, 'aria-label': column.label },
            h('div', { className: 'dsh-radar__colhead' },
              dot(column.color, column.key === 'running'),
              h('h2', { className: 'dsh-radar__colname' }, column.label),
              h('span', { className: 'dsh-radar__count' }, items.length)),
            items.length
              ? items.map(function (item) {
                return h(RowItem, {
                  key: idOf(item), item: item, actions: actions, onOpen: onOpen, onDismiss: onDismiss,
                  onEditAlias: editAlias, editingId: editingAliasId
                });
              })
              : h('div', { className: 'dsh-radar__none' }, TEXT.emptyCol));
        }).concat(idle.length ? [h('section', { className: 'dsh-radar__group', key: 'idle', 'aria-label': TEXT.idle },
          h('div', { className: 'dsh-radar__colhead' },
            dot(IDLE_COLOR, false),
            h('h2', { className: 'dsh-radar__colname' }, TEXT.idle),
            h('span', { className: 'dsh-radar__count' }, idle.length)),
          idle.map(function (item) {
            return h(RowItem, {
              key: idOf(item), item: item, actions: actions, onOpen: onOpen, onDismiss: onDismiss,
              onEditAlias: editAlias, editingId: editingAliasId
            });
          }))] : []));
      } else {
        body = h('div', { className: 'dsh-radar__board' }, COLUMNS.map(function (column) {
          var items = (columns[column.key] || []).filter(function (item) { return matches(item, query); });
          return h('section', { className: 'dsh-radar__col', key: column.key, 'aria-label': column.label },
            h('div', { className: 'dsh-radar__colhead' },
              dot(column.color, column.key === 'running'),
              h('h2', { className: 'dsh-radar__colname' }, column.label),
              h('span', { className: 'dsh-radar__count' }, items.length)),
            items.length
              ? h('div', { className: 'dsh-radar__cards' }, items.map(function (item) {
                return h(Card, { key: idOf(item), item: item, actions: actions, onOpen: onOpen, onDismiss: onDismiss });
              }))
              : h('div', { className: 'dsh-radar__none' }, TEXT.emptyCol));
        }));
      }

      return h('div', { className: 'dsh-radar', 'data-slot': 'dsh-radar.panel', 'data-view': viewMode },
        h('style', null, CSS),
        bar,
        /* Single alias editor for the whole panel — list rows, board cards, idle chips and the
           radar/matrix scope all route here, so only one input is ever mounted. */
        aliasItem ? h('div', { className: 'dsh-radar__aliasbar' },
          h('span', { className: 'dsh-radar__aliaslabel', title: nameOf(aliasItem) }, nameOf(aliasItem)),
          h(AliasEditor, {
            key: editingAliasId, actions: actions, id: editingAliasId,
            initial: aliasItem.alias || '', onClose: function () { setEditingAliasId(''); }
          })) : null,
        open ? h(AddPanel, { snap: snap, actions: actions, radar: radar }) : null,
        /* One scroller for the whole body: the three columns grow with their cards as
           the user scrolls, so a long column never clips inside a nested scrollport. */
        h('div', { className: 'dsh-radar__scroll' },
          scopeMode && scopeError ? h('div', { className: 'dsh-radar__notice', role: 'alert' },
            h('span', { className: 'dsh-radar__noticeText' }, scopeError),
            h('button', { type: 'button', className: 'dsh-radar__act', onClick: goBoard }, TEXT.scope.toBoard),
            h('button', { type: 'button', className: 'dsh-radar__act', onClick: function () { setScopeError(''); } }, TEXT.dismiss)) : null,
          body,
          viewMode === 'board' ? h(IdleShelf, {
            items: idle, actions: actions, onOpen: onOpen, onDismiss: onDismiss,
            onEditAlias: editAlias, editingId: editingAliasId
          }) : null));
    }

    function RadarBadge(props) {
      var radar = props.radar || {};
      var snap = useSnapshot(props.state || radar.state || null);
      var counts = snap.counts || {};
      var count = Number(counts.needsYou || 0) + Number(counts.newResult || 0);
      if (!count) return null;
      return h('span', {
        className: 'dsh-radar__count', 'data-slot': 'dsh-radar.badge',
        title: TEXT.title + '：' + count + ' 项待查看', 'aria-label': count + ' 项待查看'
      }, String(count));
    }

    return { RadarPanel: RadarPanel, RadarPage: RadarPanel, RadarBadge: RadarBadge };
  };
})();
