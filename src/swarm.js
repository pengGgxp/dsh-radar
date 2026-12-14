/* DSH Radar collaboration rollup. Pure classic-JS; no DOM, timers, or persistence. */
var RadarSwarm = (function () {
  'use strict';

  var STATES = { running: 1, waiting: 1, idle: 1, done: 1, error: 1, unknown: 1 };

  function idOf(item) {
    if (!item) return '';
    return String(item.sessionId != null ? item.sessionId : (item.id != null ? item.id : ''));
  }

  function text(value) { return value == null ? '' : String(value); }

  function statusOf(value) {
    var status = text(value).toLowerCase();
    return STATES[status] ? status : 'unknown';
  }

  function cloneAttention(attention) {
    var out = {};
    if (attention && typeof attention === 'object') {
      Object.keys(attention).forEach(function (key) { out[key] = attention[key]; });
    }
    return out;
  }

  function membersOf(source) {
    var list = Array.isArray(source) ? source : [];
    var seen = Object.create(null);
    var members = [];
    for (var i = 0; i < list.length; i += 1) {
      var raw = list[i];
      if (!raw || typeof raw !== 'object') continue;
      var id = text(raw.id != null ? raw.id : raw.sessionId);
      if (!id || seen[id]) continue;
      seen[id] = true;
      members.push({
        id: id,
        label: text(raw.label != null ? raw.label : (raw.name != null ? raw.name : id)) || id,
        status: statusOf(raw.status)
      });
    }
    return members;
  }

  function rootMembers(byRoot, id) {
    if (!byRoot || typeof byRoot !== 'object' || !id) return [];
    return membersOf(byRoot[id]);
  }

  function countsFor(members) {
    var running = 0, waiting = 0;
    members.forEach(function (member) {
      if (member.status === 'running') running += 1;
      else if (member.status === 'waiting') waiting += 1;
    });
    return { running: running, waiting: waiting };
  }

  function projectName(item) {
    return text(item && (item.alias || item.displayName || item.title || item.projectName || item.project || item.projectPath || idOf(item))) || '未命名协作';
  }

  /*
   * Decorate a snapshot without mutating either the input items or byRoot.
   * running/waiting are member counts (not booleans), and only explicit member
   * statuses count. Parent needsYou always wins over swarm running; swarm
   * waiting promotes a non-needsYou item to needsYou. Running suppresses the
   * derived new-result reminder while preserving unread/attention fields.
   */
  function decorate(items, byRoot) {
    var list = Array.isArray(items) ? items : [];
    return list.map(function (original) {
      var item = original && typeof original === 'object' ? Object.assign({}, original) : {};
      var members = rootMembers(byRoot, idOf(original));
      var tally = countsFor(members);
      item.swarm = members.length ? {
        running: tally.running,
        waiting: tally.waiting,
        members: members
      } : null;

      var coreColumn = text(original && original.__radarSwarmCoreColumn) || text(original && original.column);
      var coreNeedsYou = coreColumn === 'needsYou' || !!(original && original.attention && original.attention.pending);
      var nextColumn = coreColumn;
      /* A team with no actively running/waiting member cannot affect core state. */
      if (tally.running > 0 || tally.waiting > 0) {
        var swarmAttention = cloneAttention(original && original.attention);
        swarmAttention.idle = false;
        if (coreNeedsYou) {
          /* Keep the parent needsYou detail as-is: error/offline must not be
             relabeled pending, and a core needsYou flag remains higher priority. */
        } else if (tally.waiting > 0) {
          nextColumn = 'needsYou';
          swarmAttention.pending = true;
          swarmAttention.unread = false;
          swarmAttention.running = false;
        } else {
          nextColumn = 'running';
          swarmAttention.running = true;
          swarmAttention.pending = false;
          swarmAttention.unread = false;
          /* Keep unread source data intact, but don't notify for a stale result. */
          item.shouldNotify = false;
        }
        if (nextColumn && nextColumn !== coreColumn) item.column = nextColumn;
        item.attention = swarmAttention;
      }
      return item;
    });
  }

  function counts(items) {
    var agents = 0;
    var teams = [];
    (Array.isArray(items) ? items : []).forEach(function (item) {
      var swarm = item && item.swarm;
      if (!swarm || typeof swarm !== 'object') return;
      var running = Number(swarm.running);
      if (!isFinite(running) || running < 0) running = 0;
      running = Math.floor(running);
      if (running <= 0) return;
      agents += running;
      teams.push({ name: projectName(item), running: running });
    });
    return { agents: agents, teams: teams };
  }

  return { decorate: decorate, counts: counts };
})();
