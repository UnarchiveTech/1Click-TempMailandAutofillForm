/**
 * playwright.webkit.config.ts
 *
 * Dedicated config for the WebKit engine smoke suite (tests/e2e-webkit/).
 * Kept separate from playwright.config.ts so the default `test:e2e` (Chromium
 * extension suite) never launches WebKit or runs engine-only specs.
 *
 * Run: bun run test:e2e:webkit
 */

import { defineConfig } from '@playwright/test';
import { DEMO_FIXTURE_ORIGIN } from './tests/e2e/demo-origin';

export default defineConfig({
  testDir: './tests/e2e-webkit',
  outputDir: 'test-output/results',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  webServer: {
    command: 'bun ../scripts/generate/demo-server.ts',
    url: `${DEMO_FIXTURE_ORIGIN}/demo/signup-checkout.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 10_000,
  },
});
