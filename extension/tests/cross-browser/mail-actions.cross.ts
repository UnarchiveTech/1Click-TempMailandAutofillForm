/**
 * Labels, read state and mailbox follow-ups in both browsers.
 * Ported from the label-read-actions and mailbox-followup Playwright specs.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { readMailboxBags } from '../../src/utils/storage/mailbox-record-storage';
import { BROWSER, launch, open } from './launch';

const API = '(globalThis.browser ?? chrome)';
const KEY = 'storedEmailsByAddress_demo-inbox-1';
const DIALOG = { role: 'dialog' };
const STRIP = '[data-selection-strip]';
const SELECTOR = '.account-selector-container';
const LIST: PageTarget = { role: 'region', name: 'Email list', exact: true };

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const until = async <T>(read: () => Promise<T>, done: (value: T) => boolean, ms = 8000) => {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  return value;
};
const stored = async <T = unknown>(key: string) =>
  (await ext.storage.get([key]))[key] as T | undefined;
const button = (name: string, within: PageTarget): PageTarget => ({
  role: 'button',
  hasText: name,
  within,
});
const row = (id: string) => `#email-button-${id} [data-row-primary]`;
const rightClick = async (page: TestExtensionPage, target: PageTarget) => {
  const box = await page.boundingBox(target);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
};
const pressFocused = async (page: TestExtensionPage, selector: string, key: string) => {
  await page.expect(selector).toBeVisible();
  await page.evaluate((css: string) => document.querySelector<HTMLElement>(css)?.focus(), selector);
  await page.keyboard.press(key);
};
const catalog = () => stored<{ name: string; icon: string }[]>('emailLabelCatalog');
const receipts = { name: 'Receipts', color: '#6750a4', icon: 'label' };
const mail = (id: string, extra: object = {}) => ({
  id,
  from: 'updates@example.com',
  subject: id,
  body_plain: 'Fixture body',
  received_at: Date.now() - 120_000,
  original_inbox: 'demo.user@example.com',
  ...extra,
});

test(`${BROWSER}: the message label dialog selects each catalog label only once`, async () => {
  const page = await open(ext, 'popup.html', { settings: { emailLabelCatalog: [receipts] } });
  await page.click(row('demo-seed-1'));
  await page.click('.add-label-pill');
  const label: PageTarget = { role: 'button', hasText: /^Receipts$/, within: DIALOG };
  const input = `[role="dialog"] input[placeholder="${en.inbox.labelDialogPlaceholder}"]`;
  await page.click(label);
  await page.expect(input).toHaveValue('Receipts');
  await page.expect(label).toBeDisabled();
  await page.fill(input, 'receipts');
  await page.expect(label).toBeDisabled();
  await page.fill(input, '');
  await page.expect(label).toBeEnabled();
  await page.close();
});

test(`${BROWSER}: right-clicking a label opens the shared editor in tabs and sidebar`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      emailLabels: { 'demo.user@example.com_demo-seed-1': ['Receipts'] },
      emailLabelCatalog: [receipts],
    },
  });
  const chipName = en.inbox.filterByLabel.replace('{label}', 'Receipts');
  const chip = `#email-button-demo-seed-1 [aria-label="${chipName}"]`;
  await pressFocused(page, chip, 'Space');
  const clear = `[aria-label="${en.inbox.clearLabelFilter}"]`;
  await page.expect(clear).toBeVisible();
  await pressFocused(page, clear, 'Enter');
  await page.expect(clear).toBeHidden();
  await rightClick(page, '[data-tour="email-list-tabs"] button[data-drag-target="Receipts"]');
  const dialog = { role: 'dialog', name: en.labelManagement.rename };
  await page.expect(dialog).toBeVisible();
  await page.fill({ role: 'textbox', name: en.labelManagement.rename, within: dialog }, 'Bills');
  await page.click(button(en.common.save, dialog));
  await page.expect(dialog).toHaveCount(0);
  const names = await until(
    async () => (await catalog())?.map((item) => item.name) ?? [],
    (found) => found.includes('Bills')
  );
  expect(names).toContain('Bills');
  await ext.storage.set({ uiDensity: 'expanded' });
  await page.setViewportSize(1440, 900);
  await page.goto(page.url.replace(/popup\.html.*$/, 'app.html?view=mailbox'));
  const submenu = '[data-sidebar-submenu="mailbox"]';
  await rightClick(page, { role: 'button', hasText: 'Bills', within: submenu });
  await page.expect(dialog).toBeVisible();
  await page
    .expect({ role: 'textbox', name: en.labelManagement.rename, within: dialog })
    .toHaveValue('Bills');
  await page.click(button(en.common.cancel, dialog));
  await page.expect(dialog).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: a selection can be marked read and unread as one`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: { [KEY]: [mail('first'), mail('second')], readEmails: {} },
  });
  const dots = '[data-mail-unread-dot]';
  await page.expect(dots).toHaveCount(2);
  const selectBoth = async () => {
    await rightClick(page, row('first'));
    await page.click(row('second'));
  };
  await selectBoth();
  await page.expect(button(en.mailActions.markRead, STRIP)).toBeVisible();
  await page.expect(button(en.inbox.emailActions.markUnread, STRIP)).toBeVisible();
  await page.click(button(en.mailActions.markRead, STRIP));
  await page.expect(dots).toHaveCount(0);
  await page.expect(STRIP).toHaveCount(0);
  await selectBoth();
  await page.click(button(en.inbox.emailActions.markUnread, STRIP));
  await page.expect(dots).toHaveCount(2);
  await page.close();
});

test(`${BROWSER}: each new label picks its own icon and Organize can change it`, async () => {
  const page = await open(ext, 'popup.html');
  await rightClick(page, row('demo-seed-1'));
  await page.click(button(en.inbox.emailActions.label, STRIP));
  await page.fill(
    `[role="dialog"] input[placeholder="${en.inbox.labelDialogPlaceholder}"]`,
    'Receipts, Travel'
  );
  const icon = (label: string, name: string): PageTarget => ({
    css: `[aria-label="${name}"]`,
    within: { css: '[role="dialog"] [data-label-icon-picker]', hasText: `Icon for ${label}` },
  });
  await page.click(icon('Receipts', en.labelIcons.document));
  await page.click(icon('Travel', en.labelIcons.ticket));
  await page.click(button(en.common.save, DIALOG));
  await page.expect(DIALOG).toHaveCount(0);
  const icons = async () =>
    Object.fromEntries((await catalog())?.map((item) => [item.name, item.icon]) ?? []);
  expect(await until(icons, (found) => found.Travel === 'localActivity')).toMatchObject({
    Receipts: 'description',
    Travel: 'localActivity',
  });
  await page.goto(page.url.replace(/popup\.html.*$/, 'app.html?view=organize'));
  await page.click({ role: 'tab', hasText: en.nav.labelManagement });
  await page.click({
    css: `[aria-label="${en.labelManagement.rename}"]`,
    within: { css: 'article.label-card', hasText: 'Receipts' },
  });
  await page.click(`[role="dialog"] [aria-label="${en.labelIcons.star}"]`);
  await page.click(button(en.common.save, DIALOG));
  await page.expect(DIALOG).toHaveCount(0);
  expect((await until(icons, (found) => found.Receipts === 'star')).Receipts).toBe('star');
  await page.close();
});

const rescan = async (page: TestExtensionPage) => {
  const result = await page.evaluate<{ success: boolean }>(
    `${API}.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  expect(result.success).toBe(true);
  await page.reload();
  // Firefox can take several seconds to draw the list again.
  await page.expect({ css: '[id^="email-button-"]', nth: 0 }, { timeoutMs: 15_000 }).toBeVisible();
};

test(`${BROWSER}: money and dates are not codes; coupons and link labels survive a rescan`, async () => {
  const messages = [
    {
      id: 'magic',
      subject: 'Confirm your email',
      body_html: '<a href="https://example.com/verify?token=fixture-only">Confirm Email</a>',
    },
    {
      id: 'currency',
      subject: 'Verification information',
      body_html: '<p>€20 saving and £20 savings</p>',
      otp: '20saving',
    },
    {
      id: 'date',
      subject: 'Verification information',
      body_html: '<p>Oct 18</p>',
      otp: 'Oct18',
    },
    {
      id: 'coupons',
      subject: 'Special offers',
      body_html: '<p>Coupon codes: HELLO, SAVE and EXTRA20.</p>',
    },
  ].map((item, index) => ({
    ...item,
    from: 'auth@example.com',
    received_at: Date.now() - index * 1000,
    original_inbox: 'demo.user@example.com',
  }));
  const page = await open(ext, 'popup.html', {
    settings: { threadGrouping: false, [KEY]: messages },
  });
  await rescan(page);
  for (const id of ['currency', 'date']) {
    await page.expect(`#email-button-${id}`).toBeVisible();
    await page
      .expect(`#email-button-${id} :is([data-otp-uncertain], [id^="otp-badge"])`)
      .toHaveCount(0);
  }
  const coupons = '#email-button-coupons [data-coupon-badge]';
  await page.expect(coupons).toHaveCount(3);
  for (const [nth, code] of ['HELLO', 'SAVE', 'EXTRA20'].entries())
    await page.expect({ css: coupons, nth }).toContainText(code);
  await page.expect('#magic-link-badge-magic').toContainText('Confirm Email');
  await page.click(row('magic'));
  await page
    .expect({ role: 'button', hasText: 'Magic Link', within: '[data-message-header]' })
    .toBeVisible();
  await page.close();
});

const scrollList = async (count: number) => {
  const page = await open(ext, 'popup.html', {
    settings: {
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      [KEY]: Array.from({ length: count }, (_, index) =>
        mail(`scroll${count}-${index}`, { received_at: Date.now() - index * 1000 })
      ),
    },
  });
  const inert = () =>
    page.evaluate<boolean>(`document.querySelector('${SELECTOR}').hasAttribute('inert')`);
  const wheel = async (deltaY: number) => {
    const box = await page.boundingBox(LIST);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, deltaY);
  };
  // The wheel does nothing until the messages are drawn and overflow the list.
  await page.expect(`#email-button-scroll${count}-0`).toBeVisible();
  const overflow = () =>
    page.evaluate<number>(`(() => {
      const list = document.querySelector('[aria-label="Email list"]');
      return list.scrollHeight - list.clientHeight;
    })()`);
  await until(overflow, (value) => value > 24);
  expect(await page.count('[id^="email-button-"]')).toBeLessThanOrEqual(count);
  return { page, inert, wheel, overflow };
};

test(`${BROWSER}: scrolling down collapses the selector and up restores it`, async () => {
  const { page, inert, wheel } = await scrollList(80);
  await page.expect(SELECTOR).toBeVisible();
  expect(await inert()).toBe(false);
  await wheel(750);
  expect(await until(inert, Boolean)).toBe(true);
  const height = () =>
    page.evaluate<number>(`document.querySelector('${SELECTOR}').getBoundingClientRect().height`);
  expect(await until(height, (value) => value === 0)).toBe(0);
  const padding = () =>
    page.evaluate<string>(
      `getComputedStyle(document.querySelector('[data-tour="search-filter"]')).paddingTop`
    );
  expect(await until(padding, (value) => value === '0px')).toBe('0px');
  await wheel(-500);
  expect(await until(inert, (value) => !value)).toBe(false);
  expect(await until(height, (value) => value > 0)).toBeGreaterThan(0);
  await page.close();
});

test(`${BROWSER}: a short list restores its selector after collapsing removes its scrollbar`, async () => {
  const { page, inert, wheel, overflow } = await scrollList(4);
  await page.expect(LIST).toBeVisible();
  expect(await until(overflow, (value) => value > 24)).toBeGreaterThan(24);
  await wheel(300);
  expect(await until(inert, Boolean)).toBe(true);
  expect(await until(overflow, (value) => value <= 0)).toBeLessThanOrEqual(0);
  await wheel(-100);
  expect(await until(inert, (value) => !value)).toBe(false);
  await page.close();
});

test(`${BROWSER}: cleanup choices and Bin retention persist through the keyboard`, async () => {
  const page = await open(ext, 'popup.html');
  // The popup follows a view asked for while it is open.
  await page.expect('.floating-nav').toBeVisible();
  await ext.storage.set({ openView: 'storagePerformance', openViewAt: Date.now() });
  const combo = (name: string) => `[role="combobox"][aria-label="${name}"]`;
  const action = combo('Old mail action');
  await page.expect(action).toContainText('Move to Bin');
  await pressFocused(page, combo('Select email retention period'), 'Enter');
  const retentionMenu = '[role="listbox"][aria-label="Select email retention period"]';
  await page.expect(retentionMenu).toBeVisible();
  await page.press('End', retentionMenu);
  await page.press('Enter', retentionMenu);
  /** Leaving a number field saves it: a real click puts the focus there first. */
  const enter = async (field: PageTarget, value: string) => {
    await page.click(field, { real: true });
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(value);
    await page.keyboard.press('Tab');
  };
  await enter({ label: 'Old Inbox mail age (days)' }, '21');
  expect(
    await until(
      () => stored('emailRetentionDays'),
      (value) => value === 21
    )
  ).toBe(21);
  await pressFocused(page, action, 'Enter');
  const actionMenu = '[role="listbox"][aria-label="Old mail action"]';
  await page.expect(actionMenu).toBeVisible();
  await page.press('ArrowDown', actionMenu);
  await page.press('Enter', actionMenu);
  const cleanup = () => stored<{ action?: string; binDays?: number }>('mailCleanupSettings');
  expect((await until(cleanup, (value) => value?.action === 'archive'))?.action).toBe('archive');
  const days: PageTarget = { label: 'Bin retention (days)' };
  await page.expect(days).toHaveValue('30');
  await enter(days, '14');
  expect((await until(cleanup, (value) => value?.binDays === 14))?.binDays).toBe(14);
  await page.close();
});

