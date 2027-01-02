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
  const selectedTab = dialog.getByRole('tab', { name: /^Filters/ });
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

test('a saved filter opens from its own keyboard shortcut', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await dialog.getByRole('tab', { name: /^Filters/ }).click();
  await dialog.getByRole('button', { name: 'New filter', exact: true }).click();
  await dialog.locator('#edit-filter-name').fill('Github notices');
  await dialog.locator('#edit-filter-q').fill('Github');
  const recorder = dialog.locator('#edit-filter-shortcut');
  await recorder.focus();
  // An app shortcut and a plain letter are both refused.
  await page.keyboard.press('Alt+Shift+D');
  await expect(dialog.getByRole('alert')).toHaveText('Those keys are already in use.');
  // So is a key the browser holds for one of AltBox's own commands.
  await page.keyboard.press('Alt+Shift+G');
  // Where the browser could not assign it (Chrome on Linux), it is refused as a system key instead.
  const held = await page.evaluate(async () =>
    (await chrome.commands.getAll()).some((c: { shortcut?: string }) =>
      ['Alt+Shift+N', '⌥⇧N'].includes(c.shortcut ?? '')
    )
  );
  await page.keyboard.press('Alt+Shift+N');
  await expect(dialog.getByRole('alert')).toContainText(held ? 'already in use' : 'Use Alt');
  await page.keyboard.press('g');
  await expect(dialog.getByRole('alert')).toContainText('Use Alt');
  await page.keyboard.press('Alt+Shift+G');
  await expect(recorder).toContainText('G');
  await expect(dialog.getByRole('alert')).toHaveText('');
  await page.screenshot({ path: 'test-output/filter-shortcut-edit.png' });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.locator('kbd')).toContainText('G');
  await page.screenshot({ path: 'test-output/filter-shortcut-list.png' });

  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('[data-sidebar-destination="mailbox"]').click();
  await page.locator('[data-sidebar-destination="addresses"]').click();
  await page.keyboard.press('Alt+Shift+G');
  await expect(page.locator('header input').first()).toHaveValue('Github');
});
