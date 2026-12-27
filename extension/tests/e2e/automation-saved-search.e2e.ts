import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('an inactive Automation filter matches real rule status and can be saved and restored', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      mailboxRules: [
        {
          id: 'active-test',
          name: 'Active fixture',
          enabled: true,
          contains: 'active-fixture',
          field: 'subject',
          matchingVersion: 2,
          silenceNotifications: true,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'inactive-test',
          name: 'Inactive fixture',
          enabled: false,
          contains: 'inactive-fixture',
          field: 'subject',
          matchingVersion: 2,
          silenceNotifications: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="automation"]').click();
  const dialog = page.getByRole('dialog', { name: 'Automation', exact: true });
  await dialog.getByRole('tab', { name: /^Mailbox rules/ }).click();
  const active = dialog.locator('#rule-row-active-test');
  const inactive = dialog.locator('#rule-row-inactive-test');
  await expect(active).toBeVisible();
  await expect(inactive).toBeVisible();
  await dialog.getByRole('button', { name: 'Filter shortcuts', exact: true }).click();
  await page.getByRole('button', { name: /is:inactive/ }).click();
  await expect(active).toHaveCount(0);
  await expect(inactive).toBeVisible();

  const openFilters = dialog.getByRole('button', { name: 'Saved filters', exact: true });
  await openFilters.click();
  const filters = page.getByRole('region', { name: 'Saved filters' });
  await filters.getByRole('textbox', { name: 'Filter name' }).fill('Paused rules');
  await filters.getByRole('button', { name: 'Save filter', exact: true }).click();
  await expect(filters.getByRole('button', { name: 'Paused rules', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Clear search', exact: true }).first().click();
  await expect(active).toBeVisible();
  await openFilters.click();
  await filters.getByRole('button', { name: 'Paused rules', exact: true }).click();
  await expect(active).toHaveCount(0);
  await inactive.focus();
  await page.keyboard.press('Space');
  await expect(inactive).toHaveCount(0);
});

test('an Addresses preset restores a filter without a search query', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=addresses'));
  const search = page.getByRole('textbox', { name: 'Search addresses', exact: true });
  await expect(search).toHaveValue('');
  await page.locator('#button-addresses-filter').click();
  await page.getByRole('menuitemcheckbox', { name: 'Has tags' }).click();
  await page.keyboard.press('Escape');
  const saved = page.getByRole('button', { name: 'Saved filters', exact: true });
  await saved.click();
  const panel = page.getByRole('region', { name: 'Saved filters' });
  await panel.getByRole('textbox', { name: 'Filter name' }).fill('Tagged addresses');
  await panel.getByRole('button', { name: 'Save filter', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Tagged addresses', exact: true })).toBeVisible();
  await page.goto(extensionUrl(extensionId, 'app.html?view=addresses'));
  await saved.click();
  await panel.getByRole('button', { name: 'Tagged addresses', exact: true }).click();
  await page.locator('#button-addresses-filter').click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Has tags' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await expect(search).toHaveValue('');
});

test('provider tabs count and filter the addresses in the current section', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    await chrome.storage.local.set({
      addresses: [
        ...addresses,
        {
          ...addresses[0],
          id: 'raceco-fixture',
          address: 'raceco-fixture@example.test',
          provider: 'burner',
          instanceUrl: 'https://raceco.dpdns.org/api/v2',
        },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const tabs = page.getByRole('tablist', { name: /Provider/i });
  await expect(tabs.getByRole('tab', { name: /^All/ })).toHaveAttribute('aria-selected', 'true');
  const raceco = tabs.getByRole('tab', { name: /Raceco.*1/i });
  await expect(raceco.locator('[data-tab-avatar]')).toBeVisible();
  await raceco.click();
  await expect(
    page.getByRole('button', { name: 'raceco-fixture@example.test', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'demo.user@example.com', exact: true })
  ).toHaveCount(0);
  await page.locator('#button-addresses-filter').click();
  await expect(page.getByRole('menuitemradio', { name: 'Raceco', exact: true })).toBeVisible();
});

test('Identity actions fit on the default picker strip at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=autofill'));
  await page.getByRole('tab', { name: /^Identities/ }).click();
  const strip = page.locator('.identity-default-strip');
  await expect(strip.getByRole('combobox', { name: 'Default' })).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Export CSV' })).toBeVisible();
  const importButton = strip.getByRole('button', { name: 'Import', exact: true });
  await importButton.click();
  await expect(strip).toBeVisible();
  const box = await importButton.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 360) + (box?.width ?? 1)).toBeLessThanOrEqual(360);
});
