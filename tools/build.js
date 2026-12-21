import fs from 'node:fs'
import { build } from 'esbuild'
import { resolve } from 'node:path'
if (!fs.existsSync('src/worker.js') || !fs.existsSync('public/sl/LICENSE'))
  throw Error('Run from project root')
const out = resolve('dist')
if (fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink()) throw Error('Use a regular dist folder.')
fs.rmSync(out, { force: true, recursive: true })
fs.cpSync('public', out, { recursive: true })
fs.copyFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm', 'dist/pdfium.wasm')
const ids = ['buttons-compare-toggle-v11', 'zoom-slider', 'download', 'search-input']
let html = fs.readFileSync('index.html', 'utf8')
for (const id of ids) {
  const body = fs
    .readFileSync('public/sl/' + id + '/index.html', 'utf8')
    .match(/<body>([\s\S]*?)<\/body>/)[1]
  html = html.replace('<!--' + id + '-->', body)
}
fs.writeFileSync('dist/index.html', html)
const css = ['styles', 'mvp', 'agents', 'video']
  .map((name) => 'src/' + name + '.css')
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n')
fs.writeFileSync('dist/styles.css', css)
const notices = [
  'saxes 6.0.0 (https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE)\n' +
    fs.readFileSync('tools/saxes-LICENSE', 'utf8'),
  'SL UI Library 1.3.1\n' + fs.readFileSync('public/sl/LICENSE', 'utf8'),
  'Instrument Sans\n' + fs.readFileSync('public/sl/download/OFL.txt', 'utf8'),
]
for (const key of Object.keys(JSON.parse(fs.readFileSync('package-lock.json')).packages)) {
  if (!key || !fs.existsSync(key) || JSON.parse(fs.readFileSync('package-lock.json')).packages[key].dev)
    continue
  for (const file of fs.readdirSync(key).filter((x) => /^licen[sc]e/i.test(x)))
    notices.push(key.slice(13) + ' / ' + file + '\n' + fs.readFileSync(key + '/' + file, 'utf8'))
}
fs.writeFileSync('dist/NOTICES.txt', notices.join('\n\n'))
await build({
  entryPoints: ['src/app.js', 'src/worker.js'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  logLevel: 'info',
})
