import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const root = process.argv[2]
const variants = ['buttons-compare-toggle-v11', 'zoom-slider', 'download', 'search-input']
const cli = root && resolve(root, 'plugins/sl-ui-library/scripts/library.mjs')
const invoke = (...args) =>
  JSON.parse(execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' }))
const hash = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const receipts = root ? [] : JSON.parse(fs.readFileSync('evidence/sl-audit.json'))
for (const variant of variants) {
  const dom = 'evidence/' + variant + '.html'
  if (root) {
    const component = invoke('inspect', 'matte-' + variant)
    assert.ok(component.variants.includes(variant))
    const hashes = {}
    for (const file of [
      'index.html',
      'buttons.css',
      'buttons.js',
      'instrument-sans-variable.woff2',
      'OFL.txt',
    ]) {
      const source = invoke('read', variant, file)
      hashes[file] = source.sha256
    }
    const audit = invoke('audit', variant, dom)
    receipts.push({
      version: '1.3.1',
      commit: 'f6e89ed76a2642cd0cb14c914ea5b80cb49ea87c',
      id: component.id,
      variant,
      hashes,
      dom: hash(dom),
      audit,
    })
  }
  const entry = receipts.find((r) => r.variant === variant)
  assert.equal(entry.audit.status, 'source-markers-present')
  for (const [name, sha] of Object.entries(entry.hashes))
    assert.equal(hash('public/sl/' + variant + '/' + name), sha)
  assert.equal(hash(dom), entry.dom)
  console.log(entry.id, entry.variant, entry.audit.status)
}
if (root) fs.writeFileSync('evidence/sl-audit.json', JSON.stringify(receipts, null, 2) + '\n')
