import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const [stateSource, runtimeSource] = await Promise.all([
  readFile(new URL('../src/state.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/runtime.js', import.meta.url), 'utf8'),
])

function make(seed, writes = []) {
  const context = {
    console,
    window: null,
    localStorage: {
      setItem(_key, value) { writes.push(JSON.parse(value)) },
      getItem() { return null },
    },
  }
  context.window = context
  vm.createContext(context)
  const source = runtimeSource.replace('function buildRuntime(ctx)', 'root.__DSH_RADAR_RUNTIME_STORE__ = makeStore; function buildRuntime(ctx)')
  vm.runInContext(`${stateSource}\n${source}`, context)
  return vm.runInContext(`__DSH_RADAR_RUNTIME_STORE__(${JSON.stringify(seed)}, data => { localStorage.setItem('x', JSON.stringify(data)); return true })`, context)
}

test('alias is set, persisted, reloaded, and cleared back to the session title', () => {
  const writes = []
  const state = make({})
  state.actions.watch({ sessionId: 's1', title: 'Original title', status: 'idle' })
  state.actions.setAlias('s1', 'Pinned label')
  assert.equal(state.getSnapshot().idle[0].displayName, 'Pinned label')
  assert.equal(state.getSnapshot().prefs.alias.s1, 'Pinned label')

  const persisted = state._getPersisted()
  assert.equal(persisted.ui.alias.s1, 'Pinned label')
  const reloaded = make(persisted)
  assert.equal(reloaded.getSnapshot().idle[0].displayName, 'Pinned label')

  reloaded.actions.setAlias('s1', '')
  assert.equal(reloaded.getSnapshot().idle[0].displayName, 'Original title')
  assert.equal(reloaded.getSnapshot().prefs.alias.s1, '')
  assert.equal(writes.length, 0)
})

test('unwatch removes alias metadata so a re-added session starts clean', () => {
  const state = make({})
  state.actions.watch({ sessionId: 's1', title: 'Original', status: 'idle' })
  state.actions.setAlias('s1', 'Temporary')
  state.actions.unwatch('s1')
  state.actions.watch({ sessionId: 's1', title: 'Original', status: 'idle' })
  assert.equal(state.getSnapshot().idle[0].displayName, 'Original')
  assert.equal(state.getSnapshot().prefs.alias.s1, undefined)
})
