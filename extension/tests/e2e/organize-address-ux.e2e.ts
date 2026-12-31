import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('address sections show renewal guidance and explain a missing token', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const { live, encryptedToken } = await page.evaluate(async () => {
    const keyName = '1click_master_encryption_key';
    const stored = await chrome.storage.local.get(['addresses', keyName]);
    let key: CryptoKey;
    if (typeof stored[keyName] === 'string') {
      key = await crypto.subtle.importKey('jwk', JSON.parse(stored[keyName]), 'AES-GCM', true, [
        'encrypt',
        'decrypt',
      ]);
    } else {
      key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
        'decrypt',
      ]);
      await chrome.storage.local.set({
        [keyName]: JSON.stringify(await crypto.subtle.exportKey('jwk', key)),
      });
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode('renewal-test-token')
    );
    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(ciphertext), iv.length);
    return {
      live: stored.addresses[0],
      encryptedToken: `_enc_:${btoa(String.fromCharCode(...combined))}`,
    };
  });
  const expired = {
    ...live,
    token: encryptedToken,
    status: 'expired',
    autoExtend: false,
    expiresAt: Date.now() - 60_000,
  };
  await page.evaluate((address) => chrome.storage.local.set({ addresses: [address] }), expired);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const providers = page.getByRole('tablist', { name: 'Provider', exact: true });
  await expect(
    page.getByText('1 inactive address can be renewed from the Inactive tab.')
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Generate new address', exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: 'View Inactive Addresses', exact: true }).click();
  await expect(page.locator('[data-address][data-selectable-row]')).toHaveCount(1);
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Renew', exact: true })).toBeVisible();
  await expect(providers).toHaveCount(0);

  await page.evaluate((address) => chrome.storage.local.set({ addresses: [address] }), {
    ...expired,
    token: undefined,
    sidToken: undefined,
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await expect(
    page.getByRole('button', { name: 'View Inactive Addresses', exact: true })
  ).toHaveCount(0);
  await page.getByRole('tab', { name: /Inactive/ }).click();
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Renew', exact: true })).toHaveCount(0);
  await expect(page.getByText('No token is available for renewal')).toBeVisible();
});

test('address provider tabs and no-match recovery reflect the available addresses', async ({
  extensionPage: page,
  extensionId,
}) => {
  const providers = page.getByRole('tablist', { name: 'Provider', exact: true });
  // Work still running from page load can rewrite the addresses, so set them
  // again until both providers show. State that the first one is live: it has
  // been read back archived, and then no retry could show its tab.
  const live = await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    return {
      ...addresses[0],
      status: 'active',
      accountStatus: 'active',
      expiresAt: Date.now() + 3_600_000,
    };
  });
  await expect(async () => {
    await page.evaluate(async (live) => {
      await chrome.storage.local.set({
        addresses: [
          live,
          {
            ...live,
            id: 'other-provider',
            address: 'other@example.test',
            provider: 'burner',
            status: 'expired',
            expiresAt: Date.now() - 60_000,
          },
        ],
      });
    }, live);
    await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
    await expect(providers.getByRole('tab')).toHaveCount(2, { timeout: 2000 });
  }).toPass();
  await page.getByRole('textbox', { name: 'Search addresses' }).fill('no-such-address');
  await expect(page.getByText('No matching email addresses')).toBeVisible();
  await page
    .getByRole('heading', { name: 'No matching email addresses' })
    .locator('..')
    .getByRole('button', { name: 'Clear filters', exact: true })
    .click();
  await expect(page.locator('[data-address][data-selectable-row]')).toHaveCount(1);
});

