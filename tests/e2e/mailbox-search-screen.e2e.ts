import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('search scopes results to selected addresses and returns to the mailbox', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    const stored = await chrome.storage.local.get(['addresses', 'emailStorageAddressIndex']);
    const now = Date.now();
    await chrome.storage.local.set({
      addresses: [
        ...stored.addresses,
        {
          id: 'second',
          address: 'other@example.com',
          provider: 'demo',
          accountStatus: 'active',
          createdAt: now,
          expiresAt: now + 86400000,
        },
      ],
      emailStorageAddressIndex: { ...stored.emailStorageAddressIndex, second: 'other@example.com' },
      storedEmailsByAddress_second: [
        {
          id: 'second-mail',
          from: 'security@github.com',
          from_name: 'GitHub',
          subject: 'Other verification code',
          body_plain: 'Your verification code is 778899',
          received_at: now,
          original_inbox: 'other@example.com',
        },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const search = page.locator('#inbox-search-input');
  const openSearch = page.locator('[data-mailbox-open-search]');
  await expect(search).toBeHidden();
  await openSearch.click();
  await expect(search).toBeFocused();
  const scope = page.locator('[data-search-address-scope]');
  const actions = page.locator('[data-search-actions]');
  await expect(scope).toBeVisible();
  await expect(actions).toBeVisible();
  await expect(scope.getByRole('button')).toContainText('demo.user@example.com');
  await expect(actions.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0);
  await expect(
    actions.getByRole('button', { name: 'Close', exact: true }).locator('svg')
  ).toHaveCount(1);
  await search.fill('verification');
  await expect(
    actions.getByRole('button', { name: 'Clear', exact: true }).locator('svg')
  ).toHaveCount(1);
  await expect(page.getByText('Your verification code', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Other verification code', { exact: true })).toHaveCount(0);
  await scope.getByRole('button').click();
  await scope.getByLabel('other@example.com').check();
  await expect(page.getByText('Other verification code', { exact: true }).first()).toBeVisible();
  await scope.getByRole('button').click();
  await page.screenshot({
    path: info.outputPath('search-multi-address-360x600.png'),
    animations: 'disabled',
  });
  const selector = page.locator('[data-marquee-id]').first().getByRole('button').first();
  await selector.click();
  const strip = page.locator('[data-selection-strip]');
  await expect(strip).toBeVisible();
  await expect
    .poll(async () => {
      const buttons = await actions.boundingBox();
      const selected = await strip.boundingBox();
      return !!buttons && !!selected && buttons.y + buttons.height <= selected.y + 1;
    })
    .toBe(true);
  await selector.click();
  await actions.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(scope.getByRole('button')).toContainText('demo.user@example.com+1');
  await expect(actions.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0);
  await actions.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(scope).toHaveCount(0);
  await expect(page.locator('.account-selector-container')).toBeVisible();
  await expect(openSearch).toBeFocused();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await scope.getByRole('button').click();
  await scope.getByLabel('all email addresses').check();
  await expect(scope.getByRole('button')).toContainText('all email addresses');
  await scope.getByRole('button').click();
  await expect(scope.getByRole('button')).toHaveAttribute('aria-expanded', 'false');
  await search.fill('verification');
  await expect(page.getByText('Other verification code', { exact: true }).first()).toBeVisible();
  await search.press('Escape');
  await expect(scope).toHaveCount(0);
  await expect(page.locator('.account-selector-container')).toBeVisible();
});

test('wide search uses the shared header and keeps the sidebar visible', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const sidebar = page.locator('.sidebar-nav');
  await expect(sidebar).toBeVisible();
  const search = page.locator('[data-workspace-header] #inbox-search-input');
  await search.focus();
  await expect(sidebar).toBeVisible();
  await expect(page.locator('[data-search-address-scope]')).toHaveCount(0);
  await search.press('Enter');
  await expect(page.locator('[data-search-address-scope]')).toBeVisible();
  await expect(sidebar).toBeVisible();
  await expect(page.getByText('No message selected', { exact: true })).toBeHidden();
  const scopeWidth = await page
    .locator('[data-search-address-scope]')
    .evaluate((el) => el.getBoundingClientRect().width);
  expect(scopeWidth).toBeGreaterThan(420);
  expect(scopeWidth).toBeLessThanOrEqual(720);
  await page.screenshot({
    path: info.outputPath('search-wide-1440x900.png'),
    animations: 'disabled',
  });
  await search.press('Escape');
  await expect(page.locator('[data-search-address-scope]')).toHaveCount(0);
  await expect(sidebar).toBeVisible();
});
