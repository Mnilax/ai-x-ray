import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const issues = new Map()
test.beforeEach(async ({ page }) => {
  const failures = []
  issues.set(page, failures)
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text())
  })
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (
      !['blob:', 'data:'].includes(url.protocol) &&
      (url.hostname !== '127.0.0.1' || req.method() !== 'GET' || req.postData())
    )
      failures.push(url.href.slice(0, 120))
  })
  await page.goto('/')
  await page.waitForSelector('.mask')
  await page.click('[data-mode=video]')
  await expect(page.locator('#videoMetrics [data-metric=requests]')).toContainText('62.5%')
  await expect(page.locator('#videoMetrics [data-metric=audio]')).toContainText('5s')
})
test.afterEach(async ({ page }) => {
  expect(issues.get(page)).toEqual([])
  issues.delete(page)
})
async function log(page, records) {
  const chooser = page.waitForEvent('filechooser')
  await page.click('#log')
  await (
    await chooser
  ).setFiles({
    name: 'Local.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(records)),
  })
  await expect(page.locator('.videoCard .tools strong')).toHaveText('Local.json')
}
async function report(page) {
  const wait = page.waitForEvent('download')
  await page.click('#vreport')
  await page.click('.sl-download')
  const file = await wait
  const result = JSON.parse(readFileSync(await file.path(), 'utf8'))
  await page.click('#close')
  return result
}
test('video coverage counts overlapping requests once and seeks each uncovered span', async ({
  page,
}) => {
  await expect(page.locator('#videoMetrics [data-metric=frames] strong')).toHaveText('9')
  await page.click('#videoMetrics [data-metric=gaps]')
  await expect(page.locator('#traceChoices button')).toHaveCount(2)
  await page.locator('#traceChoices button').first().click()
  await expect(page.locator('#player')).toHaveJSProperty('currentTime', 3)
  await expect(page.locator('#traceNote')).toContainText('Unrequested')
  await page.click('#repeatsCalls')
  await expect(page.locator('#traceChoices button')).toHaveCount(1)
  await page.click('#traceChoices button')
  await expect(page.locator('#received')).toContainText('sample_2')
  const json = await report(page)
  expect(json.summary).toMatchObject({
    requests: 3,
    outputs: 3,
    frames: 9,
    overlaps: 1,
    requestedSeconds: 5,
    measuredAudioSeconds: 5,
    missingResults: 0,
  })
  expect(json.synthetic).toBe(true)
  expect(JSON.stringify(json)).not.toContain('base64')
})
test('keyboard and timeline ticks move the source to the selected logged frame', async ({ page }) => {
  await page.locator('.calls button').nth(1).click()
  await page.locator('[data-frame="1"]').click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#framePreview output')).toHaveText('2.25s')
  await expect(page.locator('#player')).toHaveJSProperty('currentTime', 2.25)
  await page.keyboard.press('End')
  await expect(page.locator('#framePreview output')).toHaveText('2.375s')
  await expect(page.locator('#nextFrame')).toBeDisabled()
  await page.keyboard.press('Home')
  await expect(page.locator('#prevFrame')).toBeDisabled()
  await page.click('.track [data-call="2"][data-tick="1"]')
  await expect(page.locator('#framePreview output')).toHaveText('6s')
  await expect(page.locator('#player')).toHaveJSProperty('currentTime', 6)
})
test('missing outputs stay distinct from gaps and unsupported external frames stay offline', async ({
  page,
}) => {
  await log(page, [
    {
      type: 'video_read_call',
      call_id: 'abc',
      start_seconds: 1,
      end_seconds: 2,
      modalities: ['frames'],
    },
    {
      type: 'video_read_call',
      call_id: 'def',
      start_seconds: 4,
      end_seconds: 6,
      modalities: ['frames'],
    },
    {
      type: 'video_read_call_output',
      call_id: 'def',
      status: 'completed',
      output: { frames: [{ timestamp_seconds: 5, image_url: 'https://invalid.invalid/example.jpg' }] },
    },
  ])
  await expect(page.locator('#player')).toHaveCount(0)
  await expect(page.locator('#missingCalls')).toContainText('1')
  await page.click('#missingCalls')
  await expect(page.locator('#traceChoices button')).toHaveText('Call 1 · 1s–2s · Missing output')
  await page.click('#videoMetrics [data-metric=gaps]')
  await expect(page.locator('#traceChoices button')).toHaveCount(2)
  await page.locator('.calls button').nth(1).click()
  await expect(page.locator('#framePreview')).toHaveText('No inline image5s')
  const json = await report(page)
  expect(json.unrequested).toEqual([
    [0, 1],
    [2, 4],
  ])
  expect(json.summary).toMatchObject({
    missingResults: 1,
    inlineFrames: 0,
    outputs: 1,
    requestedSeconds: 3,
  })
  expect(json.extent).toBe('log')
  expect(json.synthetic).toBe(false)
})
test('360px shared timestamps, touch targets, gap context and player visibility', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 740 })
  await p.click('#browseFrames')
  await expect(p.locator('.frameChoices button')).toHaveCount(9)
  expect((await p.locator('.frameChoices button').first().boundingBox()).height).toBeGreaterThanOrEqual(
    44,
  )
  await p.click('#close')
  await p.click('.tick.coincident')
  await expect(p.locator('.frameChoices button')).toHaveCount(2)
  await p.click('[data-source-call="1"]')
  await expect(p.locator('#received')).toContainText('Call 2')
  await expect(p.locator('#received')).toContainText('Request record #3')
  await expect(p.locator('#framePreview output')).toHaveText('2s')
  await p.locator('.gapMarker').first().click()
  await expect(p.locator('#timelineSelection')).toContainText('Unrequested · 3s–5s')
  await expect(p.locator('#player')).toBeInViewport({ ratio: 0.95 })
  await expect(p.locator('#framePreview')).toHaveCount(0)
  await expect(p.locator('.calls [aria-pressed=true]')).toHaveCount(0)
  await expect(p.locator('#sourceStamp')).not.toContainText('Offset')
  await p.click('#backTimeline')
  await p.locator('.calls button').first().click()
  await expect(p.locator('#framePreview')).toBeVisible()
  await expect(p.locator('#timelineSelection')).toBeEmpty()
})
