import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { extname, resolve } from 'node:path'
import fs from 'node:fs'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.PORT || 46172)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}
http
  .createServer((req, res) => {
    const fail = (code) => {
      res.writeHead(code)
      res.end()
    }
    if (
      !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
      !['GET', 'HEAD'].includes(req.method)
    )
      return fail(403)
    const path = req.url.split('?')[0]
    if (!/^\/[A-Za-z0-9._\/-]*$/.test(path) || path.includes('..')) return fail(404)
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(root)) return fail(404)
    try {
      if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return fail(404)
    } catch {
      return fail(404)
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; media-src blob: data: 'self'; img-src 'self' data: blob:; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Type',
      mime[extname(file)] ||
        (file.endsWith('/LICENSE') ? 'text/plain; charset=utf-8' : 'application/octet-stream'),
    )
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  })
  .listen(port, '127.0.0.1', () => console.log('AI X-Ray   http://127.0.0.1:' + port))
