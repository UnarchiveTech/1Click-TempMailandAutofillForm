import { expect, test } from '@playwright/test';
import { siteBasePath } from '../../../scripts/lib/site-path';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import en from '../../src/locales/en.json' with { type: 'json' };

for (const [language, dictionary] of [
  ['en', en],
  ['ar', ar],
] as const) {
  test.describe(language, () => {
    test.use({ locale: language });
    for (const width of [1280, 375]) {
      test(`shared UI inline signup, OTP and floating panel at ${width}px`, async ({
        page,
        baseURL,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        const address = 'temporary@example.test';
        const code = '654321';
        let queued = false;
        await page.route('**/api/demo-mail/**', async (route) => {
          const action = new URL(route.request().url()).pathname.split('/').pop();
          if (action === 'create') {
            queued = false;
            return route.fulfill({
              json: {
                session: 'test-session',
                address,
                provider: 'guerrilla',
                expires: Date.now() + 120_000,
              },
            });
          }
          if (action === 'signup') {
            queued = true;
            return route.fulfill({ status: 202, json: {} });
          }
          if (action === 'verify') {
            expect(route.request().postData()).toBe(code);
            return route.fulfill({ json: {} });
          }
          const messages = queued
            ? [
                {
                  id: '1',
                  from: 'bounces-123-456@gw.d.sender-sib.com',
                  subject: 'Your demo verification code',
                  body_plain: `Your verification code is ${code}.`,
                  received_at: Date.now(),
                  magicLinks: [{ url: new URL('confirm.html', page.url()).href, score: 100 }],
                },
              ]
            : [];
          await route.fulfill({ json: { messages } });
        });
        const errors: string[] = [];
        const outgoing: string[] = [];
        const origin = new URL(siteBasePath(), baseURL).origin;
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error') console.error('Demo browser:', message.text());
        });
        page.on('request', (request) => {
          if (!request.url().startsWith(`${origin}/`) && !request.url().startsWith('data:'))
            outgoing.push(request.url());
        });
        await page.goto(siteBasePath());
        const browserLinks = page.getByRole('navigation', {
          name: dictionary.webDemo.install,
        });
        await expect(
          browserLinks.getByRole('link', { name: dictionary.about.storeChrome })
        ).toHaveAttribute('href', /^https:\/\/chromewebstore\.google\.com\/detail\//);
        for (const browser of ['Safari', 'Firefox', 'Edge']) {
          await expect(
            browserLinks.getByRole('link', { name: new RegExp(browser) })
          ).toHaveAttribute(
            'title',
            dictionary.about.mirrorComingSoon.replace('{platform}', browser)
          );
          await expect(
            browserLinks.getByRole('link', { name: new RegExp(browser) })
          ).toHaveAttribute('href', '#try-demo');
        }
        await browserLinks.getByRole('link', { name: /Firefox/ }).click();
        await expect(page).toHaveURL(/#try-demo$/);
        await expect(page.getByRole('heading', { name: dictionary.webDemo.title })).toBeVisible();
        await page.evaluate(() =>
          document.documentElement.setAttribute('data-1click-installed', '')
        );
        await expect(browserLinks).toBeHidden();
        await expect(page.locator('#version')).toHaveText(/^v\d+\.\d+\.\d+/);
        const sample = page.frameLocator('#sample');
        const extension = page.frameLocator('#extension');
        await expect(sample.locator('#email')).toBeVisible();
        await expect(
          sample.locator('nav').getByRole('link', { name: dictionary.webDemo.login })
        ).toBeVisible();
        await expect(page.locator('#status')).toBeHidden();
        const panel = page.locator('#extensionViewport');
        const sampleWidth = (await page.locator('#sample').boundingBox())?.width;
        await page.getByRole('button', { name: dictionary.webDemo.expand }).click();
        expect(await panel.boundingBox()).toMatchObject({ width: 360, height: 600 });
        expect((await page.locator('#sample').boundingBox())?.width).toBe(sampleWidth);
        await expect(extension.locator('#app nav, #app footer').first()).toBeVisible({
          timeout: 15_000,
        });
        if (width === 375) {
          const sampleBox = await page.locator('#sample').boundingBox();
          const panelBox = await panel.boundingBox();
          if (!panelBox || !sampleBox) throw new Error('Missing demo layout');
          expect(panelBox.y).toBeGreaterThanOrEqual(sampleBox.y + sampleBox.height);
        }
        await page.getByRole('button', { name: dictionary.webDemo.minimize }).click();
        await expect(page.locator('#extension')).toBeHidden();
        await sample.getByRole('button', { name: dictionary.webDemo.fill, exact: true }).click();
        await expect(sample.locator('#email')).toHaveValue(address);
        await expect(sample.locator('#password')).not.toHaveValue('');
        await sample.locator('#signup button[type="submit"]').click();
        await expect(sample.locator('#verification')).toBeVisible();
        await page.getByRole('button', { name: dictionary.webDemo.expand }).click();
        await expect(
          extension.getByText('Your demo verification code', { exact: true }).first()
        ).toBeVisible({ timeout: 15_000 });
        await page.getByRole('button', { name: dictionary.webDemo.minimize }).click();
        await sample.getByRole('button', { name: dictionary.webDemo.fillOtp, exact: true }).click();
        await expect(sample.locator('input[name="otp"]')).toHaveValue(/^\d{6}$/);
        await sample.locator('#verification button[type="submit"]').click();
        await expect(sample.locator('#result')).toHaveText(dictionary.webDemo.verified);
        await page.screenshot({
          path: `test-output/screenshots/web-demo/${test.info().project.name}-${language}-${width}.png`,
          fullPage: true,
        });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
        ).toBe(true);
        expect(errors).toEqual([]);
        expect(outgoing).toEqual([]);
      });
    }
  });
}
