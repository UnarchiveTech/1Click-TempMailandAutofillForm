/**
 * Ported from the Playwright specs import-handoff, shared-undo-generation,
 * runtime-contract and mailbox-search-screen.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const API = '(globalThis.browser ?? chrome)';

async function until(check: () => Promise<unknown>, what: string) {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await Bun.sleep(100);
  }
}

const IMPORT = { role: 'dialog', name: 'Import backup' };
const FULL_PAGE = { role: 'button', name: 'Open full page', within: IMPORT };

test(`${BROWSER}: the full-page import handoff is scoped to the opened tab`, async () => {
  const page = await open(ext, 'app.html?openImportBackup=1', { width: 900, height: 700 });
  await page.expect(IMPORT, { timeoutMs: 10_000 }).toBeVisible();
  expect(await page.evaluate<boolean>(`location.search.includes('openImportBackup')`)).toBe(false);
  await page.evaluate(`void (${API}.tabs.create = async (details) => {
    window.handoffUrl = details.url ?? '';
    return { id: 123 };
  })`);
  await page.click(FULL_PAGE);
  await page.expect(IMPORT).toBeHidden();
  const url = new URL(await page.evaluate<string>('window.handoffUrl'));
  expect(url.searchParams.get('openImportBackup')).toBe('1');
  const second = await ext.openPage(`${url.pathname.slice(1)}${url.search}`);
  await second.expect(IMPORT, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(IMPORT).toHaveCount(0);
  await second.close();
  await page.close();
});

test(`${BROWSER}: a failed import handoff keeps the dialog open without a shared flag`, async () => {
  const page = await open(ext, 'app.html?openImportBackup=1', { width: 900, height: 700 });
  await page.expect(IMPORT, { timeoutMs: 10_000 }).toBeVisible();
  await page.evaluate(`void (${API}.tabs.create = async () => { throw new Error('tab unavailable'); },
    window.open = () => null)`);
  await page.click(FULL_PAGE);
  await page.expect({ text: 'Operation failed', within: IMPORT }).toBeVisible();
  await page.expect(IMPORT).toBeVisible();
  expect((await ext.storage.get('openImportBackup')).openImportBackup).toBeUndefined();
  expect((await ext.storage.get('openImportBackup', 'session')).openImportBackup).toBeUndefined();
  await page.close();
});

const [first] = demoSeedStorage().addresses;
const second = { ...first, id: 'demo-inbox-2', address: 'second@example.com' };
const twoInboxes = () => ({
  addresses: [first, second],
  emailStorageAddressIndex: { [first.id]: first.address, [second.id]: second.address },
});

test(`${BROWSER}: the unread badge rejects cached counts for colliding message ids`, async () => {
  const message = {
    id: '42',
    from: 'sender@example.com',
    subject: 'Collision',
    received_at: Date.now(),
  };
  const page = await open(ext, 'popup.html', {
    settings: {
      ...twoInboxes(),
      [`storedEmailsByAddress_${first.id}`]: [{ ...message, original_inbox: first.address }],
      [`storedEmailsByAddress_${second.id}`]: [{ ...message, original_inbox: second.address }],
      readEmails: { '42': true, [`${first.address}_42`]: true },
      emailStorageMetadata: {
        [first.id]: { messageCount: 1, unreadCount: 0, revision: 1 },
        [second.id]: { messageCount: 1, unreadCount: 0, revision: 1 },
      },
    },
  });
  await until(
    async () => (await page.evaluate(`${API}.action.getBadgeText({})`)) === '1',
    'the badge'
  );
  await page.close();
});

async function archive(page: TestExtensionPage, address: string) {
  await page.click(
    { role: 'button', name: `Select ${address}`, exact: true },
    { timeoutMs: 10_000 }
  );
  await page.click({
    role: 'button',
    name: 'Archive',
    exact: true,
    within: '[data-selection-strip]',
  });
}

test(`${BROWSER}: a popup change invalidates an app tab's undo`, async () => {
  const app = await open(ext, 'app.html?view=addresses', {
    width: 1000,
    height: 800,
    settings: { ...twoInboxes(), [`storedEmailsByAddress_${second.id}`]: [] },
  });
  await archive(app, first.address);
  const undo = { role: 'button', name: 'Undo', exact: true };
  await app.expect(undo).toBeVisible();
  const token = async () => (await ext.storage.get('_undo_generation'))._undo_generation;
  const firstToken = await token();
  expect(typeof firstToken).toBe('string');

  const popup = await ext.openPage('popup.html?view=addresses');
  await popup.setViewportSize(360, 600);
  await archive(popup, second.address);
  await popup.expect(undo).toBeVisible();
  await until(async () => (await token()) !== firstToken, 'a new undo generation');
  await app.click(undo);
  await app
    .expect({ css: 'p', hasText: 'A newer change replaced that action - nothing was undone' })
    .toBeVisible();
  const stored = (await ext.storage.get('addresses')).addresses as { accountStatus: string }[];
  expect(stored.map((address) => address.accountStatus)).toEqual(['archived', 'archived']);
  await popup.close();
  await app.close();
});

test(`${BROWSER}: runtime messages read stored data and reject unknown providers`, async () => {
  const seed = [{ ...first, id: 'runtime-contract-inbox', address: 'contract@example.com' }];
  const page = await open(ext, 'popup.html', { settings: { addresses: seed } });
  const send = (message: object) =>
    page.evaluate<{ success: boolean; error?: string; addresses?: unknown }>(
      `${API}.runtime.sendMessage(${JSON.stringify(message)})`
    );
  expect(await send({ type: 'getAddresses' })).toEqual({ success: true, addresses: seed });
  const rejected = await send({ type: 'setProvider', provider: 'nonexistent-e2e-provider' });
  expect(rejected.success).toBe(false);
  expect(rejected.error).toBeTruthy();
  await page.close();
});

test(`${BROWSER}: storage changes reach other pages, keeping nulls and separate areas`, async () => {
  const page = await open(ext, 'popup.html');
  const observer = await ext.openPage('app.html');
  await observer.evaluate(`void ${API}.storage.onChanged.addListener((changes, area) => {
    if ('e2eContract' in changes)
      (window.events ??= []).push({ area, change: changes.e2eContract });
  })`);
  await page.evaluate(`(async () => {
    await ${API}.storage.local.set({ e2eContract: null });
    await ${API}.storage.session.set({ e2eContract: 'session' });
  })()`);
  await until(async () => (await observer.evaluate('window.events?.length')) === 2, 'both events');
  expect(await observer.evaluate('window.events')).toEqual([
    { area: 'local', change: { newValue: null } },
    { area: 'session', change: { newValue: 'session' } },
  ]);
  expect(
    await observer.evaluate(
      `${API}.storage.local.get({ e2eContract: 'fallback', absent: 'default' })`
    )
  ).toEqual({ e2eContract: null, absent: 'default' });
  expect(await observer.evaluate(`${API}.storage.session.get('e2eContract')`)).toEqual({
    e2eContract: 'session',
  });
  await ext.storage.remove('e2eContract');
  expect(await observer.evaluate(`${API}.storage.local.get('e2eContract')`)).toEqual({});
  await observer.close();
  await page.close();
});

const SEARCH = '#inbox-search-input';
const SCOPE = '[data-search-address-scope]';
const ACTIONS = '[data-search-actions]';

test(`${BROWSER}: search is scoped to the chosen addresses and returns to the mailbox`, async () => {
  const seed = demoSeedStorage();
  const now = Date.now();
  const page = await open(ext, 'popup.html?view=mailbox', {
    settings: {
      addresses: [
        ...seed.addresses,
        {
          id: 'second',
          address: 'other@example.com',
          provider: 'demo',
          accountStatus: 'active',
          createdAt: now,
          expiresAt: now + 86_400_000,
        },
      ],
      emailStorageAddressIndex: {
        ...(seed as { emailStorageAddressIndex?: object }).emailStorageAddressIndex,
        second: 'other@example.com',
      },
      storedEmailsByAddress_second: [
        {
          id: 'second-mail',
          from: 'security@github.com',
          from_name: 'GitHub',
          subject: 'Other verification code',
          body_plain: 'Your verification code is 778899',
          received_at: now,
          original_inbox: 'other@example.com',
        },
      ],
    },
  });
  const open_ = '[data-mailbox-open-search]';
  await page.expect(open_, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(SEARCH).toBeHidden();
  await page.click(open_);
  await page.expect(SEARCH).toBeFocused();
  await page.expect(SCOPE).toBeVisible();
  await page.expect(ACTIONS).toBeVisible();
  const scopeButton = { role: 'button', within: SCOPE, nth: 'first' } as const;
  const action = (name: string) => ({ role: 'button', name, exact: true, within: ACTIONS });
  await page.expect(scopeButton).toContainText('demo.user@example.com');
  await page.expect(action('Clear')).toHaveCount(0);
  await page.expect({ css: 'svg', within: action('Close') }).toHaveCount(1);
  await page.fill(SEARCH, 'verification');
  await page.expect({ css: 'svg', within: action('Clear') }).toHaveCount(1);
  const mine = { text: 'Your verification code', exact: true, nth: 'first' } as const;
  const other = { text: 'Other verification code', exact: true, nth: 'first' } as const;
  await page.expect(mine).toBeVisible();
  await page.expect({ text: 'Other verification code', exact: true }).toHaveCount(0);
  await page.click(scopeButton);
  await page.check({ label: 'other@example.com', within: SCOPE });
  await page.expect(other).toBeVisible();
  await page.click(scopeButton);
  const selector = { css: '[data-marquee-id] button', nth: 'first' } as const;
  await page.click(selector);
  await page.expect('[data-selection-strip]').toBeVisible();
  await until(async () => {
    const buttons = await page.boundingBox(ACTIONS);
    const strip = await page.boundingBox('[data-selection-strip]');
    return buttons.y + buttons.height <= strip.y + 1;
  }, 'the strip to sit under the search actions');
  await page.click(selector);
  await page.click(action('Clear'));
  await page.expect(SEARCH).toHaveValue('');
  await page.expect(scopeButton).toContainText('demo.user@example.com+1');
  await page.expect(action('Clear')).toHaveCount(0);
  await page.click(action('Close'));
  await page.expect(SCOPE).toHaveCount(0);
  await page.expect('.account-selector-container').toBeVisible();
  await page.expect(open_).toBeFocused();
  await page.keyboard.press('/');
  await page.expect(SEARCH).toBeFocused();
  await page.click(scopeButton);
  await page.check({ label: 'all email addresses', within: SCOPE });
  await page.expect(scopeButton).toContainText('all email addresses');
  await page.click(scopeButton);
  await page.expect(scopeButton).toHaveAttribute('aria-expanded', 'false');
  await page.fill(SEARCH, 'verification');
  await page.expect(other).toBeVisible();
  await page.press('Escape', SEARCH);
  await page.expect(SCOPE).toHaveCount(0);
  await page.expect('.account-selector-container').toBeVisible();
  await page.close();
});

test(`${BROWSER}: wide search uses the shared header and keeps the sidebar`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', { width: 1440, height: 900 });
  await page.expect('.sidebar-nav', { timeoutMs: 10_000 }).toBeVisible();
  const search = `[data-workspace-header] ${SEARCH}`;
  // Focus alone must not open the search screen, and a click would.
  await page.evaluate(`document.querySelector('${search}').focus()`);
  await page.expect('.sidebar-nav').toBeVisible();
  await page.expect(SCOPE).toHaveCount(0);
  await page.press('Enter', search);
  await page.expect(SCOPE).toBeVisible();
  await page.expect('.sidebar-nav').toBeVisible();
  await page.expect({ text: 'No message selected', exact: true }).toBeHidden();
  const { width } = await page.boundingBox(SCOPE);
  expect(width).toBeGreaterThan(420);
  expect(width).toBeLessThanOrEqual(720);
  await page.press('Escape', search);
  await page.expect(SCOPE).toHaveCount(0);
  await page.expect('.sidebar-nav').toBeVisible();
  await page.close();
});
