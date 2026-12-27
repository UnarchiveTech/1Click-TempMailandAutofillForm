import path from 'node:path';
import type { Page } from '@playwright/test';
import { DEMO_FIXTURE_ORIGIN } from './demo-origin';
import { extensionUrl } from './preview-harness';

const NATIVE_HOST = 'api.guerrillamail.com';
export const webmcpFixtureHost = (extensionId: string) =>
  extensionId.startsWith('http:') ? new URL(DEMO_FIXTURE_ORIGIN).hostname : NATIVE_HOST;

export async function registerWebmcpFixture(seeder: Page, extensionId: string) {
  if (extensionId.startsWith('http:')) return;
  await seeder.evaluate(async (host) => {
    await chrome.scripting.registerContentScripts([
      {
        id: 'test-webmcp-host',
        matches: [`https://${host}/*`],
        js: ['content-scripts/webmcp-bridge.js'],
        runAt: 'document_start',
      },
    ]);
  }, NATIVE_HOST);
}

export async function openWebmcpFixture(page: Page, extensionId: string) {
  if (extensionId.startsWith('http:')) {
    await page.goto(`${DEMO_FIXTURE_ORIGIN}/demo/signup-checkout.html`);
    await page.addScriptTag({ url: extensionUrl(extensionId, 'content-scripts/webmcp-bridge.js') });
    return;
  }
  const url = `https://${NATIVE_HOST}/__e2e__/webmcp-signup`;
  await page.route(url, (route) =>
    route.fulfill({
      path: path.resolve('tests/fixtures/demo-pages/signup-checkout.html'),
      contentType: 'text/html',
    })
  );
  await page.goto(url);
}
