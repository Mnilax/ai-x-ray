import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'
const base = 'https://mnilax.github.io/ai-x-ray/'
const assets = JSON.parse(fs.readFileSync('.cache/pages-hashes.json'))
const browser = await chromium.launch({ channel: 'chrome' })
const token = randomUUID()
const bytes = (name) => fs.readFileSync('public/samples/' + name)
try {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const p = await context.newPage()
  p.setDefaultTimeout(18000)
  const errors = [],
    paths = new Set()
  context.on('request', (req) => {
    const url = req.url()
    if (/^(blob|data):/.test(url)) return
    const path = url.slice(base.length) || 'index.html'
    if (
      !url.startsWith(base) ||
      !Object.hasOwn(assets, path) ||
      req.method() !== 'GET' ||
      req.postData() ||
      JSON.stringify(req.headers()).includes(token)
    )
      errors.push('Unexpected request')
    paths.add(path)
  })
  p.on('websocket', () => errors.push('WebSocket'))
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const res = await p.goto(base, { timeout: 45000 })
  assert.equal(res.status(), 200)
  console.log(base, 'HTTP 200', browser.version())
  await p.waitForSelector('.mask')
  async function pick(id, files) {
    const next = p.waitForEvent('filechooser')
    await p.click('#' + id)
    await (await next).setFiles(files)
  }
  const file = (name, buffer = bytes(name)) => ({
    name: token + name,
    buffer,
    mimeType: 'application/octet-stream',
  })
  async function download() {
    const next = p.waitForEvent('download')
    await p.click('.sl-download')
    return fs.readFileSync(await (await next).path())
  }
  await p.click('#twin')
  await expect(p.locator('#filename strong')).toHaveText('Northline-100.pdf')
  await pick('open', file('Northline-101.pdf'))
  await expect(p.locator('#filename strong')).toHaveText(token + 'Northline-101.pdf')
  await p.click('#fix')
  await p.click('#verifyAll')
  await p.waitForSelector('#saveChecks')
  await expect(p.locator('.part.good')).toHaveCount(2)
  assert.ok(unzipSync(await download())['pages-101-101.pdf'])
  await p.click('#close')
  console.log('PDF 100 / 101, two verified parts and downloaded ZIP passed')
  const csv = file('private.csv', Buffer.from('name,number\n' + token + ',123'))
  await pick('batch', [csv, file('Orders.xlsx'), file('Memo.docx'), file('Briefing.pptx')])
  await p.waitForSelector('.batchEntry')
  const summary = await download()
  assert.ok(!summary.includes(token))
  assert.deepEqual(
    JSON.parse(summary).files.map((x) => x.format),
    ['csv', 'xlsx', 'docx', 'pptx'],
  )
  await p.click('#forgetBatch')
  await pick('open', csv)
  await expect(p.locator('#stage')).toContainText(token)
  await p.click('#fix')
  await p.click('#verifyAll')
  await p.waitForSelector('.part.good')
  assert.ok(Object.values(unzipSync(await download())).some((b) => Buffer.from(b).includes(token)))
  await p.click('#close')
  console.log('Batch, redacted JSON, CSV round trip and Office imports passed')
  await p.click('[data-mode=video]')
  await p.waitForSelector('.frames img')
  await pick('clip', { ...file('Signal.mp4'), mimeType: 'video/mp4' })
  await expect(p.locator('#video .cap').first()).toContainText(token)
  await pick('log', file('Signal.json'))
  await expect(p.locator('#video .tools strong')).toContainText(token)
  await p.locator('.calls button').nth(1).click()
  await p.click('[data-frame="2"]')
  await p.waitForFunction(() => document.querySelector('#player').currentTime === 2.25)
  await expect(p.locator('#videoMetrics')).toContainText('62.5%')
  console.log('Video source, imported trace and 2.25 s seek passed')
  await p.click('[data-mode=agents]')
  await p.waitForSelector('#events button')
  await pick(
    'agentFile',
    file(
      'Session.jsonl',
      Buffer.from(bytes('Session.jsonl').toString().replaceAll('src/cart.ts', token)),
    ),
  )
  await expect(p.locator('#agents .tools strong')).toContainText(token)
  await p.click('#summary')
  assert.ok(!(await download()).includes(token))
  await p.click('#close')
  await p.setViewportSize({ width: 320, height: 680 })
  for (const mode of ['files', 'video', 'agents']) {
    await p.click('[data-mode=' + mode + ']')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  console.log('Agent report and 320 px layouts passed')
  assert.deepEqual(errors, [])
  console.log(
    'Browser requests only used GET for',
    paths.size,
    'known static paths. No request bodies, unexpected URLs, WebSockets or console errors.',
  )
  for (const [name, sha] of Object.entries(assets)) {
    const response = await context.request.get(base + name, { timeout: 30000 })
    assert.equal(response.status(), 200, name)
    assert.equal(
      createHash('sha256')
        .update(await response.body())
        .digest('hex'),
      sha,
      name,
    )
  }
  console.log('All', Object.keys(assets).length, 'published assets matched local SHA-256.')
} finally {
  await browser.close()
}
