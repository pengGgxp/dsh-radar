import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [stateSource, feedSource] = await Promise.all([
  readFile(resolve(ROOT, 'src/state.js'), 'utf8'),
  readFile(resolve(ROOT, 'src/feed.js'), 'utf8'),
])

function loadAdapters() {
  const context = { console, Map, Promise, Date }
  vm.createContext(context)
  vm.runInContext(`${stateSource}\n${feedSource}`, context, { filename: 'radar-flow-fixture.js' })
  return {
    RadarState: vm.runInContext('RadarState', context),
    RadarFeedAdapter: vm.runInContext('RadarFeedAdapter', context),
  }
}

function statusMap(entries) {
  return new Map(entries.map(([id, value]) => [id, value]))
}

function projectFixtures(RadarFeedAdapter) {
  const workspaces = { items: [{ title: 'payments', sessionIds: ['s-pending', 's-running'] }, { title: 'docs', sessionIds: ['s-result', 's-idle'] }] }
  const rows = {
    's-pending': { id: 's-pending', displayTitle: 'Approval needed', updatedAt: 11 },
    's-running': { id: 's-running', displayTitle: 'Build', running: true, updatedAt: 12 },
    's-result': { id: 's-result', displayTitle: 'Report', updatedAt: 13 },
    's-idle': { id: 's-idle', displayTitle: 'Quiet', updatedAt: 14 },
  }
  const status = statusMap([
    ['s-pending', { pendingInteraction: { key: 'question-1', kind: 'approval' } }],
    ['s-running', { running: true }],
    ['s-result', { completionUnread: true }],
    ['s-idle', {}],
  ])
  return Object.fromEntries(Object.keys(rows).map(id => [id, RadarFeedAdapter.project(id, null, { revision: 7 }, { row: rows[id], sessionStatus: status, workspaces })]))
}

test('RadarFeedAdapter.project maps multi-project statuses and stable event keys', () => {
  const { RadarFeedAdapter } = loadAdapters()
  const items = projectFixtures(RadarFeedAdapter)
  assert.equal(items['s-pending'].project, 'payments')
  assert.equal(items['s-pending'].status, 'pending')
  assert.equal(items['s-pending'].needsUser, true)
  assert.equal(items['s-pending'].eventKey, 'revision:7:pending:question-1')
  assert.equal(items['s-running'].status, 'running')
  assert.equal(items['s-running'].running, true)
  assert.equal(items['s-result'].status, 'idle')
  assert.equal(items['s-result'].hasNewResult, true)
  assert.equal(items['s-result'].eventKey, 'revision:7:completion')
  assert.equal(items['s-idle'].project, 'docs')
  assert.equal(items['s-idle'].hasNewResult, false)
})

test('RadarFeedAdapter output flows through RadarState for approval, result, read, dedup, resume and removal', () => {
  const { RadarFeedAdapter, RadarState } = loadAdapters()
  const projected = projectFixtures(RadarFeedAdapter)
  let state = RadarState.createStore()
  for (const item of Object.values(projected)) state = RadarState.reduce(state, { type: 'watch', session: item, at: 1 })

  const pendingAgain = { ...projected['s-pending'], eventKey: 'revision:8:pending:question-1' }
  const resultAgain = { ...projected['s-result'], eventKey: 'revision:8:completion', hasNewResult: true, unreadCount: 1 }
  const runningAgain = { ...projected['s-running'], eventKey: 'revision:9', running: true }
  state = RadarState.reduce(state, { type: 'sync', sessionId: pendingAgain.id, session: pendingAgain, at: 2 })
  state = RadarState.reduce(state, { type: 'sync', sessionId: resultAgain.id, session: resultAgain, at: 3 })
  state = RadarState.reduce(state, { type: 'sync', sessionId: runningAgain.id, session: runningAgain, at: 4 })

  let model = RadarState.derive(state)
  const byId = id => model.items.find(item => item.sessionId === id)
  assert.equal(byId('s-pending').column, 'needsYou')
  assert.equal(byId('s-pending').attention.pending, true)
  assert.equal(byId('s-result').column, 'newResult')
  assert.equal(byId('s-result').shouldNotify, true)
  assert.equal(byId('s-running').column, 'running')

  state = RadarState.reduce(state, { type: 'sync', sessionId: resultAgain.id, session: resultAgain, at: 5 })
  assert.equal(RadarState.derive(state).items.find(item => item.sessionId === 's-result').shouldNotify, true)
  state = RadarState.reduce(state, { type: 'mark_read', sessionId: 's-result' })
  assert.equal(RadarState.derive(state).items.find(item => item.sessionId === 's-result').column, 'idle')

  const resumed = { ...pendingAgain, status: 'running', running: true, needsUser: false, eventKey: 'revision:10' }
  state = RadarState.reduce(state, { type: 'sync', sessionId: 's-pending', session: resumed, at: 6 })
  const resumedItem = RadarState.derive(state).items.find(item => item.sessionId === 's-pending')
  assert.equal(resumedItem.column, 'running')
  assert.equal(resumedItem.attention.pending, false)

  state = RadarState.reduce(state, { type: 'remove', sessionId: 's-idle' })
  assert.equal(RadarState.derive(state).items.some(item => item.sessionId === 's-idle'), false)
})

test('RadarFeedAdapter.createFeed sync/search keeps catalog separate from watched entries', async () => {
  const { RadarFeedAdapter } = loadAdapters()
  const updates = []
  const feed = RadarFeedAdapter.createFeed({ onUpdate: item => updates.push(item) })
  feed.sync({ items: [{ id: 'one', title: 'First', cwd: '/tmp/alpha', updatedAt: 1 }] })
  const results = await feed.search('first')
  assert.equal(results.length, 1)
  assert.equal(results[0].id, 'one')
  assert.equal(results[0].project, 'alpha')
  assert.equal(results[0].alreadyAdded, false)
  assert.equal(updates.length, 0)
  feed.dispose()
})
