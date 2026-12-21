import fs from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Stage only the browser runtime. Exclude source, CLI examples and internal files.
fs.mkdirSync('.cache', { recursive: true })
const folder = fs.mkdtempSync('.cache/pages-')
const assets = [
  'index.html',
  'app.js',
  'worker.js',
  'styles.css',
  'mark.svg',
  'pdfium.wasm',
  'NOTICES.txt',
  'sl/LICENSE',
]
for (const name of [
  'Signal.json',
  'Signal.mp4',
  'Northline-100.pdf',
  'Northline-101.pdf',
  'Orders.csv',
  'Orders.xlsx',
  'Briefing.pptx',
  'Memo.docx',
  'Session.jsonl',
])
  assets.push('samples/' + name)
for (const control of ['buttons-compare-toggle-v11', 'zoom-slider', 'download', 'search-input'])
  for (const file of ['buttons.css', 'buttons.js', 'instrument-sans-variable.woff2', 'OFL.txt'])
    assets.push('sl/' + control + '/' + file)
const hashes = {}
for (const path of assets) {
  const bytes = fs.readFileSync(join('dist', path))
  const target = join(folder, path)
  fs.mkdirSync(join(target, '..'), { recursive: true })
  fs.writeFileSync(target, bytes)
  hashes[path] = createHash('sha256').update(bytes).digest('hex')
}
fs.writeFileSync(join(folder, '.nojekyll'), '')
fs.writeFileSync('.cache/pages-path', folder)
fs.writeFileSync('.cache/pages-hashes.json', JSON.stringify(hashes))
console.log(folder, assets.length, 'static resources')
