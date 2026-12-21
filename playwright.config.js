import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  reporter: 'list',
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:46173',
    channel: 'chrome',
    viewport: { width: 1440, height: 940 },
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node tools/server.js',
    url: 'http://127.0.0.1:46173',
    env: { PORT: '46173' },
    reuseExistingServer: false,
  },
})
