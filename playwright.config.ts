/**
 * playwright.config.ts
 *
 * Playwright configuration for the 1Click extension E2E test suite.
 *
 * Key decisions:
 *  - workers: 1     - Extensions share a Chromium persistent context; running
 *                     in parallel would require multiple Chrome instances which
 *                     is both slow and flaky. Single worker keeps tests stable.
 *  - headless: false - Chrome extensions are NOT supported in Playwright's
 *                     headless mode (this is a Playwright/Chrome limitation).
 *  - No baseURL     - We navigate to chrome-extension://<id>/popup.html URLs
 *                     which are resolved dynamically per test run via fixtures.ts.
 *  - timeout: 30s   - Extension startup + Svelte hydration can be slow in CI.
 */
import { defineConfig, devices } from '@playwright/test';
import { DEMO_FIXTURE_ORIGIN } from './tests/e2e/demo-origin';
import { ignoredScreenshotSpecs, screenshotsEnabled } from './tests/e2e/screenshot-policy';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  testIgnore: ignoredScreenshotSpecs,

  // Extensions cannot run in parallel - one persistent context at a time
  fullyParallel: false,
  workers: 1,

  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,

  reporter: [
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['list'],
    ['./tests/e2e/timing-reporter.ts'],
  ],

  // Global timeout per test (extension startup is slow)
  timeout: 30_000,

  // Expect timeout for individual assertions
  expect: { timeout: 10_000 },

  webServer: {
    command: 'bun scripts/demo-server.ts',
    url: `${DEMO_FIXTURE_ORIGIN}/demo/signup-social.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 10_000,
  },

  use: {
    // No baseURL - tests use chrome-extension:// URLs resolved via fixtures.ts
    trace: screenshotsEnabled ? 'on-first-retry' : 'off',
    screenshot: screenshotsEnabled ? 'only-on-failure' : 'off',
    video: screenshotsEnabled ? 'retain-on-failure' : 'off',
  },

  projects: [
    {
      name: 'extension-chrome',
      use: {
        // The browser/context launch is entirely handled in tests/e2e/fixtures.ts via
        // chromium.launchPersistentContext with --load-extension. We declare
        // Desktop Chrome here so Playwright knows to use Chromium binaries.
        ...devices['Desktop Chrome'],
      },
    },
  ],
});
