import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../src/swarm.js', import.meta.url), 'utf8');
const ctx = vm.createContext({});
const RadarSwarm = vm.runInContext(`${src}\nRadarSwarm`, ctx);

function item(overrides = {}) {
  return { sessionId: 'root', column: 'newResult', shouldNotify: true,
    unreadCount: 2, attention: { unread: true, running: false, pending: false }, ...overrides };
}

test('decorate is pure, deduplicates members, and counts explicit states', () => {
  const input = [item()];
  const byRoot = { root: [
    { id: 'a', label: 'A', status: 'running' },
    { id: 'a', label: 'duplicate', status: 'waiting' },
    { id: 'b', label: 'B', status: 'waiting' },
    { id: 'c', label: 'C', status: 'idle' },
    { id: 'x', label: 'X', status: 'RUNNING-ish' }
  ] };
  const output = RadarSwarm.decorate(input, byRoot);
  assert.notStrictEqual(output, input);
  assert.notStrictEqual(output[0], input[0]);
  assert.equal(output[0].swarm.running, 1);
  assert.equal(output[0].swarm.waiting, 1);
  assert.deepEqual(structuredClone(output[0].swarm.members), [
    { id: 'a', label: 'A', status: 'running' },
    { id: 'b', label: 'B', status: 'waiting' },
    { id: 'c', label: 'C', status: 'idle' },
    { id: 'x', label: 'X', status: 'unknown' }
  ]);
  assert.equal(output[0].column, 'needsYou');
  assert.equal(output[0].attention.pending, true);
  assert.equal(output[0].shouldNotify, true);
  assert.equal(input[0].column, 'newResult');
  assert.equal(input[0].attention.pending, false);
});

test('running swarm moves a non-needsYou item and suppresses only derived notification', () => {
  const output = RadarSwarm.decorate([item()], {
    root: [{ id: 'child', label: 'Child', status: 'running' }]
  });
  assert.equal(output[0].column, 'running');
  assert.equal(output[0].attention.running, true);
  assert.equal(output[0].attention.unread, false);
  assert.equal(output[0].shouldNotify, false);
});

test('main needsYou wins over swarm running and waiting', () => {
  const output = RadarSwarm.decorate([item({ column: 'needsYou', shouldNotify: true,
    attention: { pending: true, unread: true, running: false } })], {
    root: [
      { id: 'a', label: 'A', status: 'running' },
      { id: 'b', label: 'B', status: 'waiting' }
    ]
  });
  assert.equal(output[0].column, 'needsYou');
  assert.equal(output[0].attention.pending, true);
  assert.equal(output[0].shouldNotify, true);
});

test('empty or unknown roots produce null swarm without false positives', () => {
  const source = [item({ column: 'idle', shouldNotify: false,
    attention: { pending: false, unread: false, running: false } })];
  const output = RadarSwarm.decorate(source, { other: [{ id: 'a', status: 'running' }] });
  assert.equal(output[0].swarm, null);
  assert.equal(output[0].column, 'idle');
  assert.deepEqual(structuredClone(output[0].attention), source[0].attention);
  assert.equal(output[0].shouldNotify, false);
});

test('counts totals running child members and keeps one team per item', () => {
  const input = [
    { sessionId: 'one', projectName: 'same', swarm: { running: 2, waiting: 0, members: [] } },
    { sessionId: 'two', projectName: 'same', swarm: { running: 1, waiting: 1, members: [] } },
    { sessionId: 'quiet', projectName: 'same', swarm: { running: 0, waiting: 3, members: [] } }
  ];
  assert.deepEqual(structuredClone(RadarSwarm.counts(input)), {
    agents: 3,
    teams: [{ name: 'same', running: 2 }, { name: 'same', running: 1 }]
  });
});

test('decorate preserves core running when no child swarm exists', () => {
  const source = [item({ column: 'running', shouldNotify: false,
    attention: { pending: false, unread: false, running: true } })];
  const output = RadarSwarm.decorate(source, { root: [] })[0];
  assert.equal(output.swarm, null);
  assert.equal(output.column, 'running');
  assert.equal(output.attention.running, true);
  assert.equal(output.shouldNotify, false);
});

test('decorate recovers from child running using the original core item', () => {
  const source = [item()];
  const running = RadarSwarm.decorate(source, { root: [{ id: 'a', status: 'running' }] })[0];
  assert.equal(running.column, 'running');
  const recovered = RadarSwarm.decorate(source, { root: [] })[0];
  assert.equal(recovered.swarm, null);
  assert.equal(recovered.column, 'newResult');
  assert.equal(recovered.attention.running, false);
  assert.equal(recovered.shouldNotify, true);
});

test('swarm activity preserves parent error and offline attention', () => {
  for (const detail of ['error', 'offline']) {
    const source = [item({ column: 'needsYou', shouldNotify: true,
      attention: { pending: false, error: detail === 'error', offline: detail === 'offline', running: false, idle: false } })];
    const output = RadarSwarm.decorate(source, { root: [
      { id: 'child', label: 'Child', status: 'running' },
      { id: 'waiting', label: 'Waiting', status: 'waiting' }
    ] })[0];
    assert.equal(output.column, 'needsYou');
    assert.equal(output.attention.pending, false);
    assert.equal(output.attention.error, detail === 'error');
    assert.equal(output.attention.offline, detail === 'offline');
    assert.equal(output.attention.idle, false);
    assert.equal(output.shouldNotify, true);
  }
});

test('no child members leaves core attention unchanged', () => {
  const source = [item({ column: 'needsYou', attention: {
    pending: false, error: true, offline: false, running: false, idle: true
  } })];
  const output = RadarSwarm.decorate(source, { root: [] })[0];
  assert.equal(output.column, 'needsYou');
  assert.deepEqual(structuredClone(output.attention), source[0].attention);
});
