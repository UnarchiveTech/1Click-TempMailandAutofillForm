import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('provider settings retain their selection and expose individual checks at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailProvider'));
  const provider = page.getByRole('combobox', { name: 'Select mail provider' });
  await expect(provider).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check selected provider' })).toBeVisible();
  await expect(page.getByText('Provider details', { exact: true })).toBeVisible();
  await page.getByText('Provider details', { exact: true }).click();
  await expect(page.locator('.provider-overview')).toContainText('https://');
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth
  );
  expect(horizontalOverflow).toBe(false);
  await page.getByRole('button', { name: 'Check selected provider' }).click();
  await expect(page.locator('.provider-overview')).toContainText(/Checked/);
});

test('provider health comparison fits the mailbox split pane', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.evaluate(() => chrome.storage.local.set({ splitPaneCollapsed: false }));
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('#button-mailbox-create-address').click({ button: 'right' });
  await page.getByRole('button', { name: 'Mail Provider Settings', exact: true }).click();
  const selection = page.getByRole('combobox', { name: 'Select mail provider' });
  await expect(selection).toBeVisible();
  await expect(page.locator('[data-address-trigger]')).toBeVisible();
  const compare = page.getByText('Compare other providers', { exact: true });
  await expect(compare).toBeVisible();
  await expect(compare.locator('..').locator('article').first()).toBeHidden();
  await compare.click();
  await expect(compare.locator('..').locator('article').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('custom instance rows support editing and confirmed removal', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      selectedProvider: 'burner',
      customInstances_burner: [
        {
          id: 'custom_burner_test',
          name: 'custom-test',
          displayName: 'Custom test',
          apiUrl: 'https://example.com/v2',
          isCustom: true,
        },
      ],
    });
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailProvider'));
  await expect(page.getByText('https://example.com/v2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Instance Name', exact: true })).toHaveValue(
    'Custom test'
  );
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove', exact: true });
  await expect(dialog).toContainText('Custom test');
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('https://example.com/v2', { exact: true })).toHaveCount(0);
});
