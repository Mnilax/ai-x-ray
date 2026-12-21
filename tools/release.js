import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { join } from 'node:path'
const version = JSON.parse(fs.readFileSync('package.json')).version
const name = 'ai-x-ray-' + version
const hash = (data) => createHash('sha256').update(data).digest('hex')
const files = {}
const entries = fs.readdirSync('dist', { recursive: true }).map((s) => 'dist/' + s.replaceAll('\\', '/'))
for (const path of [...entries, 'tools/server.js', 'README.md', 'SOURCES.md', 'start.cmd'].sort()) {
  if (!fs.statSync(path).isFile()) continue
  files[path] =
    path === 'README.md'
      ? Buffer.from(
          fs
            .readFileSync(path, 'utf8')
            .replace(/^!\[AI X-Ray.*$/m, '')
            .replaceAll('(public/samples/', '(dist/samples/')
            .replace('[evidence](evidence/)', 'the evidence folder'),
        )
      : fs.readFileSync(path)
}
files['package.json'] = Buffer.from(
  JSON.stringify({
    name: 'ai-x-ray',
    private: true,
    version,
    type: 'module',
    scripts: { start: 'node tools/server.js' },
  }),
)
const bytes = zipSync(files, { level: 7, mtime: new Date(2026, 11, 11) })
fs.mkdirSync('release', { recursive: true })
const zip = 'release/' + name + '.zip'
fs.writeFileSync(zip, bytes)
const extracted = unzipSync(fs.readFileSync(zip))
const folder = fs.mkdtempSync('.cache/unpacked-')
for (const [path, data] of Object.entries(files)) {
  assert.equal(hash(data), hash(extracted[path]))
  const dest = join(folder, path)
  fs.mkdirSync(join(dest, '..'), { recursive: true })
  fs.writeFileSync(dest, extracted[path])
}
fs.writeFileSync('.cache/last-unpacked', folder)
const summary = {
  version,
  archive: zip,
  sha256: hash(bytes),
  bytes: bytes.length,
  verifiedEntries: Object.keys(extracted).length,
}
fs.writeFileSync('evidence/release.json', JSON.stringify(summary, null, 2) + '\n')
console.log(summary)
