/* DSH Radar menu rows: the two native menu entries, one per host menu.
   Classic JS, React.createElement only, no stylesheet and no extra DOM node.

   createRadarMenu(React) -> RadarMenuRow component
     RadarMenuRow({ kind, watched, counts, onAction })

   kind      'more'  | 'watch'
             'more'  = the sidebar panel-list More menu entry, labelled 会话雷达.
             'watch' = one Session row's context menu entry: 关注到会话雷达 while
                       unwatched, 已关注 · 打开雷达 once watched.
   watched   boolean, only meaningful for kind 'watch'.
   counts    kind 'more' only: { needsYou, newResult, running } from the store
             snapshot (missing/0 tolerated). Trailing value, in order:
               needsYou+newResult > 0  -> pending count (warm tone)
               else running > 0        -> running count (dim tone)
               else                    -> light chevron
   onAction  function, called with no arguments on activation (click, Enter,
             Space). Return value contract:
               false          -> the row shows an inline failure note
               Promise<false> -> same, once it settles
               other / throw  -> a throw also shows the failure note
             The row never closes the menu and never mutates anything; the
             runtime closes the host menu. In the Session menu the entry
             receives useMenuOpenState: call it once in the registered
             component and dismiss there, e.g.

               function WatchEntry(props) {
                 var pair = typeof props.useMenuOpenState === 'function' ? props.useMenuOpenState() : null;
                 var dismiss = pair ? pair[1] : function () {};
                 var snap = useSyncExternalStore(runtime.state.subscribe, runtime.state.getSnapshot, runtime.state.getSnapshot);
                 var watched = (snap.prefs.watched || []).indexOf(props.sessionId) >= 0;
                 return React.createElement(RadarMenuRow, {
                   kind: 'watch', watched: watched,
                   onAction: function () {
                     var ok = watched
                       ? runtime.openSession(props.sessionId)
                       : runtime.addSession(props.sessionId);
                     if (ok !== false) dismiss(false);
                     return ok !== false;
                   }
                 });
               }

   The More entry gets { entries, onOpen, onPinnedChange, onDismiss } from
   sidebar.panellist.actions: pass counts and return true after opening the
   board, then call onDismiss(). */
