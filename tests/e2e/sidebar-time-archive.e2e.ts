import { readFile } from 'node:fs/promises';
import { Uint8ArrayReader, ZipReader } from '@zip.js/zip.js/lib/zip-core-custom.js';
import { strFromU8, unzipSync } from 'fflate';
import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

for (const position of ['left', 'right']) {
  test(`sidebar controls and external address picker: ${position}`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(
      async (sidebarPosition) =>
        chrome.storage.local.set({
          sidebarPosition,
          sidebarCollapsed: false,
          uiDensity: 'expanded',
        }),
      position
    );
    await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
    const sidebar = page.locator('.sidebar-nav');
    const header = page.locator('[data-workspace-header]');
    const logo = header.locator('[data-workspace-brand]');
    const collapse = sidebar.getByRole('button', { name: en.common.collapseSidebar, exact: true });
    await expect(collapse).toBeVisible();
    const [a, b] = await Promise.all([logo.boundingBox(), collapse.boundingBox()]);
    expect(b?.y).toBeGreaterThan((a?.y || 0) + (a?.height || 0));
    const language = header.locator('[data-workspace-preferences] button[aria-haspopup="listbox"]');
    await expect(language).toHaveText('EN');
    await expect(language.locator('[data-country-flag="gb"]')).toBeVisible();
    await language.click();
    await expect(page.getByRole('listbox', { name: en.preferences.language })).toBeVisible();
    await page.getByRole('option').filter({ hasText: 'Deutsch' }).click();
    await expect(language).toContainText('DE');
    await expect(language.locator('[data-country-flag="de"]')).toBeVisible();
    await language.click();
    await page.getByRole('option').filter({ hasText: 'English' }).click();
    await expect(language).toContainText('EN');
    await expect(language).toBeEnabled();
    // Re-translate duration on language change, without waiting for a minute tick.
    await expect(page.locator('.notch')).not.toContainText('1 T');
    await expect(page.locator('.notch')).toContainText('1d');
    const address = sidebar.locator('button[aria-controls="sidebar-address-picker"]');
    await address.click();
    const picker = page.locator('#sidebar-address-picker');
    await expect(picker).toBeVisible();
    expect(await picker.evaluate((node) => node.parentElement === document.body)).toBe(true);
    const [railRect, pickerRect] = await Promise.all([sidebar.boundingBox(), picker.boundingBox()]);
    if (!railRect || !pickerRect) throw new Error('Sidebar and picker must have visible bounds');
    if (position === 'left')
      expect(pickerRect.x).toBeGreaterThanOrEqual(railRect.x + railRect.width);
    else expect(pickerRect.x + pickerRect.width).toBeLessThanOrEqual(railRect.x);
    await page.locator('#sidebar-address-search').press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(address).toBeFocused();
    await page.screenshot({
      path: info.outputPath(`sidebar-${position}-expanded.png`),
      animations: 'disabled',
    });
    await collapse.click();
    await expect(sidebar).toHaveAttribute('data-icon-rail', 'true');
    await expect(
      sidebar.getByRole('button', { name: en.common.expandSidebar, exact: true })
    ).toBeVisible();
    await expect(language).toHaveText('EN');
    await expect(language.locator('[data-country-flag="gb"]')).toBeVisible();
    await language.press('Enter');
    const languages = page.getByRole('listbox', { name: en.preferences.language });
    await expect(languages).toBeVisible();
    const [triggerRect, menuRect] = await Promise.all([
      language.boundingBox(),
      languages.boundingBox(),
    ]);
    if (!triggerRect || !menuRect) throw new Error('Language controls need visible bounds');
    expect(menuRect.y).toBeGreaterThanOrEqual(triggerRect.y + triggerRect.height);
    expect(menuRect.x).toBeGreaterThanOrEqual(0);
    expect(menuRect.x + menuRect.width).toBeLessThanOrEqual(1440);
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    expect(await sidebar.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({
      path: info.outputPath(`sidebar-${position}-collapsed.png`),
      animations: 'disabled',
    });
  });
}

test('navigation customization only offers capabilities produced by the UI', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  await page.getByText(en.navbarOrder.title, { exact: true }).first().click();
  const mailboxOptions = page.getByRole('group', {
    name: en.settings.navIndicatorFor.replace('{item}', en.nav.mailbox),
    exact: true,
  });
  await expect(mailboxOptions).toBeVisible();
  await expect(mailboxOptions.getByRole('button')).toHaveCount(2);
  for (const label of [en.nav.addresses, en.nav.autofill, en.common.settings, en.nav.about]) {
    await expect(
      page.getByRole('group', {
        name: en.settings.navIndicatorFor.replace('{item}', label),
        exact: true,
      })
    ).toHaveCount(0);
  }
});

