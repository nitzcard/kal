import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests (e2e/): the real app and Worker under `vp dev`, with a fresh local D1 each run. Outside services
 * (food databases, the AI) are mocked in e2e/fixtures.ts. Run with `npm run e2e`; CI runs them on every push.
 */
const PORT = 5174
const STATE = '.wrangler/e2e'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // The app's own default language is Hebrew; the tests read its labels from src/lib/i18n.ts.
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone-se', use: { ...devices['iPhone SE'], defaultBrowserType: 'chromium' } },
    { name: 'iphone-17', use: { ...devices['iPhone 17'], defaultBrowserType: 'chromium' } },
    {
      // Playwright has no Galaxy S25+ yet: the S24 with the S25+'s screen (384×832 CSS px at 3.75×, less the browser bars).
      name: 'galaxy-s25-plus',
      use: {
        ...devices['Galaxy S24'],
        viewport: { width: 384, height: 740 },
        deviceScaleFactor: 3.75,
      },
    },
  ],
  webServer: {
    command: `rm -rf ${STATE} && wrangler d1 migrations apply kal --local --persist-to ${STATE} && vp dev --port ${PORT} --strictPort`,
    env: { KAL_STATE_DIR: STATE },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
