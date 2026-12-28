/**
 * playwright.config.ts
 *
 * Playwright configuration for the 1Click extension E2E test suite.
 *
 * Key decisions:
 *  - workers        - Sized to the machine (scripts/e2e-workers.ts). Each test
 *                     launches its own persistent context. CI stays at 1.
 *  - headless: false - Chrome extensions are NOT supported in Playwright's
 *                     headless mode (this is a Playwright/Chrome limitation).
 *  - No baseURL     - We navigate to chrome-extension://<id>/popup.html URLs
 *                     which are resolved dynamically per test run via fixtures.ts.
 *  - timeout: 30s   - Extension startup + Svelte hydration can be slow in CI.
 */
import { defineConfig, devices } from '@playwright/test';
import { e2eWorkers } from '../scripts/e2e/e2e-workers';
import { DEMO_FIXTURE_ORIGIN } from './tests/e2e/demo-origin';
import { ignoredScreenshotSpecs, screenshotsEnabled } from './tests/e2e/screenshot-policy';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  testIgnore: ignoredScreenshotSpecs,

  // Test files run in parallel locally; tests inside one file stay in order.
  fullyParallel: false,
  workers: e2eWorkers(),

  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,

  // All test output lives under test-output/: results, report and screenshots.
  outputDir: 'test-output/results',
  reporter: [
    ['html', { outputFolder: 'test-output/report', open: 'never' }],
    ['list'],
    ['./tests/e2e/timing-reporter.ts'],
  ],

  // Global timeout per test. Extension startup is slow, and a busy machine
  // stretches a passing test past 30s.
  timeout: 60_000,

  // Expect timeout for individual assertions
  expect: { timeout: 10_000 },

  webServer: {
    command: 'bun ../scripts/generate/demo-server.ts',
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
