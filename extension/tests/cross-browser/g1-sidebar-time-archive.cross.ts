/**
 * Sidebar controls, navbar customization, mail timestamps and ZIP backups.
 * Ported from the Playwright spec sidebar-time-archive (without screenshots).
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { Uint8ArrayReader, ZipReader } from '@zip.js/zip.js/lib/zip-core-custom.js';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { strFromU8, unzipSync } from 'fflate';
import en from '../../src/locales/en.json' with { type: 'json' };
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
  // Firefox opens a Save As dialog that no test can answer, so it is turned off.
  if (BROWSER === 'firefox')
    await ext.addInitScript(`(() => {
      const downloads = globalThis.browser?.downloads;
      if (!downloads) return;
      const download = downloads.download.bind(downloads);
      downloads.download = (options) => download({ ...options, saveAs: false });
    })()`);
});

afterAll(async () => {
  await ext?.close();
});

async function until(check: () => Promise<boolean>, what: string) {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await Bun.sleep(100);
  }
}
const button = (name: string, within?: string | object) => ({
  role: 'button',
  name,
  exact: true,
  ...(within ? { within } : {}),
});
const textOf = (page: TestExtensionPage, selector: string) =>
  page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);

for (const position of ['left', 'right']) {
  test(`${BROWSER}: sidebar controls and external address picker: ${position}`, async () => {
    const page = await open(ext, 'app.html?view=mailbox', {
      width: 1440,
      height: 900,
      settings: { sidebarPosition: position, sidebarCollapsed: false, uiDensity: 'expanded' },
    });
    const collapse = button(en.common.collapseSidebar, '.sidebar-nav');
    await page.expect(collapse, { timeoutMs: 10_000 }).toBeVisible();
    const logo = await page.boundingBox('[data-workspace-header] [data-workspace-brand]');
    expect((await page.boundingBox(collapse)).y).toBeGreaterThan(logo.y + logo.height);
    const LANG =
      '[data-workspace-header] [data-workspace-preferences] button[aria-haspopup="listbox"]';
    const flag = (code: string) => `${LANG} [data-country-flag="${code}"]`;
    await page.expect(LANG).toHaveText('EN');
    await page.expect(flag('gb')).toBeVisible();
    await page.click(LANG);
    const list = { role: 'listbox', name: en.preferences.language };
    await page.expect(list).toBeVisible();
    await page.click({ role: 'option', hasText: 'Deutsch' });
    await page.expect(LANG, { timeoutMs: 10_000 }).toContainText('DE');
    await page.expect(flag('de')).toBeVisible();
    await page.click(LANG);
    await page.click({ role: 'option', hasText: 'English' });
    await page.expect(LANG, { timeoutMs: 10_000 }).toContainText('EN');
    await page.expect(LANG).toBeEnabled();
    // Re-translate duration on language change, without waiting for a minute tick.
    await until(async () => {
      const notch = await textOf(page, '.notch');
      return !notch.includes('1 T') && notch.includes('1d');
    }, 'the English duration');
    const ADDRESS = '.sidebar-nav button[aria-controls="sidebar-address-picker"]';
    await page.click(ADDRESS);
    const PICKER = '#sidebar-address-picker';
    await page.expect(PICKER).toBeVisible();
    expect(
      await page.evaluate(`document.querySelector('${PICKER}').parentElement === document.body`)
    ).toBe(true);
    const rail = await page.boundingBox('.sidebar-nav');
    const picker = await page.boundingBox(PICKER);
    if (position === 'left') expect(picker.x).toBeGreaterThanOrEqual(rail.x + rail.width);
    else expect(picker.x + picker.width).toBeLessThanOrEqual(rail.x);
    await page.evaluate(`document.querySelector('#sidebar-address-search').focus()`);
    await page.keyboard.press('Escape');
    await page.expect({ css: PICKER }).toHaveCount(0);
    await page.expect(ADDRESS).toBeFocused();
    await page.click(collapse);
    await page.expect('.sidebar-nav').toHaveAttribute('data-icon-rail', 'true');
    await page.expect(button(en.common.expandSidebar, '.sidebar-nav')).toBeVisible();
    await page.expect(LANG).toHaveText('EN');
    await page.expect(flag('gb')).toBeVisible();
    await page.evaluate(`document.querySelector('${LANG}').focus()`);
    await page.keyboard.press('Enter');
    await page.expect(list).toBeVisible();
    const trigger = await page.boundingBox(LANG);
    const menu = await page.boundingBox(list);
    expect(menu.y).toBeGreaterThanOrEqual(trigger.y + trigger.height);
    expect(menu.x).toBeGreaterThanOrEqual(0);
    expect(menu.x + menu.width).toBeLessThanOrEqual(1440);
    await page.keyboard.press('Escape');
    await page.expect(LANG).toBeFocused();
    expect(
      await page.evaluate(
        `(() => { const n = document.querySelector('.sidebar-nav'); return n.scrollWidth <= n.clientWidth; })()`
      )
    ).toBe(true);
    await page.close();
  });
}

test(`${BROWSER}: navbar customization only offers capabilities the UI produces`, async () => {
  const page = await open(ext, 'app.html?view=settings', { width: 1280, height: 720 });
  await page.click({ text: en.navbarOrder.title, exact: true, nth: 0 }, { timeoutMs: 10_000 });
  const group = (label: string) => ({
    role: 'group',
    name: en.settings.navIndicatorFor.replace('{item}', label),
    exact: true,
  });
  // The setting is rendered twice, one copy hidden.
  const mailbox = { ...group(en.nav.mailbox), nth: 0 };
  await page.expect(mailbox).toBeVisible();
  await page.expect({ role: 'button', within: mailbox }).toHaveCount(2);
  for (const label of [en.nav.addresses, en.nav.autofill, en.common.settings, en.nav.about])
    await page.expect(group(label)).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: mail timestamps follow the setting and show deleted-mail details`, async () => {
  const now = Date.now();
  const page = await open(ext, 'popup.html', {
    settings: {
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
    },
  });
  const fresh = '#email-button-fresh [data-mail-timestamp]';
  const deleted = '#email-button-deleted [data-mail-timestamp]';
  await page.expect(fresh, { timeoutMs: 10_000 }).toContainText(en.mailTimestamp.new);
  await page.expect({ css: `${fresh} svg` }).toHaveCount(0);
  await page.expect({ css: `${deleted} svg` }).toHaveCount(1);
  await page.expect(deleted).toHaveAttribute('data-tooltip', /Received:[\s\S]*\nDeleted:/);
  await ext.storage.set({ mailTimeFormat: '12' });
  await page.expect(`${deleted} time`).toHaveText(/(?:AM|PM)/);
  await page.close();
});

/** Opens the export dialog with ZIP picked. */
async function zipDialog() {
  const page = await open(ext, 'app.html?view=settings', { width: 1280, height: 720 });
  await page.click(button(en.preferences.exportDataAria), { timeoutMs: 10_000 });
  const dialog = { role: 'dialog', name: en.backup.exportTitle };
  await page.expect(dialog).toBeVisible();
  await page.click({
    role: 'combobox',
    name: en.backupArchive.format,
    exact: true,
    within: dialog,
  });
  await page.click({ role: 'option', name: 'ZIP', exact: true });
  return { page, dialog };
}

