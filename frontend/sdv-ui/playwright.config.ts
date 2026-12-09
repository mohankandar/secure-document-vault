import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.SDV_UI_BASE_URL ?? 'http://localhost:5183'

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  // One worker for every run, including ui:capture and ui:compare. Task 0023 follow-up: the tour failures came from this
  // machine freezing for about 10 s at a time under load, not from the app. The owner chose to reduce load instead of
  // raising the time limits. There is no CI configuration in this repository; one added later can set its own count.
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // A stuck click fails within this time instead of using up the whole test, so clean-up steps still run.
    actionTimeout: 20_000,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 1000 },
        // Task 0121 (machine safety, after the 2026-12-08 14:09 log-out under the tour's load): screenshots don't need
        // the GPU. One worker (above) means one browser for the whole run, with a new context per test.
        launchOptions: { args: ['--disable-gpu', '--disable-gpu-compositing'] },
      },
    },
    {
      name: 'ipad',
      use: {
        ...devices['iPad Pro 11'],
      },
    },
  ],
})
