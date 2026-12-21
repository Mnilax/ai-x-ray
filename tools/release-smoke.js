import fs from 'node:fs'
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const cwd = fs.readFileSync('.cache/last-unpacked', 'utf8')
const server = spawn(process.execPath, ['tools/server.js'], {
  cwd,
  env: { ...process.env, PORT: '46174' },
  windowsHide: true,
})
let browser
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Release server exited')
    }),
  ])
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await p.goto('http://127.0.0.1:46174/')
  await p.waitForSelector('.mask')
  await p.keyboard.press('Control+k')
  await p.fill('#demo-search', 'Create fix pack')
  await p.keyboard.press('Enter')
  await p.click('#verifyAll')
  await p.waitForSelector('#saveChecks')
  assert.match(await p.locator('#verifyPanel').innerText(), /101 pages verified/)
  assert.equal(await p.locator('.part.good').count(), 2)
  await p.waitForSelector('.part')
  await p.locator('.part').first().click()
  await p.waitForSelector('#filename strong:text("pages-1-100.pdf")')
  await p.click('[data-mode=video]')
  await p.waitForSelector('.frames img')
  assert.equal(await p.locator('#videoMetrics [data-metric]').count(), 4)
  await p.click('[data-mode=agents]')
  await p.waitForSelector('#events button')
  await p.waitForSelector('#agent-search')
  assert.deepEqual(errors, [])
  console.log(
    'Unpacked release passed quick actions, PDF repair and verification of both parts (101 pages), video frames, coverage tiles and agent audit.',
  )
  console.log(
    'Chromium engine',
    browser.version(),
    'Node',
    process.version,
    'Console errors',
    errors.length,
  )
} finally {
  await browser?.close()
  server.kill()
}
