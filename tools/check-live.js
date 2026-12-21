import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'

// Compare the packaged browser assets byte-for-byte with the running loopback server.
const summary = JSON.parse(fs.readFileSync('evidence/release.json', 'utf8'))
const bytes = fs.readFileSync(summary.archive)
assert.equal(createHash('sha256').update(bytes).digest('hex'), summary.sha256)
const entries = unzipSync(bytes)
assert.equal(Object.keys(entries).length, summary.verifiedEntries)
const origin = 'http://127.0.0.1:46172/'
let count = 0
for (const [path, data] of Object.entries(entries)) {
  if (!path.startsWith('dist/')) continue
  const name = path.slice('dist/'.length)
  assert.ok(/^[A-Za-z0-9._/-]+$/.test(name) && !name.includes('..'))
  const res = await fetch(origin + (name === 'index.html' ? '' : name), {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  assert.equal(res.status, 200, path)
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(data), path)
  count++
}
assert.ok(count > 0)
console.log(origin, 'HTTP 200', summary.version, 'ZIP SHA-256', summary.sha256)
console.log(count, 'static assets served byte-for-byte as packaged.')
