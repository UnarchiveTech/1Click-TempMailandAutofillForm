import { expect, test } from '@playwright/test';
import { siteBasePath } from '../../../scripts/lib/site-path';
import en from '../../src/locales/en.json' with { type: 'json' };

test('offline signup verifies an OTP and login verifies the delivered magic link', async ({
  page,
  context,
}) => {
  test.skip(process.env.DEMO_OFFLINE !== '1', 'Requires local offline mail');
  await page.setViewportSize({ width: 1280, height: 900 });
  const external: string[] = [];
  context.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:') && !request.url().startsWith('data:'))
      external.push(request.url());
  });
  await page.goto(siteBasePath());
  const sample = page.frameLocator('#sample');
  const extension = page.frameLocator('#extension');
  await expect
    .poll(() =>
      page.locator('#sample').evaluate((frame: HTMLIFrameElement) => {
        const sampleWindow = frame.contentWindow as
          | (Window & { __previewMessageListeners?: () => number })
          | null;
        return sampleWindow?.__previewMessageListeners?.() ?? 0;
      })
    )
    .toBeGreaterThan(0);
  await sample.getByRole('button', { name: en.webDemo.fill, exact: true }).click();
  await expect(sample.locator('#email')).toHaveValue(/@local\.test$/);
  const address = await sample.locator('#email').inputValue();
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  const addressTrigger = extension.locator('[data-address-trigger]');
  await expect(addressTrigger).toHaveAttribute('aria-label', `Open account list: ${address}`);
  const addressParts = addressTrigger.locator(':scope > span > span:not([aria-hidden="true"])');
  await expect(addressParts.last()).toBeVisible();
  const addressLayout = await addressParts.evaluateAll((parts) =>
    parts.map((part) => {
      const bounds = part.closest('button')?.getBoundingClientRect();
      const textBounds = part.getBoundingClientRect();
      return {
        visibleWidth: part.clientWidth,
        contentWidth: part.scrollWidth,
        text: part.textContent,
        withinTrigger:
          !!bounds && textBounds.left >= bounds.left && textBounds.right <= bounds.right,
      };
    })
  );
  expect(addressLayout.map((part) => part.text).join('')).toBe(address);
  for (const part of addressLayout) {
    expect(part.visibleWidth).toBeGreaterThanOrEqual(part.contentWidth);
    expect(part.withinTrigger).toBe(true);
  }
  await expect(extension.getByRole('button', { name: en.address.cycleDomain })).toHaveCount(0);
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  await sample.locator('#signup button[type="submit"]').click();
  await expect(page.locator('#inbox-notice')).toHaveText(en.webDemo.pending);
  await page.locator('#open-inbox').click();
  await expect(page.locator('#inbox-notice')).toBeHidden();
  await expect(extension.getByText(/Your demo verification code:/).first()).toBeVisible({
    timeout: 25_000,
  });
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  await sample.getByRole('button', { name: en.webDemo.fillOtp, exact: true }).click();
  await expect(sample.locator('#verification input')).toHaveValue(/^\d{6}$/);
  await sample.locator('#verification button[type="submit"]').click();
  await expect(sample.locator('#result')).toHaveText(en.webDemo.verified);
  await sample.locator('#login-link').click();
  await sample.getByRole('button', { name: en.webDemo.fill, exact: true }).click();
  await sample.locator('#signup button[type="submit"]').click();
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  const message = extension.getByText(/Your demo verification code:/).first();
  await expect(message).toBeVisible({ timeout: 25_000 });
  await expect
    .poll(() => extension.getByText(/Your demo verification code:/).count(), { timeout: 25_000 })
    .toBeGreaterThan(1);
  await message.click();
  const opened = context.waitForEvent('page');
  await extension.getByRole('button', { name: en.inbox.detailMagicLinkPill, exact: true }).click();
  const confirmation = await opened;
  await confirmation.getByRole('button', { name: en.webDemo.verify }).click();
  await expect(confirmation.getByRole('status')).toHaveText(en.webDemo.verified);
  await expect(sample.locator('#result')).toHaveText(en.webDemo.signedIn, { timeout: 25_000 });
  expect(external).toEqual([]);
});
