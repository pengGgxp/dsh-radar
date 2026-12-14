import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = await readFile(resolve(ROOT, 'src/feed.js'), 'utf8')
function load() {
  const context = { console, Promise, Map, Symbol, AbortController, JSON, String, Number, Object, Array }
  vm.createContext(context)
  vm.runInContext(source, context)
  return vm.runInContext('RadarFeedAdapter', context)
}

test('projectSwarm does not apply parent timing to catalog children', () => {
  const Feed = load()
  const value = Feed.projectSwarm('root', {
    values: {
      subagentCatalog: { members: [
        { id: 'a', label: 'Active child' },
        { id: 'b', label: 'Waiting child' },
        { id: 'c', label: 'Completed child', status: 'completed' },
      ] },
      subagentTiming: { active: { since: 10, through: null } },
    },
  })
  assert.deepEqual(JSON.parse(JSON.stringify(value.members)), [
    { id: 'a', label: 'Active child', status: 'unknown' },
    { id: 'b', label: 'Waiting child', status: 'unknown' },
    { id: 'c', label: 'Completed child', status: 'done' },
  ])
})

test('projectSwarm reports unknown when no trustworthy liveness evidence exists', () => {
  const Feed = load()
  const value = Feed.projectSwarm('root', { values: { subagentCatalog: { members: [{ id: 'cold', label: 'Cold' }] } } })
  assert.deepEqual(JSON.parse(JSON.stringify(value)), { rootId: 'root', members: [{ id: 'cold', label: 'Cold', status: 'unknown' }] })
})

test('legacy subscription does not open child streams when native status is known', async () => {
  const Feed = load()
  const calls = []
  const aborts = []
  const session = {
    projections: async request => request.sessionId === 'root'
      ? ({ kind: 'sequenced', asOfSeq: 1, values: { subagentCatalog: { members: [{ id: 'child', label: 'A', mode: 'continuable' }] }, subagentTiming: { active: { since: 1, through: 2 } } } })
      : ({ kind: 'sequenced', asOfSeq: 3, values: { subagentTiming: { lastTurnCompleted: true } } }),
    observeProjections: async request => {
      return { async *[Symbol.asyncIterator]() {
        calls.push(`stream:${request.sessionId}`)
        try {
          yield { type: 'ready' }
          if (request.sessionId === 'child') {
            yield { type: 'projection', seq: 4, changes: [{ key: 'subagentTiming', val: { active: { since: 4, through: 5 } } }] }
            yield { type: 'projection', seq: 3, changes: [{ key: 'subagentTiming', val: { lastTurnCompleted: true } }] }
          }
        } finally { aborts.push(request.sessionId) }
      } }
    },
  }
  const snapshots = []
  const subscription = Feed.createSwarmSubscription({ session, watched: ['root'], sessionStatus: new Map([['child', { running: false }]]), onSwarm: value => snapshots.push(JSON.parse(JSON.stringify(value))) })
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(calls, ['stream:root'])
  assert.deepEqual(snapshots.at(-1), { root: [{ id: 'child', label: 'A', status: 'idle' }] })
  subscription.dispose()
  assert.deepEqual(aborts, ['root'])
})

test('child deltas reject stale sequences and stream end clears active without external status', async () => {
  const Feed = load()
  const snapshots = []
  let release
  const session = {
    projections: async request => request.sessionId === 'root'
      ? ({ kind: 'sequenced', asOfSeq: 5, values: { subagentCatalog: { members: [{ id: 'child', label: 'A', mode: 'continuable' }] } } })
      : ({ kind: 'sequenced', asOfSeq: 10, values: { subagentTiming: { active: { since: 1, through: 2 } } } }),
    observeProjections: async request => ({ async *[Symbol.asyncIterator]() {
      yield { type: 'ready' }
      if (request.sessionId === 'child') {
        yield { type: 'projection', seq: 12, changes: [{ key: 'subagentTiming', val: { active: { since: 3, through: 4 } } }] }
        yield { type: 'projection', seq: 11, changes: [{ key: 'subagentTiming', val: { lastTurnCompleted: true } }] }
        await new Promise(resolve => { release = resolve })
      }
    } }),
  }
  const subscription = Feed.createSwarmSubscription({ session, watched: ['root'], onSwarm: value => snapshots.push(JSON.parse(JSON.stringify(value))) })
  await new Promise(resolve => setTimeout(resolve, 0)); await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(snapshots.at(-1).root[0].status, 'running')
  release()
  await new Promise(resolve => setTimeout(resolve, 0)); await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(snapshots.at(-1).root[0].status, 'unknown')
  subscription.dispose()
})

