import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../src/position.js', import.meta.url), 'utf8')
const context = vm.createContext({})
const RadarPosition = vm.runInContext(`${source}\nRadarPosition`, context)
const point = value => ({ x: value.x, y: value.y })

test('clamp keeps a normal capsule inside the 12px viewport inset', () => {
  assert.deepEqual(point(RadarPosition.clamp(0, 999, 100, 80, 1000, 800)), { x: 12, y: 708 })
  assert.deepEqual(point(RadarPosition.clamp(500, 300, 100, 80, 1000, 800)), { x: 500, y: 300 })
})

test('clamp handles narrow and smaller-than-capsule viewports without inverted ranges', () => {
  assert.deepEqual(point(RadarPosition.clamp(99, 99, 100, 40, 110, 50)), { x: 10, y: 10 })
  assert.deepEqual(point(RadarPosition.clamp(99, 99, 100, 40, 80, 30)), { x: 0, y: 0 })
})

test('clamp normalizes invalid geometry values', () => {
  assert.deepEqual(point(RadarPosition.clamp(NaN, Infinity, 'bad', -2, 100, 100)), { x: 12, y: 12 })
  assert.deepEqual(point(RadarPosition.clamp(-Infinity, -Infinity, 20, 20, 0, 0)), { x: 0, y: 0 })
})

test('moved uses a five-pixel Euclidean threshold', () => {
  assert.equal(RadarPosition.moved(3, 4), true)
  assert.equal(RadarPosition.moved(5, 0), true)
  assert.equal(RadarPosition.moved(4.99, 0), false)
  assert.equal(RadarPosition.moved('bad', null), false)
})
