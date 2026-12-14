/* DSH Radar scopes: dark-night instrument radar + project matrix. Classic JS, React.createElement
   only, no dependencies and no globals. `items` is RadarState.derive().items (already filtered by
   the parent); every signal here is a real watched session - no synthetic points, no random data.
   Contract: createRadarScopes(React) -> Scope({ mode: 'radar'|'matrix', items,
     onOpen(sessionId), onEditAlias(sessionId) })
   onOpen and onEditAlias are separate callbacks with separate controls: the alias pencil is a
   sibling of each "open" button, never a child, so editing can never open the session.

   v0.3.0 swarm: an item may carry `swarm` = null | { running, waiting, members: [{id,label,status}] }
   where status is running|waiting|idle|done|error|unknown. The radar draws restrained violet
   satellites (real running members only, max 4) around the focused signal; the ordered list and
   the matrix chips carry a collaboration count whose tooltip names the tasks. Every number comes
   from the payload - nothing is inferred - and satellites never take clicks. */
var createRadarScopes = (function () {
  'use strict';

  var T = {
    live: '实时',
    sessions: ' 个会话',
    pending: ' 项待处理',
    fresh: ' 项新结果',
    noSignal: '无信号',
    signal: '信号',
    none: '—',
    open: '打开',
    edit: '编辑别名',
    editUnavailable: '当前视图未提供别名编辑',
    fail: '无法打开该会话（目标可能已不存在），可在原面板移除关注。',
    empty: '暂无关注的会话',
    emptyHint: '从“关注会话”加入后，这里会按原生状态亮起真实信号。',
    radarHint: '按状态排序 · 悬停或聚焦点亮对应信号',
    honest: '真实会话状态，未做任何推测',
    matrixHint: '按项目分行 · 按状态分列 · 点击直达会话',
    noProject: '未标注项目',
    swarm: '协作',
    swarmMembers: ' 名成员',
    swarmRunning: '执行中',
    swarmWaiting: '等待'
  };

  // Tone order is the single sorting axis for radar slots, matrix rows and the side list.
  var TONES = {
    pending: { key: 'pending', short: '待处理', section: '需要我', legend: '待处理', color: '#f5b14c', rank: 0 },
    error: { key: 'error', short: '异常', section: '异常', legend: '异常', color: '#ff8f85', rank: 1 },
    offline: { key: 'offline', short: '离线', section: '离线', legend: '离线', color: '#7f93a8', rank: 2 },
    newResult: { key: 'newResult', short: '新结果', section: '新结果', legend: '结果', color: '#67e8c4', rank: 3 },
    running: { key: 'running', short: '进行中', section: '运行中', legend: '运行', color: '#62e3ff', rank: 4 },
    idle: { key: 'idle', short: '空闲', section: '空闲', legend: '空闲', color: '#8b9db1', rank: 5 }
  };
  var TONE_ORDER = ['pending', 'error', 'offline', 'newResult', 'running', 'idle'];
  var COLUMN_ORDER = ['needsYou', 'running', 'newResult', 'idle'];
  var COLUMN_LABEL = { needsYou: '需要我', running: '运行中', newResult: '新结果', idle: '空闲' };
  var RING_RADII = [84, 63, 42];
  /* One pencil glyph (24x24 "edit" outline) shared by the radar list and the matrix chips.
     Drawn as an inline SVG so it needs no icon font, no asset and no dependency. */
  var PENCIL_BODY = 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z';
  var PENCIL_TIP = 'M20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z';

  var CSS = [
    /* ---- shell: deep night instrument, bg #080f19 / ink #e6f2ff / aux #97abc1 ---- */
    '.rds-scope{--rds-bg:#080f19;--rds-ink:#e6f2ff;--rds-aux:#97abc1;--rds-amber:#f5b14c;--rds-cyan:#62e3ff;--rds-mint:#67e8c4;--rds-grey:#8b9db1;--rds-rose:#ff8f85;--rds-line:#15303f;--rds-line-soft:#102534;--rds-panel:rgba(10,21,33,.72);position:relative;display:block;width:100%;box-sizing:border-box;padding:14px;border:1px solid #14303f;border-radius:16px;color:var(--rds-ink);font-size:12.5px;line-height:18px;-webkit-font-smoothing:antialiased;isolation:isolate;overflow:hidden;container-type:inline-size;background:radial-gradient(130% 100% at 15% -10%,rgba(42,96,130,.34),rgba(8,15,25,0) 60%),radial-gradient(90% 80% at 100% 100%,rgba(28,86,110,.26),rgba(8,15,25,0) 62%),linear-gradient(180deg,#0b1725,#080f19)}',
    '.rds-scope *,.rds-scope *::before,.rds-scope *::after{box-sizing:border-box}',
    '.rds-scope p,.rds-scope h1,.rds-scope h2,.rds-scope h3{margin:0}',
    '.rds-scope svg text{font-family:inherit}',
    '.rds-scope::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.5;background-image:linear-gradient(rgba(120,190,230,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(120,190,230,.055) 1px,transparent 1px);background-size:40px 40px}',
    '.rds-scope > *{position:relative;z-index:1}',
    ':where(.rds-scope) :where(button){font:inherit;color:inherit;background:none;border:0;margin:0;cursor:pointer}',
    '.rds-scope button:focus-visible{outline:2px solid rgba(98,227,255,.85);outline-offset:2px;border-radius:8px}',

    /* ---- head strip ---- */
    '.rds-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:0 2px 12px;font-size:11px;line-height:16px;color:var(--rds-aux)}',
    '.rds-live{display:inline-flex;align-items:center;gap:6px;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#bfe6ff}',
    '.rds-live::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--rds-cyan);box-shadow:0 0 8px var(--rds-cyan);animation:rds-blink 3.2s ease-in-out infinite}',
    '@keyframes rds-blink{0%,100%{opacity:.3}45%{opacity:1}}',
    '.rds-stat{font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.rds-stat b{font-weight:600;color:var(--rds-ink)}',
    '.rds-hot{color:var(--rds-amber)}',
    '.rds-hot b{color:var(--rds-amber)}',
    '.rds-fresh{color:var(--rds-mint)}',
    '.rds-fresh b{color:var(--rds-mint)}',
    '.rds-legend{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:10.5px}',
    '.rds-lg{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}',
    '.rds-lgdot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}',

    /* ---- radar ---- */
    /* Flex + wrap instead of a media query: the panel is often narrower than the window
       (dialog shells, split panes), so the layout must answer to its own container width. */
    '.rds-radar{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}',
    '.rds-fig{flex:0 0 auto;width:min(420px,100%);min-width:0;margin:0;display:flex;flex-direction:column;gap:9px}',
    '.rds-svg{display:block;width:100%;height:auto;overflow:visible;user-select:none}',
    '.rds-svg text{user-select:none}',
    '.rds-ring{fill:none;stroke:#1a3b4f;stroke-width:.7;stroke-dasharray:1 5}',
    '.rds-ring-strong{fill:none;stroke:#20475c;stroke-width:.9;stroke-dasharray:2 6;opacity:.8}',
    '.rds-cross{fill:none;stroke:#173244;stroke-width:.6;stroke-dasharray:1 7;opacity:.7}',
    '.rds-sweep{transform-origin:120px 120px;animation:rds-spin 7.2s linear infinite;pointer-events:none;will-change:transform}',
    '.rds-trail{opacity:.55}',
    '.rds-edge{stroke:#7ceaff;stroke-width:.9;opacity:.7}',
    '@keyframes rds-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
    '.rds-hub-num{font-size:16px;font-weight:600;letter-spacing:.04em;fill:var(--rds-ink)}',
    '.rds-hub-cap{font-size:7px;letter-spacing:.18em;fill:var(--rds-aux)}',
    '.rds-sig{cursor:pointer;outline:none}',
    '.rds-sig .rds-halo{opacity:0;transition:opacity .16s ease}',
    '.rds-sig .rds-core{transition:r .16s ease,stroke-width .16s ease}',
    '.rds-sig:hover .rds-halo,.rds-sig:focus .rds-halo,.rds-sig.is-active .rds-halo{opacity:.95}',
    '.rds-sig:focus .rds-core,.rds-sig.is-active .rds-core{stroke:#e6f2ff;stroke-width:1.4}',
    '.rds-sig:focus .rds-focus,.rds-sig.is-active .rds-focus{opacity:1}',
    '.rds-sig:focus-visible{outline:none}',
    '.rds-sig:focus-visible .rds-halo{opacity:1;stroke-width:1.4}',
    '.rds-focus{opacity:0;fill:none;stroke:#e6f2ff;stroke-width:.7;stroke-dasharray:2 2}',
    '.rds-sig--hot .rds-halo{opacity:.5;transform-box:fill-box;transform-origin:center;animation:rds-pulse 3.2s ease-out infinite}',
    '@keyframes rds-pulse{0%{transform:scale(.62);opacity:.75}70%{transform:scale(1.35);opacity:0}100%{transform:scale(1.35);opacity:0}}',
    '.rds-lead{stroke-width:.7;stroke-dasharray:2 3;opacity:.55}',
    '.rds-az{stroke-width:2.4;stroke-linecap:round;fill:none}',

    /* ---- swarm satellites (brand violet: never reused for a session state) ---- */
    /* Satellites are decoration on top of the focused signal: pointer-events:none so they can
       never steal a click from the primary point or a neighbour. */
    '.rds-swarm{pointer-events:none}',
    '.rds-swarm-link{stroke:#a78bfa;stroke-width:.6;stroke-dasharray:1.5 2.5;opacity:.5;fill:none}',
    '.rds-swarm-sat{fill:#0b1524;stroke:#a78bfa;stroke-width:.8}',
    '.rds-swarm-core{fill:#a78bfa;opacity:.85}',
    '.rds-swarm-count{font-size:5.5px;font-weight:600;fill:#cdbcff;letter-spacing:.02em}',
    '.rds-swarm-overflow{font-size:5px;fill:#a78bfa;opacity:.85}',
    '.rds-sig.is-active .rds-swarm-link,.rds-sig:hover .rds-swarm-link{opacity:.62}',

    /* Collaboration count: a quiet violet pill, its own element next to the state tag so it
       never reads as a session status. aria-describedby/title carry the member names. */
    '.rds-team{flex:none;display:inline-flex;align-items:center;gap:3px;height:17px;padding:0 5px;border:1px solid rgba(167,139,250,.42);border-radius:999px;background:rgba(167,139,250,.13);font-size:10px;line-height:15px;color:#cdbcff;font-variant-numeric:tabular-nums}',
    '.rds-teamdot{flex:none;width:4px;height:4px;border-radius:50%;background:#a78bfa;box-shadow:0 0 5px #a78bfa}',
    '.rds-team--live{border-color:rgba(167,139,250,.6);background:rgba(167,139,250,.2);color:#ded2ff}',
    '.rds-teamnum{font-weight:600}',
    '.rds-teamlabel{letter-spacing:.02em}',
    /* Rows are tight: the label only appears when the row is wide enough to afford it. */
    '@container (max-width:520px){.rds-teamlabel{display:none}}',
    '.rds-chip .rds-team{height:15px;padding:0 4px;font-size:9.5px;line-height:13px}',

    /* ---- readout ---- */
    '.rds-readout{display:flex;align-items:center;gap:8px;width:100%;min-height:38px;padding:7px 10px;border:1px solid var(--rds-line);border-radius:10px;background:var(--rds-panel);text-align:left;transition:border-color .16s ease,background .16s ease}',
    '.rds-readout--link:hover{border-color:rgba(98,227,255,.44);background:rgba(15,37,53,.9)}',
    '.rds-readout--link:focus-visible{border-color:rgba(98,227,255,.6)}',
    '.rds-ro-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
    '.rds-ro-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:500;color:var(--rds-ink)}',
    '.rds-ro-sub{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;line-height:15px;color:var(--rds-aux)}',
    '.rds-ro-go{flex:none;font-size:10px;letter-spacing:.08em;color:#8fd8ff}',

    /* ---- ordered status list ---- */
    '.rds-side{flex:1 1 260px;min-width:0;max-height:min(64vh,560px);overflow:auto;overscroll-behavior:contain;padding-right:3px;display:flex;flex-direction:column;gap:12px;scrollbar-width:thin;scrollbar-color:#1d3d52 transparent}',
    /* Only when the list really overflows: fade the cut edge instead of slicing a row. */
    '.rds-side--more{-webkit-mask-image:linear-gradient(180deg,#000 0,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(180deg,#000 0,#000 calc(100% - 22px),transparent 100%)}',
    '.rds-side::-webkit-scrollbar{width:8px}',
    '.rds-side::-webkit-scrollbar-thumb{background:#1d3d52;border-radius:8px}',
    '.rds-sec{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.rds-sechead{display:flex;align-items:center;gap:7px;padding:0 3px 3px;font-size:10px;line-height:14px;letter-spacing:.16em;text-transform:uppercase;color:var(--rds-aux)}',
    '.rds-sechead::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--rds-line),transparent)}',
    '.rds-secnum{font-variant-numeric:tabular-nums;letter-spacing:.02em;color:#6f879c}',
    /* The row is a container, not a button: it holds the "open" button and a separate
       pencil button, so "edit alias" can never fire "open" (no nested buttons). */
    '.rds-row{display:flex;align-items:center;gap:2px;width:100%;min-width:0;padding:3px 4px;border:1px solid transparent;border-radius:9px;transition:background .14s ease,border-color .14s ease}',
    '.rds-row:hover{background:rgba(98,227,255,.07);border-color:rgba(98,227,255,.22)}',
    '.rds-row.is-active{background:rgba(98,227,255,.12);border-color:rgba(98,227,255,.45)}',
    '.rds-row:focus-within{background:rgba(98,227,255,.1);border-color:rgba(98,227,255,.4)}',
    '.rds-rowopen{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:3px 4px;border-radius:7px;text-align:left}',
    '.rds-idx{flex:none;width:2.1em;font-size:10px;line-height:14px;font-variant-numeric:tabular-nums;letter-spacing:.04em;color:#6f879c}',
    '.rds-dot{flex:none;width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 7px currentColor}',
    '.rds-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
    '.rds-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;line-height:17px;color:var(--rds-ink)}',
    '.rds-sub{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;line-height:15px;color:var(--rds-aux)}',
    '.rds-tag{flex:none;padding:0 6px;height:17px;line-height:15px;border-radius:999px;border:1px solid currentColor;font-size:10px;letter-spacing:.02em;opacity:.92}',

    /* ---- matrix ---- */
    '.rds-mxwrap{max-width:100%;overflow:auto;overscroll-behavior:contain;border:1px solid var(--rds-line);border-radius:12px;background:rgba(9,19,29,.7)}',
    /* Column floor leaves room for the pencil next to each session name; narrow screens
       scroll horizontally rather than squeezing names to two characters. */
    '.rds-mx{display:grid;grid-template-columns:minmax(132px,176px) repeat(4,minmax(158px,1fr));min-width:790px}',
    '.rds-mxh{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:6px;padding:9px 10px;border-bottom:1px solid var(--rds-line);background:rgba(11,23,36,.97);font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--rds-aux)}',
    '.rds-mxh--corner{font-size:9.5px;letter-spacing:.2em;color:#7f97ad}',
    '.rds-mxproj{display:flex;flex-direction:column;gap:2px;min-width:0;padding:10px;border-bottom:1px solid var(--rds-line-soft);border-right:1px solid var(--rds-line-soft)}',
    '.rds-mxprojname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--rds-ink)}',
    '.rds-mxprojmeta{font-size:10px;line-height:14px;color:var(--rds-aux);font-variant-numeric:tabular-nums}',
    '.rds-mxcell{display:flex;flex-direction:column;gap:3px;min-width:0;padding:7px 8px;border-bottom:1px solid var(--rds-line-soft);border-right:1px solid var(--rds-line-soft)}',
    '.rds-mx > *:nth-child(5n){border-right:0}',
    '.rds-chip{display:flex;align-items:center;gap:2px;width:100%;min-width:0;padding:2px 3px;border:1px solid transparent;border-radius:7px;transition:background .14s ease,border-color .14s ease}',
    '.rds-chip:hover{background:rgba(98,227,255,.08);border-color:rgba(98,227,255,.24)}',
    '.rds-chip.is-active{background:rgba(98,227,255,.12);border-color:rgba(98,227,255,.45)}',
    '.rds-chip:focus-within{background:rgba(98,227,255,.12);border-color:rgba(98,227,255,.45)}',
    '.rds-chipopen{flex:1;min-width:0;display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:5px;text-align:left}',
    '.rds-chipdot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor}',
    '.rds-chipname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:var(--rds-ink)}',
    /* Pencil: always visible (never hover-revealed), own hit area, stays reachable when narrow. */
    '.rds-edit{flex:none;display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:5px;color:var(--rds-aux);opacity:.72;transition:background .14s ease,color .14s ease,opacity .14s ease}',
    '.rds-edit:hover{background:rgba(98,227,255,.16);color:#d7f4ff;opacity:1}',
    '.rds-edit:disabled{opacity:.45;cursor:default}',
    '.rds-edit:disabled:hover{background:none;color:var(--rds-aux)}',
    '.rds-edit svg{display:block;pointer-events:none}',
    '.rds-cellnone{padding:3px 6px;font-size:11px;line-height:16px;color:#4f6a7f}',
    '.rds-mxfoot{padding:8px 2px 0;font-size:10.5px;line-height:16px;color:var(--rds-aux)}',

    /* ---- empty / error / responsive / reduced motion ---- */
    '.rds-blank{display:flex;flex-direction:column;gap:6px;padding:22px 16px;border:1px dashed #1c3a4c;border-radius:12px;background:rgba(10,22,34,.5);text-align:center;color:var(--rds-aux)}',
    '.rds-blank b{font-size:12.5px;font-weight:600;color:var(--rds-ink)}',
    '.rds-blank span{font-size:11px;line-height:17px}',
    '.rds-error{margin:10px 0 0;padding:6px 9px;border:1px solid rgba(255,143,133,.4);border-radius:8px;background:rgba(255,143,133,.08);font-size:11px;line-height:16px;color:#ffb3ac}',
    /* The shell (view.js ScopePane) already draws the outer frame, the title, a legend with
       per-state counts, and the failure notice. When embedded there, drop this panel's own
       frame, duplicate legend and duplicate alert so the instrument sits flush inside one
       header instead of stacking two. Standalone use keeps the full console box.
       Failures are still surfaced by the shell; this component's own alert remains the
       fallback for the standalone case (and it never lets a thrown onOpen escape). */
    '.dsh-radar__view .rds-scope{border:0;border-radius:0;padding:12px 14px}',
    '.dsh-radar__view .rds-legend,.dsh-radar__view .rds-error{display:none}',
    /* The shell header already lists every state count, and the panel body is one shared
       scroller: drop the duplicate tallies and the inner scrollport there. */
    '.dsh-radar__view .rds-hot,.dsh-radar__view .rds-fresh{display:none}',
    '.dsh-radar__view .rds-side{max-height:none;overflow:visible;-webkit-mask-image:none;mask-image:none}',
    /* Once the side list has wrapped under the dial it can breathe; keep scrolling only
       while the two sit side by side. */
    '@container (max-width:760px){.rds-side{max-height:none;overflow:visible}}',
    '@media (prefers-reduced-motion:reduce){.rds-scope *,.rds-scope *::before,.rds-scope *::after{animation:none!important;transition:none!important}.rds-sweep{opacity:.22}}'
  ].join('');

  function str(value) { return value == null ? '' : String(value).trim(); }
  function idOf(item) { return str(item && (item.sessionId || item.id || item.key)); }
  function nameOf(item) {
    return str(item && (item.alias || item.displayName || item.title)) || idOf(item);
  }
  function projectOf(item) { return str(item && (item.projectName || item.project || item.projectPath)); }
  function projectLabel(item) {
    var name = str(item && item.projectName);
    if (name) return name;
    var path = str(item && (item.projectPath || item.project));
    if (!path) return T.noProject;
    var parts = path.split(/[\\/]+/);
    for (var i = parts.length - 1; i >= 0; i -= 1) if (parts[i]) return parts[i];
    return path;
  }
  function pad2(value) { return ('0' + value).slice(-2); }
  function when(ts) {
    var n = Number(ts);
    if (!n || !isFinite(n)) return '';
    var delta = Date.now() - n;
    if (delta < 0) return '刚刚';
    if (delta < 60000) return '刚刚';
    if (delta < 3600000) return Math.floor(delta / 60000) + ' 分钟前';
    if (delta < 86400000) return Math.floor(delta / 3600000) + ' 小时前';
    var d = new Date(n);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function toneOf(item) {
    var a = (item && item.attention) || {};
    var col = str(item && item.column);
    if (a.pending || col === 'needsYou') {
      if (a.error) return TONES.error;
      if (a.offline) return TONES.offline;
      return TONES.pending;
    }
    if (a.error) return TONES.error;
    if (a.offline) return TONES.offline;
    if (a.unread || col === 'newResult' || Number(item && item.unreadCount) > 0) return TONES.newResult;
    if (a.running || col === 'running') return TONES.running;
    return TONES.idle;
  }

  /* ---- v0.3.0 swarm -------------------------------------------------------------
     The payload is optional and may be null. `running` and `waiting` are non-negative integer
     member counts (not flags), so every test is `> 0` and every display shows that number.
     Only the six documented member statuses are kept; anything else folds into 'unknown'
     rather than being guessed. Nothing here derives work the payload does not state. */
  var SWARM_STATUS = { running: 1, waiting: 1, idle: 1, done: 1, error: 1, unknown: 1 };
  var SWARM_MAX_SATELLITES = 4;
  function swarmStatusOf(value) {
    var s = str(value).toLowerCase();
    return SWARM_STATUS[s] ? s : 'unknown';
  }
  /* Counts arrive as numbers; anything unparsable (or negative) reads as 0, never NaN. */
  function swarmCount(value) {
    var n = Math.floor(Number(value));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function swarmOf(item) {
    var raw = item && item.swarm;
    if (!raw || typeof raw !== 'object') return null;
    var members = Array.isArray(raw.members) ? raw.members : [];
    var list = [];
    for (var i = 0; i < members.length; i += 1) {
      var m = members[i];
      if (!m || typeof m !== 'object') continue;
      var id = str(m.id);
      var label = str(m.label) || id;
      if (!id && !label) continue;
      list.push({ id: id, label: label, status: swarmStatusOf(m.status) });
    }
    var running = swarmCount(raw.running), waiting = swarmCount(raw.waiting);
    /* Nothing to say when there is neither a roster nor a live count. */
    if (!list.length && !running && !waiting) return null;
    return { running: running, waiting: waiting, members: list };
  }
  function swarmCounts(swarm) {
    var out = { total: 0, running: 0, waiting: 0, idle: 0, done: 0, error: 0, unknown: 0 };
    if (!swarm) return out;
    for (var i = 0; i < swarm.members.length; i += 1) {
      var st = swarm.members[i].status;
      out.total += 1;
      out[st] = (out[st] || 0) + 1;
    }
    /* The declared counts are authoritative: the roster may be partial or stale. */
    if (swarm.running > out.running) out.running = swarm.running;
    if (swarm.waiting > out.waiting) out.waiting = swarm.waiting;
    if (out.total < out.running + out.waiting) out.total = out.running + out.waiting;
    return out;
  }
  /* Satellites = real running members, capped at four so the constellation stays readable.
     `count` is the true number (swarm.running); `labels` only names the ones we can name. */
  function swarmSatellites(swarm) {
    var c = swarmCounts(swarm);
    var shown = Math.min(c.running, SWARM_MAX_SATELLITES);
    var labels = [];
    if (swarm) {
      for (var i = 0; i < swarm.members.length && labels.length < shown; i += 1) {
        if (swarm.members[i].status === 'running') labels.push(swarm.members[i].label);
      }
    }
    return { count: c.running, shown: shown, labels: labels, overflow: c.running - shown };
  }
  /* Names for the tooltip: task labels in payload order, trimmed to a readable length. */
  function swarmNames(swarm, limit) {
    var names = [], max = limit || 4;
    if (!swarm) return names;
    for (var i = 0; i < swarm.members.length && i < max; i += 1) {
      var label = str(swarm.members[i].label);
      if (label) names.push(label.length > 18 ? label.slice(0, 17) + '\u2026' : label);
    }
    return names;
  }
  /* One human-readable line, used as the tooltip/aria detail on rows, chips and signals. */
  function swarmHint(swarm) {
    if (!swarm) return '';
    var c = swarmCounts(swarm);
    var parts = [T.swarm + ' ' + c.total + T.swarmMembers];
    if (c.running) parts.push(T.swarmRunning + ' ' + c.running);
    if (c.waiting) parts.push(T.swarmWaiting + ' ' + c.waiting);
    var names = swarmNames(swarm);
    if (names.length) {
      var rest = c.total - names.length;
      parts.push('任务 ' + names.join('、') + (rest > 0 ? ' +' + rest : ''));
    }
    return parts.join(' · ');
  }
  /* Compact pill: shows the running count when anything is running (that is the number worth
     reading at a glance), otherwise the team size. Both are payload numbers, never derived. */
  function swarmBadge(swarm) {
    var c = swarmCounts(swarm);
    if (!c.total) return null;
    var live = c.running > 0;
    return {
      live: live,
      num: live ? c.running : c.total,
      label: live ? T.swarmRunning : T.swarm
    };
  }
  /* Satellites sit on a small deterministic ring around the focused signal, pushed toward
     the hub so they never reach the rim ticks, and spread symmetrically over one arc.
     No randomness: the same payload always paints the same constellation. */
  function satellitePositions(slot, count) {
    var out = [];
    if (!count) return out;
    /* Orbit distance follows the point's own size (which is derived from the live ring
       pitch), so a dense 24-session dial keeps its satellites tucked in instead of
       overlapping the neighbours. */
    var radius = Math.max(5, Math.min(9, slot.coreR * 2.6));
    var spread = count > 1 ? 64 : 0;       /* degrees across the arc */
    var inward = slot.angle + 180;         /* local 0deg points back toward the hub */
    for (var i = 0; i < count; i += 1) {
      var t = count > 1 ? (i / (count - 1)) - 0.5 : 0;
      var theta = (inward + t * spread) * Math.PI / 180;
      out.push({
        x: round2(slot.x + radius * Math.sin(theta)),
        y: round2(slot.y - radius * Math.cos(theta))
      });
    }
    return out;
  }
  function listOf(input) {
    if (Array.isArray(input)) return input;
    if (input && Array.isArray(input.items)) return input.items;
    return [];
  }
  function findItem(list, id) {
    for (var i = 0; i < list.length; i += 1) if (idOf(list[i]) === id) return list[i];
    return null;
  }

  /* Deterministic order shared by ring slots, matrix rows and the side list:
     pinned first, then attention tone, then most recently seen, then id. */
  function prepare(items) {
    var list = [];
    for (var i = 0; i < items.length; i += 1) if (idOf(items[i])) list.push(items[i]);
    list.sort(function (a, b) {
      var pa = a && a.pinned ? 1 : 0, pb = b && b.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      var ra = toneOf(a).rank, rb = toneOf(b).rank;
      if (ra !== rb) return ra - rb;
      var sa = Number(a && a.lastSeenAt) || 0, sb = Number(b && b.lastSeenAt) || 0;
      if (sa !== sb) return sb - sa;
      return idOf(a).localeCompare(idOf(b));
    });
    return list;
  }
  /* Spread the real sessions over up to three orbits. Caps keep neighbouring cores
     apart at realistic watch counts; beyond that the dots shrink instead of piling up. */
  function ringCaps(total) {
    if (total <= 0) return [0, 0, 0];
    if (total <= 6) return [total, 0, 0];
    if (total <= 13) {
      var wide = Math.ceil(total * 0.62);
      return [wide, total - wide, 0];
    }
    var outer = Math.ceil(total * 0.46);
    var middle = Math.ceil((total - outer) * 0.6);
    return [outer, middle, total - outer - middle];
  }
  function pitch(count, radius) {
    if (count < 2) return radius;
    return 2 * radius * Math.sin(Math.PI / count);
  }
  function polar(radius, deg) {
    var rad = deg * Math.PI / 180;
    return { x: 120 + radius * Math.sin(rad), y: 120 - radius * Math.cos(rad) };
  }
  function round2(value) { return Math.round(value * 100) / 100; }
  function pathOf(from, to) {
    return 'M' + round2(from.x) + ' ' + round2(from.y) + 'L' + round2(to.x) + ' ' + round2(to.y);
  }
  /* Wedge from the hub out to `radius`, sweeping `span` degrees clockwise from 12 o'clock.
     Two overlapping wedges + a bright leading edge read as a sweep with an afterglow trail. */
  function wedgePath(span, radius) {
    var tip = polar(radius, span);
    var large = span > 180 ? 1 : 0;
    return 'M120 120L120 ' + round2(120 - radius) +
      'A' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + round2(tip.x) + ' ' + round2(tip.y) + 'Z';
  }
  /* Short arc segment on the signal's own orbit: marks its azimuth without ever
     overlapping a neighbouring core or the rim tick ring. */
  function arcPath(radius, from, to) {
    var a = polar(radius, from), b = polar(radius, to);
    var large = Math.abs(to - from) > 180 ? 1 : 0;
    return 'M' + round2(a.x) + ' ' + round2(a.y) +
      'A' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + round2(b.x) + ' ' + round2(b.y);
  }
  function buildSlots(list) {
    var caps = ringCaps(list.length), cursor = 0, slots = [];
    for (var ring = 0; ring < caps.length; ring += 1) {
      var count = caps[ring], radius = RING_RADII[ring];
      if (!count) continue;
      var step = 360 / count, offset = ring % 2 ? step / 2 : 0;
      var gap = pitch(count, radius);
      var coreR = Math.max(1.8, Math.min(3.4, gap * 0.16));
      var hitR = Math.max(3.6, Math.min(11, gap * 0.42));
      for (var j = 0; j < count; j += 1) {
        var item = list[cursor + j];
        if (!item) break;
        var angle = offset + j * step;
        var pos = polar(radius, angle);
        slots.push({
          key: idOf(item), item: item, tone: toneOf(item), index: cursor + j,
          ring: ring, radius: radius, angle: angle, x: round2(pos.x), y: round2(pos.y),
          coreR: round2(coreR), hitR: round2(hitR)
        });
      }
      cursor += count;
    }
    return slots;
  }
  function tickPaths() {
    var minor = '', major = '';
    for (var deg = 0; deg < 360; deg += 5) {
      var isMajor = deg % 30 === 0;
      var seg = pathOf(polar(isMajor ? 100 : 104, deg), polar(109, deg));
      if (isMajor) major += seg; else minor += seg;
    }
    return { minor: minor, major: major };
  }
  /* Project matrix: one row per projectName, one column per state column, every cell direct. */
  function buildMatrix(list) {
    var byKey = {}, rows = [];
    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      var key = projectOf(item) || '~' + projectLabel(item);
      var row = byKey[key];
      if (!row) {
        row = {
          key: key, label: projectLabel(item), total: 0, rank: 99,
          cells: { needsYou: [], running: [], newResult: [], idle: [] }
        };
        byKey[key] = row;
        rows.push(row);
      }
      var col = str(item && item.column);
      if (!row.cells[col]) col = 'idle';
      row.cells[col].push({ item: item, index: i });
      row.total += 1;
      var rank = toneOf(item).rank;
      if (rank < row.rank) row.rank = rank;
    }
    rows.sort(function (a, b) {
      return (a.rank - b.rank) || (b.total - a.total) || String(a.label).localeCompare(String(b.label));
    });
    return rows;
  }

  var uidSeq = 0;

  return function createRadarScopes(React) {
    if (!React || !React.createElement) throw new Error('createRadarScopes requires React');
    var h = React.createElement;

    function useIds() {
      var ref = React.useRef(null);
      if (!ref.current) {
        uidSeq += 1;
        ref.current = 'rds' + uidSeq;
      }
      return ref.current;
    }

    /* Collaboration count pill. Decoration only: it is a span, not a button, so it can sit
       inside the aliased row/chip containers without adding a second interactive target or
       nesting anything inside the "open" button. The tooltip carries the real task names. */
    function TeamBadge(props) {
      var item = props && props.item, compact = !!(props && props.compact);
      /* Inside an "open" button the parent already announces the swarm line, so the pill is
         decorative there; standalone (row container) it keeps its own label. */
      var deco = !!(props && props.decorative);
      var swarm = swarmOf(item);
      if (!swarm) return null;
      var badge = swarmBadge(swarm);
      if (!badge) return null;
      var hint = swarmHint(swarm);
      return h('span', {
        className: 'rds-team' + (badge.live ? ' rds-team--live' : ''),
        title: hint,
        'aria-label': deco ? undefined : hint,
        'aria-hidden': deco ? 'true' : undefined,
        'data-swarm': badge.live ? 'running' : 'team',
        'data-count': String(badge.num)
      },
        h('span', { className: 'rds-teamdot', 'aria-hidden': 'true' }),
        h('span', { className: 'rds-teamnum' }, String(badge.num)),
        compact ? null : h('span', { className: 'rds-teamlabel' }, badge.label));
    }

    /* Pencil button. Declared once per factory so its identity is stable across Scope
       renders (an inline component would remount and steal focus on every re-render). */
    function EditAlias(props) {
      var p = props || {};
      var item = p.item, onEdit = typeof p.onEdit === 'function' ? p.onEdit : null;
      var onFocus = typeof p.onFocus === 'function' ? p.onFocus : null;
      var onBlur = typeof p.onBlur === 'function' ? p.onBlur : null;
      var name = nameOf(item);
      var label = T.edit + (name ? '：' + name : '');
      var disabled = !onEdit || !idOf(item);
      return h('button', {
        type: 'button', className: 'rds-edit',
        title: disabled ? T.editUnavailable : label,
        'aria-label': disabled ? T.editUnavailable : label,
        disabled: disabled,
        'data-action': 'edit-alias',
        /* Focusing the pencil keeps the matching radar signal lit, exactly like focusing
           the sibling open button, so keyboard users keep the visual correspondence. */
        onFocus: function () { if (onFocus) onFocus(); },
        onBlur: function () { if (onBlur) onBlur(); },
        onClick: function (event) {
          /* The pencil lives next to an "open" button, not inside it; stop propagation
             anyway so no ancestor handler can turn an alias edit into an open. */
          if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
          if (disabled) return;
          onEdit(item);
        }
      }, h('svg', {
        width: 12, height: 12, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false'
      },
        h('path', { d: PENCIL_BODY, fill: 'currentColor' }),
        h('path', { d: PENCIL_TIP, fill: 'currentColor' })));
    }

    function Scope(props) {
      var p = props || {};
      var mode = str(p.mode) === 'matrix' ? 'matrix' : 'radar';
      var onOpen = typeof p.onOpen === 'function' ? p.onOpen : null;
      var onEditAlias = typeof p.onEditAlias === 'function' ? p.onEditAlias : null;
      var raw = listOf(p.items);
      var memo = typeof React.useMemo === 'function' ? React.useMemo : function (fn) { return fn(); };
      var ids = useIds();
      var activeState = React.useState('');
      var active = activeState[0], setActive = activeState[1];
      var errorState = React.useState('');
      var error = errorState[0], setError = errorState[1];

      var view = memo(function () {
        var list = prepare(raw);
        var tones = {}, sections = [], counts = { total: list.length, needsYou: 0, fresh: 0, quiet: 0 };
        for (var i = 0; i < list.length; i += 1) {
          var tone = toneOf(list[i]);
          if (!tones[tone.key]) tones[tone.key] = [];
          tones[tone.key].push({ item: list[i], index: i });
          if (tone.rank <= 2) counts.needsYou += 1;
          else if (tone.key === 'newResult') counts.fresh += 1;
          else if (tone.key === 'idle') counts.quiet += 1;
        }
        for (var t = 0; t < TONE_ORDER.length; t += 1) {
          var key = TONE_ORDER[t];
          if (tones[key] && tones[key].length) sections.push({ key: key, tone: TONES[key], entries: tones[key] });
        }
        var ticks = tickPaths();
        return {
          list: list, slots: buildSlots(list), sections: sections, rows: buildMatrix(list),
          tones: tones, ticks: ticks, counts: counts
        };
      }, [raw]);

      function open(item) {
        var id = idOf(item);
        if (!id) return;
        if (!onOpen) { setError(T.fail); return; }
        var ok;
        try { ok = onOpen(id); } catch (err) { ok = false; }
        if (ok === false) { setError(T.fail); return; }
        setError('');
      }
      function enter(id) { return function () { setActive(id); }; }
      /* Moving between two signals/rows/chips fires the old one's mouseleave and only then
         the new one's mouseenter. Clearing `active` on that leave costs a full extra render
         and paints one frame with nothing selected, where the readout drops from a <button>
         back to a <div> and returns - a real DOM rebuild, not just a style change. Skip the
         clear when the pointer went straight into another element that reports its own
         enter; the highlight lands on the new target within the same interaction.
         The keyboard path is the same story: Tab moves focus from one row to the next, so
         only clear when focus actually leaves the list. */
      function leave(event) {
        var to = event && event.relatedTarget;
        if (to && typeof to.closest === 'function' && to.closest('.rds-row,.rds-chip,.rds-sig,.rds-edit')) return;
        setActive('');
      }
      function blurLeave(event) {
        var to = event && event.relatedTarget;
        if (to && typeof to.closest === 'function' && to.closest('.rds-row,.rds-chip,.rds-sig,.rds-edit')) return;
        setActive('');
      }
      /* Alias editing is its own intent: it never calls onOpen and never changes the unread
         bookkeeping that belongs to opening. A missing handler disables the pencil instead
         of silently falling back to "open" (which would be a surprise click-through). */
      function editAlias(item) {
        var id = idOf(item);
        if (!id || !onEditAlias) return;
        try { onEditAlias(id); } catch (err) { /* the parent owns its own error surface */ }
      }
      function keyOpen(item) {
        return function (event) {
          var key = event && event.key;
          if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
            if (typeof event.preventDefault === 'function') event.preventDefault();
            open(item);
          }
        };
      }

      var counts = view.counts;
      var total = counts.total;
      var legendKeys = TONE_ORDER.filter(function (key) { return view.tones[key] && view.tones[key].length; });
      if (!legendKeys.length) legendKeys = ['pending', 'running', 'newResult', 'idle'];

      var head = h('div', { className: 'rds-head' },
        h('span', { className: 'rds-live' }, T.live),
        h('span', { className: 'rds-stat' }, h('b', null, String(total)), T.sessions),
        counts.needsYou ? h('span', { className: 'rds-stat rds-hot' }, h('b', null, String(counts.needsYou)), T.pending) : null,
        counts.fresh ? h('span', { className: 'rds-stat rds-fresh' }, h('b', null, String(counts.fresh)), T.fresh) : null,
        h('span', { className: 'rds-legend' }, legendKeys.map(function (key) {
          var tone = TONES[key];
          return h('span', { className: 'rds-lg', key: 'lg-' + key },
            h('span', { className: 'rds-lgdot', style: { color: tone.color } }),
            h('span', null, tone.legend));
        })));

      var blank = h('div', { className: 'rds-blank' },
        h('b', null, T.empty),
        h('span', null, T.emptyHint));

      var activeItem = findItem(view.list, active);

      /* ---- radar: SVG dial + ordered list ---- */
      var signals = [], swarmMarks = [];
      for (var s = 0; s < view.slots.length; s += 1) {
        var slot = view.slots[s], slotTone = slot.tone, slotActive = slot.key === active;
        var hot = slotTone.key === 'pending' || slotTone.key === 'error' || slotTone.key === 'offline';
        var coreR = slotActive ? round2(slot.coreR * 1.45) : slot.coreR;
        var ringR = round2(slot.coreR * 2.4 + 1.6);
        var slotSwarm = swarmOf(slot.item);
        var slotTeam = slotSwarm ? swarmSatellites(slotSwarm) : null;
        signals.push(h('line', {
          key: 'tick-' + slot.key, className: 'rds-stick',
          x1: round2(polar(96, slot.angle).x), y1: round2(polar(96, slot.angle).y),
          x2: round2(polar(112, slot.angle).x), y2: round2(polar(112, slot.angle).y),
          stroke: slotTone.color, strokeWidth: 1.4, opacity: slotActive ? 1 : 0.72
        }));
        if (slotActive) {
          signals.push(h('line', {
            key: 'lead-' + slot.key, className: 'rds-lead',
            x1: 120, y1: 120, x2: slot.x, y2: slot.y, stroke: slotTone.color
          }));
        }
        var slotSwarmHint = slotSwarm ? swarmHint(slotSwarm) : '';
        signals.push(h('g', {
          key: 'sig-' + slot.key,
          className: 'rds-sig' + (slotActive ? ' is-active' : '') + (hot ? ' rds-sig--hot' : ''),
          role: 'button', tabIndex: 0,
          'aria-label': [slotTone.short, nameOf(slot.item), projectLabel(slot.item), slotSwarmHint].filter(Boolean).join(' · '),
          onClick: (function (item) { return function () { open(item); }; })(slot.item),
          onKeyDown: keyOpen(slot.item),
          onMouseEnter: enter(slot.key), onMouseLeave: leave,
          onFocus: enter(slot.key), onBlur: blurLeave
        },
          h('title', null, [slotTone.short, nameOf(slot.item), slotSwarmHint].filter(Boolean).join(' · ')),
          /* Invisible hit disc first, so it never covers the visible mark; sized from the
             live ring pitch, which keeps 24+ signals tappable without touching. */
          h('circle', { className: 'rds-hit', cx: slot.x, cy: slot.y, r: slot.hitR, fill: 'transparent' }),
          h('circle', { className: 'rds-halo', cx: slot.x, cy: slot.y, r: ringR, fill: 'none', stroke: slotTone.color, strokeWidth: 1 }),
          h('circle', { className: 'rds-focus', cx: slot.x, cy: slot.y, r: round2(slot.coreR + 3.2) }),
          h('circle', { className: 'rds-core', cx: slot.x, cy: slot.y, r: coreR, fill: slotTone.color, stroke: '#061019', strokeWidth: 0.9 })));
        /* Active azimuth: a short bright arc on the signal's own orbit. Text labels would
           collide with neighbours and with the readout, so the ring itself carries the mark
           and the full name stays in the readout + list row. */
        if (slotActive) {
          signals.push(h('path', {
            key: 'az-' + slot.key, className: 'rds-az',
            d: arcPath(slot.radius, slot.angle - 5.5, slot.angle + 5.5),
            stroke: '#e6f2ff', opacity: 0.9
          }));
        }
        /* Satellites belong to the focused point only. They are collected and appended after
           every signal, so they land above all cores yet stay pointer-events:none - the real
           point underneath keeps its full hit disc. Never more than four, whatever the count. */
        if (slotActive && slotTeam && slotTeam.shown > 0) {
          var satellites = satellitePositions(slot, slotTeam.shown);
          for (var q = 0; q < satellites.length; q += 1) {
            var sat = satellites[q];
            swarmMarks.push(h('line', {
              key: 'swarm-link-' + slot.key + '-' + q, className: 'rds-swarm-link',
              x1: slot.x, y1: slot.y, x2: sat.x, y2: sat.y
            }));
            swarmMarks.push(h('circle', {
              key: 'swarm-sat-' + slot.key + '-' + q, className: 'rds-swarm-sat',
              cx: sat.x, cy: sat.y, r: 2.6
            }));
            swarmMarks.push(h('circle', {
              key: 'swarm-core-' + slot.key + '-' + q, className: 'rds-swarm-core',
              cx: sat.x, cy: sat.y, r: 1.1
            }));
          }
        }
      }

      var svg = h('svg', {
        className: 'rds-svg', viewBox: '0 0 240 240', role: 'group',
        'aria-label': '会话信号雷达，共 ' + total + ' 个信号'
      },
        h('defs', null,
          h('radialGradient', { id: ids + '-hub', cx: '50%', cy: '50%', r: '50%' },
            h('stop', { offset: '0%', stopColor: '#1d4761', stopOpacity: '.9' }),
            h('stop', { offset: '100%', stopColor: '#0a1724', stopOpacity: '0' })),
          /* Sweep afterglow: the trailing wedge fades out along its own arc, so the
             instrument shows a real moving beam rather than a flat tinted sector. */
          h('linearGradient', { id: ids + '-tail', gradientUnits: 'userSpaceOnUse', x1: 120, y1: 120, x2: 120, y2: 12 },
            h('stop', { offset: '0%', stopColor: '#62e3ff', stopOpacity: '.02' }),
            h('stop', { offset: '55%', stopColor: '#62e3ff', stopOpacity: '.14' }),
            h('stop', { offset: '100%', stopColor: '#8ff2ff', stopOpacity: '.30' })),
          h('linearGradient', { id: ids + '-edge', gradientUnits: 'userSpaceOnUse', x1: 120, y1: 120, x2: 120, y2: 12 },
            h('stop', { offset: '0%', stopColor: '#7ceaff', stopOpacity: '0' }),
            h('stop', { offset: '100%', stopColor: '#c9f7ff', stopOpacity: '.85' }))),
        h('circle', { cx: 120, cy: 120, r: 97, fill: 'url(#' + ids + '-hub)' }),
        h('path', { className: 'rds-tick-minor', d: view.ticks.minor, fill: 'none', stroke: '#183646', strokeWidth: '.6' }),
        h('path', { className: 'rds-tick-major', d: view.ticks.major, fill: 'none', stroke: '#2a5a72', strokeWidth: '1' }),
        RING_RADII.map(function (radius) {
          return h('circle', { key: 'ring-' + radius, className: 'rds-ring', cx: 120, cy: 120, r: radius });
        }),
        h('circle', { className: 'rds-ring-strong', cx: 120, cy: 120, r: 96 }),
        h('path', { className: 'rds-cross', d: 'M120 12L120 228M12 120L228 120', fill: 'none' }),
        h('g', { className: 'rds-sweep' },
          h('path', { className: 'rds-trail', d: wedgePath(58, 96), fill: 'url(#' + ids + '-tail)' }),
          h('path', { className: 'rds-edge', d: 'M120 120L120 24', stroke: 'url(#' + ids + '-edge)' })),
        signals,
        swarmMarks.length ? h('g', { className: 'rds-swarm', 'aria-hidden': 'true' }, swarmMarks) : null,
        h('circle', { cx: 120, cy: 120, r: 25, fill: 'none', stroke: '#1a3d51', strokeWidth: '.6', strokeDasharray: '2 4' }),
        h('circle', { cx: 120, cy: 120, r: 21, fill: '#0a1826', stroke: '#245066', strokeWidth: '.8' }),
        h('text', { className: 'rds-hub-num', x: 120, y: 119, textAnchor: 'middle' }, total > 99 ? '99+' : pad2(total)),
        h('text', { className: 'rds-hub-cap', x: 120, y: 130, textAnchor: 'middle' }, total ? T.signal : T.noSignal));

      var readout = activeItem
        ? h('button', {
            type: 'button', className: 'rds-readout rds-readout--link',
            title: [nameOf(activeItem), swarmHint(swarmOf(activeItem))].filter(Boolean).join(' · '),
            onClick: function () { open(activeItem); }
          },
            h('span', { className: 'rds-dot', style: { color: toneOf(activeItem).color } }),
            h('span', { className: 'rds-ro-main' },
              h('span', { className: 'rds-ro-name' }, nameOf(activeItem)),
              h('span', { className: 'rds-ro-sub' }, [projectLabel(activeItem), toneOf(activeItem).short, when(activeItem.lastSeenAt), swarmHint(swarmOf(activeItem))].filter(Boolean).join(' · '))),
            h(TeamBadge, { item: activeItem, compact: true, decorative: true }),
            h('span', { className: 'rds-ro-go' }, T.open + ' \u21b5'))
        : h('div', { className: 'rds-readout' },
            h('span', { className: 'rds-ro-main' },
              h('span', { className: 'rds-ro-name' }, total ? T.radarHint : T.empty),
              h('span', { className: 'rds-ro-sub' }, total ? T.honest : T.emptyHint)));

      var side = view.sections.length ? h('div', { className: 'rds-side' + (view.list.length > 9 ? ' rds-side--more' : '') }, view.sections.map(function (section) {
        return h('section', { key: 'sec-' + section.key, className: 'rds-sec', 'aria-label': section.tone.section },
          h('div', { className: 'rds-sechead' },
            h('span', { className: 'rds-secnum' }, pad2(section.entries.length)),
            h('span', null, section.tone.section)),
          section.entries.map(function (entry) {
            var item = entry.item, id = idOf(item), tone = toneOf(item), isActive = id === active;
            var swarm = swarmOf(item), swarmText = swarm ? swarmHint(swarm) : '';
            var rowTitle = [nameOf(item), swarmText].filter(Boolean).join(' · ');
            return h('div', {
              key: 'row-' + id,
              className: 'rds-row' + (isActive ? ' is-active' : ''),
              title: rowTitle,
              onMouseEnter: enter(id), onMouseLeave: leave
            },
              h('button', {
                type: 'button', className: 'rds-rowopen',
                'aria-current': isActive ? 'true' : undefined,
                title: rowTitle,
                onClick: function () { open(item); },
                onFocus: enter(id), onBlur: blurLeave
              },
                h('span', { className: 'rds-idx' }, pad2(entry.index + 1)),
                h('span', { className: 'rds-dot', style: { color: tone.color } }),
                h('span', { className: 'rds-meta' },
                  h('span', { className: 'rds-name' }, nameOf(item)),
                  h('span', { className: 'rds-sub' }, [projectLabel(item), when(item.lastSeenAt)].filter(Boolean).join(' · '))),
                /* Decorative here: the open button's accessible name must stay the session
                   name, while the row's title already carries the full swarm detail. */
                h(TeamBadge, { item: item, decorative: true }),
                h('span', { className: 'rds-tag', style: { color: tone.color } }, tone.short)),
              h(EditAlias, { item: item, onEdit: editAlias, onFocus: enter(id), onBlur: blurLeave }));
          }));
      })) : blank;

      var radarBody = h('div', { className: 'rds-radar' },
        h('figure', { className: 'rds-fig' }, svg, readout),
        side);

      /* ---- project matrix: projectName rows x state columns, every cell direct ---- */
      var grid = [h('div', { key: 'corner', className: 'rds-mxh rds-mxh--corner' }, '项目 / 状态')];
      for (var c = 0; c < COLUMN_ORDER.length; c += 1) {
        var colKey = COLUMN_ORDER[c], colTone = TONES[colKey === 'needsYou' ? 'pending' : colKey];
        grid.push(h('div', { key: 'h-' + colKey, className: 'rds-mxh' },
          h('span', { className: 'rds-lgdot', style: { color: colTone.color } }),
          h('span', null, COLUMN_LABEL[colKey])));
      }
      for (var r = 0; r < view.rows.length; r += 1) {
        var row = view.rows[r];
        grid.push(h('div', {
          key: 'r-' + row.key, className: 'rds-mxproj', title: row.label
        },
          h('span', { className: 'rds-mxprojname' }, row.label),
          h('span', { className: 'rds-mxprojmeta' }, row.total + ' 个会话')));
        for (var k = 0; k < COLUMN_ORDER.length; k += 1) {
          var key2 = COLUMN_ORDER[k], cells = row.cells[key2] || [];
          grid.push(h('div', { key: 'c-' + row.key + '-' + key2, className: 'rds-mxcell' },
            cells.length ? cells.map(function (entry) {
              var item = entry.item, tone = toneOf(item), id = idOf(item), isActive = id === active;
              var swarm = swarmOf(item), swarmText = swarm ? swarmHint(swarm) : '';
              var chipTitle = [nameOf(item), projectLabel(item), tone.short, when(item.lastSeenAt), swarmText].filter(Boolean).join(' · ');
              return h('div', {
                key: 'chip-' + id,
                className: 'rds-chip' + (isActive ? ' is-active' : ''),
                title: chipTitle,
                onMouseEnter: enter(id), onMouseLeave: leave
              },
                h('button', {
                  type: 'button', className: 'rds-chipopen',
                  'aria-current': isActive ? 'true' : undefined,
                  title: chipTitle,
                  onClick: function () { open(item); },
                  onFocus: enter(id), onBlur: blurLeave
                },
                  h('span', { className: 'rds-chipdot', style: { color: tone.color } }),
                  h('span', { className: 'rds-chipname' }, nameOf(item)),
                  h(TeamBadge, { item: item, compact: true, decorative: true }),
                  h('span', { className: 'rds-tag', style: { color: tone.color } }, tone.short)),
                h(EditAlias, { item: item, onEdit: editAlias, onFocus: enter(id), onBlur: blurLeave }));
            }) : h('span', { className: 'rds-cellnone', 'aria-hidden': 'true' }, T.none)));
        }
      }
      var matrixBody = total
        ? h('div', null,
            h('div', { className: 'rds-mxwrap' }, h('div', { className: 'rds-mx' }, grid)),
            h('div', { className: 'rds-mxfoot' }, T.matrixHint))
        : blank;

      return h('div', {
        className: 'rds-scope', 'data-slot': 'dsh-radar.scope', 'data-mode': mode
      },
        h('style', { key: 'rds-css' }, CSS),
        head,
        mode === 'matrix' ? matrixBody : radarBody,
        error ? h('p', { className: 'rds-error', role: 'alert' }, error) : null);
    }

    return Scope;
  };
})();
