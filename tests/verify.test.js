import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectPart, summarize } from '../src/verify.js'
import { openOffice } from '../src/office.js'
import { project } from '../src/cards.js'

test('a same-size edit fails content verification, range gaps and duplicate headers fail', async () => {
  const csv = (s) => openOffice(new TextEncoder().encode(s), 'csv')
  const src = csv('name,number\nAlpha,10')
  const meta = { first: 1, last: 2, index: 0, proof: await src.proof(1, 2) }
  const changed = await inspectPart(csv('name,number\nAlpha,11'), 'csv', meta, 'openai')
  assert.equal(changed.ok, false)
  const valid = await inspectPart(src, 'csv', meta, 'openai')
  const plan = {
    kind: 'rows',
    parts: [meta, { first: 3, last: 3, index: 0, repeatedContextRow: 1 }],
    totals: [3],
  }
  assert.equal(summarize(plan, [valid, valid]).total, 3)
  assert.equal(summarize(plan, [valid, changed]).complete, false)
  plan.parts[1].first = 2
  assert.equal(summarize(plan, [valid, valid]).complete, false)
  plan.parts[1].first = 3
  plan.parts[1].repeatedContextRow = null
  assert.equal(summarize(plan, [valid, valid]).complete, false)
})
test('summary discards filenames, paths, command content and free-form metrics', () => {
  const data = {
    ext: 'secret',
    profile: 'secret',
    name: 'secret',
    count: 'secret',
    requests: 'secret',
    operations: { Read: { attempts: 3, label: 'secret' } },
  }
  for (const mode of ['agents', 'video', 'files'])
    assert.doesNotMatch(JSON.stringify(project(mode, data)), /secret/)
})
