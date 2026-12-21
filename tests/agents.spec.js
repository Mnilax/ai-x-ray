import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-mode="agents"]').click()
  await expect(page.locator('#found')).toHaveText('8 of 8 calls')
})

test('audit combines source, operation, status, repeats, record lookup and excerpt search', async ({
  page,
}) => {
  const q = page.locator('#agent-search')
  const count = page.locator('#found')
  const detail = page.locator('#record')
  await page.locator('#agents [data-metric="failed"]').click()
  await expect(count).toHaveText('1 of 8 calls')
  await expect(detail).toContainText('Result #8 · Failed')
  await detail.getByRole('button', { name: 'Next test #14' }).click()
  await expect(detail).toContainText('4 tests passed')
  await page.locator('#agent-source').selectOption({ label: 'Claude Code' })
  await page.locator('[data-kind="Test"]').click()
  await q.fill('npm TEST')
  await expect(count).toHaveText('2 of 8 calls')
  await page.locator('#agent-repeat').check()
  await expect(count).toHaveText('1 of 8 calls')
  await expect(detail).toContainText('Result missing')
  await page.locator('#agent-state').selectOption('Failed')
  await expect(count).toHaveText('0 of 8 calls')
  await expect(detail).toHaveText('No call selected.')
  await page.locator('#all').click()
  await expect(count).toHaveText('8 of 8 calls')
  await expect(q).toHaveValue('')
  await q.fill('4 tests passed')
  await expect(count).toHaveText('1 of 8 calls')
  await expect(detail).toContainText('Result #15 · Succeeded')
  await q.fill('#8')
  await expect(count).toHaveText('1 of 8 calls')
  await expect(detail).toContainText('Cart test failed')
  await page.locator('#summary').click()
  const summary = JSON.parse(await page.locator('#body pre').innerText())
  expect(summary.operations.Test.attempts).toBe(3)
  expect(summary.missing).toBe(1)
  expect(JSON.stringify(summary)).not.toMatch(/npm|failed test|Cart|#8|synthetic/)
})

test('mobile keyboard, result order and exact repeat links on a long synthetic log', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const log = Array.from({ length: 94 }, (_, i) => [
    {
      type: 'function_call',
      name: 'exec_command',
      call_id: 'private-id-' + i,
      arguments: JSON.stringify({ cmd: i === 0 || i === 93 ? 'npm test' : 'cat data/' + i }),
    },
    {
      type: 'exec_command_end',
      call_id: 'private-id-' + i,
      exit_code: i === 0 ? 1 : 0,
      aggregated_output: 'record ' + i,
    },
  ]).flat()
  const choose = page.waitForEvent('filechooser')
  await page.locator('#agentFile').click()
  await (
    await choose
  ).setFiles({
    name: 'events.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(log)),
  })
  await expect(page.locator('#found')).toHaveText('94 of 94 calls')
  await page.locator('#agents [data-metric="failed"]').click()
  await page.locator('#record').getByRole('button', { name: 'Next repeat #187' }).click()
  await expect(page.locator('#record')).toContainText('Result #188 · Succeeded')
  await page.locator('#record').getByRole('button', { name: 'Previous match #1' }).click()
  await expect(page.locator('#record')).toContainText('Result #2 · Failed')
  await page.locator('#agent-search').press('Enter')
  await expect(page.locator('#call-0')).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.locator('#call-93')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#record')).toContainText('record 92')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#call-1')).toBeFocused()
  await page.locator('#agent-forward').click()
  await expect(page.locator('#record')).toContainText('record 2')
  await page.locator('#agent-back').click()
  await expect(page.locator('#record')).toContainText('record 1')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
