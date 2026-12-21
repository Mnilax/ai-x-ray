import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mask')).toBeVisible()
})
test('mobile profile is above the viewer, with visible batch and early search submission', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(p.locator('#profile')).toBeInViewport()
  await expect(p.locator('#batch span')).toBeVisible()
  await p.click('#find')
  await p.fill('#query', 'NL-092')
  await p.press('#query', 'Enter')
  await expect(p.locator('#jump')).toHaveValue('92')
  await p.setViewportSize({ width: 1280, height: 720 })
  await expect(p.locator('#inspector #profile')).toBeVisible()
})
test('keyboard paging retains focus, Previous crosses sheets to the final block', async ({
  page: p,
}) => {
  await p.focus('#next')
  await p.keyboard.press('Enter')
  await expect(p.locator('#jump')).toHaveValue('2')
  await expect(p.locator('#next')).toBeFocused()
  await p.keyboard.press('Enter')
  await expect(p.locator('#jump')).toHaveValue('3')
  await p.selectOption('#samples', { label: 'Orders.xlsx' })
  await p.selectOption('#sheet', '1')
  await expect(p.locator('#prev')).toBeEnabled()
  await p.click('#prev')
  await expect(p.locator('#jump')).toHaveValue('2001')
  await p.click('#next')
  await expect(p.locator('#sheet')).toHaveValue('1')
  await expect(p.locator('#jump')).toHaveValue('1')
})
test('paired video drop keeps both local files and rejects ambiguous inputs', async ({ page: p }) => {
  await p.click('[data-mode=video]')
  await p.waitForSelector('.frames img')
  const drop = async (names, prefix = 'pair-') =>
    p.evaluate(
      (files) => {
        const dt = new DataTransfer()
        for (const { name, body } of files)
          dt.items.add(
            new File([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], name, {
              type: name.endsWith('mp4') ? 'video/mp4' : 'application/json',
            }),
          )
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
      },
      names.map((name) => ({
        name: prefix + name,
        body: readFileSync('public/samples/' + name).toString('base64'),
      })),
    )
  await drop(['Signal.json', 'Signal.mp4'])
  await expect(p.locator('#video .tools strong')).toHaveText('pair-Signal.json')
  await expect(p.locator('#video .cap').first()).toContainText('pair-Signal.mp4')
  await expect(p.locator('#video .tools .tag')).toHaveText('Imported log')
  await p.click('[data-mode=files]')
  await drop(['Signal.mp4', 'Signal.json'], 'reverse-')
  await expect(p.locator('#video .tools strong')).toHaveText('reverse-Signal.json')
  await expect(p.locator('#video .cap').first()).toContainText('reverse-Signal.mp4')
  await drop(['Signal.json', 'Signal.json'])
  await expect(p.locator('#error')).toContainText('one video')
})
test('quick actions expose further commands, reset results and close with one Escape', async ({
  page: p,
}) => {
  await p.keyboard.press('Control+k')
  await expect(p.locator('#cmdItems button')).toHaveCount(9)
  await p.fill('#demo-search', 'zzz')
  await expect(p.locator('#cmdItems button')).toHaveCount(0)
  await p.click('.sl-field__clear')
  await expect(p.locator('#search-options li')).toHaveCount(4)
  await expect(p.locator('#search-options')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('#launcher')).not.toBeVisible()
  await p.click('#commands')
  await p.locator('#cmdItems button').filter({ hasText: 'Find text' }).click()
  await expect(p.locator('#query')).toBeFocused()
})
test('a standalone log dropped in Files offers a workspace and opens the selected log', async ({
  page: p,
}) => {
  await p.evaluate(
    (source) => {
      const dt = new DataTransfer()
      dt.items.add(new File([source], 'test-log.jsonl', { type: 'application/json' }))
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
    },
    readFileSync('public/samples/Session.jsonl', 'utf8'),
  )
  await p.click('#toAgents')
  await expect(p.locator('#agents .tools strong')).toHaveText('test-log.jsonl')
  await expect(p.locator('#events button')).toHaveCount(8)
  await expect(p.locator('#error')).toBeHidden()
})
test('separate image and row risks on the same sheet stay distinct', async ({ page: p }) => {
  await p.selectOption('#samples', { label: 'Orders.xlsx' })
  await expect(p.locator('#filename strong')).toHaveText('Orders.xlsx')
  await p.selectOption('#profile', 'openai')
  await p.locator('.issue').nth(1).click()
  await expect(p.locator('.graphicNotice')).toContainText('R4 C4')
  await expect(p.locator('.issue.here')).toHaveCount(1)
  await expect(p.locator('.issue.here')).toContainText('Image')
  await p.locator('.issue').last().click()
  await expect(p.locator('.issue.here')).toHaveCount(1)
  await expect(p.locator('.issue.here')).toContainText('Row 1001 outside window')
  await expect(p.locator('.graphicNotice')).toHaveCount(0)
})
test('305px content width, pinned sheet navigation, hidden comparison and linked call return', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 305, height: 568 })
  const fit = async () =>
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(305)
  await fit()
  await p.click('#twin')
  await expect(p.locator('#fix')).toHaveText('Export pack')
  await expect(p.locator('.fix p')).toContainText('Optional export')
  await p.selectOption('#samples', { label: 'Orders.xlsx' })
  await expect(p.locator('#filename strong')).toHaveText('Orders.xlsx')
  await p.click('#expand')
  await expect(p.locator('#jump')).toBeInViewport({ ratio: 1 })
  await expect(p.locator('#sheet')).toBeInViewport({ ratio: 1 })
  await fit()
  await p.screenshot({ path: 'evidence/expanded-mobile.png' })
  await p.click('#expand')
  await p.click('#fix')
  await p.click('#verifyAll')
  await expect(p.locator('.csvCaution')).toContainText('Review graphics separately', { timeout: 15000 })
  await p.click('#close')
  for (const mode of ['video', 'agents']) {
    await p.click('[data-mode=' + mode + ']')
    await p.waitForSelector('#' + mode + ' .metric')
    expect(await p.locator('body').ariaSnapshot()).not.toContain('Predicted row window')
    await fit()
  }
  await p.click('#commands')
  await p.fill('#demo-search', 'file')
  await fit()
  await p.keyboard.press('Escape')
  await expect(p.locator('#launcher')).not.toBeVisible()
  await p.click('#agents [data-metric="failed"]')
  await expect(p.locator('#events [aria-current]')).toBeInViewport()
  await p.fill('#agent-search', '#8')
  await p.click('[data-related]')
  await expect(p.locator('#record')).toContainText('Result #15')
  await p.click('#returnResults')
  await expect(p.locator('#agent-search')).toHaveValue('#8')
  await expect(p.locator('#agent-state')).toHaveValue('Failed')
  await expect(p.locator('#found')).toHaveText('1 of 8 calls')
  await expect(p.locator('#record')).toContainText('Result #8')
  await expect(p.locator('#events [aria-current]')).toBeInViewport()
})