test(`${BROWSER}: the ZIP export is explorable`, async () => {
  const { page, dialog } = await zipDialog();
  await page.expect({ text: en.backupArchive.hint, exact: true, within: dialog }).toBeVisible();
  const download = await ext.waitForDownload(
    () => page.click(button(en.backup.exportAction, dialog), { real: true }),
    { timeoutMs: 30_000 }
  );
  expect(download.name).toMatch(/\.zip$/);
  const files = unzipSync(await readFile(download.path));
  const payload = JSON.parse(strFromU8(files['backup.json'] as Uint8Array));
  expect(payload.version).toBe('3.0');
  expect(Object.keys(files).some((name) => name.startsWith('settings/'))).toBe(true);
  expect(Object.keys(files).some((name) => name.endsWith('.eml'))).toBe(true);
  await page.close();
});

test(`${BROWSER}: a protected ZIP imports through the password and restore preview`, async () => {
  const { page, dialog } = await zipDialog();
  await page.click({ text: en.preferences.encryptBackupPrompt, exact: true, within: dialog });
  const field = (placeholder: string) => `input[placeholder="${placeholder}"]`;
  await page.fill(field(en.preferences.passwordPlaceholder), 'Fixture-Archive-712');
  await page.fill(field(en.preferences.confirmPasswordPlaceholder), 'Fixture-Archive-712');
  const download = await ext.waitForDownload(
    () => page.click(button(en.backup.exportAction, dialog), { real: true }),
    { timeoutMs: 30_000 }
  );
  const reader = new ZipReader(new Uint8ArrayReader(await readFile(download.path)), {
    useWebWorkers: false,
  });
  try {
    const entries = await reader.getEntries();
    expect(entries.length).toBeGreaterThan(4);
    expect(entries.filter((entry) => !entry.encrypted)).toMatchObject([
      { filename: expect.stringMatching(/^1click-argon2id-v1-[a-f0-9]{32}$/), uncompressedSize: 0 },
    ]);
  } finally {
    await reader.close();
  }
  await page.expect(dialog).toHaveCount(0);
  await page.click(button(en.preferences.importDataAria));
  await page.setInputFiles({ css: 'input[type="file"]', nth: 0, hidden: true }, download.path);
  const password = field(en.preferences.enterPassword);
  await page.expect(password, { timeoutMs: 10_000 }).toBeVisible();
  await page.fill(password, 'Wrong-password-712');
  await page.click(button(en.backup.unlockBackup));
  await page.expect({ role: 'alert' }, { timeoutMs: 15_000 }).toBeVisible();
  await page.fill(password, 'Fixture-Archive-712');
  await page.click(button(en.backup.unlockBackup));
  await page.expect({ css: password }, { timeoutMs: 15_000 }).toHaveCount(0);
  await page.expect({ text: en.backup.chooseWhatToImport, exact: true }).toBeVisible();
  await page.close();
});
