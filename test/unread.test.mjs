import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../src/state.js', import.meta.url), 'utf8');
const feedSrc = fs.readFileSync(new URL('../src/feed.js', import.meta.url), 'utf8');
const ctx = vm.createContext({ Map });
const { RadarState, RadarFeedAdapter } = vm.runInContext(`${src}\n${feedSrc}\n({RadarState,RadarFeedAdapter})`, ctx);

function sync(state, session) {
  const { status, completionUnread = false, ...row } = session;
  const projected = RadarFeedAdapter.project('s1', null, null, {
    row: { id: 's1', ...row }, sessionStatus: new Map([['s1', { running: status === 'running', completionUnread }]])
  });
  return RadarState.reduce(state, { type: 'sync', sessionId: 's1', session: projected });
}
function model(state) { return RadarState.derive(state).items[0]; }

function setup(session = {}) {
  let state = RadarState.create();
  state = RadarState.reduce(state, { type: 'watch', session: { sessionId: 's1', status: 'idle', updatedAt: 12, ...session } });
  return state;
}

test('same updatedAt does not retrigger metadata-only changes, but explicit completion does', () => {
  let state = setup();
  state = sync(state, { sessionId: 's1', status: 'running', updatedAt: 12 });
  state = sync(state, { sessionId: 's1', status: 'idle', updatedAt: 12, completionUnread: true });
  const first = model(state);
  assert.equal(first.column, 'newResult');
  assert.equal(first.shouldNotify, true);
  state = RadarState.reduce(state, { type: 'dismiss_reminder', sessionId: 's1' });
  state = sync(state, { sessionId: 's1', status: 'idle', updatedAt: 12, completionUnread: true, title: 'renamed' });
  const repeat = model(state);
  assert.equal(repeat.column, 'newResult');
  assert.equal(repeat.shouldNotify, false);
});

test('read/hidden then a later completion edge is unread again', () => {
  let state = setup();
  state = sync(state, { sessionId: 's1', status: 'running', updatedAt: 12 });
  state = sync(state, { sessionId: 's1', status: 'idle', updatedAt: 12, completionUnread: true });
  state = RadarState.reduce(state, { type: 'mark_read', sessionId: 's1' });
  assert.equal(model(state).column, 'idle');
  state = sync(state, { sessionId: 's1', status: 'running', updatedAt: 12, completionUnread: false });
  state = sync(state, { sessionId: 's1', status: 'idle', updatedAt: 12, completionUnread: true });
  assert.equal(model(state).column, 'newResult');
  assert.equal(model(state).shouldNotify, true);
});

test('completion unread arriving while running is released when runner stops', () => {
  let state = setup();
  state = sync(state, { sessionId: 's1', status: 'running', updatedAt: 12, completionUnread: true });
  assert.equal(model(state).column, 'running');
  state = sync(state, { sessionId: 's1', status: 'idle', updatedAt: 12, completionUnread: true });
  assert.equal(model(state).column, 'newResult');
  assert.equal(model(state).shouldNotify, true);
});

test('no timestamp still honors explicit completion, while idle metadata stays quiet', () => {
  let state = setup({ updatedAt: undefined });
  state = sync(state, { sessionId: 's1', status: 'running' });
  state = sync(state, { sessionId: 's1', status: 'idle', title: 'metadata only' });
  assert.equal(model(state).column, 'idle');
  state = sync(state, { sessionId: 's1', status: 'idle', completionUnread: true });
  assert.equal(model(state).column, 'newResult');
  assert.equal(model(state).shouldNotify, true);
});

test('late unread after idle is a new episode even with unchanged updatedAt', () => {
  let state = setup();
  for (const action of ['mark_read', 'dismiss_reminder']) {
    state = sync(state, { status: 'running', updatedAt: 12 });
    state = sync(state, { status: 'idle', updatedAt: 12 });
    assert.equal(model(state).shouldNotify, false);
    state = sync(state, { status: 'idle', updatedAt: 12, completionUnread: true });
    assert.equal(model(state).column, 'newResult');
    assert.equal(model(state).shouldNotify, true);
    state = RadarState.reduce(state, { type: action, sessionId: 's1' });
  }
});

test('read episode stays read across repeated unread snapshots and metadata changes', () => {
  let state = setup();
  state = sync(state, { status: 'running', updatedAt: 12 });
  state = sync(state, { status: 'idle', updatedAt: 12, completionUnread: true });
  state = RadarState.reduce(state, { type: 'mark_read', sessionId: 's1' });
  for (const updatedAt of [12, 13, 14]) {
    state = sync(state, { status: 'idle', updatedAt, completionUnread: true });
    assert.equal(model(state).column, 'idle');
    assert.equal(model(state).shouldNotify, false);
  }
});
