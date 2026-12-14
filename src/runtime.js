/* DSH Radar runtime. Concatenated after state.js/view.js by build.mjs. */
(function (root) {
  'use strict';
  var PACKAGE = '@pengggxp/dsh-radar';
  var STORAGE_KEY = 'dsh-radar:v1';
  var VIEW_MODES = ['radar', 'matrix', 'board', 'list'];
  var DEFAULT_VIEW_MODE = 'radar';
  function safeRead() { try { var x = root.localStorage && root.localStorage.getItem(STORAGE_KEY); return x ? JSON.parse(x) : {}; } catch (_) { return {}; } }
  function safeWrite(v) { try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function idOf(v) { return typeof v === 'string' ? v : v && (v.sessionId || v.id); }
  function normalizeViewMode(value) { var mode = String(value == null ? '' : value); return VIEW_MODES.indexOf(mode) >= 0 ? mode : DEFAULT_VIEW_MODE; }
  function resolveSessionService(ctx) {
    try { return ctx.remote.session || null; } catch (_) { return null; }
  }
  function makeStore(seed, onChange) {
    var RS = (typeof RadarState !== 'undefined') ? RadarState : null;
    var persisted = seed || {}, core = RS && (RS.createStore || RS.create) ? (RS.createStore || RS.create)(persisted.core || persisted.state || persisted) : { version: 1, itemsById: {} };
    var ui = persisted.ui || { query: '', viewMode: DEFAULT_VIEW_MODE, mini: false, alias:{}, read:{}, pinned:[], watched:[] };
    ui.alias = ui.alias || {}; ui.read = ui.read || {}; ui.pinned = Array.isArray(ui.pinned) ? ui.pinned : [];
    ui.watched = Array.isArray(ui.watched) ? ui.watched : Object.keys(core.itemsById || {});
    ui.viewMode = normalizeViewMode(ui.viewMode);
    ui.mini = ui.mini === true;
    ui.adding = ui.adding || { open: false, query: '', loading: false, results: [], error: null };
    ui.storageError = !!ui.storageError;
    var listeners = [];
    /* Swarm snapshots are deliberately process-local: they are fed by the
       live hook and never included in _getPersisted(). */
    var swarmByRoot = Object.create(null), swarmDismissed = Object.create(null);
    var swarmSignature = '{}', swarmPending = false, swarmQueued = false;
    function cloneSwarmMember(member) {
      if (!member || typeof member !== 'object') return null;
      var id = member.id == null ? '' : String(member.id);
      if (!id) return null;
      return { id: id, label: String(member.label || member.name || id), status: String(member.status || member.activity || '') };
    }
    function normalizeSwarm(value) {
      var out = Object.create(null), source = value && typeof value === 'object' ? value : {};
      Object.keys(source).sort().forEach(function (rootId) {
        var list = Array.isArray(source[rootId]) ? source[rootId] : [];
        var seen = Object.create(null), members = [];
        list.forEach(function (member) {
          var item = cloneSwarmMember(member);
          if (!item || seen[item.id]) return;
          seen[item.id] = true; members.push(item);
        });
        if (members.length) out[rootId] = members.sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
      });
      return out;
    }
    function swarmWaitingKey(id) {
      var list = swarmByRoot[id] || [];
      var waiting = list.filter(function (m) { return m.status === 'waiting'; }).map(function (m) { return m.id; });
      return waiting.length ? JSON.stringify(waiting) : '';
    }
    var cachedSnapshot;
    function model() { if (cachedSnapshot) return cachedSnapshot; var d = RS && RS.derive ? RS.derive(core) : {items:[],columns:{needsYou:[],running:[],newResult:[],idle:[]},counts:{needsYou:0,running:0,newResult:0,idle:0,total:0}}; var items = (d.items || []).map(function (x) { var id=x.sessionId; return Object.assign({}, x, {id:id, alias:ui.alias[id] || x.alias || '', pinned:ui.pinned.indexOf(id)>=0, unread:!!(x.attention&&x.attention.unread)}); });
      if (typeof RadarSwarm !== 'undefined' && RadarSwarm && typeof RadarSwarm.decorate === 'function') items = RadarSwarm.decorate(items, swarmByRoot) || items;
      items = items.map(function (x) { if (x.swarm && x.swarm.waiting > 0 && swarmDismissed[x.sessionId] !== swarmWaitingKey(x.sessionId)) return Object.assign({}, x, { shouldNotify: true }); return x; });
      var cols={needsYou:[],running:[],newResult:[],idle:[]}; items.forEach(function(x){(cols[x.column]||cols.idle).push(x);}); var swarmCounts = typeof RadarSwarm !== 'undefined' && RadarSwarm && typeof RadarSwarm.counts === 'function' ? RadarSwarm.counts(items) : {};
      cachedSnapshot={version:(core.version||1),query:ui.query||'',viewMode:ui.viewMode,mini:ui.mini,storageError:!!ui.storageError,adding:{open:!!(ui.adding&&ui.adding.open),query:(ui.adding&&ui.adding.query)||'',loading:!!(ui.adding&&ui.adding.loading),results:Array.isArray(ui.adding&&ui.adding.results)?ui.adding.results:[],error:(ui.adding&&ui.adding.error)||null},counts:Object.assign({needsYou:cols.needsYou.length,running:cols.running.length,newResult:cols.newResult.length,total:items.length}, swarmCounts || {}),columns:{needsYou:cols.needsYou,running:cols.running,newResult:cols.newResult},idle:cols.idle,prefs:{alias:ui.alias,read:ui.read,pinned:ui.pinned,watched:ui.watched,mini:ui.mini}}; return cachedSnapshot; }
    function publish() {
      swarmPending = false;
      listeners.slice().forEach(function (fn) { try { fn(); } catch (_) {} });
    }
    function emit(persist) {
      if (persist !== false && onChange) ui.storageError = onChange({core:core,ui:ui}) === false;
      cachedSnapshot = undefined;
      publish();
      return model();
    }
    function dispatch(type, payload) {
      var a = Object.assign({type:type}, payload || {}), id = a.sessionId || a.id;
      if (type === 'DISMISS_REMINDER' || type === 'REMINDER_DISMISSED') {
        var waitingKey = swarmWaitingKey(id);
        if (id && waitingKey) {
          var changed = swarmDismissed[id] !== waitingKey;
          swarmDismissed[id] = waitingKey;
          var item = core.itemsById[id];
          /* A swarm-only reminder has no durable state to dismiss. Hiding a
             simultaneous native reminder must still go through the reducer. */
          if (!item || !item.reminderKey || item.reminderConsumed) return changed ? emit(false) : model();
        }
      }
      if (RS && RS.reduce) core = RS.reduce(core, a);
      if (type === 'SET_ALIAS' || type === 'RENAME') ui.alias[id] = String(a.alias == null ? a.name || '' : a.alias);
      if (type === 'PIN' || type === 'UNPIN') {
        var on = type === 'PIN' && a.value !== false;
        ui.pinned = ui.pinned.filter(function (x) { return x !== id; });
        if (on) ui.pinned.push(id);
        if (core.itemsById[id]) core.itemsById[id].pinned = on;
      }
      if (type === 'WATCH' || type === 'ADD' || type === 'FOLLOW') {
        if (id && ui.watched.indexOf(id) < 0) ui.watched.push(id);
      }
      if (type === 'UNWATCH' || type === 'REMOVE' || type === 'UNFOLLOW') {
        ui.watched = ui.watched.filter(function (x) { return x !== id; });
        delete ui.alias[id]; delete ui.read[id]; delete swarmDismissed[id];
      }
      if (type === 'MARK_READ' || type === 'READ') { if (id) ui.read[id] = true; }
      return emit();
    }
    function setSwarm(value) {
      var normalized = normalizeSwarm(value), signature = JSON.stringify(normalized);
      if (swarmSignature === signature) return;
      swarmSignature = signature;
      swarmByRoot = normalized;
      Object.keys(swarmDismissed).forEach(function (id) {
        if (swarmWaitingKey(id) !== swarmDismissed[id]) delete swarmDismissed[id];
      });
      cachedSnapshot = undefined;
      swarmPending = true;
      if (swarmQueued) return;
      swarmQueued = true;
      /* Reads see the new snapshot immediately, but a burst of collaborating
         agents needs only one notification, never a storage write. */
      Promise.resolve().then(function () {
        swarmQueued = false;
        if (swarmPending) publish();
      });
    }
    var actions={watch:function(v){return dispatch('WATCH',{sessionId:idOf(v),session:v});},unwatch:function(id){return dispatch('UNWATCH',{sessionId:idOf(id)});},sync:function(v){return dispatch('SYNC',{sessionId:idOf(v),session:v});},markRead:function(id){id=idOf(id);var key=swarmWaitingKey(id);if(key)swarmDismissed[id]=key;return dispatch('MARK_READ',{sessionId:id});},markAllRead:function(){Object.keys(core.itemsById||{}).forEach(function(id){actions.markRead(id);});},setAlias:function(id,a){return dispatch('SET_ALIAS',{sessionId:id,alias:a});},setPinned:function(id,v){return dispatch(v?'PIN':'UNPIN',{sessionId:id,value:v});},setQuery:function(q){ui.query=String(q||'');return emit();},setViewMode:function(v){ui.viewMode=normalizeViewMode(v);return emit();},setMini:function(v){ui.mini=!!v;return emit();},markUnread:function(id){return dispatch('MARK_UNREAD',{sessionId:id,eventKey:'__read_before__',unreadCount:1});},setStorageError:function(v){ui.storageError=!!v;return emit(false);},setSwarm:setSwarm,openAdd:function(){ui.adding=Object.assign({},ui.adding,{open:true});emit();return searchAdd('');},closeAdd:function(){ui.adding=Object.assign({},ui.adding,{open:false});return emit();},setAdding:function(p){ui.adding=Object.assign({},ui.adding,p||{});return emit();}};
    return { getSnapshot:model, subscribe:function(fn){listeners.push(fn);return function(){listeners=listeners.filter(function(x){return x!==fn;});};}, actions:actions, dispatch:dispatch, _getPersisted:function(){return {core:core,ui:ui};} };
  }
  function buildRuntime(ctx) {
    var sessions=ctx&&ctx.get?ctx.get('sessions'):null, workspace=ctx&&ctx.get?ctx.get('uiWorkspace'):null, sessionStatus=ctx&&ctx.get?ctx.get('uiSession.sessionStatus'):null, persisted=safeRead(), refs={};
    var stored={core:persisted.core||persisted.state||{},ui:{alias:(persisted.ui&&persisted.ui.alias)||{},read:(persisted.ui&&persisted.ui.read)||{},pinned:(persisted.ui&&persisted.ui.pinned)||[],watched:(persisted.ui&&persisted.ui.watched)||[],viewMode:persisted.ui&&persisted.ui.viewMode,mini:!!(persisted.ui&&persisted.ui.mini)}};
    var store=makeStore(stored,function(data){return safeWrite({core:data.core,ui:{alias:data.ui.alias,read:data.ui.read,pinned:data.ui.pinned,watched:data.ui.watched,viewMode:normalizeViewMode(data.ui.viewMode),mini:data.ui.mini===true}});});
    var feed = (typeof RadarFeedAdapter !== 'undefined' && RadarFeedAdapter.createFeed) ? RadarFeedAdapter.createFeed({sessions:sessions,sessionStatus:sessionStatus,onUpdate:ingestUpdate,onError:ingestError}) : null;
    function openSession(v){var id=idOf(v);if(!id||!feed||!feed.lookup(id))return false;try{if(workspace&&workspace.openSession){workspace.openSession(id);return true;}}catch(_){}return false;}
    function ingestUpdate(value){if(!value||!value.id)return;store.actions.sync({sessionId:value.id,title:value.title||value.id,projectName:value.project||'',projectPath:'',status:value.status||'',running:value.running===true,needsUser:value.needsUser===true,hasNewResult:value.hasNewResult===true,newResult:value.hasNewResult===true,unreadCount:value.hasNewResult?1:0,eventKey:value.eventKey||'',updatedAt:value.updatedAt||0,summary:value.summary||''});}
    function ingestError(error,id){store.actions.sync({sessionId:id,status:'error',eventKey:'error:'+Date.now(),updatedAt:Date.now()});}
    function ingest(id,binding){var s=binding&&binding.session;if(!s)return;function read(){var x=s.getSnapshot?s.getSnapshot():{};var ew=binding.eventSource&&binding.eventSource.getSnapshot?binding.eventSource.getSnapshot():null;var v=RadarFeedAdapter.project(id,x,ew);ingestUpdate(v);} read(); if(s.subscribe)refs[id].unsub=s.subscribe(read); if(binding.eventSource&&binding.eventSource.subscribe){refs[id].eventUnsub=binding.eventSource.subscribe(read);}}
    function retain(id){if(!sessions||!id||refs[id])return;try{var r=sessions.retain(id,{source:'controllerOperation',connection:false});refs[id]={ref:r};Promise.resolve(r.ready).then(function(b){if(refs[id])ingest(id,b);}).catch(function(e){ingestError(e,id);});}catch(e){ingestError(e,id);} }
    function release(id){var e=refs[id];if(!e)return;try{e.unsub&&e.unsub();e.eventUnsub&&e.eventUnsub();e.ref&&e.ref.release&&e.ref.release();}catch(_){}delete refs[id];}
    var initial=store.getSnapshot(); (initial.prefs.watched||[]).forEach(function(id){ if(feed) feed.watch(id); else retain(id); });
    function addSession(v){var id=idOf(v);if(!id)return false;var record=feed&&feed.lookup(id);if(!record)return false;store.actions.watch(record);if(feed)feed.watch(id);else retain(id);return true;}
    function removeSession(v){var id=idOf(v);if(!id)return;store.actions.unwatch(id);if(feed)feed.unwatch(id);else release(id);}
    function dismissAlert(v){var id=idOf(v); if(id) store.actions.markRead(id); }
    function searchAdd(q){if(!feed)return Promise.resolve([]);store.actions.setAdding({loading:true,error:null,query:String(q)});return feed.search(q).then(function(a){store.actions.setAdding({loading:false,results:a,error:null});return a;}).catch(function(e){store.actions.setAdding({loading:false,error:String(e&&e.message||e),results:[]});return [];});}
    var alertListeners=[];
    function alertSnapshot(){var s=store.getSnapshot();return s.columns.needsYou.concat(s.columns.newResult).filter(function(x){return x.shouldNotify;});}
    function notifyAlerts(){if(!alertListeners.length)return;var alerts=alertSnapshot();alertListeners.slice().forEach(function(fn){try{fn(alerts);}catch(_){}});}
    var stopAlerts=store.subscribe(notifyAlerts);
    var api={state:store,feed:feed,actions:store.actions,openSession:openSession,searchAdd:searchAdd,addSession:addSession,removeSession:removeSession,subscribeAlerts:function(fn){alertListeners.push(fn);return function(){alertListeners=alertListeners.filter(function(x){return x!==fn;});}},getAlerts:alertSnapshot,dispose:function(){stopAlerts();alertListeners=[];if(feed)feed.dispose();Object.keys(refs).forEach(release);}}; api.actions.openSession=openSession;api.actions.addSession=addSession;api.actions.removeSession=removeSession;api.actions.searchAdd=searchAdd;return api;
  }
  function factory(require) {
    var React = require('react');
    return {
       inject: ['slots', 'sessions', 'uiWorkspace', 'uiSession.sessionStatus', 'remote', 'remote.session'],
      apply: function (ctx) {
        var sessionService = resolveSessionService(ctx);
        var runtime = buildRuntime(ctx);
         var views = typeof createRadarViews === 'function' ? createRadarViews(React) : null;
         var chrome = createRadarChrome(React);
         /* MenuRow owns the host menu open state (useMenuOpenState) and closes
            itself only when onAction reports success. Keep a null fallback so
            older hosts can still render a native menu item safely. */
         var MenuRow = typeof createRadarMenu === 'function' ? createRadarMenu(React) : null;
         var HookFeed = typeof RadarFeedAdapter !== 'undefined' && RadarFeedAdapter.createHookFeed ? RadarFeedAdapter.createHookFeed(React) : null;
        var cleanups = [];
        function Overlay(props) {
          var pair = React.useState(false);
          var open = pair[0];
          var setOpen = pair[1];
          var snap = typeof React.useSyncExternalStore === 'function'
            ? React.useSyncExternalStore(runtime.state.subscribe, runtime.state.getSnapshot, runtime.state.getSnapshot)
            : runtime.state.getSnapshot();
          runtime.showBoard = function () { setOpen(true); };
          runtime.closeBoard = function () { setOpen(false); };
          var children = [];
          if (HookFeed) children.push(React.createElement(HookFeed, {
            key: 'feed', feed: runtime.feed,
            useSessions: props.useSessions,
            useSessionStatus: props.useSessionStatus,
             useWorkspaces: props.useWorkspaces,
             watched: snap.prefs && snap.prefs.watched,
              sessionService: sessionService,
              onSwarm: runtime.actions.setSwarm
          }));
          if (open && views && views.RadarPanel) {
             children.push(React.createElement(chrome.Frame, { key: 'panel', onClose: runtime.closeBoard, storageError: snap.storageError, counts: snap.counts },
               React.createElement(views.RadarPanel, { radar: runtime, state: runtime.state, actions: runtime.actions, onOpenSession: function (session) { var ok = runtime.openSession(session); if (ok !== false) setOpen(false); return ok; }, onDismiss: runtime.removeSession, closeBoard: function () { setOpen(false); } })));
          }
           if (!open && snap.mini && chrome.Mini) {
             children.push(React.createElement(chrome.Mini, { key: 'mini', counts: snap.counts, onOpen: runtime.showBoard, onClose: function () { runtime.actions.setMini(false); } }));
           }
           if (!open && runtime.getAlerts) {
             var alerts = runtime.getAlerts();
              if (alerts.length) children.push(React.createElement(chrome.Alerts, { key: 'alerts', alerts: alerts, mini: snap.mini, onOpen: runtime.openSession, onRead: runtime.actions.markRead, onHide: function (id) { return runtime.state.dispatch('DISMISS_REMINDER', { sessionId: id }); } }));
           }
          return React.createElement('div', { style: { pointerEvents: 'none' } }, children);
        }
        if (ctx.slots && ctx.slots.inject) {
          cleanups.push(ctx.slots.inject('shell.overlay', function () {
            return ctx.slots.register({ name: 'shell.overlay', id: 'dsh-radar-overlay', order: 70 }, Overlay);
          }));
           cleanups.push(ctx.slots.inject('sidebar.panellist.actions', function () {
             function Entry(props) {
               var snap = typeof React.useSyncExternalStore === 'function'
                 ? React.useSyncExternalStore(runtime.state.subscribe, runtime.state.getSnapshot, runtime.state.getSnapshot)
                 : runtime.state.getSnapshot();
               var onAction = function () {
                 if (!runtime.showBoard) return false;
                 runtime.showBoard();
                 /* Preserve the legacy host callback for menu implementations
                    that expose it; MenuRow also closes through useMenuOpenState. */
                 if (props && props.onDismiss) props.onDismiss();
                 return true;
               };
               if (MenuRow) return React.createElement(MenuRow, { kind: 'more', counts: snap.counts, watched: false, onAction: onAction });
               return React.createElement('button', { type: 'button', role: 'menuitem', onClick: onAction }, '会话雷达');
             }
              return ctx.slots.register({ name: 'sidebar.panellist.actions', id: 'dsh-radar', order: 80, label: function () { return '会话雷达'; } }, Entry);
           }));
           cleanups.push(ctx.slots.inject('sidebar.workspaces.session.menu.item', function () {
             function Entry(props) {
                var id = props && props.sessionId;
                var snap = typeof React.useSyncExternalStore === 'function'
                  ? React.useSyncExternalStore(runtime.state.subscribe, runtime.state.getSnapshot, runtime.state.getSnapshot)
                  : runtime.state.getSnapshot();
                var watched = !!(id && snap.prefs && Array.isArray(snap.prefs.watched) && snap.prefs.watched.indexOf(id) >= 0);
                /* The host supplies this hook only for session-menu slots. Do
                   not guess a close API when absent; MenuRow remains usable,
                   while successful actions simply leave the host menu alone. */
                var dismiss = null;
                if (props && typeof props.useMenuOpenState === 'function') {
                  try {
                    var menuState = props.useMenuOpenState();
                    dismiss = menuState && menuState[1];
                  } catch (_) { dismiss = null; }
                }
                var onAction = function () {
                  var ok;
                  /* A watched session opens the radar board; it must never be
                     toggled off or open the session (which could mark it read). */
                  if (watched) {
                    if (!runtime.showBoard) return false;
                    runtime.showBoard();
                    ok = true;
                  } else {
                    if (!id || !runtime.addSession) return false;
                    ok = runtime.addSession(id);
                  }
                  if (ok === false) return false;
                  if (typeof dismiss === 'function') dismiss(false);
                  return true;
                };
               if (MenuRow) return React.createElement(MenuRow, { kind: 'watch', counts: snap.counts, watched: watched, onAction: onAction });
               return React.createElement('button', { type: 'button', role: 'menuitem', onClick: onAction }, watched ? '打开会话雷达' : '关注到会话雷达');
             }
             return ctx.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: 'dsh-radar-watch', order: 70, label: function () { return '关注到会话雷达'; } }, Entry);
           }));
        }
        return function () { cleanups.forEach(function (dispose) { try { dispose && dispose(); } catch (_) {} }); runtime.dispose(); };
      }
    };
  }  if(root.__ModuleLoader__&&root.__ModuleLoader__.load)root.__ModuleLoader__.load({id:PACKAGE,factory:factory});
})(window);