var createRadarMenu = (function () {
  'use strict';

  var T = {
    more: '会话雷达',
    moreName: '会话雷达',
    watch: '关注到会话雷达',
    watchName: '关注到会话雷达',
    watched: '已关注 · 打开雷达',
    watchedName: '已关注，打开会话雷达',
    pendingUnit: '个待查看',
    runningUnit: '个运行中',
    failedAdd: '未能添加',
    failedOpen: '未能打开'
  };

  /* Host theme tokens only: the row follows the light/dark app theme and the
     host menu's own type scale instead of shipping colours of its own. */
  var C = {
    ink: 'var(--dsw-alias-label-primary, #0f1115)',
    dim: 'var(--dsw-alias-label-secondary, #61666b)',
    faint: 'var(--dsw-alias-label-tertiary, #81858c)',
    icon: 'var(--dsw-alias-menu-icon, #61666b)',
    hover: 'var(--dsw-alias-interactive-bg-hover, rgba(15, 17, 21, .06))',
    warn: 'var(--dsw-alias-state-warn-primary, #f59e0b)',
    ok: 'var(--dsw-alias-state-success-primary, #22c55e)',
    bad: 'var(--dsw-alias-state-error-primary, #ec1313)',
    radius: 'var(--dsw-radius-md, 8px)'
  };

  var S = {
    row: {
      boxSizing: 'border-box',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      width: '100%',
      minWidth: 0,
      maxWidth: '100%',
      minHeight: 'var(--dsh-menu-row-height, 34px)',
      margin: 0,
      padding: '6px 8px',
      border: 0,
      borderRadius: C.radius,
      background: 'transparent',
      color: C.ink,
      fontFamily: 'inherit',
      fontSize: '13px',
      fontStyle: 'normal',
      fontWeight: 400,
      lineHeight: '20px',
      textAlign: 'left',
      cursor: 'pointer',
      outline: 'none',
      userSelect: 'none',
      WebkitUserSelect: 'none',
      WebkitTapHighlightColor: 'transparent',
      transition: 'background-color .12s ease'
    },
    icon: {
      flex: 'none',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '16px',
      height: '16px',
      lineHeight: 0
    },
    label: {
      flex: '1 1 auto',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    },
    trailing: {
      flex: 'none',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      lineHeight: 0
    },
    count: {
      flex: 'none',
      display: 'inline-block',
      minWidth: '15px',
      textAlign: 'right',
      fontVariantNumeric: 'tabular-nums',
      fontSize: '12px',
      lineHeight: '18px'
    },
    note: {
      flex: 'none',
      marginInlineStart: '4px',
      fontSize: '11.5px',
      lineHeight: '18px',
      whiteSpace: 'nowrap'
    }
  };

  function num(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  /* 16px radar glyph: one ring pair, a sweep wedge, the sweep arm and one blip. */
  function radarIcon(h, size) {
    return h('svg', {
      width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
      'aria-hidden': 'true', focusable: 'false', style: { display: 'block' }
    },
      h('circle', { key: 'ring', cx: 8, cy: 8, r: 6.1, stroke: 'currentColor', strokeOpacity: 0.45, strokeWidth: 1.2 }),
      h('circle', { key: 'inner', cx: 8, cy: 8, r: 3.2, stroke: 'currentColor', strokeOpacity: 0.7, strokeWidth: 1.2 }),
      h('path', { key: 'sweep', d: 'M8 8 L8 2.4 A5.6 5.6 0 0 1 12.85 5.2 Z', fill: 'currentColor', fillOpacity: 0.16 }),
      h('path', { key: 'arm', d: 'M8 8 L12.5 5.4', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      h('circle', { key: 'blip', cx: 11.1, cy: 4.6, r: 0.95, fill: 'currentColor' })
    );
  }

  function plusIcon(h) {
    return h('svg', {
      width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
      'aria-hidden': 'true', focusable: 'false', style: { display: 'block' }
    },
      h('path', { d: 'M8 3.4 V12.6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      h('path', { d: 'M3.4 8 H12.6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' })
    );
  }

  function checkIcon(h) {
    return h('svg', {
      width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
      'aria-hidden': 'true', focusable: 'false', style: { display: 'block' }
    },
      h('path', {
        d: 'M3.6 8.4 L6.7 11.4 L12.6 4.9',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round'
      })
    );
  }

  function chevronIcon(h) {
    return h('svg', {
      width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
      'aria-hidden': 'true', focusable: 'false', style: { display: 'block' }
    },
      h('path', {
        d: 'M6.3 3.9 L10.6 8 L6.3 12.1',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round'
      })
    );
  }

  /* Keeps the component renderable on a React without hooks (still one row,
     just without hover fill); React 18/19 in DSH always takes the real hook. */
  function inertState(initial) {
    return [initial, function () {}];
  }

  function createRadarMenu(React) {
    if (!React || !React.createElement) throw new Error('createRadarMenu requires React');
    var h = React.createElement;
    /* Hook order never varies: missing React hook APIs degrade to no-ops, so the
       row still renders (without hover/focus fill or timer cleanup). */
    var noop = function () {};
    var useState = typeof React.useState === 'function' ? React.useState : inertState;
    var useEffect = typeof React.useEffect === 'function' ? React.useEffect : noop;
    var useRef = typeof React.useRef === 'function' ? React.useRef : function (value) { return { current: value }; };

    function RadarMenuRow(props) {
      var p = props || {};
      var kind = p.kind === 'watch' ? 'watch' : 'more';
      var isWatch = kind === 'watch';
      var isWatched = p.watched === true;
      var counts = p.counts || null;
      var needsYou = num(counts && counts.needsYou);
      var newResult = num(counts && counts.newResult);
      var pending = needsYou + newResult;
      var running = num(counts && counts.running);

      var hover = useState(false);
      var hovered = hover[0];
      var setHovered = hover[1];
      var focus = useState(false);
      var focused = focus[0];
      var setFocused = focus[1];
      var fail = useState(false);
      var failed = fail[0];
      var setFailed = fail[1];
      var timer = useRef(null);

      function clearTimer() {
        if (timer.current) {
          clearTimeout(timer.current);
          timer.current = null;
        }
      }

      /* The failure note is transient; unmounting the row (menu closes) also clears it. */
      useEffect(function () {
        return function () { clearTimer(); };
      }, []);
      useEffect(function () {
        clearTimer();
        setFailed(false);
      }, [kind, isWatched]);

      function showFailure() {
        setFailed(true);
        clearTimer();
        if (typeof setTimeout === 'function') {
          timer.current = setTimeout(function () {
            timer.current = null;
            setFailed(false);
          }, 3200);
        }
      }

      function activate() {
        var run = p.onAction;
        if (typeof run !== 'function') return;
        var result;
        try {
          result = run();
        } catch (_error) {
          showFailure();
          return;
        }
        if (result === false) {
          showFailure();
          return;
        }
        if (result && typeof result.then === 'function') {
          try {
            result.then(function (value) { if (value === false) showFailure(); }, function () { showFailure(); });
          } catch (_error) {
            showFailure();
          }
        }
      }

      var tone = needsYou > 0 ? C.warn : (newResult > 0 ? C.ok : C.dim);
      var iconTone = !isWatch && pending > 0 ? tone : C.icon;
      var label = isWatch ? (isWatched ? T.watched : T.watch) : T.more;
      var name = isWatch
        ? (isWatched ? T.watchedName : T.watchName)
        : T.moreName + (pending > 0
          ? '，' + pending + ' ' + T.pendingUnit
          : running > 0 ? '，' + running + ' ' + T.runningUnit : '');

      var trailing;
      if (failed) {
        trailing = h('span', {
          key: 'note', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true',
          style: Object.assign({}, S.note, { color: C.bad })
        }, isWatch ? T.failedAdd : T.failedOpen);
      } else if (isWatch) {
        trailing = h('span', { key: 'mark', style: Object.assign({}, S.trailing, { color: isWatched ? C.ok : C.dim }) },
          isWatched ? checkIcon(h) : plusIcon(h));
      } else if (pending > 0) {
        trailing = h('span', {
          key: 'count', 'aria-hidden': 'true',
          style: Object.assign({}, S.count, { fontWeight: 600, color: tone })
        }, String(pending));
      } else if (running > 0) {
        trailing = h('span', {
          key: 'running', 'aria-hidden': 'true',
          style: Object.assign({}, S.count, { fontWeight: 500, color: C.dim })
        }, String(running));
      } else {
        trailing = h('span', { key: 'chevron', 'aria-hidden': 'true', style: Object.assign({}, S.trailing, { color: C.faint, opacity: 0.75 }) },
          chevronIcon(h));
      }

      return h('button', {
        type: 'button',
        role: 'menuitem',
        'aria-label': name,
        'data-radar-row': kind,
        'data-radar-state': isWatch ? (isWatched ? 'watched' : 'unwatched') : (pending > 0 ? 'pending' : (running > 0 ? 'running' : 'idle')),
        style: Object.assign({}, S.row, (hovered || focused) ? { background: C.hover } : null),
        onMouseEnter: function () { setHovered(true); },
        onMouseLeave: function () { setHovered(false); },
        onFocus: function () { setFocused(true); },
        onBlur: function () { setFocused(false); },
        onClick: activate
      },
        h('span', { key: 'glyph', style: Object.assign({}, S.icon, { color: iconTone }) }, radarIcon(h, 16)),
        h('span', { key: 'label', style: S.label }, label),
        trailing
      );
    }

    RadarMenuRow.displayName = 'RadarMenuRow';
    /* Also exposed as a property so either wiring call shape resolves. */
    RadarMenuRow.RadarMenuRow = RadarMenuRow;
    return RadarMenuRow;
  }

  return createRadarMenu;
})();
