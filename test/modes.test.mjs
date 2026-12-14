import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const stateSource = await readFile(new URL('../src/state.js', import.meta.url), 'utf8')
const runtimeSource = await readFile(new URL('../src/runtime.js', import.meta.url), 'utf8')

function store(seed, writes) {
  const context = { console, window: null, localStorage: { setItem(_key, value) { writes.push(JSON.parse(value)) }, getItem() { return null } } }
  context.window = context
  vm.createContext(context)
  const testRuntimeSource = runtimeSource.replace('function buildRuntime(ctx)', 'root.__DSH_RADAR_RUNTIME_STORE__ = makeStore; function buildRuntime(ctx)')
  vm.runInContext(`${stateSource}\n${testRuntimeSource}`, context)
  return vm.runInContext(`__DSH_RADAR_RUNTIME_STORE__(${JSON.stringify(seed)}, data => { localStorage.setItem('x', JSON.stringify(data)); return true })`, context)
}

test('new stores default to radar and support all view modes', () => {
  const writes = []
  const state = store({}, writes)
  assert.equal(state.getSnapshot().viewMode, 'radar')
  for (const mode of ['matrix', 'board', 'list', 'radar']) {
    state.actions.setViewMode(mode)
    assert.equal(state.getSnapshot().viewMode, mode)
  }
  state.actions.setViewMode('invalid')
  assert.equal(state.getSnapshot().viewMode, 'radar')
})

test('mini is independent and persisted as boolean', () => {
  const writes = []
  const state = store({}, writes)
  assert.equal(state.getSnapshot().mini, false)
  state.actions.setMini(true)
  assert.equal(state.getSnapshot().mini, true)
  assert.equal(writes.at(-1).ui.mini, true)
  state.actions.setMini(false)
  assert.equal(state.getSnapshot().mini, false)
  assert.equal(writes.at(-1).ui.mini, false)
})

test('legacy explicit view mode survives normalization', () => {
  const state = store({ ui: { viewMode: 'list', mini: true } }, [])
  assert.equal(state.getSnapshot().viewMode, 'list')
  assert.equal(state.getSnapshot().mini, true)
})
