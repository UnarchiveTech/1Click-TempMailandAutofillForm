import { expect, test } from '@playwright/test';
import { siteBasePath } from '../../../scripts/lib/site-path';
import en from '../../src/locales/en.json' with { type: 'json' };

test('creates an inbox from the account drawer, copies it, and reads its delivered code', async ({
  page,
}) => {
  let allocations = 0;
  let delivered = false;
  const initialAddress = 'initial@guerrillamail.com';
  const newAddress = 'fresh@guerrillamail.com';
  const initialLabel = /initial\s*@guerrillamail\.com/;
  const newLabel = /fresh\s*@guerrillamail\.com/;
  const code = '482901';
  await page.route('**/api/demo-mail/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/create')) {
      const index = ++allocations;
      return route.fulfill({
        json: {
          session: `inbox-session-${index}`,
          address: index === 1 ? initialAddress : newAddress,
          provider: 'guerrilla',
          expires: Date.now() + 120_000,
        },
      });
    }
    const messages =
      delivered && route.request().headers().authorization === 'Bearer inbox-session-2'
        ? [
            {
              id: 'verification',
              from: 'security@example.test',
              subject: `Your verification code is ${code}`,
              body_plain: `Use ${code} to verify your account.`,
              received_at: Date.now(),
            },
          ]
        : [];
    return route.fulfill({ json: { messages } });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(siteBasePath(), { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  const extension = page.frameLocator('#extension');
  const active = extension.locator('[data-address-trigger]');
  const drawerToggle = extension.getByRole('button', { name: 'Open account list', exact: true });
  await expect(active).toHaveAttribute('aria-label', `Open account list: ${initialAddress}`, {
    timeout: 20_000,
  });
  await test.step('Generate and select a new address', async () => {
    await drawerToggle.click();
    await extension.locator('#button-create-new-mail').click();
    await extension.getByRole('button', { name: 'Create new address', exact: true }).click();
    await expect(active).toHaveAttribute('aria-label', `Open account list: ${newAddress}`, {
      timeout: 15_000,
    });
  });
  await test.step('Copy the newly selected address', async () => {
    await extension.getByRole('button', { name: en.inbox.copyEmailAria, exact: true }).click();
    await expect.poll(() => active.evaluate(() => navigator.clipboard.readText())).toBe(newAddress);
  });
  await drawerToggle.click();
  const rows = extension.locator('[role="list"] > [role="listitem"]');
  await expect(rows.filter({ hasText: initialLabel })).toHaveCount(1);
  await expect(rows.filter({ hasText: newLabel })).toHaveCount(1);
  await extension.locator('#button-create-new-mail').press('Escape');

  delivered = true;
  const message = extension.getByRole('button', { name: /Email from security@example\.test/ });
  await expect(message).toBeVisible({ timeout: 25_000 });
  await message.press('Enter');
  await expect(extension.locator('.email-body')).toContainText(code);
  const badge = extension
    .getByRole('button', {
      name: en.common.otpValue.replace('{otp}', code),
      exact: true,
    })
    .first();
  await expect(badge).toBeVisible();
  await badge.click();
  // The header holding `active` is not on screen while a message is open.
  const panel = extension.locator('body');
  await expect.poll(() => panel.evaluate(() => navigator.clipboard.readText())).toBe(code);
});
