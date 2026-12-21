import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFileSync as file, writeFileSync as write } from 'node:fs'
import { unzipSync } from 'fflate'
import { openPDF } from '../src/pdf.js'
import { openOffice } from '../src/office.js'
const pdf = (b) => openPDF(b, file('node_modules/@embedpdf/pdfium/dist/pdfium.wasm'))
const selector = (p, id) => p.locator('#' + id)
const click = (p, id) => selector(p, id).click({ timeout: 5000 })
const mode = (p, name) => p.click('[data-mode="' + name + '"]')
const shot = async (p, id) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'evidence/' + id + '.png', fullPage: true, animations: 'disabled' })
}
const clean = new Map()
test.beforeEach(async ({ page: p, context: c }) => {
  const risks = []
  clean.set(p, risks)
  p.on('console', (e) => {
    if (e.type() === 'error') risks.push(e.text())
  })
  p.on('pageerror', (e) => risks.push(e.message))
  c.on('request', (r) => {
    const u = r.url()
    if (
      !/^(blob:|data:|http:\/\/127\.0\.0\.1:46173\/(?:$|styles\.css$|app\.js$|worker\.js$|pdfium\.wasm$|mark\.svg$|sl\/[\w./-]+$|samples\/[\w.-]+$))/.test(
        u,
      ) ||
      r.method() !== 'GET' ||
      r.postData()
    )
      risks.push(r.method() + ' ' + u.slice(0, 200))
  })
  await p.goto('/')
  await expect(p.locator('.mask')).toBeVisible()
})
test.afterEach(async ({ page: p }) => {
  expect(clean.get(p)).toEqual([])
  clean.delete(p)
})
async function upload(p, id, f) {
  const wait = p.waitForEvent('filechooser')
  await click(p, id)
  const chooser = await wait
  expect(await chooser.element().evaluate((el) => el.isConnected)).toBe(true)
  await chooser.setFiles(f)
  await expect(p.locator('#local-file')).toHaveCount(0)
}
async function download(p) {
  const wait = p.waitForEvent('download', { timeout: 6000 })
  await p.click('.sl-download')
  const d = await wait
  const result = file(await d.path())
  await click(p, 'close')
  return result
}
async function pack(p) {
  await click(p, 'fix')
  await expect(p.locator('#modal')).toBeVisible()
  return unzipSync(await download(p))
}
const sample = async (p, n) => {
  await p.selectOption('#samples', { label: n })
  await expect(p.locator('#filename strong')).toHaveText(n)
}
test('keyboard, SL controllers, optical wipe, 100 / 101, real ZIP, re-open both PDF parts', async ({
  page: p,
}) => {
  await shot(p, 'files')
  for (const [id, sel] of [
    ['buttons-compare-toggle-v11', '.sl-component'],
    ['zoom-slider', '.sl-slider'],
  ])
    write('evidence/' + id + '.html', await p.locator(sel).evaluate((el) => el.outerHTML))
  await p.focus('#next-zoom')
  await p.keyboard.press('ArrowRight')
  await expect(p.locator('.slider-header output')).toHaveText('105%')
  await p.keyboard.press('ArrowLeft')
  await p.locator('.motion-button').press('Enter')
  await p.locator('#wipe').press('ArrowRight')
  expect(await p.locator('.over').evaluate((el) => el.style.getPropertyValue('--wipe'))).toBe('51%')
  await p.locator('.motion-button').press('Space')
  await click(p, 'expand')
  await p.keyboard.press('Escape')
  await p.locator('#stage').press('ArrowRight')
  await expect(p.locator('#jump')).toHaveValue('2')
  await p.click('.issue')
  await expect(p.locator('#jump')).toHaveValue('1')
  await p.click('.mask')
  await p.keyboard.press('Escape')
  await click(p, 'twin')
  await expect(p.locator('#filename strong')).toHaveText('Northline-100.pdf')
  await expect(p.locator('.mask')).toHaveCount(0)
  await click(p, 'twin')
  await expect(p.locator('.mask')).toHaveCount(1)
  await p.selectOption('#profile', 'openai')
  await expect(p.locator('.mask')).toHaveCount(0)
  await p.selectOption('#profile', 'claude')
  await click(p, 'fix')
  await expect(p.locator('.part')).toHaveCount(2)
  write('evidence/download.html', await p.locator('.sl-download').evaluate((el) => el.outerHTML))
  await shot(p, 'fix')
  const zip = unzipSync(await download(p))
  const map = JSON.parse(new TextDecoder().decode(zip['report.json']))
  expect(map.parts[1].first).toBe(101)
  expect(zip['page-1.png'].length).toBeGreaterThan(10000)
  for (const [name, n] of [
    ['pages-1-100.pdf', 100],
    ['pages-101-101.pdf', 1],
  ]) {
    const doc = await pdf(zip[name])
    expect(doc.units.length).toBe(n)
    await click(p, 'again')
    await p.getByText(name, { exact: false }).first().click()
    await expect(p.locator('#filename strong')).toHaveText(name)
    await expect(p.locator('.assessment')).toContainText('No flagged losses')
  }
  await upload(p, 'open', {
    name: 'saved.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(zip['pages-1-100.pdf']),
  })
  await expect(p.locator('#filename strong')).toHaveText('saved.pdf')
  await expect(p.locator('.paper img').first()).toBeVisible()
})
test('actual PPTX / DOCX image export, chart data, preview PDF feedback', async ({ page: p }) => {
  await p.selectOption('#profile', 'openai')
  await upload(p, 'open', 'public/samples/Briefing.pptx')
  await expect(p.locator('#filename strong')).toHaveText('Briefing.pptx')
  await expect(p.locator('.issue')).toHaveCount(2)
  await p.locator('.issue').last().click()
  await expect(p.locator('#jump')).toHaveValue('2')
  await shot(p, 'slides')
  const zip = await pack(p)
  expect(new TextDecoder().decode(zip['CHECK.txt'])).toContain(
    'chart labels and values appear in Slide 2',
  )
  await upload(p, 'open', 'public/samples/Briefing.pptx')
  await expect(p.locator('#jump')).toHaveValue('1')
  const chart = JSON.parse(new TextDecoder().decode(zip['unit-2-graphic-1.json']))
  expect(chart[0].points[1]).toEqual(['East', '30'])
  expect(zip['unit-1-graphic-1.png'].length).toBeGreaterThan(10000)
  expect((await pdf(zip['visual-preview.pdf'])).units.length).toBe(2)
  await click(p, 'fix')
  await p.locator('.part').click()
  await expect(p.locator('#filename strong')).toHaveText('visual-preview.pdf')
  await sample(p, 'Memo.docx')
  const word = await pack(p)
  expect(new TextDecoder().decode(word['unit-1.txt'])).toContain('Northline memo')
  expect(word['unit-1-graphic-1.png']).toBeTruthy()
})
test('XLSX row jumping and complete downloaded CSV parts, reimport, UTF-8 data isolation', async ({
  page: p,
}) => {
  await p.selectOption('#profile', 'openai')
  await sample(p, 'Orders.xlsx')
  await p.locator('.issue').first().click()
  await expect(p.locator('#jump')).toHaveValue('1001')
  await expect(p.locator('.excluded').first()).toContainText('Outside window')
  await shot(p, 'sheet')
  await p.locator('.issue').nth(1).click()
  await expect(p.locator('#jump')).toHaveValue('4')
  await expect(p.locator('figure img')).toBeVisible()
  const zip = await pack(p)
  const keys = Object.keys(zip).filter((k) => k.endsWith('.csv'))
  expect(keys.length).toBe(5)
  for (const key of keys) expect(openOffice(zip[key], 'csv').units[0].rows).toBeLessThanOrEqual(1000)
  await click(p, 'again')
  await p.locator('.part').nth(1).click()
  await expect(p.locator('#filename strong')).toContainText('1001-1999.csv')
  await expect(p.locator('.assessment')).toContainText('No flagged losses')
  await upload(p, 'open', {
    name: 'sensitive.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('name,number\r\n"Ålice ""秘密""\nnext",-1\r\n"=1+2",-2'),
  })
  await expect(p.locator('#filename strong')).toHaveText('sensitive.csv')
  const result = await pack(p)
  expect(JSON.parse(new TextDecoder().decode(result['unit-1-exact.json']))[1]).toEqual([
    'Ålice "秘密"\nnext',
    '-1',
  ])
})
test('damaged files, locked document and oversized upload keep previous result', async ({ page: p }) => {
  for (const f of [
    'tests/locked.pdf',
    { name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') },
    { name: 'bad.docx', mimeType: 'application/zip', buffer: Buffer.from('bad') },
    { name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.alloc(32 * 1024 * 1024 + 1) },
  ]) {
    await upload(p, 'open', f)
    await expect(p.locator('#error')).toBeVisible()
    await expect(p.locator('#filename strong')).toHaveText('Northline-101.pdf')
  }
  await click(p, 'twin')
  await expect(p.locator('#filename strong')).toHaveText('Northline-100.pdf')
})
test('video frame seek, measured audio, missing results, log replacement and separate clip', async ({
  page: p,
}) => {
  await mode(p, 'video')
  await expect(p.locator('#live')).toBeEmpty()
  await expect(p.locator('#received')).toContainText('Audio · 0s–3s')
  await p.locator('.calls button').nth(1).click()
  await p.locator('[data-frame="2"]').click()
  await p.waitForFunction(
    () =>
      document.querySelector('#player').currentTime === 2.25 &&
      !document.querySelector('#player').seeking &&
      document.querySelector('#player').readyState >= 3,
  )
  // Let Chrome finish its native media-control transition after the seek.
  await p.waitForTimeout(380)
  await shot(p, 'video')
  await click(p, 'vreport')
  const payload = JSON.parse(await download(p))
  expect(payload.unrequested).toEqual([
    [3, 5],
    [7, 8],
  ])
  expect(payload.calls[0].audio.end).toBeCloseTo(3)
  expect(payload.calls[1].repeat).toBe(true)
  expect(JSON.stringify(payload)).not.toContain('base64')
  for (const end of [2, 9]) {
    const start = end === 2 ? 0 : 5
    const request = {
      type: 'video_read_call',
      call_id: 'private-id',
      start_seconds: start,
      end_seconds: end,
      modalities: ['frames'],
    }
    await upload(p, 'log', {
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([request])),
    })
    await expect(p.locator('.calls button')).toHaveCount(1)
    await expect(p.locator('.calls button')).toHaveText('1 · ' + start + 's–' + end + 's')
    await click(p, 'vreport')
    const log = JSON.parse(await download(p))
    expect(log.duration).toBe(end)
    expect(log.unrequested).toEqual(start ? [[0, 5]] : [])
    expect(log.calls[0].frames).toEqual([])
  }
  await upload(p, 'clip', 'public/samples/Signal.mp4')
  await expect(p.locator('.traceFoot')).toContainText('8s source')
})
test('agent timeline, line references, redacted download with arbitrary private strings', async ({
  page: p,
}) => {
  await mode(p, 'agents')
  await click(p, 'call-3')
  await expect(p.locator('#record')).toContainText('Result #8 · Failed')
  await shot(p, 'agents')
  const data = file('public/samples/Session.jsonl', 'utf8')
    .replaceAll('src/cart.ts', 'private-SECRET')
    .replace('4 tests passed', '<img src="https://invalid.invalid/">')
  await upload(p, 'agentFile', {
    name: 'sensitive.jsonl',
    mimeType: 'text/plain',
    buffer: Buffer.from(data),
  })
  await expect(p.locator('#agents .tools strong')).toHaveText('sensitive.jsonl')
  await click(p, 'call-6')
  await expect(p.locator('#record img')).toHaveCount(0)
  await click(p, 'summary')
  const result = await download(p)
  expect(result.toString()).not.toMatch(/SECRET|invalid|sensitive|call_id|npm|2026|file_path/)
  expect(JSON.parse(result).operations.Test.attempts).toBe(3)
})
for (const width of [1440, 390, 320])
  test('no overflow and accessible modes at ' + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height: 844 })
    for (const name of ['files', 'video', 'agents']) {
      if (name !== 'files') await mode(p, name)
      if (name === 'video') await expect(p.locator('.frames img').first()).toBeVisible()
      if (name === 'agents') await expect(p.locator('#record h2')).toBeVisible()
      if (width === 390) await shot(p, name + '-mobile')
      expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const issues = await new AxeBuilder({ page: p }).analyze()
      expect(issues.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)])).toEqual([])
    }
  })
