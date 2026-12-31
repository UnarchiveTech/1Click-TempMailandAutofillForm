/** Ported from selection-drag-and-drop. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { decodeRuleCollections } from '../../src/features/automation/action-format';
import en from '../../src/locales/en.json' with { type: 'json' };
import { API, click, count, focus, gone, goto, q, truthy, until } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

async function seeded() {
  const page = await open(ext, 'popup.html', { height: 640 });
  await page.evaluate(`(async () => {
    const api = ${API};
    const { addresses } = await api.storage.local.get('addresses');
    const records = ['alpha', 'beta', 'gamma'].map((name, i) => ({
      ...addresses[0], id: 'polish-' + name, address: name + '@example.test',
      accountStatus: 'active', autoExtend: false, expiresAt: i === 1 ? Date.now() + 3600000 : 0,
    }));
    const identity = (id, name, firstNames, isDefault) =>
      ({ id, name, firstNames, lastNames: 'User', useRandomPassword: true, createdAt: Date.now(), isDefault });
    await api.storage.local.set({
      addresses: records, selectedEmail: records[0].address, preferredLanguage: 'en',
      emailStorageAddressIndex: Object.fromEntries(records.map((r) => [r.id, r.address])),
      'storedEmailsByAddress_polish-alpha': [], 'storedEmailsByAddress_polish-beta': [],
      'storedEmailsByAddress_polish-gamma': [],
      identities: [identity('identity-used', 'Used identity', 'Test', true),
        identity('identity-unused', 'Unused identity', 'Other', false)],
      loginInfo: [{ id: 'polish-login', domain: 'example.test', email: records[0].address,
        identityId: 'identity-used', timestamp: Date.now(), password: '' }],
    });
  })()`);
  return page;
}

// Browser HTML5 events and the real handlers with a shared DataTransfer.
const drag = (page: TestExtensionPage, selector: string, type: string, x = 90, y = 180) =>
  page.evaluate(`(() => {
    ${type === 'dragstart' ? 'window.__dt = new DataTransfer();' : ''}
    ${q(selector)}.dispatchEvent(new DragEvent('${type}', { bubbles: true, cancelable: true,
      composed: true, dataTransfer: window.__dt, clientX: ${x}, clientY: ${y} }));
  })()`);
const addressCount = async () =>
  ((await ext.storage.get('addresses')).addresses as unknown[]).length;
const button = (name: string | RegExp, within: object | string) => ({
  role: 'button',
  name,
  exact: true,
  within,
});
const dialogNamed = (name: string) => ({ role: 'dialog', name, exact: true });
const FEEDBACK = '[data-item-drag-feedback]';
const option = (name: string) => ({ role: 'option', name, exact: true });

test(`${BROWSER}: filtered selection uses matching rows and drag feedback says Add tags`, async () => {
  const page = await seeded();
  await goto(page, 'popup.html?view=addresses');
  await page.expect('[data-address="alpha@example.test"]', { timeoutMs: 10_000 }).toBeVisible();
  await click(page, '#button-addresses-filter');
  await click(page, { role: 'combobox', name: en.listRefinements.expiry, exact: true });
  await click(page, option(en.listRefinements.noExpiry));
  await page.keyboard.press('Escape');
  await gone(page, '[data-address="beta@example.test"]');
  await click(page, '[data-address="alpha@example.test"] > button[aria-pressed]');
  const strip = '[data-selection-strip]';
  await click(page, { role: 'button', name: /Select all/, within: strip });
  await page.expect(button(en.inbox.emailActions.deselectAll, strip)).toContainText('(2)');
  await drag(page, '[data-address="alpha@example.test"]', 'dragstart');
  const tag = `${strip} [aria-label="${en.common.addTag}"]`;
  await page.expect(button(en.common.addTag, strip)).toBeVisible();
  await page.evaluate(`(() => {
    const el = [...document.querySelectorAll('${strip} button')].find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent.trim()) === ${JSON.stringify(en.common.addTag)});
    el.dataset.g2Tag = '1';
  })()`);
  expect(tag).toBeTruthy();
  await drag(page, '[data-g2-tag]', 'dragover', 140, 300);
  await page.expect(FEEDBACK).toContainText('Add tags:');
  await page.expect(FEEDBACK).toContainText('gamma@example.test');
  await drag(page, '[data-g2-tag]', 'drop');
  await page.expect(dialogNamed(en.tagManagement.setTags)).toBeVisible();
  expect(await addressCount()).toBe(3);
  await page.close();
});

test(`${BROWSER}: drawer tag and delete drops open only the real dialog`, async () => {
  const page = await seeded();
  await goto(page, 'popup.html?view=mailbox');
  await click(page, '#button-open-dropdown');
  const source = '[data-marquee-id="polish-alpha"] [draggable="true"]';
  await page.expect(source).toBeVisible();
  await drag(page, source, 'dragstart');
  await drag(page, '#button-strip-tag', 'drop');
  const tags = dialogNamed(en.tagManagement.setTags);
  await page.expect(tags).toBeVisible();
  await page.expect({ text: 'Confirm action', exact: true, hidden: true }).toHaveCount(0);
  await click(page, button(en.common.cancel, tags));
  await page.expect({ ...tags, hidden: true }).toHaveCount(0);
  await drag(page, source, 'dragstart');
  await drag(page, '#button-strip-delete', 'drop');
  const confirm = dialogNamed(en.address.deleteConfirmTitle);
  await page.expect(confirm).toBeVisible();
  await page.expect({ text: 'Confirm action', exact: true, hidden: true }).toHaveCount(0);
  await click(page, button(en.common.cancel, confirm));
  expect(await addressCount()).toBe(3);
  await page.close();
});

test(`${BROWSER}: identity usage filters and compact gutters stay consistent`, async () => {
  const page = await seeded();
  await goto(page, 'popup.html?view=autofill');
  await click(page, '#button-identities-filter');
  await click(page, { role: 'combobox', name: en.listRefinements.usage, exact: true });
  await click(page, option(en.listRefinements.unused));
  await gone(page, '[data-selectable-row="identity-used"]');
  await page.expect('[data-selectable-row="identity-unused"]').toBeVisible();
  expect(
    await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.page-inset'));
      return { start: s.paddingInlineStart, end: s.paddingInlineEnd }; })()`)
  ).toEqual({ start: '8px', end: '8px' });
  const skew = await page.evaluate<number>(`(() => {
    const region = document.querySelector('[data-tour="autofill-hub"] .scroll-body').firstElementChild;
    const rect = region.getBoundingClientRect();
    return Math.abs(rect.left - (innerWidth - rect.right));
  })()`);
  expect(skew).toBeLessThanOrEqual(1);
  await page.close();
});

test(`${BROWSER}: drawer keyboard selection and group drop update every address`, async () => {
  const page = await seeded();
  await goto(page, 'popup.html?view=mailbox');
  await click(page, '#button-open-dropdown');
  const select = (name: string) =>
    `[data-marquee-id="polish-${name}"] [aria-label="Select ${name}@example.test"]`;
  for (const name of ['alpha', 'beta']) {
    await focus(page, select(name));
    await page.keyboard.press('Space');
  }
  await page.expect(select('alpha')).toHaveAttribute('aria-pressed', 'true');
  await page.expect(select('beta')).toHaveAttribute('aria-pressed', 'true');
  await drag(page, '[data-marquee-id="polish-alpha"] [draggable="true"]', 'dragstart');
  await drag(page, '#button-strip-tag', 'dragover', 80, 350);
  await page.expect(FEEDBACK).toContainText('beta@example.test');
  await drag(page, '#button-strip-tag', 'drop');
  const tags = dialogNamed(en.tagManagement.setTags);
  await page.fill({ role: 'textbox', within: tags, nth: 0 }, 'GroupTest');
  await click(page, button(en.common.add, tags));
  await click(page, button(en.common.save, tags));
  const tagged = async () =>
    ((await ext.storage.get('addresses')).addresses as { id: string; tags?: { name: string }[] }[])
      .filter((a) => a.tags?.some((t) => t.name === 'GroupTest'))
      .map((a) => a.id)
      .sort()
      .join();
  await until(tagged, (ids) => ids === 'polish-alpha,polish-beta', 'both addresses tagged');
  await page.expect({ ...tags, hidden: true }).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.expect('#account-selector-dialog').toBeVisible();
  await page.expect(select('alpha')).toHaveAttribute('aria-pressed', 'false');
  await page.close();
});

test(`${BROWSER}: notification rule controls persist and keep a disabled rule disabled`, async () => {
  const page = await seeded();
  await ext.storage.set({
    mailboxRules: [
      {
        id: 'notify-rule',
        name: 'github',
        enabled: false,
        field: 'sender',
        matchingVersion: 2,
        contains: 'github',
        label: 'Work',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
  });
  await page.evaluate(`${API}.storage.session.set({ automationActiveTab: 'mailbox' })`);
  await goto(page, 'popup.html?view=automation');
  await click(page, button(en.common.edit, '#rule-row-notify-rule'));
  const dialog = { role: 'dialog' };
  for (const [label, choice] of [
    [en.ruleNotifications.mode, en.ruleNotifications.notify],
    [en.ruleNotifications.sound, en.ruleNotifications.silent],
    [en.ruleNotifications.grouping, en.ruleNotifications.separate],
  ] as const) {
    await click(page, { role: 'combobox', name: label, exact: true, within: dialog });
    await click(page, option(choice));
  }
  await click(page, button(en.common.save, dialog));
  await truthy(page, `!document.querySelector('[role="dialog"]')`, 'the editor to close');
  const stored = (await ext.storage.get('automationRules_v1')).automationRules_v1;
  expect(decodeRuleCollections(stored as never).mailboxRules?.[0]).toMatchObject({
    enabled: false,
    notificationMode: 'notify',
    notificationSound: 'silent',
    notificationGrouping: 'separate',
  });
  expect(await count(page, '[role="dialog"]')).toBe(0);
  await page.close();
});
