/**
 * Ported from the Playwright specs locale-packs, sites-actions,
 * otp-archive-preference and mailbox-record-storage.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { LOCKS } from '../../src/utils/mutex';
import {
  commitMailboxPatch,
  readMailboxBags,
} from '../../src/utils/storage/mailbox-record-storage';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

const ROOT = join(import.meta.dirname, '../..');
const LANGUAGES = ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh'] as const;
const KEY = 'storedEmailsByAddress_demo-inbox-1';

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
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

type Mail = { id: string; subject: string; local_archived?: boolean; [key: string]: unknown };

const storedMail = async (): Promise<Mail[]> => {
  const bags = await readMailboxBags({ get: (keys) => ext.storage.get(keys) }, [KEY]);
  return (bags[KEY] ?? []) as unknown as Mail[];
};
const archived = async () =>
  Boolean((await storedMail()).find((mail) => mail.id === 'demo-seed-1')?.local_archived);

test(`${BROWSER}: the language menu keeps both spaces around the separator`, async () => {
  const page = await open(ext, 'popup.html?view=settings');
  for (const language of LANGUAGES) {
    await ext.storage.set({ locale: language, preferredLanguage: language });
    await page.goto('popup.html?view=settings');
    await page.expect('html', { timeoutMs: 10_000 }).toHaveAttribute('lang', language);
    await page.click('#setting-language button[aria-haspopup="listbox"]');
    await page.waitFor('[role="listbox"] [role="option"] bdi');
    const names = await page.evaluate<string[]>(
      `[...document.querySelectorAll('[role="listbox"] [role="option"]')]
        .map((o) => o.querySelector('bdi')?.parentElement?.textContent ?? '')`
    );
    const translated = names.filter((name) => name.includes('|'));
    expect(translated.length).toBeGreaterThan(0);
    for (const name of translated) expect(name).toMatch(/\S \| \S/u);
  }
  await page.close();
});

test(`${BROWSER}: packed dictionaries and the English fallback load in every shell`, async () => {
  const chunks = readdirSync(join(ROOT, `.output/${BROWSER}-mv3/chunks`));
  const page = await open(ext, 'popup.html');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  for (const shell of ['popup', 'sidepanel', 'app']) {
    for (const language of LANGUAGES) {
      const source = await Bun.file(join(ROOT, `src/locales/${language}.json`)).json();
      await ext.storage.set({ locale: language, preferredLanguage: language });
      // Let lazy chunk requests finish before replacing the document.
      await Bun.sleep(300);
      await page.goto(`${shell}.html`);
      await page.expect('html', { timeoutMs: 10_000 }).toHaveAttribute('lang', language);
      const title = source.actionTitle.tempMailAndAutofill;
      await until(async () => (await page.evaluate('document.title')) === title, title);

      if (language !== 'en') {
        const packs = chunks.filter((name) =>
          new RegExp(`^${language}(\\.json)?-[^.]+\\.js$`).test(name)
        );
        expect(packs.length).toBeGreaterThan(0);
        const decoded = await page.evaluate<unknown[]>(
          `Promise.all(${JSON.stringify(packs)}.map(async (name) =>
            (await import((globalThis.browser ?? chrome).runtime.getURL('chunks/' + name))).default))`
        );
        expect(decoded).toContainEqual(source);
      }

      const translated = await page.evaluate(
        `(globalThis.browser ?? chrome).runtime.sendMessage(
          { type: 'translate', key: 'contentAutofill.destinationWarningTitle' })`
      );
      expect(translated).toEqual({
        success: true,
        translated: source.contentAutofill.destinationWarningTitle,
      });
    }
  }
  expect(errors).toEqual([]);
  await page.close();
});

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${BROWSER}: ${shell} Sites shares search and opens the linked inbox`, async () => {
    const seed = demoSeedStorage();
    const now = Date.now();
    const page = await open(ext, `${shell}.html?view=autofill`, {
      width: shell === 'app' ? 1440 : 360,
      height: shell === 'app' ? 900 : 640,
      settings: {
        addresses: [
          ...seed.addresses,
          { ...seed.addresses[0], id: 'site-inbox', address: 'receipts@example.com' },
        ],
        emailStorageAddressIndex: {
          'demo-inbox-1': 'demo.user@example.com',
          'site-inbox': 'receipts@example.com',
        },
        'storedEmailsByAddress_site-inbox': [
          {
            id: 'site-message',
            from: 'billing@shop.example',
            subject: 'Correct site inbox',
            received_at: now,
            body_plain: 'Receipt for this inbox',
          },
        ],
        loginInfo: [
          {
            id: 'site-login',
            domain: 'shop.example',
            email: 'receipts@example.com',
            password: '',
            timestamp: now,
          },
        ],
      },
    });
    const sitesTab = { role: 'tab', name: 'Sites', exact: true };
    await page.click(sitesTab, { timeoutMs: 10_000 });
    const sites = '[data-sites-view]';
    const button = (name: string | RegExp) =>
      ({ role: 'button', name, exact: true, within: sites }) as const;
    const search = {
      role: 'textbox',
      name: 'Search saved sites',
      exact: true,
      within: sites,
    };
    await page.expect(search).toHaveAttribute('data-app-search', '');
    await page.fill(search, 'nonexistent-site');
    await page.expect(sites).toContainText('No sites match your search');
    await page.click({ ...button('Clear search'), nth: 'last' });
    await page.expect(search).toHaveValue('');
    await page.expect(search).toBeFocused();
    await page.fill(search, 'shop.example');
    const site = { ...button(/shop\.example/), nth: 'first' } as const;
    await page.click(site);
    const address = `${sites} [data-site-address="receipts@example.com"]`;
    const openInbox = { role: 'button', name: 'Open inbox', exact: true, within: address };
    await page.expect(openInbox).toBeVisible();
    await ext.clipboard.write('');
    await page.click({ role: 'button', name: 'Copy email', exact: true, within: address });
    await until(async () => (await ext.clipboard.read()) === 'receipts@example.com', 'the copy');
    await page.click(button('Open saved logins'));
    await page
      .expect({ role: 'tab', hasText: 'Saved Logins' })
      .toHaveAttribute('aria-selected', 'true');
    await page.expect('[data-selectable-row="site-login"]').toBeVisible();
    await page.click(sitesTab);
    await page.click(site);
    await page.click(openInbox);
    await until(
      async () => (await ext.storage.get('activeAddressId')).activeAddressId === 'site-inbox',
      'the active inbox'
    );
    await page.expect({ text: 'Correct site inbox', exact: true, nth: 'first' }).toBeVisible();
    await page.close();
  });
}

const offer = { role: 'tab', name: en.automation.autoArchiveOnCopyOtp };
const strip = '[data-strip-dock] [data-otp-archive-offer]';
const copyBadge = '#otp-badge-demo-seed-1';

test(`${BROWSER}: mail retention guidance uses the mailbox notification strip`, async () => {
  const emails = demoSeedStorage(true)[KEY] as Mail[];
  const page = await open(ext, 'popup.html?view=mailbox', {
    legacyDemo: true,
    settings: {
      emailRetentionDays: 30,
      mailCleanupSettings: { action: 'archive' },
      [KEY]: [
        ...emails,
        { ...emails[0], id: 'old-retention-message', received_at: Date.now() - 31 * 86_400_000 },
      ],
    },
  });
  const tab = { role: 'tab', name: en.settings.emailRetention };
  await page.click(tab, { timeoutMs: 10_000 });
  await page
    .expect({
      css: '[data-strip-dock] [role="tabpanel"]',
      hasText: en.inbox.retentionCleanupPrompt.replace('{count}', '1'),
    })
    .toBeVisible();
  await page.click({
    role: 'button',
    name: en.common.close,
    exact: true,
    within: '[data-strip-dock]',
  });
  await page.expect(tab).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: declining the first archive offer survives reopening`, async () => {
  const page = await open(ext, 'popup.html?view=settings', { legacyDemo: true });
  await page
    .expect({ role: 'switch', name: en.automation.autoArchiveOnCopyOtp }, { timeoutMs: 10_000 })
    .toHaveAttribute('aria-checked', 'false');
  await page.goto('popup.html?view=mailbox');
  await page.click(copyBadge, { timeoutMs: 10_000 });
  await page.click(offer);
  await page.expect(strip).toContainText(en.automation.otpArchiveOffer);
  expect(await archived()).toBe(false);
  await page.click({ role: 'button', name: en.automation.otpArchiveKeepOff, within: strip });
  await page.expect(offer).toHaveCount(0);

  await page.reload();
  await page.click(copyBadge, { timeoutMs: 10_000 });
  await page.expect({ css: '[data-toast-container] p', hasText: en.inbox.otpCopied }).toBeVisible();
  await page.expect(offer).toHaveCount(0);
  expect(await archived()).toBe(false);
  await page.close();
});

const readerOffer = async (page: TestExtensionPage) => {
  await page.click({ text: 'Your verification code', exact: true }, { timeoutMs: 10_000 });
  // The list's own code badge answers to the same name until the reader replaces it.
  await page.expect('#otp-badge-demo-seed-1').toHaveCount(0);
  await page.click({ role: 'button', name: 'OTP: 482901', exact: true, nth: 'last' });
};

test(`${BROWSER}: the reader offers consent and archives only on a later copy`, async () => {
  const page = await open(ext, 'popup.html', { legacyDemo: true });
  await readerOffer(page);
  await until(async () => {
    const { automationRules } = await ext.storage.get('automationRules');
    return (
      (automationRules as { otpArchiveConsent?: string } | undefined)?.otpArchiveConsent ===
      'offered'
    );
  }, 'the offer to be recorded');
  await page.expect('[data-otp-archive-offer]').toHaveCount(0);
  await page.goto('popup.html?view=mailbox');
  await page.click(offer, { timeoutMs: 10_000 });
  await page.expect(strip).toContainText(en.automation.otpArchiveOffer);
  await page.click({ role: 'button', name: en.automation.otpArchiveEnable, within: strip });
  await page.expect(offer).toHaveCount(0);
  expect(await archived()).toBe(false);
  await readerOffer(page);
  await until(archived, 'the mail to be archived');
  await page.close();
});

test(`${BROWSER}: legacy mail migrates and staged arrivals appear only with a manifest`, async () => {
  const page = await open(ext, 'popup.html', {
    legacyDemo: true,
    settings: { threadGrouping: false },
  });
  const original = (await storedMail()).map(({ id, subject }) => ({ id, subject }));
  expect(original.length).toBeGreaterThan(0);
  const result = await page.evaluate<{ success: boolean }>(
    `(globalThis.browser ?? chrome).runtime.sendMessage(
      { type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  expect(result.success).toBe(true);
  const root = (await ext.storage.get(KEY))[KEY] as { format: string; keys: string[] };
  expect(root.format).toBe('email-records-v2');
  const records = (await ext.storage.get(root.keys)) as Record<string, Mail>;
  expect(root.keys.map((ref) => ({ id: records[ref].id, subject: records[ref].subject }))).toEqual(
    original
  );
  await page.reload();
  await page.expect({ css: '[id^="email-button-"]', nth: 'first' }).toBeVisible();

  const arrival = '#email-button-migration-arrival';
  // Hold the lock the runtime mailbox writers use during both writes.
  await page.evaluate(
    `void navigator.locks.request(${JSON.stringify(`1click:${LOCKS.EMAILS_STORAGE}`)}, () =>
      new Promise((release) => { window.releaseMailbox = release; }))`
  );
  await until(() => page.evaluate<boolean>('!!window.releaseMailbox'), 'the mailbox lock');
  const messages = await storedMail();
  let manifest: Record<string, unknown> = {};
  await commitMailboxPatch(
    {
      get: (keys) => ext.storage.get(keys),
      set: async (items) => {
        if (KEY in items) manifest = items;
        else await ext.storage.set(items);
      },
    },
    {
      [KEY]: [
        {
          ...messages[0],
          id: 'migration-arrival',
          subject: '新しいメッセージ 🌍',
          received_at: Date.now(),
        },
        ...messages,
      ],
    }
  );
  expect(manifest[KEY]).toMatchObject({ format: 'email-records-v2' });
  // Staged records belong to the next commit and must be invisible to readers.
  await Bun.sleep(500);
  await page.expect(arrival).toHaveCount(0);
  await ext.storage.set(manifest);
  await page.evaluate('window.releaseMailbox()');
  await page.expect(arrival).toBeVisible();
  await page.reload();
  expect((await storedMail()).map(({ id }) => id)).toContain('migration-arrival');
  await page.expect(arrival, { timeoutMs: 10_000 }).toBeVisible();
  await page.close();
});
