import { defineConfig } from '@playwright/test';
import { e2eWorkers } from '../scripts/e2e/e2e-workers';
import { siteBasePath } from '../scripts/lib/site-path';

const baseURL = `http://127.0.0.1:${process.env.DEMO_PORT ?? 3100}`;

export default defineConfig({
  testDir: './tests/web-demo',
  outputDir: 'test-output/results',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: e2eWorkers(),
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'bun ../scripts/generate/serve-web-demo.ts',
    url: `${baseURL}${siteBasePath()}`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'demo-chromium',
      use: {
        browserName: 'chromium',
        launchOptions: process.env.PW_CHROMIUM_EXEC
          ? { executablePath: process.env.PW_CHROMIUM_EXEC }
          : {},
      },
    },
    { name: 'demo-firefox', use: { browserName: 'firefox' } },
    { name: 'demo-webkit', use: { browserName: 'webkit' } },
  ],
});
