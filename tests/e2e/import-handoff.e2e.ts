import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('full-page import handoff is scoped to the opened tab', async ({
  context,
  extensionPage: page,
  extensionId,
}) => {
  await page.goto(extensionUrl(extensionId, 'app.html?openImportBackup=1'));
  const dialog = page.getByRole('dialog', { name: 'Import backup' });
  await expect(dialog).toBeVisible();
  expect(new URL(page.url()).searchParams.has('openImportBackup')).toBe(false);
  await page.evaluate(() => {
    chrome.tabs.create = async (details: { url?: string }) => {
      (window as unknown as { handoffUrl: string }).handoffUrl = details.url ?? '';
      return { id: 123 };
    };
  });
  await dialog.getByRole('button', { name: 'Open full page' }).click();
  await expect(dialog).toBeHidden();
  const url = await page.evaluate(() => (window as unknown as { handoffUrl: string }).handoffUrl);
  expect(new URL(url).searchParams.get('openImportBackup')).toBe('1');
  const second = await context.newPage();
  await second.goto(url);
  await expect(second.getByRole('dialog', { name: 'Import backup' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Import backup' })).toHaveCount(0);
  await second.close();
});

test('failed import handoff keeps the dialog open without a shared flag', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.goto(extensionUrl(extensionId, 'app.html?openImportBackup=1'));
  const dialog = page.getByRole('dialog', { name: 'Import backup' });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    chrome.tabs.create = async () => {
      throw new Error('tab unavailable');
    };
    window.open = () => null;
  });
  await dialog.getByRole('button', { name: 'Open full page' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Operation failed')).toBeVisible();
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('openImportBackup')).openImportBackup
    )
  ).toBeUndefined();
  expect(
    await page.evaluate(
      async () => (await chrome.storage.session.get('openImportBackup')).openImportBackup
    )
  ).toBeUndefined();
});
