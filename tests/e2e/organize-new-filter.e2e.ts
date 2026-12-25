import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('sidebar creates a saved filter and does not reopen it after navigation', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => chrome.storage.local.set({ uiDensity: 'expanded' }));
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await expect(dialog).toBeVisible();
  const selectedTab = dialog.getByRole('tab', { name: /Saved Searches/ });
  await selectedTab.click();
  await expect(selectedTab).toHaveAttribute('aria-selected', 'true');
  await dialog.getByRole('button', { name: 'New filter', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Filter name', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await dialog.locator('#edit-filter-name').fill('Github notices');
  await dialog.locator('#edit-filter-q').fill('Github');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByText('Github notices', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.locator('[data-sidebar-destination="mailbox"]').click();
  await page.locator('[data-sidebar-destination="organize"]').click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Filter name', exact: true })).toHaveCount(0);
});