test('updateStatus rebuilds only affected rows and remains callable after unrelated updates', async () => {
  const Feed = load(); const snapshots = []
  const session = { projections: async () => ({ values: { subagentCatalog: { members: [{ id: 'child', label: 'A' }] } } }), observeProjections: async () => ({ async *[Symbol.asyncIterator]() { yield { type: 'ready' } } }) }
  const sub = Feed.createSwarmSubscription({ session, watched: ['root'], onSwarm: value => snapshots.push(JSON.parse(JSON.stringify(value))) })
  await new Promise(resolve => setTimeout(resolve, 0));
  sub.updateStatus(new Map([['other', { running: true }]]))
  assert.equal(snapshots.length, 1)
  sub.dispose()
})

test('native feed reuses the host snapshot and bounds cold reads under sustained unrelated deltas', async () => {
  const Feed = load(), reads = [], emitted = []
  const history = Array.from({ length: 100 }, (_, i) => ({ id: `historical-${i}`, mode: 'continuable' }))
  const active = [{ id: 'active', mode: 'continuable', label: 'Active child' }, ...history]
  const b = [{ id: 'b-child', label: 'Other child', mode: 'continuable' }]
  const activeTiming = { active: { since: 10, through: 20 } }
  const knownRunning = new Map([['active', { running: true }]])
  const original = { projectionsBySession: {
    a: { values: { subagentCatalog: active }, state: 'idle' },
    b: { values: { subagentCatalog: b }, state: 'idle' },
    active: { values: { subagentTiming: activeTiming }, state: 'idle' },
  } }
  let swarm, currentWatched = ['b', 'a'], currentStatus = knownRunning, currentList = { projectionsBySession: {} }
  const feed = Feed.createFeed({ sessions: { refreshProjections(root) {
    reads.push(root)
    // The host may synchronously notify useSessions while starting the read.
    swarm.sync(currentWatched, { projectionsBySession: { ...currentList.projectionsBySession, [root]: { values: {}, state: 'loading' } } }, currentStatus)
  } } })
  swarm = Feed.createNativeSwarm({ refreshProjections: feed.refreshProjections, onSwarm: value => emitted.push(value) })
  swarm.sync(['a', 'b'], currentList, knownRunning)
  currentList = original
  swarm.sync(['a', 'b'], currentList, knownRunning)
  for (let seq = 0; seq < 250; seq++) {
    const status = new Map([['active', { running: true }], ['unrelated', { running: !!(seq % 2) }]])
    swarm.sync(['b', 'a', 'a'], { projectionsBySession: {
      ...original.projectionsBySession,
      active: { values: { subagentTiming: { active: { since: 10, through: seq + 20 } }, tokenUsage: seq }, state: 'idle' },
      unrelated: { values: { assistantMessage: seq }, state: 'ready' },
    } }, status)
  }
  assert.deepEqual(reads, ['a', 'b'])
  assert.equal(emitted.length, 1)
  assert.equal(emitted[0].a.length, 101)
  assert.equal(emitted[0].a[0].status, 'running')
  assert.equal(emitted[0].a[1].status, 'unknown')
  assert.equal(emitted[0].b[0].status, 'unknown')

  currentWatched = ['a', 'b', 'new']
  currentStatus = new Map([['active', { running: false, pendingInteraction: { kind: 'approval' } }]])
  swarm.sync(currentWatched, original, currentStatus)
  assert.equal(emitted.length, 2)
  assert.equal(emitted[1].a[0].status, 'waiting')
  assert.equal(emitted[1].a[1], emitted[0].a[1])
  assert.equal(emitted[1].b, emitted[0].b)
  assert.deepEqual(reads, ['a', 'b', 'new'])
  swarm.sync(['a', 'new'], original, new Map([['active', { running: false }]]))
  assert.equal(emitted.length, 3)
  assert.equal(emitted[2].b, undefined)
  assert.equal(emitted[2].a[0].status, 'idle')
  swarm.dispose()
})

