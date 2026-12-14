import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const [stateSource, swarmSource, feedSource, runtimeSource] = await Promise.all([
  readFile(new URL('../src/state.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/swarm.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/feed.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/runtime.js', import.meta.url), 'utf8'),
])

function makeRuntime() {
  const context = { console, Date, Map, Promise, window: null,
    localStorage: { getItem() { return null }, setItem() {} } }
  context.window = context
  vm.createContext(context)
  const exposed = runtimeSource.replace('function buildRuntime(ctx)', 'root.__DSH_RADAR_BUILD_RUNTIME__ = buildRuntime; function buildRuntime(ctx)')
  vm.runInContext(`${stateSource}\n${swarmSource}\n${feedSource}\n${exposed}`, context)
  return vm.runInContext('__DSH_RADAR_BUILD_RUNTIME__({ get() { return null } })', context)
}

function sync(runtime, status) {
  runtime.feed.sync({ items: [{ id: 'root', displayTitle: 'Root', cwd: '/tmp/project', updatedAt: 12 }] }, new Map([['root', status]]), { items: [] })
}
function alerts(runtime) { return runtime.getAlerts() }

// 10=(running:true,completionUnread:false), 01=(false,true), 00=(false,false), 11=(true,true).
test('normal feed.sync → addSession: 10→01 notifies once; duplicate 01 is stable', () => {
  const runtime = makeRuntime()
  sync(runtime, { running: true, completionUnread: false })
  assert.equal(runtime.addSession('root'), true)
  assert.equal(runtime.state.getSnapshot().counts.running, 1)
  assert.equal(alerts(runtime).length, 0)
  sync(runtime, { running: false, completionUnread: true })
  assert.equal(runtime.state.getSnapshot().counts.newResult, 1)
  assert.equal(alerts(runtime).length, 1)
  assert.equal(alerts(runtime)[0].shouldNotify, true)
  sync(runtime, { running: false, completionUnread: true })
  assert.equal(alerts(runtime).length, 1)
})

test('after markRead, 10→00 metadata transition is quiet; new 01 re-alerts', () => {
  const runtime = makeRuntime()
  sync(runtime, { running: true, completionUnread: false })
  runtime.addSession('root')
  sync(runtime, { running: false, completionUnread: true })
  assert.equal(alerts(runtime).length, 1)
  runtime.actions.markRead('root')
  assert.equal(alerts(runtime).length, 0)
  sync(runtime, { running: true, completionUnread: false })
  assert.equal(alerts(runtime).length, 0)
  sync(runtime, { running: false, completionUnread: false })
  assert.equal(alerts(runtime).length, 0)
  sync(runtime, { running: false, completionUnread: true })
  assert.equal(runtime.state.getSnapshot().counts.newResult, 1)
  assert.equal(alerts(runtime).length, 1)
})

test('child execution pause/release does not erase parent unread; releasing without parent update leaves result alert', () => {
  const runtime = makeRuntime()
  sync(runtime, { running: false, completionUnread: true })
  runtime.addSession('root')
  assert.equal(alerts(runtime).length, 1)
  runtime.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'running' }] })
  assert.equal(runtime.state.getSnapshot().counts.agents, 1)
  assert.equal(alerts(runtime).length, 0)
  runtime.actions.setSwarm({ root: [{ id: 'child', label: 'Child', status: 'idle' }] })
  assert.equal(runtime.state.getSnapshot().counts.agents, 0)
  assert.equal(runtime.state.getSnapshot().counts.newResult, 1)
  assert.equal(alerts(runtime).length, 1)
})
