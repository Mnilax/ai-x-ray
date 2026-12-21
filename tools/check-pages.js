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
  p.setDefaultTimeout(45000)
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
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.locator('#profile')).toBeInViewport()
  await expect(p.locator('#batch span')).toBeVisible()
  await p.click('#commands')
  await p.locator('#cmdItems button').filter({ hasText: 'Find text' }).click()
  await p.fill('#query', 'NL-092')
  await p.press('#query', 'Enter')
  await expect(p.locator('#jump')).toHaveValue('92')
  await p.press('#next', 'Enter')
  await expect(p.locator('#jump')).toHaveValue('93')
  await expect(p.locator('#next')).toBeFocused()
  await p.setViewportSize({ width: 1280, height: 720 })
  console.log('Mobile profile, quick actions, immediate search and keyboard focus passed')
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
  async function drop(names) {
    await p.evaluate(
      (items) => {
        const transfer = new DataTransfer()
        for (const { body, name } of items)
          transfer.items.add(
            new File([Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0))], name, {
              type: name.endsWith('.mp4') ? 'video/mp4' : 'application/json',
            }),
          )
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, cancelable: true }))
      },
      names.map((name) => ({ name: 'drop-' + token + name, body: bytes(name).toString('base64') })),
    )
  }
  await p.selectOption('#samples', { label: 'Orders.xlsx' })
  await expect(p.locator('#filename strong')).toHaveText('Orders.xlsx', { timeout: 30000 })
  await p.fill('#jump', '2001')
  await p.press('#jump', 'Enter')
  await expect(p.locator('tbody th').first()).toHaveText('2001')
  await p.click('#next')
  await expect(p.locator('#sheet')).toHaveValue('1')
  await p.click('#prev')
  await expect(p.locator('#jump')).toHaveValue('2001')
  await drop(['Session.jsonl'])
  await p.click('#toAgents')
  await expect(p.locator('#agents .tools strong')).toHaveText('drop-' + token + 'Session.jsonl')
  await p.click('[data-mode=video]')
  await p.waitForSelector('.frames img')
  await drop(['Signal.mp4', 'Signal.json'])
  await expect(p.locator('#video .tools strong')).toHaveText('drop-' + token + 'Signal.json')
  await expect(p.locator('#video .cap').first()).toContainText('drop-' + token + 'Signal.mp4')
  console.log('Sheet boundary, log routing and paired video drop passed')
  await pick('clip', { ...file('Signal.mp4'), mimeType: 'video/mp4' })
  await expect(p.locator('#video .cap').first()).toHaveText('Source · ' + token + 'Signal.mp4')
  await pick('log', file('Signal.json'))
  await expect(p.locator('#video .tools strong')).toHaveText(token + 'Signal.json')
  await p.waitForFunction(() => document.querySelector('#player').readyState >= 1)
  await p.locator('.calls button').nth(1).click()
  await p.click('[data-frame="2"]')
  await p.waitForFunction(() => document.querySelector('#player').currentTime === 2.25)
  await expect(p.locator('#videoMetrics')).toContainText('62.5%')
  await p.setViewportSize({ width: 360, height: 740 })
  await p.click('.tick.coincident')
  await expect(p.locator('.frameChoices button')).toHaveCount(2)
  await p.click('[data-source-call="0"]')
  await expect(p.locator('#framePreview output')).toHaveText('2s')
  await p.locator('.gapMarker').first().click()
  await expect(p.locator('#player')).toBeInViewport({ ratio: 0.95 })
  await expect(p.locator('#framePreview')).toHaveCount(0)
  await expect(p.locator('#timelineSelection')).toContainText('Unrequested')
  console.log('360 px shared frame selection and gap state passed')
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
  await expect(p.locator('#agents .tools strong')).toHaveText(token + 'Session.jsonl')
  await p.setViewportSize({ width: 305, height: 568 })
  await p.click('#agents [data-metric="failed"]')
  await expect(p.locator('#events [aria-current]')).toBeInViewport()
  await p.fill('#agent-search', '#8')
  await p.click('[data-related]')
  await p.click('#returnResults')
  await expect(p.locator('#agent-search')).toHaveValue('#8')
  await expect(p.locator('#agent-state')).toHaveValue('Failed')
  await expect(p.locator('#record')).toContainText('Result #8')
  await p.click('#commands')
  await p.fill('#demo-search', 'file')
  await p.keyboard.press('Escape')
  await expect(p.locator('#launcher')).not.toBeVisible()
  console.log('Agent filter return and Quick actions at 305 px passed')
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
