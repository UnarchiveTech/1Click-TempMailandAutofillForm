import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('Automation from the icon rail edits inside one dialog and guards dirty rules', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const collapse = page.locator('[data-sidebar-collapse]');
  if ((await collapse.getAttribute('aria-expanded')) === 'false') {
    await collapse.click();
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  }
  await collapse.click();
  const rail = page.locator('aside.sidebar-nav');
  await expect(rail.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  const opener = rail.getByRole('button', { name: 'Automation', exact: true });
  await opener.click();

  const dialog = page.getByRole('dialog', { name: 'Automation', exact: true });
  await dialog.getByRole('tab', { name: /^Mailbox rules/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).first().click();
  const match = dialog.getByRole('textbox', { name: 'Match text', exact: true });
  await match.fill('alerts@example.test');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog.getByText('Discard unsaved changes?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(match).toHaveValue('alerts@example.test');

  await page.setViewportSize({ width: 720, height: 820 });
  await expect(dialog).toBeVisible();
  await expect(match).toHaveValue('alerts@example.test');
  await page.setViewportSize({ width: 1200, height: 840 });
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(dialog.getByRole('tab', { name: /^Mailbox rules/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('Organize keeps the Labels tab and search after saving an inline edit', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html'));
  await page.locator('[data-sidebar-destination="organize"]').click();

  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  const labels = dialog.getByRole('tab', { name: /^Labels/ });
  await labels.click();
  await dialog.getByRole('button', { name: 'New label', exact: true }).click();
  await dialog.getByPlaceholder('New label name').fill('Updates');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();

  const search = dialog.getByRole('textbox', { name: 'Search labels…', exact: true });
  await search.fill('Update');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await dialog.getByRole('textbox', { name: 'Rename', exact: true }).fill('Updates and news');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByText('Updates and news', { exact: true })).toBeVisible();
  await expect(labels).toHaveAttribute('aria-selected', 'true');
  await expect(search).toHaveValue('Update');
});