test(`${BROWSER}: background cleanup applies the action and keeps a separate Bin clock`, async () => {
  const day = 86_400_000;
  const now = Date.now();
  const bin = (days: number, deleted?: number) => ({
    received_at: now - days * day,
    local_deleted: true,
    ...(deleted ? { local_deleted_at: now - deleted * day } : {}),
  });
  const page = await open(ext, 'popup.html', {
    settings: {
      mailCleanupSettings: { action: 'bin', binDays: 30 },
      [KEY]: [
        { id: 'old-inbox', received_at: now - 50 * day },
        { id: 'recent-bin', ...bin(100, 1) },
        { id: 'expired-bin', ...bin(100, 31) },
        { id: 'legacy-bin', ...bin(100) },
      ],
    },
  });
  const response = await page.evaluate<{ success: boolean }>(
    `${API}.runtime.sendMessage({ type: 'cleanupOldStoredEmails', activeRetentionDays: 30, archivedRetentionDays: 90 })`
  );
  expect(response.success).toBe(true);
  const bags = await readMailboxBags({ get: (keys) => ext.storage.get(keys as string[]) }, [KEY]);
  const emails = (bags[KEY] ?? []) as {
    id: string;
    local_deleted_at?: number;
    local_bin_retention_started_at?: number;
  }[];
  expect(emails.map((email) => email.id)).toEqual(['old-inbox', 'recent-bin', 'legacy-bin']);
  expect(emails[0].local_deleted_at).toBeGreaterThanOrEqual(now);
  expect(emails[2].local_deleted_at).toBeUndefined();
  expect(emails[2].local_bin_retention_started_at).toBeGreaterThanOrEqual(now);
  await page.close();
});
