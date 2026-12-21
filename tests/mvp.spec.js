import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFileSync as file, writeFileSync as save } from 'node:fs'

test.beforeEach(async ({ page: p, context: c }) => {
  const issues = []
  p.on('console', (e) => {
    if (e.type() === 'error') issues.push(e.text())
  })
  p.on('pageerror', (e) => issues.push(e.message))
  c.on('request', (req) => {
    const u = new URL(req.url())
    if (['data:', 'blob:'].includes(u.protocol)) return
    if (
      u.origin !== 'http://127.0.0.1:46173' ||
      u.search ||
      u.hash ||
      req.postData() ||
      req.method() !== 'GET' ||
      !/^(\/|\/(app|worker)\.js|\/pdfium\.wasm|\/styles\.css|\/mark\.svg|\/sl\/[\w./-]+|\/samples\/[\w.-]+)$/.test(
        u.pathname,
      )
    )
      issues.push(u.href.slice(0, 200))
  })
  p.issues = issues
  await p.goto('/')
  await expect(p.locator('.mask')).toBeVisible()
})
test.afterEach(async ({ page }) => expect(page.issues).toEqual([]))
async function upload(page, name, text) {
  const chooser = page.waitForEvent('filechooser')
  await page.click('#open')
  await (await chooser).setFiles({ name, buffer: Buffer.from(text), mimeType: 'text/csv' })
  await expect(page.locator('#filename strong')).toHaveText(name)
}
const sample = async (p, n) => {
  await p.selectOption('#samples', { label: n })
  await expect(p.locator('#filename strong')).toHaveText(n)
}
async function check(p, n, expected) {
  await p.click('[data-metric="pack"]')
  await expect(p.locator('.part')).toHaveCount(n)
  await p.click('#verifyAll')
  await expect(p.locator('.proof')).toContainText('Rechecked locally', { timeout: 15000 })
  await expect(p.locator('.proof')).toContainText(expected)
  await expect(p.locator('.part.good')).toHaveCount(n)
  await expect(p.locator('.proof')).toContainText('Part flags · 0')
}
async function axe(p, selector) {
  const issues = await new AxeBuilder({ page: p }).include(selector).analyze()
  expect(issues.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
}
test('720p first action, toggle without losing position, find, compare, browse and verify the whole PDF', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1280, height: 720 })
  await expect(p.locator('#fix')).toBeInViewport({ ratio: 1 })
  await p.screenshot({ path: 'evidence/files-720.png' })
  await p.locator('#next-zoom').press('ArrowRight')
  await p.click('#find')
  await p.fill('#query', 'NL-092')
  await p.click('[data-hit="0"]')
  await expect(p.locator('#jump')).toHaveValue('92')
  await p.click('#twin')
  await expect(p.locator('#filename strong')).toHaveText('Northline-100.pdf')
  await expect(p.locator('#jump')).toHaveValue('92')
  await expect(p.locator('#next-zoom')).toHaveValue('105')
  await p.click('#twin')
  await expect(p.locator('#filename strong')).toHaveText('Northline-101.pdf')
  await p.click('[data-metric=visuals]')
  await p.click('[data-location="0"]')
  await expect(p.locator('#jump')).toHaveValue('1')
  await p.click('#compareProfiles')
  await expect(p.locator('#modalTitle')).toHaveText('Compare profiles')
  await p.screenshot({ path: 'evidence/compare.png' })
  await axe(p, '#modal')
  await p.click('[data-use=openai]')
  await expect(p.locator('#profile')).toHaveValue('openai')
  await expect(p.locator('.mask')).toHaveCount(0)
  await p.selectOption('#profile', 'claude')
  await check(p, 2, '101 pages verified')
  await p.screenshot({ path: 'evidence/rechecked.png' })
  const checkedFile = p.waitForEvent('download')
  await p.click('#saveChecks')
  const result = JSON.parse(file(await (await checkedFile).path()))
  expect(result.total).toBe(101)
  expect(result.entries.map((e) => e.first)).toEqual([1, 101])
  expect(result.flags).toBe(0)
  await p.locator('.part').last().click()
  await expect(p.locator('#filename strong')).toHaveText('pages-101-101.pdf')
  await p.click('#restore')
  await expect(p.locator('#filename strong')).toHaveText('Northline-101.pdf')
  await expect(p.locator('#rechecked')).toContainText('Rechecked locally')
  await p.click('#again')
  await expect(p.locator('.part.good')).toHaveCount(2)
})
test('CSV/XLSX header accounting, protected fields, query on another sheet and Office page checks', async ({
  page: p,
}) => {
  await p.selectOption('#profile', 'openai')
  await sample(p, 'Orders.xlsx')
  await p.click('#find')
  await p.fill('#query', 'R1000')
  await p.locator('[data-hit]').last().click()
  await expect(p.locator('#sheet')).toHaveValue('1')
  await expect(p.locator('#jump')).toHaveValue('1001')
  await check(p, 5, '3,002 rows verified')
  await p.click('#close')
  await upload(
    p,
    'up.csv',
    'name,price\r\n' +
      Array.from(
        { length: 1001 },
        (_, i) => '"中文 ""quoted""\nitem",' + (i === 1000 ? '=2+2' : -i),
      ).join('\r\n'),
  )
  await check(p, 2, '1,002 rows verified')
  await p.click('#close')
  await sample(p, 'Briefing.pptx')
  await check(p, 1, '2 preview pages verified')
  await expect(p.locator('.proof')).toContainText('fidelity')
})
test('cancel recheck, replace a file, clear memory, no stale state or writeback', async ({
  page: p,
}) => {
  await sample(p, 'Orders.xlsx')
  await p.click('#fix')
  await p.click('#verifyAll')
  await p.locator('#stopRecheck').click({ timeout: 2000 })
  await expect(p.locator('#modal')).not.toBeVisible()
  await upload(p, 'replacement.csv', 'a,b\nsafe,1')
  await expect(p.locator('#again')).toHaveCount(0)
  await expect(p.locator('#filename strong')).toHaveText('replacement.csv')
  await p.click('#clear')
  await p.click('#resetSession')
  await expect(p.locator('#filename strong')).toHaveText('Northline-101.pdf')
  await expect(p.locator('body')).not.toContainText('replacement.csv')
  expect(await p.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
})
test('320px actions, local map, pack recheck and return to the original', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 })
  await p.selectOption('#profile', 'local')
  await p.click('[data-metric="risks"]')
  await expect(p.locator('#modalTitle')).toHaveText('Visual inventory')
  await p.click('[data-location="0"]')
  await check(p, 2, '101 pages verified')
  const bounds = await p.locator('#modal').evaluate((d) => [d.scrollWidth, d.clientWidth])
  expect(bounds[0]).toBeLessThanOrEqual(bounds[1])
  await p.locator('.part').last().click()
  await expect(p.locator('#filename strong')).toHaveText('pages-101-101.pdf')
  await p.click('#restore')
  await expect(p.locator('#filename strong')).toHaveText('Northline-101.pdf')
  await p.click('#commands')
  await p.fill('#demo-search', 'Compare')
  await p.locator('#search-options li').first().click()
  await expect(p.locator('#modalTitle')).toHaveText('Compare profiles')
  await p.click('[data-use=openai]')
  await expect(p.locator('#profile')).toHaveValue('openai')
  await expect(p.locator('#rechecked')).not.toContainText('Rechecked locally')
})
test('SL quick actions, shortcut and keyboard navigation', async ({ page: p }) => {
  await p.keyboard.press('Control+k')
  await expect(p.locator('#demo-search')).toBeFocused()
  await p.locator('#demo-search').fill('compare')
  await expect(p.locator('#search-options li')).toHaveCount(1)
  save('evidence/search-input.html', await p.locator('#search-field').evaluate((el) => el.outerHTML))
  await p.screenshot({ path: 'evidence/commands.png' })
  await axe(p, '#launcher')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  await expect(p.locator('#modalTitle')).toHaveText('Compare profiles')
  await p.keyboard.press('Escape')
  await p.click('#commands')
  await p.fill('#demo-search', 'agent logs')
  await p.keyboard.press('Enter')
  await expect(p.locator('#record h2')).toBeVisible()
})
test('anonymous PNG contains only vetted labels and counts in all modes', async ({ page: p }) => {
  await p.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText
    window.drawn = []
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      window.drawn.push(text)
      return original.call(this, text, ...args)
    }
  })
  await upload(p, 'DO-NOT-SHARE.csv', 'secret-path,token\nprivateValue,2')
  for (const mode of ['files', 'video', 'agents']) {
    if (mode !== 'files') await p.click('[data-mode=' + mode + ']')
    await expect(p.locator('#' + mode + ' .metric').first()).toBeVisible()
    await p.click('#card')
    const preview = p.locator('#png')
    await expect(preview).toBeVisible()
    const wait = p.waitForEvent('download')
    await p.click('.sl-download')
    const d = await wait,
      png = file(await d.path())
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(630)
    expect(d.suggestedFilename()).toBe('ai-x-ray-' + mode + '.png')
    expect(await p.evaluate(() => window.drawn.join(' '))).not.toMatch(
      /DO-NOT-SHARE|privateValue|secret-path|token|sample_1|cart.ts|npm test|[A-Z]:\\/i,
    )
    expect(await preview.getAttribute('aria-label')).not.toMatch(/DO-NOT-SHARE|privateValue/)
    if (mode === 'video') save('evidence/summary.png', png)
    await p.click('#close')
  }
})
test('batch compares profiles, isolates errors, redacts the report and restores the list', async ({
  page: p,
}) => {
  const chooser = p.waitForEvent('filechooser')
  await p.click('#batch')
  await (
    await chooser
  ).setFiles([
    'public/samples/Northline-101.pdf',
    'public/samples/Orders.xlsx',
    'tests/locked.pdf',
    'public/samples/Northline-100.pdf',
  ])
  await expect(p.locator('.batchEntry')).toHaveCount(4)
  await expect(p.locator('.batchEntry').first()).toContainText('Claude · 1')
  await expect(p.locator('.batchEntry').nth(1)).toContainText(
    'Responses · 3', // two row limits and one embedded image
  )
  await expect(p.locator('.batchEntry').nth(2)).toContainText('Unreadable')
  await p.screenshot({ path: 'evidence/batch.png' })
  await p.check('#risksOnly')
  await expect(p.locator('.batchEntry')).toHaveCount(3)
  const wait = p.waitForEvent('download')
  await p.click('.sl-download')
  const result = file(await (await wait).path(), 'utf8')
  expect(result).not.toMatch(/Northline|Orders|\blocked\b|\.pdf|\.xlsx/)
  expect(JSON.parse(result).files).toEqual([
    { number: 1, format: 'pdf', claude: 1, openai: 0, blocked: false },
    { number: 2, format: 'xlsx', claude: 1, openai: 3, blocked: false },
    { number: 3, failed: true },
    { number: 4, format: 'pdf', claude: 0, openai: 0, blocked: false },
  ])
  await p.locator('.batchEntry').nth(1).locator('button').last().click()
  await expect(p.locator('#filename strong')).toHaveText('Orders.xlsx')
  await expect(p.locator('#profile')).toHaveValue('openai')
  await p.setViewportSize({ width: 320, height: 640 })
  await p.click('#batch')
  await expect(p.locator('.batchEntry')).toHaveCount(4)
  await axe(p, '#modal')
  await p.click('#forgetBatch')
  await expect(p.locator('#modal')).not.toBeVisible()
})
test('motion respects reduced motion and starts on a real difference', async ({ page: p }) => {
  expect(await p.locator('.mask').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.click('#twin')
  await expect(p.locator('.mask')).toHaveCount(0)
  await p.click('#twin')
  await expect(p.locator('.mask')).toHaveCSS('animation-name', 'maskIn')
  await expect(p.locator('.mask')).toHaveCSS('clip-path', /^inset\(0px( 0% 0px 0px)?\)$/)
})
