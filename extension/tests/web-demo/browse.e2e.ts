import { expect, test } from '@playwright/test';
import { siteBasePath } from '../../../scripts/lib/site-path';
import en from '../../src/locales/en.json' with { type: 'json' };

const site = 'https://browse.example.test';
const copy = en.webDemo;

test('previews an HTTPS site in isolation and keeps the sample and extension available', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/demo-mail/**', (route) =>
    route.fulfill({
      json: {
        session: 'test-session',
        address: 'temporary@example.test',
        provider: 'guerrilla',
        expires: Date.now() + 120_000,
        messages: [],
      },
    })
  );
  await page.route(`${site}/sample`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<p id="site">Embedded site</p><p id="origin"></p><script>document.querySelector("#origin").textContent = self.origin;</script>',
    })
  );

  const entry = await page.goto(siteBasePath());
  expect(entry?.headers()['content-security-policy']).toContain("frame-src 'self' https:");
  const sampleResponse = await page.request.get(`${siteBasePath()}sample.html`);
  expect(sampleResponse.headers()['content-security-policy']).toContain("frame-src 'self';");
  const sample = page.frameLocator('#sample');
  const extension = page.frameLocator('#extension');
  await expect(sample.locator('#email')).toBeVisible({ timeout: 15_000 });
  const browse = page.getByRole('button', { name: copy.browse, exact: true });
  await browse.click();
  await expect(page.getByText(copy.browseFallback)).toBeVisible();
  await expect(page.getByText(copy.browseAutofill)).toBeVisible();
  await expect(browse).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel(copy.browseUrl).fill('browse.example.test/sample');
  await page.getByRole('button', { name: copy.browseOpen }).click();
  const frame = page.locator('#browse-preview');
  await expect(frame.contentFrame().getByText('Embedded site')).toBeVisible();
  await expect(frame.contentFrame().locator('#origin')).toHaveText('null');
  await page.getByRole('button', { name: copy.expand }).click();
  await expect(extension.locator('#app nav, #app footer').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('link', { name: copy.browseNewTab })).toHaveAttribute(
    'href',
    `${site}/sample`
  );

  await page.getByRole('button', { name: copy.sample, exact: true }).click();
  await expect(sample.locator('#email')).toBeVisible();
  await expect(frame).toBeHidden();
  await page.getByRole('button', { name: copy.minimize }).click();
  await browse.click();
  await expect(frame.contentFrame().getByText('Embedded site')).toBeVisible();
});

test('keeps the new tab option for blocked frames and validates the URL on mobile', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route('**/api/demo-mail/create', (route) => route.fulfill({ status: 503 }));
  let siteRequests = 0;
  await context.route(`${site}/blocked`, (route) => {
    siteRequests++;
    return route.fulfill({
      contentType: 'text/html',
      headers: { 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY' },
      body: '<h1>Standalone site</h1>',
    });
  });
  await page.goto(siteBasePath());
  await expect(page.locator('#status')).toHaveText(copy.failed);
  await expect(page.getByRole('button', { name: en.common.retry })).toBeVisible();
  await page.getByRole('button', { name: copy.browse, exact: true }).click();
  const url = page.getByLabel(copy.browseUrl);
  const submit = page.getByRole('button', { name: copy.browseOpen });
  const fallback = page.getByRole('link', { name: copy.browseNewTab });
  const frame = page.locator('#browse-preview');

  await url.fill('javascript:alert(1)');
  await submit.click();
  expect(await url.evaluate((input: HTMLInputElement) => input.validationMessage)).toBe(
    copy.browseInvalid
  );
  await expect(fallback).toBeHidden();
  await expect(frame).toBeHidden();

  await url.fill('http://browse.example.test/plain');
  await submit.click();
  await expect(page.getByText(copy.browseHttp)).toBeVisible();
  await expect(frame).toBeHidden();
  await expect(fallback).toHaveAttribute('href', 'http://browse.example.test/plain');

  await url.fill(`${site}/blocked`);
  await submit.click();
  await expect.poll(() => siteRequests).toBe(1);
  await expect(frame).toHaveAttribute('src', `${site}/blocked`);
  await expect(page.getByText(copy.browseFallback)).toBeVisible();
  const opened = context.waitForEvent('page');
  await fallback.click();
  const tab = await opened;
  await expect(tab.getByRole('heading', { name: 'Standalone site' })).toBeVisible();
  await tab.close();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
