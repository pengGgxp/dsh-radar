import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const manifest = JSON.parse(await read('../package.json'))

test('bundle patch and built client register under the public package name', async () => {
  assert.equal(manifest.name, '@pengggxp/dsh-radar')
  const patch = await read(`../${manifest.dsh.bundle.patch}`)
  assert.equal(patch.match(/^[ \t]+name:[ \t]+['"]([^'"\r\n]+)['"][ \t]*$/m)?.[1], manifest.name)

  const modules = []
  const window = { __ModuleLoader__: { load: entry => modules.push(entry) } }
  const client = await read(`../${manifest.exports['./client']}`)
  vm.runInNewContext(client, { window })
  assert.deepEqual(modules.map(entry => entry.id), [manifest.name])
  assert.equal(typeof modules[0].factory, 'function')
})

test('bundle exports localized metadata in English and Chinese', async () => {
  for (const language of ['en', 'zh']) {
    const path = manifest.exports['./locale/*.json'].replace('*', language)
    const { meta } = JSON.parse(await read(`../${path}`))
    assert.ok(meta.title.trim())
    assert.ok(meta.description.trim())
  }
})
