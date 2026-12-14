import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const stateSource = await readFile(new URL('../src/state.js', import.meta.url), 'utf8')
const swarmSource = await readFile(new URL('../src/swarm.js', import.meta.url), 'utf8')
const feedSource = await readFile(new URL('../src/feed.js', import.meta.url), 'utf8')
const runtimeSource = await readFile(new URL('../src/runtime.js', import.meta.url), 'utf8')

function fixture(seed = {}, writes = [], failWrites = false) {
  const context = {
    console,
    window: null,
    localStorage: {
      setItem(_key, value) {
        writes.push(JSON.parse(value))
        if (failWrites) throw new Error('storage unavailable')
      },
      getItem() { return JSON.stringify(seed) },
    },
  }
  context.window = context
  vm.createContext(context)
  const exposed = runtimeSource.replace('function buildRuntime(ctx)', 'root.testApi = { makeStore, buildRuntime, resolveSessionService }; function buildRuntime(ctx)')
  vm.runInContext(`${stateSource}\n${swarmSource}\n${feedSource}\n${exposed}`, context, { filename: 'swarm-runtime-fixture.js' })
  return context.testApi
}

function makeRuntime(writes = [], failWrites = false) {
  return fixture({
    core: { items: [{ id: 'root', title: 'Root', projectName: 'alpha', status: 'idle', updatedAt: 1 }] },
    ui: { watched: ['root'] },
  }, writes, failWrites).buildRuntime({ get() { return null } })
}

test('session Service resolution reads each getter once and tolerates missing or throwing proxies', () => {
  const { resolveSessionService } = fixture()
  let remoteReads = 0, sessionReads = 0
  const service = {}
  const ctx = { get remote() { remoteReads += 1; return { get session() { sessionReads += 1; return service } } } }
  assert.equal(resolveSessionService(ctx), service)
  assert.equal(remoteReads, 1)
  assert.equal(sessionReads, 1)
  assert.equal(resolveSessionService({}), null)
  assert.equal(resolveSessionService({ get remote() { throw new Error('unavailable') } }), null)
  assert.equal(resolveSessionService({ remote: { get session() { throw new Error('unavailable') } } }), null)
})

test('setSwarm decorates watched items without persistence and deduplicates members', async () => {
  const writes = []
  const { state: store } = makeRuntime(writes)
  assert.equal(store.getSnapshot().counts.agents, 0)
  store.actions.setSwarm({ root: [
    { id: 'child-1', label: 'One', status: 'running' },
    { id: 'child-1', label: 'Duplicate', status: 'running' },
    { id: 'child-2', label: 'Two', status: 'waiting' },
  ] })
  const item = store.getSnapshot().columns.needsYou.find(x => x.sessionId === 'root')
  assert.ok(item)
  assert.equal(item.swarm.running, 1)
  assert.equal(item.swarm.waiting, 1)
  assert.equal(item.swarm.members[0].label, 'One')
  assert.equal(item.shouldNotify, true)
  assert.equal(store.getSnapshot().counts.agents, 1)
  assert.ok(Array.isArray(store.getSnapshot().counts.teams))
  await Promise.resolve()
  assert.equal(writes.length, 0)
})

test('swarm waiting reminder is independently dismissible and re-arms on a new waiting key', () => {
  const { state: store } = makeRuntime()
  store.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'waiting' }] })
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, true)
  store.actions.markRead('root')
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, false)
  store.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'waiting' }, { id: 'runner', label: 'Runner', status: 'running' }] })
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, false)
  store.actions.setSwarm({ root: [{ id: 'child-2', label: 'Child 2', status: 'waiting' }] })
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, true)
})

test('dismiss reminder hides swarm waiting without persistence or marking native unread read', () => {
  const writes = []
  const store = fixture({}, writes).makeStore({ core: { items: [{ id: 'root', title: 'Root', status: 'pending', needsUser: true, eventKey: 'native', unreadCount: 1, updatedAt: 1 }] } }, data => { writes.push(data); return true })
  store.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'waiting' }] })
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, true)
  store.dispatch('DISMISS_REMINDER', { sessionId: 'root' })
  const item = store.getSnapshot().columns.needsYou[0]
  assert.equal(item.shouldNotify, false)
  assert.equal(item.unreadCount, 1)
  assert.equal(writes.length, 0)
  store.actions.setSwarm({ root: [] })
  store.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'waiting' }] })
  assert.equal(store.getSnapshot().columns.needsYou[0].shouldNotify, true)
})

