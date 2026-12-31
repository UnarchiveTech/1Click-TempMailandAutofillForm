/**
 * Related messages, hold-to-discover shortcuts and the clipboard countdown.
 * Ported from the Playwright spec selected-features (without screenshots).
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

const API = '(globalThis.browser ?? chrome)';

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const button = (name: string, within?: string | object) => ({
  role: 'button',
  name,
  exact: true,
  ...(within ? { within } : {}),
});
const LOGIN_TAB = { role: 'tab', hasText: /^\s*Saved Logins/ };
const login = (id: string, password = '') => ({
  id,
  domain: 'shop.example',
  email: 'demo.user@example.com',
  password,
  timestamp: Date.now(),
});
const loginRow = (id: string) => `[data-selectable-row="${id}"] [data-row-primary]`;
const DISCOVERY = { css: '[data-shortcut-discovery]' };
const HELP = { role: 'dialog', name: 'Keyboard Shortcuts', exact: true };

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${BROWSER}: ${shell}: related-message timeline and hold-to-discover shortcuts`, async () => {
    const now = Date.now();
    const mail = (id: string, subject: string, extra = {}) => ({
      id,
      from: 'Shop <billing@shop.example>',
      subject,
      received_at: now,
      body_plain: `Message body: ${subject}`,
      ...extra,
    });
    const page = await open(ext, `${shell}.html?view=autofill`, {
      width: shell === 'app' ? 1440 : 360,
      height: shell === 'app' ? 900 : 640,
      settings: {
        loginInfo: [login('timeline-login')],
        'storedEmailsByAddress_demo-inbox-1': [
          mail('verify', 'Verify your email', { otp: '123456' }),
          mail('receipt', 'Order receipt'),
          mail('security', 'New login alert'),
          mail('unrelated', 'shop.example receipt', { from: 'x@other.example' }),
          mail('deleted', 'Deleted receipt', { local_deleted: true }),
        ],
        'archivedEmailsByAddress_demo-inbox-1': [mail('archived', 'Archived receipt')],
      },
    });
    await page.click(LOGIN_TAB, { timeoutMs: 10_000 });
    await page.click(loginRow('timeline-login'));
    const opener = button('Related messages');
    await page.expect(opener).toBeVisible();
    await page.evaluate(
      `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === 'Related messages').focus()`
    );
    await page.keyboard.press('Enter');
    const dialog = '[data-related-messages]';
    const messages = { css: `${dialog} [data-related-message]` };
    await page.expect(messages, { timeoutMs: 10_000 }).toHaveCount(4);
    await page.expect(dialog).not.toContainText('Deleted receipt');
    await page.click({ role: 'combobox', name: 'Category', exact: true, within: dialog });
    await page.click({ role: 'option', name: 'Security alerts', exact: true });
    await page.expect(messages).toHaveCount(1);
    await page.expect(`${dialog} [data-filter-chip="kind"]`).toContainText('Security alerts');
    await page.fill({ role: 'textbox', within: dialog }, 'no-matching-message');
    await page.expect(dialog).toContainText('No matching messages');
    await page.click(`${dialog} [data-filter-chip="query"]`);
    await page.expect(messages).toHaveCount(1);
    const view = button('View message', dialog);
    const focusView = () =>
      page.evaluate(
        `[...document.querySelectorAll('${dialog} button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === 'View message').focus()`
      );
    await focusView();
    await page.keyboard.press('Enter');
    await page.expect('[data-related-source]').toContainText('Message body: New login alert');
    await page.expect({ role: 'dialog' }).toHaveCount(1);
    await page.click(button('Back to results'));
    await page.expect(view).toBeFocused();
    await page.keyboard.press('Enter');
    await page.expect('[data-related-source]').toBeVisible();
    await page.keyboard.press('Escape');
    await page.expect({ css: '[data-related-source]' }).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.expect({ css: dialog }).toHaveCount(0);
    await page.expect(loginRow('timeline-login')).toBeFocused();

    // A held hint must not move focus or survive key release.
    await page.keyboard.down('Shift');
    await page.keyboard.down('?');
    await page.expect(DISCOVERY).toHaveCount(1);
    await page.expect(loginRow('timeline-login')).toBeFocused();
    await page.keyboard.up('?');
    await page.keyboard.up('Shift');
    await page.expect(DISCOVERY).toHaveCount(0);
    await page.keyboard.press('?');
    await page.expect(HELP).toBeVisible();
    await page.keyboard.press('?');
    await page.expect(HELP).toHaveCount(0);
    await page.evaluate(`document.querySelector('[data-app-search]').focus()`);
    await page.keyboard.press('?');
    await page.expect(DISCOVERY).toHaveCount(0);
    await page.expect(HELP).toHaveCount(0);
    await page.close();
  });
}

test(`${BROWSER}: the clipboard countdown shows clearing, retries and removal`, async () => {
  const page = await open(ext, 'popup.html', { height: 640 });
  // An unverifiable clear: a readable, empty clipboard would retire the hash.
  await page.evaluate(`Object.defineProperty(navigator.clipboard, 'readText', {
    configurable: true, value: async () => { throw new Error('unavailable in this fixture'); } })`);
  const queue = (entry: object) =>
    ext.storage.set({
      clipboardPurgeQueue: [{ hash: 'test-hash', copiedAt: Date.now(), ...entry }],
    });
  await queue({ purgeAt: Date.now() + 12000 });
  await page.click({
    role: 'tab',
    name: en.privacy.clipboardTitle,
    exact: true,
    within: '[data-strip-dock]',
  });
  const banner = '[data-strip-dock] [data-clipboard-countdown]';
  await page.expect(banner).toContainText('Automatic clipboard clear in');
  await page.expect(`${banner} [role="timer"]`).toHaveAttribute('aria-live', 'off');
  await queue({ purgeAt: Date.now() + 60000, attempts: 1 });
  await page.expect(banner).toContainText('awaiting verification');
  await ext.storage.remove(['clipboardPurgeQueue']);
  await page.expect({ css: banner }).toHaveCount(0);
  await page.close();
});

for (const look of [
  { theme: 'dark', language: 'en', label: 'Related messages' },
  { theme: 'light', language: 'ar', label: 'الرسائل المرتبطة' },
]) {
  test(`${BROWSER}: related messages ${look.theme}/${look.language} fit the popup`, async () => {
    const page = await open(ext, 'popup.html?view=loginInfo', {
      height: 640,
      settings: {
        themeMode: look.theme,
        locale: look.language,
        preferredLanguage: look.language,
        loginInfo: [login('appearance-login')],
        'storedEmailsByAddress_demo-inbox-1': [
          {
            id: 'receipt',
            from: 'billing@shop.example',
            subject: 'Test receipt',
            received_at: Date.now(),
            body_plain: 'Receipt body',
          },
        ],
      },
    });
    await page.click(loginRow('appearance-login'), { timeoutMs: 10_000 });
    await page.click(button(look.label), { timeoutMs: 10_000 });
    const dialog = '[data-related-messages]';
    await page
      .expect({ css: `${dialog} [data-related-message]` }, { timeoutMs: 10_000 })
      .toHaveCount(1);
    const geometry = await page.evaluate<{
      width: number;
      scroll: number;
      direction: string;
    }>(`(() => {
      const node = document.querySelector('${dialog}');
      return { width: node.clientWidth, scroll: node.scrollWidth, direction: getComputedStyle(node).direction };
    })()`);
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.width + 1);
    expect(geometry.direction).toBe(look.language === 'ar' ? 'rtl' : 'ltr');
    await page.close();
  });
}

test(`${BROWSER}: saved-password copy follows the Privacy duration and disabling`, async () => {
  const seed = await open(ext, 'popup.html');
  const encrypted = await seed.evaluate<{ success: boolean; encrypted: string }>(
    `${API}.runtime.sendMessage({ type: 'encryptData', text: 'test-clipboard-password!' })`
  );
  expect(encrypted.success).toBe(true);
  await seed.close();
  await ext.storage.set({
    clipboardPrivacy: { autoPurgeEnabled: true, purgeAfterSeconds: 9 },
    stripsEdgeCollapsed: false,
    loginInfo: [login('clipboard-login', encrypted.encrypted)],
  });
  const page = await ext.openPage('popup.html?view=autofill');
  await page.click(LOGIN_TAB, { timeoutMs: 10_000 });
  await page.click(loginRow('clipboard-login'));
  const copy = button('Copy password');
  await page.click(copy, { real: true });
  type Entry = { copiedAt: number; purgeAt: number };
  const queue = async () =>
    ((await ext.storage.get(['clipboardPurgeQueue'])).clipboardPurgeQueue ?? []) as Entry[];
  const sized = async (length: number) => {
    const deadline = Date.now() + 8000;
    while ((await queue()).length !== length && Date.now() < deadline) await Bun.sleep(100);
    expect(await queue()).toHaveLength(length);
  };
  await sized(1);
  const [entry] = (await queue()) as [Entry];
  expect(entry.purgeAt - entry.copiedAt).toBe(9000);
  expect(JSON.stringify(entry)).not.toContain('test-clipboard-password!');
  const mailbox = await ext.openPage('popup.html?view=mailbox');
  await mailbox.setViewportSize(360, 600);
  const countdown = '[data-strip-dock] [data-clipboard-countdown]';
  await mailbox.click(
    { role: 'tab', name: en.privacy.clipboardTitle, exact: true, within: '[data-strip-dock]' },
    { timeoutMs: 10_000 }
  );
  await mailbox.expect(`${countdown} [role="timer"]`).toBeVisible();
  await mailbox.expect(countdown).not.toContainText('test-clipboard-password!');
  await ext.storage.set({
    clipboardPrivacy: { autoPurgeEnabled: false, purgeAfterSeconds: 9 },
  });
  await page.click(copy, { real: true });
  await sized(0);
  await mailbox.expect({ css: countdown }).toHaveCount(0);
  await mailbox.close();
  await page.close();
});