test('chooser cancel, same name, local inspection, no residual file node', async ({ page: p }) => {
  const choose = p.waitForEvent('filechooser')
  await click(p, 'open')
  const picker = await choose
  await picker.element().evaluate((el) => el.dispatchEvent(new Event('cancel')))
  await expect(p.locator('#local-file')).toHaveCount(0)
  for (const name of ['first', 'second']) {
    await upload(p, 'open', {
      name: 'same.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('name,number\n' + name + ',1'),
    })
    await expect(p.locator('tbody').first()).toContainText(name)
  }
  await p.selectOption('#profile', 'local')
  await expect(p.locator('.assessment')).toContainText('Structure only')
})
test('actual video envelope, client failure, returned sample has distinct pixels', async ({
  page: p,
}) => {
  await mode(p, 'video')
  await p.locator('.calls button').nth(1).click()
  await p.locator('[data-frame="2"] img').evaluate((img) => img.decode())
  const red = await p.locator('[data-frame="2"] img').evaluate((img) => {
    const c = document.createElement('canvas').getContext('2d')
    c.drawImage(img, 0, 0)
    return c.getImageData(20, 20, 1, 1).data[0]
  })
  expect(red).toBeGreaterThan(180)
  const log = [
    {
      output: [
        {
          type: 'video_read_call',
          execution: 'client',
          call_id: 'abc',
          start_seconds: 1,
          end_seconds: 2,
          modalities: ['audio'],
        },
      ],
    },
    {
      input: [
        {
          type: 'video_read_call_output',
          execution: 'client',
          call_id: 'abc',
          status: 'completed',
          output: 'Clip unavailable',
        },
      ],
    },
  ]
  await upload(p, 'log', {
    name: 'calls.jsonl',
    mimeType: 'text/plain',
    buffer: Buffer.from(log.map((e) => JSON.stringify(e)).join('\n')),
  })
  await expect(p.locator('#received')).toContainText('Clip unavailable')
  await expect(p.locator('#received')).toContainText('No audio logged')
  await expect(p.locator('.sound')).toHaveCount(0)
})
test('static server refuses POST, CSP and cache headers present', async ({ request }) => {
  const res = await request.get('/')
  expect(res.headers()['content-security-policy']).toContain("connect-src 'self'")
  expect(res.headers()['cache-control']).toBe('no-store')
  expect((await request.post('/')).status()).toBe(403)
  expect((await request.get('/src/app.js')).status()).toBe(404)
})