test('high-frequency equivalent swarm snapshots preserve snapshot identity and never write storage', async () => {
  const writes = []
  const { state: store } = makeRuntime(writes)
  let changes = 0
  store.subscribe(() => { changes += 1 })
  const a = { id: 'a', label: 'A', status: 'running' }
  const b = { id: 'b', label: 'B', status: 'waiting' }
  const c = { id: 'c', label: 'C', status: 'idle' }
  store.actions.setSwarm({ root: [a, b], extra: [c] })
  await Promise.resolve()
  const first = store.getSnapshot()
  assert.equal(changes, 1)
  for (let i = 0; i < 1000; i += 1) {
    store.actions.setSwarm(i % 2 ? { root: [{ ...a }, { ...b }], extra: [c] } : { extra: [c], root: [{ ...b }, { ...a }], empty: [] })
    assert.equal(store.getSnapshot(), first)
  }
  await Promise.resolve()
  assert.equal(changes, 1)
  assert.equal(writes.length, 0)
})

test('a collaboration burst publishes the final snapshot and alerts once regardless of store subscriber count', async () => {
  const writes = []
  const runtime = makeRuntime(writes)
  const first = [], second = [], reminders = []
  runtime.state.subscribe(() => first.push(runtime.state.getSnapshot()))
  runtime.state.subscribe(() => second.push(runtime.state.getSnapshot()))
  runtime.subscribeAlerts(alerts => reminders.push(alerts))
  for (let i = 0; i < 100; i += 1) {
    runtime.actions.setSwarm({ root: [{ id: 'child', label: `Child ${i}`, status: 'running' }] })
  }
  runtime.actions.setSwarm({ root: [{ id: 'child', label: 'Final', status: 'waiting' }] })
  const latest = runtime.state.getSnapshot()
  assert.equal(latest.columns.needsYou[0].swarm.members[0].label, 'Final')
  assert.equal(first.length, 0)
  await Promise.resolve()
  assert.deepEqual(first, [latest])
  assert.deepEqual(second, [latest])
  assert.equal(reminders.length, 1)
  assert.equal(reminders[0][0].sessionId, 'root')
  assert.equal(writes.length, 0)
})

test('native feed sync and reminder dismissal still persist; sync subsumes a queued collaboration publish', async () => {
  const writes = []
  const runtime = makeRuntime(writes)
  const reminders = []
  runtime.subscribeAlerts(alerts => reminders.push(alerts))
  runtime.actions.setSwarm({ root: [{ id: 'child', status: 'waiting' }] })
  runtime.feed.sync({ items: [{ id: 'root', displayTitle: 'Native title', updatedAt: 12 }] }, new Map([['root', { pendingInteraction: { key: 'approval' } }]]), { items: [] })
  assert.equal(writes.length, 1)
  assert.equal(writes[0].core.itemsById.root.title, 'Native title')
  assert.equal(writes[0].core.itemsById.root.swarm, undefined)
  assert.equal(reminders.length, 1)
  await Promise.resolve()
  assert.equal(reminders.length, 1)
  runtime.state.dispatch('DISMISS_REMINDER', { sessionId: 'root' })
  assert.equal(writes.length, 2)
  assert.equal(writes[1].core.itemsById.root.reminderConsumed, true)
  assert.equal(runtime.getAlerts().length, 0)
})

test('transient collaboration updates cannot clear a storage failure', async () => {
  const writes = []
  const runtime = makeRuntime(writes, true)
  runtime.actions.setAlias('root', 'New Alias')
  assert.equal(writes.length, 1)
  assert.equal(runtime.state.getSnapshot().storageError, true)
  runtime.actions.setSwarm({ root: [{ id: 'child', status: 'waiting' }] })
  await Promise.resolve()
  assert.equal(writes.length, 1)
  assert.equal(runtime.state.getSnapshot().storageError, true)
})
