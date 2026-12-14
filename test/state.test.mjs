import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../src/state.js', import.meta.url), 'utf8');
const ctx = vm.createContext({});
const RadarState = vm.runInContext(`${src}\nRadarState`, ctx);
const sync = (s, status, eventKey, extra = {}) => RadarState.reduce(s, { type: 'sync', sessionId: 's1', session: { sessionId: 's1', status, eventKey, ...extra } });

test('watch is idempotent and initial idle is quiet', () => {
  let s = RadarState.create();
  s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', title: 'One', status: 'idle', eventKey: 'old' } });
  s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', title: 'One', status: 'idle', eventKey: 'old' } });
  const m = RadarState.derive(s);
  assert.equal(m.items.length, 1); assert.equal(m.items[0].column, 'idle'); assert.equal(m.items[0].shouldNotify, false);
});

test('pending waits until resolved and maps to needsYou', () => {
  let s = RadarState.create(); s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', status: 'idle' } });
  s = sync(s, 'pending', 'p1', { waitingKind: 'approval' });
  assert.equal(RadarState.derive(s).items[0].column, 'needsYou');
  s = RadarState.reduce(s, { type: 'resolveWaiting', sessionId: 's1' });
  assert.equal(RadarState.derive(s).items[0].column, 'needsYou');
});

test('running takes priority over stale unread result', () => {
  let s = RadarState.create(); s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', status: 'idle' } });
  s = sync(s, 'idle', 'result-1', { hasNewResult: true });
  assert.equal(RadarState.derive(s).items[0].column, 'newResult');
  s = sync(s, 'running', 'round-2');
  const item = RadarState.derive(s).items[0];
  assert.equal(item.column, 'running'); assert.equal(item.attention.running, true); assert.equal(item.shouldNotify, false);
});

test('running to idle without explicit result stays quiet', () => {
  let s = RadarState.create(); s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', status: 'idle' } });
  s = sync(s, 'running', 'run-1'); s = sync(s, 'idle', 'meta-2');
  const item = RadarState.derive(s).items[0]; assert.equal(item.column, 'idle'); assert.equal(item.shouldNotify, false);
});

test('marking an idle read card unread is visible but never re-notifies', () => {
  let s = RadarState.create();
  s = RadarState.reduce(s, { type: 'watch', session: { sessionId: 's1', status: 'idle', eventKey: 'result-1' } });
  s = RadarState.reduce(s, { type: 'mark_read', sessionId: 's1' });
  s = RadarState.reduce(s, { type: 'mark_unread', sessionId: 's1' });
  const item = RadarState.derive(s).items[0];
  assert.equal(item.column, 'newResult');
  assert.equal(item.attention.unread, true);
  assert.equal(item.shouldNotify, false);
});