test('mail timestamps follow the setting and expose truthful deleted-mail details', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const now = Date.now();
  await page.evaluate(
    async (now) =>
      chrome.storage.local.set({
        mailTimeFormat: '24',
        'storedEmailsByAddress_demo-inbox-1': [
          {
            id: 'fresh',
            subject: 'Fresh message',
            from: 'sender@example.com',
            received_at: now - 20000,
          },
          {
            id: 'deleted',
            subject: 'Stored message',
            from: 'sender@example.com',
            received_at: now - 7200000,
            local_only: true,
            local_only_since: now - 3500000,
            server_deleted_at: now - 3600000,
          },
        ],
      }),
    now
  );
  await page.reload();
  const fresh = page.locator('#email-button-fresh [data-mail-timestamp]');
  const deleted = page.locator('#email-button-deleted [data-mail-timestamp]');
  await expect(fresh).toContainText(en.mailTimestamp.new);
  await expect(fresh.locator('svg')).toHaveCount(0);
  await expect(deleted.locator('svg')).toHaveCount(1);
  await expect(deleted).toHaveAttribute('data-tooltip', /Received:.*\nDeleted:/s);
  await page.evaluate(async () => chrome.storage.local.set({ mailTimeFormat: '12' }));
  await expect(deleted.locator('time')).toHaveText(/(?:AM|PM)/);
  await page.screenshot({
    path: info.outputPath('mail-times-360x600.png'),
    animations: 'disabled',
  });
});

test('ZIP export is explorable', async ({ extensionPage: page, extensionId }) => {
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  await page.getByRole('button', { name: en.preferences.exportDataAria, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: en.backup.exportTitle });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox', { name: en.backupArchive.format, exact: true }).click();
  await page.getByRole('option', { name: 'ZIP', exact: true }).click();
  await expect(dialog.getByText(en.backupArchive.hint, { exact: true })).toBeVisible();
  const downloadEvent = page.waitForEvent('download');
  await dialog.getByRole('button', { name: en.backup.exportAction, exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const filePath = await download.path();
  if (!filePath) throw new Error('ZIP download path is missing');
  const files = unzipSync(await readFile(filePath));
  const payload = JSON.parse(strFromU8(files['backup.json']));
  expect(payload.version).toBe('3.0');
  expect(Object.keys(files).some((name) => name.startsWith('settings/'))).toBe(true);
  expect(Object.keys(files).some((name) => name.endsWith('.eml'))).toBe(true);
});

test('password-protected ZIP export imports through the password and restore preview', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  await page.getByRole('button', { name: en.preferences.exportDataAria, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: en.backup.exportTitle });
  await dialog.getByRole('combobox', { name: en.backupArchive.format, exact: true }).click();
  await page.getByRole('option', { name: 'ZIP', exact: true }).click();
  await dialog.getByText(en.preferences.encryptBackupPrompt, { exact: true }).click();
  await dialog
    .getByPlaceholder(en.preferences.passwordPlaceholder, { exact: true })
    .fill('Fixture-Archive-712');
  await dialog
    .getByPlaceholder(en.preferences.confirmPasswordPlaceholder, { exact: true })
    .fill('Fixture-Archive-712');
  const downloadEvent = page.waitForEvent('download');
  await dialog.getByRole('button', { name: en.backup.exportAction, exact: true }).click();
  const download = await downloadEvent;
  const path = await download.path();
  if (!path) throw new Error('Encrypted ZIP download path is missing');
  const bytes = await readFile(path);
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
  try {
    const entries = await reader.getEntries();
    expect(entries.length).toBeGreaterThan(4);
    expect(entries.filter((entry) => !entry.encrypted)).toMatchObject([
      { filename: expect.stringMatching(/^1click-argon2id-v1-[a-f0-9]{32}$/), uncompressedSize: 0 },
    ]);
  } finally {
    await reader.close();
  }
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: en.preferences.importDataAria, exact: true }).click();
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: 'protected.zip', mimeType: 'application/zip', buffer: bytes });
  const password = page.getByPlaceholder(en.preferences.enterPassword, { exact: true });
  await expect(password).toBeVisible();
  await password.fill('Wrong-password-712');
  await page.getByRole('button', { name: en.backup.unlockBackup, exact: true }).click();
  // Wait for the rejection: the password field stays visible while it is checked.
  await expect(page.getByRole('alert')).toBeVisible();
  await password.fill('Fixture-Archive-712');
  await page.getByRole('button', { name: en.backup.unlockBackup, exact: true }).click();
  await expect(password).toHaveCount(0);
  await expect(page.getByText(en.backup.chooseWhatToImport, { exact: true })).toBeVisible();
});