test('addresses keep the list position after a search and a visit to the mailbox', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    await chrome.storage.local.set({
      addresses: Array.from({ length: 25 }, (_, index) => ({
        ...addresses[0],
        id: `restore-${index}`,
        address: `restore-${index}@example.test`,
      })),
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const search = page.getByRole('textbox', { name: 'Search addresses' });
  const list = page.locator('.address-list-scroll');
  await expect(page.locator('[data-address][data-selectable-row]')).toHaveCount(25);
  await list.evaluate((element) => {
    element.scrollTop = 450;
    element.dispatchEvent(new Event('scroll'));
  });
  const scrollTop = await list.evaluate((element) => element.scrollTop);
  expect(scrollTop).toBeGreaterThan(100);
  // Closing the search screen drops its text and returns to the same place.
  await search.fill('restore-1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('button', { name: 'Mailbox', exact: true }).click({ force: true });
  await nav.getByRole('button', { name: 'Addresses', exact: true }).click({ force: true });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
});

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${shell}: Addresses filters, display sorting, stats and remembered-site navigation`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({
      width: shell === 'app' ? 1440 : 360,
      height: shell === 'app' ? 900 : 640,
    });
    await page.evaluate(async () => {
      const { addresses } = await chrome.storage.local.get('addresses');
      const now = Date.now();
      await chrome.storage.local.set({
        addresses: [
          { ...addresses[0], tags: [{ name: 'Work', color: '#6750a4' }], expiresAt: now + 3600000 },
          {
            ...addresses[0],
            id: 'second',
            address: 'second@example.com',
            tags: [],
            expiresAt: now + 600000,
          },
        ],
        emailStorageAddressIndex: {
          'demo-inbox-1': 'demo.user@example.com',
          second: 'second@example.com',
        },
        storedEmailsByAddress_second: [],
        siteProfiles: {
          'shop.example': {
            domain: 'shop.example',
            lastEmail: 'demo.user@example.com',
            lastAddressId: 'demo-inbox-1',
            updatedAt: now,
            successCount: 1,
            failureCount: 0,
            fieldKindsSeen: [],
          },
        },
      });
    });
    await page.goto(extensionUrl(extensionId, `${shell}.html?view=addresses`));
    const rows = page.locator('[data-address][data-selectable-row]');
    await expect(rows).toHaveCount(2);
    await page.locator('#button-addresses-filter').click();
    await page.getByRole('combobox', { name: 'Sort addresses', exact: true }).click();
    await page.getByRole('option', { name: 'Expiring soon', exact: true }).click();
    await expect(rows.first()).toHaveAttribute('data-address', 'second@example.com');
    await expect(rows.first()).toHaveAttribute('draggable', 'false');
    await page.getByRole('combobox', { name: 'Sort addresses', exact: true }).click();
    await page.getByRole('option', { name: 'Custom order', exact: true }).click();
    await expect(rows.first()).toHaveAttribute('data-address', 'demo.user@example.com');
    await page.getByRole('menuitemcheckbox', { name: 'Has tags', exact: true }).click();
    await page.locator('button.fixed.inset-0').click({ position: { x: 4, y: 4 } });
    await expect(rows).toHaveCount(1);
    await expect(page.locator('[data-filter-chip="tags"]')).toBeVisible();
    await page.screenshot({
      path: info.outputPath('addresses-filters.png'),
      animations: 'disabled',
    });
    await page.locator('[data-filter-chip="tags"]').click();
    await expect(rows).toHaveCount(2);
    await rows.first().getByRole('button').filter({ hasText: 'demo.user@example.com' }).click();
    const lifecycle = page.locator('[data-address-stats="lifecycle"]');
    await expect(lifecycle).toBeVisible();
    await expect(lifecycle).not.toHaveAttribute('open', '');
    await lifecycle.locator('summary').press('Enter');
    await expect(lifecycle).toHaveAttribute('open', '');
    await page.getByRole('button', { name: /Used on .* site/ }).click();
    await page.getByTitle('Open site details for shop.example', { exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Sites', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const site = page.locator('[data-sites-view]');
    await expect(site.getByRole('textbox', { name: 'Search saved sites' })).toHaveValue(
      'shop.example'
    );
    await expect(site.getByRole('button', { name: /shop\.example/ }).first()).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    await page.screenshot({ path: info.outputPath('remembered-site.png'), animations: 'disabled' });
  });

  test(`${shell}: Organize search, usage drilldowns and separate saved-search actions`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({
      width: shell === 'app' ? 1440 : 360,
      height: shell === 'app' ? 900 : 640,
    });
    await page.evaluate(async () => {
      const { addresses } = await chrome.storage.local.get('addresses');
      await chrome.storage.local.set({
        addresses: [{ ...addresses[0], tags: [{ name: 'Work', color: '#6750a4' }] }],
        emailLabels: { 'demo.user@example.com_demo-seed-1': ['Receipts'] },
        emailLabelCatalog: [{ name: 'Receipts', color: '#6750a4' }],
        savedSearchFilters: [
          {
            id: 'work-filter',
            name: 'Work messages',
            searchQuery: 'verification',
            hasOTP: false,
            senderDomain: '',
            dateFrom: '',
            dateTo: '',
            sortBy: 'newest',
            createdAt: Date.now(),
          },
        ],
      });
    });
    await page.goto(extensionUrl(extensionId, `${shell}.html?view=organize`));
    const search = page.getByRole('textbox', {
      name: 'Search tags or linked addresses…',
      exact: true,
    });
    await search.fill('demo.user@example.com');
    await search.press('Tab');
    const usage = page.getByRole('button', { name: 'Show addresses tagged Work', exact: true });
    await expect(usage).toBeVisible();
    await page.screenshot({ path: info.outputPath('organize-tags.png'), animations: 'disabled' });
    await usage.click();
    await expect(page.locator('[data-organize-usage="tag"]')).toContainText(
      'demo.user@example.com'
    );
    await page.getByRole('dialog').press('Escape');
    await expect(page.locator('[data-organize-usage]')).toHaveCount(0);
    await page.getByRole('tab', { name: /^Labels/ }).click();
    await page.getByRole('textbox', { name: 'Search labels…', exact: true }).fill('missing');
    await expect(page.getByText('No results match your search', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear search', exact: true }).last().click();
    await page.screenshot({ path: info.outputPath('organize-labels.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Show messages labeled Receipts', exact: true }).click();
    await expect(page.locator('[data-organize-usage="label"]')).toContainText(
      'Your verification code'
    );
    await page.screenshot({ path: info.outputPath('label-usage.png'), animations: 'disabled' });
    await page
      .locator('[data-organize-usage="label"]')
      .getByRole('button', { name: /Your verification code/ })
      .click();
    await expect(page.locator('[data-organize-usage]')).toHaveCount(0);
    await expect(page.getByText('Your verification code', { exact: true }).first()).toBeVisible();
    await page.goto(extensionUrl(extensionId, `${shell}.html?view=organize`));
    await page.getByRole('tab', { name: /^Filters/ }).click();
    await page
      .getByRole('textbox', { name: 'Search saved filters or criteria…', exact: true })
      .fill('verification');
    await page
      .getByRole('textbox', { name: 'Search saved filters or criteria…', exact: true })
      .press('Tab');
    await page.getByRole('button', { name: 'Edit filter Work messages', exact: true }).click();
    await expect(page.locator('#edit-filter-q')).toHaveValue('verification');
    await page.getByRole('dialog').press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Apply saved filter Work messages', exact: true })
      .click();
    await page.locator('[data-mailbox-open-search]').click();
    await expect(page.getByRole('textbox', { name: /Search emails/i }).first()).toHaveValue(
      'verification'
    );
  });
}
