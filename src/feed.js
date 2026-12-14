/* DSH sessions-service feed adapter. Concatenated before runtime.js. */
var RadarFeedAdapter = (function () {
  'use strict';

  function idOf(value) {
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    return value && String(value.sessionId || value.id || '');
  }
  function readSource(source) {
    if (!source) return undefined;
    if (typeof source.getSnapshot === 'function') return source.getSnapshot();
    if (typeof source === 'function') return source();
    return source;
  }
  function projectName(row, workspaces) {
    var id = row && (row.id || row.sessionId);
    var list = readSource(workspaces);
    var items = Array.isArray(list) ? list : (list && Array.isArray(list.items) ? list.items : []);
    for (var i = 0; i < items.length; i += 1) {
      var w = items[i];
      if (w && Array.isArray(w.sessionIds) && w.sessionIds.indexOf(id) >= 0) return String(w.title || w.path || '');
    }
    if (row && row.cwd) {
      var clean = String(row.cwd).replace(/[\\/]+$/, '');
      var parts = clean.split(/[\\/]/);
      return parts[parts.length - 1] || clean;
    }
    return '';
  }
  function statusFor(sessionStatus, id) {
    var table = readSource(sessionStatus);
    if (!table) return undefined;
    if (typeof table.get === 'function') return table.get(id);
    return table[id];
  }
  function eventKey(row, status, eventWindow) {
    var revision = eventWindow && eventWindow.revision;
    var base = revision == null ? (row && row.updatedAt) : 'revision:' + String(revision);
    if (status && status.completionUnread) base += ':completion';
    if (status && status.pendingInteraction) base += ':pending:' + String(status.pendingInteraction.key || status.pendingInteraction.kind || 'request');
    return base == null ? '' : String(base);
  }
  function project(id, snapshot, eventWindow, context) {
    context = context || {};
    var row = context.row || {};
    var status = statusFor(context.sessionStatus, id) || {};
    var running = status.running === undefined ? !!(row.running || snapshot && snapshot.running) : !!status.running;
    var needsUser = !!status.pendingInteraction;
    var hasNewResult = !!status.completionUnread;
    var failed = !!status.completionFailed;
    var openError = snapshot && snapshot.openError;
    var state = needsUser ? 'pending' : (failed || openError ? 'error' : (running ? 'running' : (row.updatedAt ? 'idle' : ((snapshot && snapshot.openState) || 'idle'))));
    return {
      id: id,
      title: String(row.displayTitle || row.title || id),
      project: projectName(row, context.workspaces),
      status: state,
      running: running,
      needsUser: needsUser,
      hasNewResult: hasNewResult,
      eventKey: eventKey(row, status, eventWindow),
      updatedAt: Number(row.updatedAt || (eventWindow && eventWindow.revision) || 0),
      summary: String(row.summary || '')
    };
  }
  var SWARM_STATUS = { running: true, waiting: true, done: true, idle: true, error: true, unknown: true };
  function firstObject(value) {
    if (!value || typeof value !== 'object') return null;
    if (value.values && typeof value.values === 'object') return value.values;
    if (value.projections && typeof value.projections === 'object') return firstObject(value.projections) || value.projections;
    return value;
  }
  function unwrapRemote(value) {
    if (!value || typeof value !== 'object') return value;
    if (value.ok === true && Object.prototype.hasOwnProperty.call(value, 'value')) return value.value;
    if (value.result && typeof value.result === 'object') return value.result;
    if (value.value && typeof value.value === 'object' && !value.values) return value.value;
    return value;
  }
  function projectionValue(values, key) {
    if (!values || typeof values !== 'object') return undefined;
    if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
    var names = Object.keys(values);
    for (var i = 0; i < names.length; i += 1) {
      if (names[i].toLowerCase().replace(/[._-]/g, '') === key.toLowerCase().replace(/[._-]/g, '')) return values[names[i]];
    }
    return undefined;
  }
  function rowsOf(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (Array.isArray(value.members)) return value.members;
    if (Array.isArray(value.children)) return value.children;
    if (Array.isArray(value.items)) return value.items;
    if (value.members && typeof value.members === 'object') return Object.keys(value.members).map(function (id) { return value.members[id]; });
    if (value.children && typeof value.children === 'object') return Object.keys(value.children).map(function (id) { return value.children[id]; });
    if (value.byId && typeof value.byId === 'object') return Object.keys(value.byId).map(function (id) { return value.byId[id]; });
    return [];
  }
  function timingRow(timing, id) {
    if (!timing || typeof timing !== 'object') return undefined;
    if (timing.byId && timing.byId[id]) return timing.byId[id];
    if (timing.members && timing.members[id]) return timing.members[id];
    if (timing[id] && typeof timing[id] === 'object') return timing[id];
    return timing;
  }
  function swarmStatus(row, timing, sessionStatus, allowActive) {
    row = row || {};
    var t = timingRow(timing, idOf(row));
    var external = statusFor(sessionStatus, idOf(row));
    if (external && external.pendingInteraction) return 'waiting';
    if (external && external.running === true) return 'running';
    if (external && external.completionFailed) return 'error';
    var explicit = row.status || row.state;
    if (explicit === 'error' || explicit === 'failed') return 'error';
    if (explicit === 'done' || explicit === 'completed' || row.stopReason === 'completed') return 'done';
    if (row.waiting || row.waitingForInput || row.pendingInteraction || row.pendingInput || explicit === 'waiting' || explicit === 'pending') return 'waiting';
    if (t && (t.error || t.failed || t.status === 'error')) return 'error';
    if (t && (t.done || t.completed || t.status === 'done' || t.stopReason === 'completed')) return 'done';
    if (t && (t.waiting || t.pending || t.pendingInput || t.status === 'waiting')) return 'waiting';
    /* timing.active is the strongest liveness evidence; catalog residence is not. */
    if (external && external.running === false) return 'idle';
    if (allowActive !== false && t && (t.active === true || t.active && typeof t.active === 'object')) return 'running';
    /* A completed turn means the child is quiescent, not that its task is done. */
    if (t && t.lastTurnCompleted === true) return 'idle';
    if (row.running === true || (t && t.running === true)) return 'running';
    if (row.running === false || (t && t.running === false)) return 'idle';
    if (explicit === 'idle' || explicit === 'inactive') return 'idle';
    return 'unknown';
  }
  function swarmRows(catalog, timing, sessionStatus) {
    return rowsOf(catalog).map(function (row) {
      row = row || {};
      var id = idOf(row) || idOf(row.sessionId);
      if (!id) return null;
      var status = swarmStatus(row, timing, sessionStatus);
      return { id: id, label: String(row.label || row.name || row.title || id), status: SWARM_STATUS[status] ? status : 'unknown' };
    }).filter(Boolean).sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
  }
  function projectSwarm(rootId, projection, sessionStatus) {
    var values = firstObject(projection) || {};
    var catalog = catalogOf(values);
    /* Parent subagentTiming describes the parent Session's own turn. It is not
     * a map for catalog children, so project only catalog facts here. Child
     * liveness is filled by createSwarmSubscription's per-child projections. */
    return { rootId: String(rootId), members: swarmRows(catalog, undefined, sessionStatus) };
  }
  function catalogOf(values) {
    var catalog = projectionValue(values, 'subagentCatalog');
    if (catalog === undefined) catalog = projectionValue(values, 'subagents');
    if (catalog === undefined) catalog = projectionValue(values, 'catalog');
    return catalog && Object.prototype.hasOwnProperty.call(catalog, 'value') ? catalog.value : catalog;
  }
  function watchedIds(watched) { return Array.from(new Set((Array.isArray(watched) ? watched : []).map(idOf).filter(Boolean))).sort(); }
  function childRows(catalog) {
    var seen = Object.create(null);
    return rowsOf(catalog).map(function (raw) {
      var id = idOf(raw);
      if (!id || seen[id]) return null;
      seen[id] = true;
      return { id: id, raw: raw, label: String(raw.label || raw.name || raw.title || id) };
    }).filter(Boolean).sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
  }
  function swarmSnapshots(onSwarm) {
    var snapshot = Object.create(null), next = snapshot;
    function writable() { if (next === snapshot) next = Object.assign(Object.create(null), snapshot); return next; }
    function set(root, children, statusOf) {
      if (!children.length) { remove(root); return; }
      var previous = next[root] || [], rows = previous.length === children.length ? null : previous.slice(0, children.length);
      children.forEach(function (child, i) {
        var old = previous[i], status = statusOf(child);
        if (old && old.id === child.id && old.label === child.label && old.status === status) return;
        if (!rows) rows = previous.slice();
        rows[i] = { id: child.id, label: child.label, status: status };
      });
      if (rows) writable()[root] = rows;
    }
    function remove(root) { if (next[root]) delete writable()[root]; }
    function publish() { if (next !== snapshot) { snapshot = next; onSwarm(snapshot); } }
    return { set: set, remove: remove, publish: publish };
  }
  /* The native Session Manager already reads the control stream and publishes
   * its sequenced projections in useSessions(), including unopened children.
   * Read each watched root at most once for its cold catalog; do not stream or
   * cold-read its historical children. Manager owns reconnects and retries. */
  function createNativeSwarm(options) {
    var roots = Object.create(null), snapshots = swarmSnapshots(options.onSwarm), stopped = false;
    function sync(watched, list, sessionStatus) {
      if (stopped) return;
      var ids = watchedIds(watched), selected = new Set(ids), reads = [];
      var projections = list && list.projectionsBySession, summaries = list && list.byId;
      function summaryFor(id) { return summaries && (typeof summaries.get === 'function' ? summaries.get(id) : summaries[id]); }
      function valuesFor(id) {
        var entry = projections && projections[id], summary = summaryFor(id);
        return entry && entry.values || summary && summary.projectionValues;
      }
      Object.keys(roots).forEach(function (id) {
        if (selected.has(id)) return;
        delete roots[id]; snapshots.remove(id);
      });
      ids.forEach(function (id) {
        var root = roots[id];
        if (!root) root = roots[id] = { catalog: undefined, children: [] };
        var entry = projections && projections[id], summary = summaryFor(id);
        var catalog = catalogOf(entry && entry.values);
        if (catalog === undefined) catalog = catalogOf(summary && summary.projectionValues);
        /* Absence during a reconnect/loading is not catalog removal. An
         * explicit empty catalog or a settled empty cold read is authoritative. */
        if (catalog === undefined && entry && entry.state === 'ready') catalog = null;
        if (!root.requested && catalog === undefined) { root.requested = true; reads.push({ id: id, root: root }); }
        if (catalog !== undefined && catalog !== root.catalog) {
          root.catalog = catalog; root.children = childRows(catalog);
        }
        snapshots.set(id, root.children, function (child) {
          var values = valuesFor(child.id), timing = values && values.subagentTiming;
          var external = statusFor(sessionStatus, child.id);
          var running = external && external.running, pending = !!(external && external.pendingInteraction), failed = !!(external && external.completionFailed);
          if (child.status && child.timing === timing && child.running === running && child.pending === pending && child.failed === failed) return child.status;
          child.timing = timing; child.running = running; child.pending = pending; child.failed = failed;
          /* A durable open turn can survive a crash. Only the Host status
           * table (not a synthesized list row) can confirm current liveness. */
          return child.status = swarmStatus(child.raw, timing, sessionStatus, false);
        });
      });
      snapshots.publish();
      reads.forEach(function (item) {
        if (stopped || roots[item.id] !== item.root) return;
        try { Promise.resolve(options.refreshProjections(item.id)).catch(function () {}); } catch (_) {}
      });
    }
    return { sync: sync, dispose: function () { stopped = true; } };
  }
  function createSwarmSubscription(options) {
    options = options || {};
    var session = options.session, roots = Object.create(null);
    var onSwarm = typeof options.onSwarm === 'function' ? options.onSwarm : function () {};
    var sessionStatus = options.sessionStatus, snapshots = swarmSnapshots(onSwarm);
    var stopped = false, queue = [], reading = 0;
    function abort(controller) { if (controller) controller.abort(); }
    function controller() { return typeof AbortController === 'function' ? new AbortController() : null; }
    function isCurrent(root) { return !stopped && roots[root.id] === root; }
    function isChildCurrent(root, child) { return isCurrent(root) && root.children[child.id] === child; }
    function render(root) {
      snapshots.set(root.id, root.rows, function (row) {
        var child = root.children[row.id];
        return swarmStatus(row.raw, child.timing, sessionStatus, child.live);
      });
    }
    function payload(value, key, aliases, state) {
      value = unwrapRemote(value);
      if (!value || value.ok === false || value.type === 'ready') return null;
      var delta = Array.isArray(value.changes), next, found = false, seq;
      if (delta) {
        value.changes.forEach(function (change) {
          if (!change || typeof change.key !== 'string') return;
          var name = change.key.toLowerCase().replace(/[._-]/g, '');
          if (aliases.indexOf(name) >= 0) { next = change.val; found = true; }
        });
        if (!found) return null;
        seq = value.seq;
      } else {
        var values = firstObject(value);
        next = key === 'catalog' ? catalogOf(values) : projectionValue(values, 'subagentTiming') || projectionValue(values, 'timing');
        if (!value.values && !value.projections && next === undefined) return null;
        seq = value.asOfSeq;
      }
      if (state.seq !== undefined && (typeof seq !== 'number' || seq < state.seq || delta && seq === state.seq)) return null;
      if (typeof seq === 'number') state.seq = seq;
      if (next && Object.prototype.hasOwnProperty.call(next, 'value')) next = next.value;
      return { value: next };
    }
    function observe(id, handle, consume, done) {
      if (!session || typeof session.observeProjections !== 'function') return;
      Promise.resolve().then(function () {
        return handle && handle.signal.aborted ? null : session.observeProjections({ sessionId: id }, handle && handle.signal);
      }).then(async function (stream) {
        if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') return;
        for await (var frame of stream) consume(frame);
      }).catch(function () {}).then(done);
    }
    function read(id, handle) {
      return Promise.resolve().then(function () {
        return session && typeof session.projections === 'function' && !(handle && handle.signal.aborted)
          ? session.projections({ sessionId: id }, handle && handle.signal) : null;
      });
    }
    function reconcileChildStream(root, child) {
      var external = statusFor(sessionStatus, child.id);
      var needed = child.timing && child.timing.active && !(external && (typeof external.running === 'boolean' || external.pendingInteraction));
      if (!needed) { abort(child.observer); child.observer = null; child.live = false; return; }
      if (child.observer || !session || typeof session.observeProjections !== 'function') return;
      var handle = child.observer = controller();
      observe(child.id, handle, function (frame) {
        if (!isChildCurrent(root, child) || child.observer !== handle) return;
        var next = payload(frame, 'timing', ['subagenttiming', 'timing'], child);
        if (!next) return;
        child.timing = next.value; child.live = true;
        reconcileChildStream(root, child);
        render(root); snapshots.publish();
      }, function () {
        if (!isChildCurrent(root, child) || child.observer !== handle) return;
        child.observer = null; child.live = false;
        if (child.timing && child.timing.active) child.timing = undefined;
        render(root); snapshots.publish();
      });
    }
    function drain() {
      if (stopped || reading >= 3 || !queue.length) return;
      while (reading < 3 && queue.length) {
        var item = queue.shift();
        if (!isChildCurrent(item.root, item.child)) continue;
        reading += 1; probe(item);
      }
    }
    function probe(item) {
      var root = item.root, child = item.child;
      var handle = child.reading = controller();
      read(child.id, handle).then(function (value) {
        if (!isChildCurrent(root, child)) return;
        var next = payload(value, 'timing', ['subagenttiming', 'timing'], child);
        if (!next) return;
        child.timing = next.value;
        reconcileChildStream(root, child);
        render(root); snapshots.publish();
      }).catch(function () {}).then(function () { child.reading = null; reading -= 1; drain(); });
    }
    function stopChild(child) { abort(child.reading); abort(child.observer); }
    function start(root) {
      function consume(value) {
        if (!isCurrent(root)) return;
        var next = payload(value, 'catalog', ['subagentcatalog', 'subagents', 'catalog'], root);
        if (!next || root.catalog === next.value) return;
        root.catalog = next.value;
        root.rows = childRows(root.catalog);
        var children = Object.create(null);
        root.rows.forEach(function (row) {
          var child = root.children[row.id];
          if (child && child.mode === row.raw.mode) { children[row.id] = child; return; }
          if (child) stopChild(child);
          child = children[row.id] = { id: row.id, mode: row.raw.mode, timing: undefined, seq: undefined };
          /* Legacy hosts without a shared projection snapshot can cold-read
           * unknown children, but do not observe quiescent history. */
          if (session && row.raw.mode !== 'external' && swarmStatus(row.raw, undefined, sessionStatus) === 'unknown') queue.push({ root: root, child: child });
        });
        Object.keys(root.children).forEach(function (id) { if (!children[id]) stopChild(root.children[id]); });
        root.children = children;
        render(root); snapshots.publish(); drain();
      }
      read(root.id, root.handle).then(consume).catch(function () {});
      observe(root.id, root.handle, consume);
    }
    function updateWatched(watched) {
      if (stopped) return;
      var ids = watchedIds(watched), selected = new Set(ids);
      Object.keys(roots).forEach(function (id) {
        if (selected.has(id)) return;
        var root = roots[id]; delete roots[id];
        abort(root.handle); Object.keys(root.children).forEach(function (child) { stopChild(root.children[child]); });
        snapshots.remove(id);
      });
      snapshots.publish();
      ids.forEach(function (id) {
        if (!roots[id]) start(roots[id] = { id: id, rows: [], children: Object.create(null), handle: controller() });
      });
      queue = queue.filter(function (item) { return isChildCurrent(item.root, item.child); });
    }
    function updateStatus(next) {
      if (stopped || next === sessionStatus) return;
      sessionStatus = next;
      Object.keys(roots).forEach(function (id) {
        var root = roots[id];
        Object.keys(root.children).forEach(function (child) { reconcileChildStream(root, root.children[child]); });
        render(root);
      });
      snapshots.publish();
    }
    function dispose() {
      if (stopped) return;
      stopped = true; queue.length = 0;
      Object.keys(roots).forEach(function (id) {
        var root = roots[id]; abort(root.handle);
        Object.keys(root.children).forEach(function (child) { stopChild(root.children[child]); });
      });
    }
    updateWatched(options.watched);
    return { updateWatched: updateWatched, updateStatus: updateStatus, dispose: dispose };
  }
  function createFeed(options) {
    options = options || {};
    var sessions = options.sessions;
    var onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : function () {};
    var onError = typeof options.onError === 'function' ? options.onError : function () {};
    var entries = Object.create(null);
    var catalog = Object.create(null);
    var order = [];
    function publish(id, binding) {
      if (!binding || !binding.session) return;
      try {
        onUpdate(project(id, binding.session.getSnapshot(), binding.eventSource && binding.eventSource.getSnapshot ? binding.eventSource.getSnapshot() : null, {
          row: options.getRow ? options.getRow(id) : undefined,
          sessionStatus: options.sessionStatus,
          workspaces: options.workspaces
        }));
      } catch (error) { onError(error, id); }
    }
    function publishAll() {
      Object.keys(entries).forEach(function (id) { if (entries[id].binding) publish(id, entries[id].binding); });
    }
    function watch(value) {
      var id = idOf(value);
      if (!id || entries[id]) return;
      if (catalog[id]) { entries[id] = { binding: null, reference: null }; onUpdate(catalog[id]); return; }
      entries[id] = { binding: null, reference: null };
    }
    function unwatch(value) {
      var id = idOf(value), entry = entries[id];
      if (!entry) return;
      delete entries[id];
    }
    function rowValues(list) {
      if (!list) return [];
      if (list.byId instanceof Map) return Array.from(list.byId.values());
      if (list.byId && typeof list.byId === 'object') return Object.keys(list.byId).map(function (id) { return list.byId[id]; });
      return Array.isArray(list.items) ? list.items : [];
    }
    function search(query) {
      var text = String(query || '').trim();
      var values = order.map(function (id) { return catalog[id]; }).filter(Boolean);
      if (!text) return Promise.resolve(values.slice(0, 20).map(function (x) { return { id: x.id, title: x.title, project: x.project, snippet: '', alreadyAdded: !!entries[x.id] }; }));
      text = text.toLowerCase();
      return Promise.resolve(values.filter(function (x) { return String(x.title || '').toLowerCase().indexOf(text) >= 0 || String(x.project || '').toLowerCase().indexOf(text) >= 0; }).map(function (x) { return { id: x.id, title: x.title, project: x.project, snippet: '', alreadyAdded: !!entries[x.id] }; }));
    }
    /* Hook bridge calls sync without retaining/opening any Session. */
    function sync(list, status, workspaces) {
      list = list || {};
      var values = rowValues(list);
      var seen = Object.create(null);
      values.forEach(function (row) {
        var id = idOf(row); if (!id) return;
        seen[id] = true;
        var item = project(id, null, null, { row: row, sessionStatus: status, workspaces: workspaces });
        var old = catalog[id];
        if (!old) order.push(id);
        var changed = !old || Object.keys(item).some(function (key) { return !Object.is(item[key], old[key]); });
        if (!changed) return;
        catalog[id] = item;
        if (entries[id]) onUpdate(item);
      });
      Object.keys(catalog).forEach(function (id) { if (!seen[id]) delete catalog[id]; });
      order = order.filter(function (id) { return !!catalog[id]; });
    }
    var stopStatus = options.sessionStatus && typeof options.sessionStatus.subscribe === 'function' ? options.sessionStatus.subscribe(publishAll) : null;
    var stopWorkspaces = options.workspaces && typeof options.workspaces.subscribe === 'function' ? options.workspaces.subscribe(publishAll) : null;
    function dispose() {
      if (stopStatus) stopStatus();
      if (stopWorkspaces) stopWorkspaces();
      Object.keys(entries).forEach(unwatch);
    }
    function lookup(value) { var id = idOf(value); return id && catalog[id] ? catalog[id] : null; }
    return { watch: watch, unwatch: unwatch, search: search, dispose: dispose, publish: publishAll, sync: sync, lookup: lookup,
      refreshProjections: sessions && typeof sessions.refreshProjections === 'function' ? function (id) { return sessions.refreshProjections(id); } : null };
  }
  /*
   * A headless React bridge for shell.overlay / any standard-props slot.
   * It intentionally consumes the three native selector hooks directly and
   * returns null: no DOM, no Session retain, and no wake-up of stopped chats.
   * The runtime supplies sessionService once, only for older hosts without
   * the native projection feed. Never resolve the remote proxy in render.
   */
  var EMPTY_LIST = {}, EMPTY_STATUS = new Map(), EMPTY_WORKSPACES = { items: [] };
  function identity(snapshot) { return snapshot; }
  function createHookFeed(React) {
    return function RadarHookFeed(props) {
      props = props || {};
      var list = typeof props.useSessions === 'function' ? props.useSessions(identity) : EMPTY_LIST;
      var status = typeof props.useSessionStatus === 'function' ? props.useSessionStatus(identity) : EMPTY_STATUS;
      var workspaces = typeof props.useWorkspaces === 'function' ? props.useWorkspaces(identity) : EMPTY_WORKSPACES;
      var watchedKey = JSON.stringify(watchedIds(props.watched)), feed = props.feed;
      var refresh = feed && typeof feed.refreshProjections === 'function' && typeof props.useSessions === 'function' ? feed.refreshProjections : null;
      var session = refresh ? null : props.sessionService;
      var callbackRef = React.useRef(null), subscriptionRef = React.useRef(null);
      React.useEffect(function () {
        if (props.feed && typeof props.feed.sync === 'function') props.feed.sync(list, status, workspaces);
      }, [list, status, workspaces, feed]);
      React.useEffect(function () { callbackRef.current = props.onSwarm; }, [props.onSwarm]);
      React.useEffect(function () {
        function onSwarm(snapshot) { if (typeof callbackRef.current === 'function') callbackRef.current(snapshot); }
        var subscription = refresh ? createNativeSwarm({ refreshProjections: refresh, onSwarm: onSwarm }) : createSwarmSubscription({ session: session, onSwarm: onSwarm });
        subscriptionRef.current = subscription;
        return function () { subscription.dispose(); subscriptionRef.current = null; };
      }, [refresh, session]);
      React.useEffect(function () {
        var subscription = subscriptionRef.current, watched = JSON.parse(watchedKey);
        if (refresh) subscription.sync(watched, list, status);
        else { subscription.updateStatus(status); subscription.updateWatched(watched); }
      }, [refresh, session, watchedKey, list, status]);
      return null;
    };
  }
  return { createFeed: createFeed, createHookFeed: createHookFeed, createSwarmSubscription: createSwarmSubscription, createNativeSwarm: createNativeSwarm, project: project, projectSwarm: projectSwarm, swarmStatus: swarmStatus };
})();