test('native feed does not cold-read a catalog already supplied by the host', () => {
  const Feed = load(), reads = [], emitted = []
  const swarm = Feed.createNativeSwarm({ refreshProjections: id => reads.push(id), onSwarm: value => emitted.push(value) })
  const list = { projectionsBySession: { warm: { values: { subagentCatalog: [{ id: 'child' }] }, state: 'idle' } } }
  swarm.sync(['warm'], list, new Map())
  assert.deepEqual(reads, [])
  assert.equal(emitted.length, 1)
  swarm.sync(['warm'], { projectionsBySession: { warm: { values: {}, state: 'loading' } } }, new Map())
  assert.deepEqual(reads, ['warm'])
  assert.equal(emitted.length, 1)
  swarm.dispose()
})

test('native open-turn history and synthetic list rows do not assert child activity', () => {
  const Feed = load(), emitted = []
  const swarm = Feed.createNativeSwarm({ refreshProjections: () => {}, onSwarm: value => emitted.push(value) })
  const list = { projectionsBySession: {
    root: { values: { subagentCatalog: [{ id: 'child' }] } },
    child: { values: { subagentTiming: { active: { since: 1, through: 2 } } }, state: 'ready' },
  }, byId: { child: { id: 'child', running: true } } }
  swarm.sync(['root'], list, new Map())
  assert.equal(emitted[0].root[0].status, 'unknown')
  swarm.sync(['root'], list, new Map([['child', { running: true }]]))
  assert.equal(emitted[1].root[0].status, 'running')
  swarm.sync(['root'], list, new Map([['child', { running: false, completionFailed: true }]]))
  assert.equal(emitted[2].root[0].status, 'error')
  swarm.sync(['root'], { projectionsBySession: { root: { values: {}, state: 'loading' } } }, new Map())
  assert.equal(emitted[3].root[0].status, 'unknown')
  swarm.sync(['root'], { projectionsBySession: { root: { values: { subagentCatalog: [] }, state: 'ready' } } }, new Map())
  assert.equal(Object.keys(emitted[4]).length, 0)
  swarm.dispose()
})

test('legacy fallback keeps other watched roots and avoids observing quiescent history', async () => {
  const Feed = load(), reads = [], streams = [], late = []
  let resolveNew
  const session = {
    projections: async ({ sessionId }) => {
      reads.push(sessionId)
      if (sessionId === 'new') return new Promise(resolve => { resolveNew = resolve })
      if (sessionId === 'root') return { values: { subagentCatalog: [{ id: 'cold' }, { id: 'external', mode: 'external' }] } }
      return { values: { subagentTiming: { lastTurnCompleted: true } } }
    },
    observeProjections: async ({ sessionId }, signal) => ({ async *[Symbol.asyncIterator]() {
      streams.push(sessionId)
      yield { type: 'projection', seq: 10, changes: [{ key: 'subagentTiming', val: { active: true } }] }
      signal.addEventListener('abort', () => late.push(sessionId))
    } }),
  }
  const emitted = [], sub = Feed.createSwarmSubscription({ session, watched: ['root'], onSwarm: value => emitted.push(value) })
  await new Promise(resolve => setTimeout(resolve, 0))
  const original = emitted.at(-1).root
  assert.deepEqual(reads, ['root', 'cold'])
  assert.deepEqual(streams, ['root'])
  assert.equal(original[0].status, 'idle')
  sub.updateWatched(['new', 'root'])
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(emitted.at(-1).root, original)
  sub.updateWatched(['root'])
  resolveNew({ values: { subagentCatalog: [{ id: 'must-not-appear' }] } })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(emitted.at(-1).new, undefined)
  assert.equal(emitted.at(-1).root, original)
  assert.deepEqual(reads, ['root', 'cold', 'new'])
  assert.deepEqual(late, ['new'])
  sub.dispose()
  assert.deepEqual(late, ['new', 'root'])
})
