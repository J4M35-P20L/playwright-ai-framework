import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: parseInt(process.env.PLAYWRIGHT_RETRIES || '2', 10),
  workers: process.env.PLAYWRIGHT_WORKERS
    ? parseInt(process.env.PLAYWRIGHT_WORKERS, 10)
    : undefined,

  reporter: [
    ['html', { outputFolder: 'playwright-report' }],
    [
      'allure-playwright',
      {
        detail: true,
        outputFolder: 'allure-results',
        suiteTitle: false,
      },
    ],
  ],

  outputDir: 'test-results',
  timeout: parseInt(process.env.PLAYWRIGHT_TIMEOUT || '60000', 10),

  use: {
    trace: 'on-first-retry',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: parseInt(process.env.ACTION_TIMEOUT || '20000', 10),
    headless: process.env.HEADLESS !== 'false',
  },

  projects: [
    {
      name: 'todomvc',
      testDir: './tests/todomvc',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/',
      },
      testMatch: '**/*.spec.ts',
    },
    {
      name: 'todomvc-firefox',
      testDir: './tests/todomvc',
      use: {
        ...devices['Desktop Firefox'],
        baseURL: process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/',
      },
      testMatch: '**/*.spec.ts',
    },
    {
      name: 'todomvc-webkit',
      testDir: './tests/todomvc',
      use: {
        ...devices['Desktop Safari'],
        baseURL: process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/',
      },
      testMatch: '**/*.spec.ts',
    },
    {
      name: 'unit',
      testDir: './tests/shared',
      testMatch: '**/*.spec.ts',
    },
  ],
});
