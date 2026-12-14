/* DSH Radar state model. Pure classic-JS; no DOM, timers, or network. */
const RadarState = (function () {
  'use strict';

  var VERSION = 1;
  var STATUS = {
    PENDING: 'pending', ERROR: 'error', OFFLINE: 'offline',
    RUNNING: 'running', IDLE: 'idle'
  };

  function now(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    if (value instanceof Date) return value.getTime();
    return Date.now();
  }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clone(o) {
    if (!o || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.slice();
    var r = {}; Object.keys(o).forEach(function (k) { r[k] = clone(o[k]); }); return r;
  }
  function idOf(s) {
    if (s == null) return '';
    if (typeof s === 'string' || typeof s === 'number') return String(s);
    return String(s.sessionId || s.id || s.key || s.sessionKey || '');
  }
  function text(v) { return v == null ? '' : String(v); }
  function statusOf(s) {
    var raw = text(s && (s.status || s.state || s.phase || s.sessionStatus)).toLowerCase();
    var need = !!(s && (s.needsUser || s.needUser || s.needsInput || s.requiresApproval || s.waitingForUser || s.pendingUser));
    if (need || raw === 'pending' || /approval|approve|input|question|confirm|action_required|needs[_ -]?you|pending[_ -]?user/.test(raw)) return STATUS.PENDING;
    if (s && (s.offline || s.disconnected || s.connectionLost) || /offline|disconnect|unavailable|lost|gone/.test(raw)) return STATUS.OFFLINE;
    if (s && (s.error || s.failed || s.failure) || /error|fail|crash|exception|aborted/.test(raw)) return STATUS.ERROR;
    if (s && (s.running || s.processing || s.queued || s.inProgress) || /run|process|queue|working|execut|stream|generat|wait/.test(raw)) return STATUS.RUNNING;
    return STATUS.IDLE;
  }
  function eventOf(s) {
    if (!s) return '';
    var e = s.eventKey || s.changeId || s.resultId || s.observationId || s.cursor || s.version;
    if (e != null && e !== '') return String(e);
    if (s.updatedAt != null) return 'updated:' + String(s.updatedAt);
    if (s.lastSeenAt != null) return 'seen:' + String(s.lastSeenAt);
    return '';
  }
  function hasResult(s) {
    return !!(s && (s.hasNewResult || s.newResult || s.completionUnread || s.resultId || s.outputId || s.result || s.output || Number(s.unreadCount) > 0));
  }
  function normalizeSession(input) {
    var s = input || {}, id = idOf(s);
    var seen = s.lastSeenAt != null ? now(s.lastSeenAt) : (s.updatedAt != null ? now(s.updatedAt) : now());
    var st = statusOf(s), ev = eventOf(s);
    return {
      sessionId: id,
      title: text(s.title || s.name || s.sessionTitle || id),
      projectName: text(s.projectName || s.project || s.workspaceName || ''),
      projectPath: text(s.projectPath || s.path || s.workspacePath || ''),
      rawStatus: text(s.status || s.state || s.phase || s.sessionStatus),
      lastStatus: st,
      lastSeenAt: seen,
      eventKey: ev,
      runningSince: s.runningSince == null ? null : now(s.runningSince),
      waitingKind: text(s.waitingKind || s.waitKind || s.pendingKind || ''),
      unreadCount: Number(s.unreadCount || s.newResults || 0) || 0,
      summary: text(s.summary || s.resultSummary || s.outputSummary || ''),
      source: clone(s)
    };
  }
  function emptyState() { return { version: VERSION, itemsById: {} }; }
  function createStore(initial) {
    var base = emptyState(), src = initial || {};
    if (src.itemsById) {
      Object.keys(src.itemsById).forEach(function (id) {
        var x = src.itemsById[id];
        base.itemsById[id] = makeItem(x && x.sessionId || id, x, true);
      });
    } else if (Array.isArray(src.items)) {
      src.items.forEach(function (x) { if (idOf(x)) base.itemsById[idOf(x)] = makeItem(idOf(x), x, true); });
    }
    return base;
  }
  function makeItem(id, data, fromPersisted) {
    var x = data || {}, n = normalizeSession(Object.assign({}, x, { sessionId: id }));
    var item = {
      sessionId: id, title: n.title, projectName: n.projectName, projectPath: n.projectPath,
      alias: text(x.alias), pinned: !!x.pinned, createdAt: x.createdAt == null ? now() : now(x.createdAt),
      lastSeenAt: n.lastSeenAt, lastStatus: x.lastStatus || n.lastStatus, rawStatus: n.rawStatus,
      eventKey: x.eventKey != null ? text(x.eventKey) : n.eventKey,
      lastReadEventKey: x.lastReadEventKey != null ? text(x.lastReadEventKey) : '',
      unreadCount: Number(x.unreadCount || n.unreadCount || 0) || 0,
      runningSince: x.runningSince == null ? n.runningSince : now(x.runningSince),
      waiting: x.waiting ? clone(x.waiting) : null, waitingKind: text(x.waitingKind || n.waitingKind),
       notifiedKeys: clone(x.notifiedKeys || {}), reminderKey: text(x.reminderKey), reminderConsumed: x.reminderConsumed !== false,
       resultSeq: Number(x.resultSeq || 0) || 0, pendingResult: !!x.pendingResult,
       resultEventKey: text(x.resultEventKey),
      lastRestartAt: x.lastRestartAt == null ? null : now(x.lastRestartAt), source: clone(x.source || n.source)
    };
    if (!fromPersisted && !item.lastReadEventKey) item.lastReadEventKey = item.eventKey;
    return item;
  }
  function copyState(state) {
    var out = emptyState();
    var src = state && state.itemsById ? state.itemsById : {};
    Object.keys(src).forEach(function (id) { out.itemsById[id] = clone(src[id]); });
    return out;
  }
  function actionType(a) { return text(a && (a.type || a.action || a.kind)).toUpperCase().replace(/[ -]/g, '_'); }
  function sessionFromAction(a) { return a && (a.session || a.snapshot || a.value || a.data || a); }

  function reduce(state, action) {
    var out = copyState(state || emptyState()), a = action || {}, t = actionType(a), at = now(a.at != null ? a.at : a.timestamp);
    var id = text(a.sessionId || a.id || idOf(sessionFromAction(a)));
    var old, n, item;
    if (t === 'WATCH' || t === 'ADD' || t === 'FOLLOW') {
      if (!id) return out;
      old = out.itemsById[id];
      if (old) {
        if (a.alias != null) old.alias = text(a.alias);
        if (a.pinned != null) old.pinned = !!a.pinned;
        if (sessionFromAction(a) && typeof sessionFromAction(a) === 'object') return reduce(out, { type: 'SYNC', sessionId: id, session: sessionFromAction(a), at: at });
        return out;
      }
      item = makeItem(id, sessionFromAction(a), false); item.createdAt = at;
      if (a.alias != null) item.alias = text(a.alias); if (a.pinned != null) item.pinned = !!a.pinned;
      item.lastReadEventKey = item.eventKey; item.reminderConsumed = true; out.itemsById[id] = item; return out;
    }
    if (t === 'UNWATCH' || t === 'REMOVE' || t === 'UNFOLLOW') { if (id) delete out.itemsById[id]; return out; }
    if (!id || !out.itemsById[id]) return out;
    item = out.itemsById[id];
    if (t === 'RENAME' || t === 'SET_ALIAS') { item.alias = text(a.alias != null ? a.alias : a.name); return out; }
    if (t === 'PIN') { item.pinned = a.value !== false; return out; }
    if (t === 'UNPIN') { item.pinned = false; return out; }
    if (t === 'MARK_READ' || t === 'READ') {
      item.lastReadEventKey = text(a.eventKey != null ? a.eventKey : item.eventKey); item.unreadCount = 0; item.reminderConsumed = true; return out;
    }
    if (t === 'MARK_UNREAD' || t === 'UNREAD') {
      /* Marking an idle/read card unread is local-only: expose it in the model,
         but never manufacture a reminder for an event that already existed. */
      item.lastReadEventKey = text(a.eventKey != null ? a.eventKey : '__read_before__');
      item.unreadCount = Math.max(1, item.unreadCount || 0);
      item.reminderConsumed = true;
      item.reminderKey = '';
      return out;
    }
    if (t === 'DISMISS_REMINDER' || t === 'REMINDER_DISMISSED') { item.reminderConsumed = true; if (item.reminderKey) item.notifiedKeys[item.reminderKey] = true; return out; }
    if (t === 'RESOLVE_WAITING' || t === 'RESOLVE') { item.waiting = null; item.waitingKind = ''; item.reminderConsumed = true; return out; }
    if (t === 'RESTART' || t === 'NEW_ROUND' || t === 'NEWROUND') {
      item.lastRestartAt = at; item.lastReadEventKey = item.eventKey; item.unreadCount = 0; item.waiting = null; item.waitingKind = ''; item.notifiedKeys = {}; item.reminderKey = ''; item.reminderConsumed = true; return out;
    }
    if (t === 'SYNC' || t === 'UPDATE' || t === 'OBSERVE' || t === 'REFRESH') {
       var native = sessionFromAction(a) || {};
       n = normalizeSession(native);
       if (!n.sessionId) n.sessionId = id;
        var previousStatus = item.lastStatus, previous = item.source || {};
        var explicitResult = hasResult(native);
        var becameIdle = previousStatus === STATUS.RUNNING && n.lastStatus === STATUS.IDLE;
        var token = text(native.resultId || native.outputId), oldToken = text(previous.resultId || previous.outputId);
        var resultArrived = explicitResult && (!hasResult(previous) || token && token !== oldToken || n.unreadCount > Number(previous.unreadCount || 0));
        /* Completion flags and running can arrive in either order. Give each
           observed completion episode its own cursor, independent of updatedAt. */
        if (n.lastStatus === STATUS.RUNNING) {
          if (previousStatus !== STATUS.RUNNING) item.pendingResult = false;
          if (explicitResult) item.pendingResult = true;
          item.resultEventKey = '';
        } else if (resultArrived || item.pendingResult || becameIdle && explicitResult) {
          item.resultSeq = (Number(item.resultSeq) || 0) + 1;
          item.resultEventKey = 'radar-result:' + id + ':' + item.resultSeq;
          n.eventKey = item.resultEventKey;
          item.pendingResult = false;
          explicitResult = true;
        } else if (explicitResult && item.resultEventKey) {
          /* Same native unread episode: metadata changes cannot rearm it. */
          n.eventKey = item.resultEventKey;
        }
       var changed = n.eventKey && n.eventKey !== item.eventKey;
      item.title = n.title || item.title; item.projectName = n.projectName || item.projectName; item.projectPath = n.projectPath || item.projectPath;
      item.rawStatus = n.rawStatus; item.lastStatus = n.lastStatus; item.lastSeenAt = n.lastSeenAt || at; item.source = n.source;
      item.runningSince = n.runningSince || (n.lastStatus === STATUS.RUNNING ? (item.runningSince || at) : null);
      item.eventKey = n.eventKey || item.eventKey; item.waitingKind = n.waitingKind || item.waitingKind;
      if (n.lastStatus === STATUS.PENDING && !item.waiting) item.waiting = { kind: item.waitingKind || 'pending', since: at, sourceEventKey: item.eventKey };
      var resumedFromWaiting = !!item.waiting && n.lastStatus === STATUS.RUNNING;
      if (n.lastStatus !== STATUS.PENDING && item.waiting && (a.resolveWaiting || a.clearWaiting || n.lastStatus === STATUS.RUNNING || n.lastStatus === STATUS.IDLE)) { item.waiting = null; item.waitingKind = ''; }
      /* Resuming after an approval/input clears the pending unread marker. Running
         itself is never unread. */
      if (resumedFromWaiting || n.lastStatus === STATUS.RUNNING) { item.unreadCount = 0; item.reminderKey = ''; item.reminderConsumed = true; }
       /* Idle is a new result only when the native snapshot explicitly carries a
          result/output marker; arbitrary metadata-only idle changes stay quiet. */
      if (changed && !resumedFromWaiting && (n.lastStatus !== STATUS.RUNNING || becameIdle)) {
        item.unreadCount = n.unreadCount || (explicitResult ? Math.max(1, item.unreadCount) : item.unreadCount);
        if ((explicitResult || n.lastStatus === STATUS.PENDING || n.lastStatus === STATUS.ERROR || n.lastStatus === STATUS.OFFLINE || n.unreadCount > 0) && item.eventKey) {
          item.reminderKey = item.eventKey; item.reminderConsumed = !!item.notifiedKeys[item.eventKey];
        }
      }
      return out;
    }
    return out;
  }

  function attentionOf(item) {
    var pending = !!item.waiting || item.lastStatus === STATUS.PENDING;
    var error = item.lastStatus === STATUS.ERROR, offline = item.lastStatus === STATUS.OFFLINE;
    var unread = !!item.eventKey && item.eventKey !== item.lastReadEventKey && item.unreadCount > 0;
    var running = item.lastStatus === STATUS.RUNNING;
    var idle = !pending && !error && !offline && !unread && !running;
    return { pending: pending, unread: unread, offline: offline, error: error, running: running, idle: idle };
  }
  function columnFor(att) {
    if (att.pending || att.error || att.offline) return 'needsYou';
    if (att.unread) return 'newResult';
    if (att.running) return 'running';
    return 'idle';
  }
  function compare(a, b) { return (b.pinned - a.pinned) || ((b.lastSeenAt || 0) - (a.lastSeenAt || 0)) || String(a.sessionId).localeCompare(String(b.sessionId)); }
  function derive(state, sessions) {
    var src = copyState(state || emptyState()), by = src.itemsById, incoming = sessions || null;
    if (Array.isArray(incoming)) incoming.forEach(function (s) { var i = idOf(s); if (i && by[i]) by[i] = reduce(src, { type: 'SYNC', sessionId: i, session: s }).itemsById[i]; });
    else if (incoming && typeof incoming === 'object') Object.keys(incoming).forEach(function (i) { if (by[i]) by[i] = reduce(src, { type: 'SYNC', sessionId: i, session: incoming[i] }).itemsById[i]; });
    var items = Object.keys(by).map(function (id) {
      var x = by[id], att = attentionOf(x), col = columnFor(att);
      return { sessionId: x.sessionId, title: x.title || x.sessionId, alias: x.alias || '', displayName: x.alias || x.title || x.sessionId,
        projectName: x.projectName || '', projectPath: x.projectPath || '', column: col, attention: att,
        waitingKind: x.waitingKind || (x.waiting && x.waiting.kind) || undefined, lastSeenAt: x.lastSeenAt,
        runningSince: x.runningSince || undefined, unreadCount: att.unread ? x.unreadCount : 0,
        badge: att.error ? 'error' : (att.offline ? 'offline' : null), pinned: !!x.pinned,
        rawStatus: x.rawStatus || x.lastStatus, summary: x.source && x.source.summary || '', shouldNotify: !!(x.reminderKey && !x.reminderConsumed),
        alreadyWatched: true
      };
    }).sort(compare);
    var cols = { needsYou: [], running: [], newResult: [], idle: [] };
    items.forEach(function (x) { cols[x.column].push(x); });
    var counts = { needsYou: cols.needsYou.length, running: cols.running.length, newResult: cols.newResult.length, idle: cols.idle.length, total: items.length };
    return { items: items, columns: cols, counts: counts, attentionCount: counts.needsYou + counts.newResult };
  }
  function getColumns(items) { var c = { needsYou: [], running: [], newResult: [], idle: [] }; (items || []).forEach(function (x) { (c[x.column] || c.idle).push(x); }); return c; }
  function getCounts(model) { return model && model.counts ? clone(model.counts) : { needsYou: 0, running: 0, newResult: 0, idle: 0, total: 0 }; }
  function getAttentionCount(model) { return model && typeof model.attentionCount === 'number' ? model.attentionCount : 0; }
  function getItems(model) { return model && Array.isArray(model.items) ? model.items.slice() : []; }

  return { VERSION: VERSION, STATUS: STATUS, create: createStore, createStore: createStore, normalizeSession: normalizeSession,
    reduce: reduce, derive: derive, getColumns: getColumns, getCounts: getCounts, getAttentionCount: getAttentionCount, getItems: getItems };
})();
