import type { Locator, Page } from '@playwright/test';
import en from '../../src/locales/en.json' with { type: 'json' };
import { readRuleScope } from './automation-rule-storage';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

async function seed(page: Page) {
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    const base = addresses[0];
    const records = ['alpha', 'beta', 'gamma'].map((name, i) => ({
      ...base,
      id: `polish-${name}`,
      address: `${name}@example.test`,
      accountStatus: 'active',
      autoExtend: false,
      expiresAt: i === 1 ? Date.now() + 3_600_000 : 0,
    }));
    await chrome.storage.local.set({
      addresses: records,
      selectedEmail: records[0].address,
      preferredLanguage: 'en',
      emailStorageAddressIndex: Object.fromEntries(
        records.map((record) => [record.id, record.address])
      ),
      'storedEmailsByAddress_polish-alpha': [],
      'storedEmailsByAddress_polish-beta': [],
      'storedEmailsByAddress_polish-gamma': [],
      identities: [
        {
          id: 'identity-used',
          name: 'Used identity',
          firstNames: 'Test',
          lastNames: 'User',
          useRandomPassword: true,
          createdAt: Date.now(),
          isDefault: true,
        },
        {
          id: 'identity-unused',
          name: 'Unused identity',
          firstNames: 'Other',
          lastNames: 'User',
          useRandomPassword: true,
          createdAt: Date.now(),
          isDefault: false,
        },
      ],
      loginInfo: [
        {
          id: 'polish-login',
          domain: 'example.test',
          email: records[0].address,
          identityId: 'identity-used',
          timestamp: Date.now(),
          password: '',
        },
      ],
    });
  });
}
// Exercise browser HTML5 events and the real rendered handlers with a shared
// DataTransfer. This is not a claim about native OS drag feedback pixels.
async function dragStart(page: Page, source: Locator) {
  const data = await page.evaluateHandle(() => new DataTransfer());
  await source.dispatchEvent('dragstart', { dataTransfer: data, clientX: 90, clientY: 180 });
  return data;
}

test('filtered address selection uses matching rows and drag feedback says Add tags', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await expect(page.locator('[data-address="alpha@example.test"]')).toBeVisible();
  await page.locator('#button-addresses-filter').click();
  await page.getByRole('combobox', { name: en.listRefinements.expiry, exact: true }).click();
  await page.getByRole('option', { name: en.listRefinements.noExpiry, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-address="beta@example.test"]')).toHaveCount(0);
  await page.locator('[data-address="alpha@example.test"] > button[aria-pressed]').click();
  const strip = page.locator('[data-selection-strip]');
  await strip.getByRole('button', { name: /Select all/ }).click();
  await expect(
    strip.getByRole('button', { name: en.inbox.emailActions.deselectAll, exact: true })
  ).toContainText('(2)');
  const data = await dragStart(page, page.locator('[data-address="alpha@example.test"]'));
  const tag = strip.getByRole('button', { name: en.common.addTag, exact: true });
  await tag.dispatchEvent('dragover', { dataTransfer: data, clientX: 140, clientY: 300 });
  await expect(page.locator('[data-item-drag-feedback]')).toContainText('Add tags:');
  await expect(page.locator('[data-item-drag-feedback]')).toContainText('gamma@example.test');
  await page.screenshot({ path: info.outputPath('address-drag-tags.png'), animations: 'disabled' });
  await tag.dispatchEvent('drop', { dataTransfer: data });
  await expect(
    page.getByRole('dialog', { name: en.tagManagement.setTags, exact: true })
  ).toBeVisible();
  expect(
    await page.evaluate(async () => (await chrome.storage.local.get('addresses')).addresses.length)
  ).toBe(3);
});

test('drawer tag and delete drops open only the real action dialog', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#button-open-dropdown').click();
  const source = page.locator('[data-marquee-id="polish-alpha"] [draggable="true"]');
  await expect(source).toBeVisible();
  let data = await dragStart(page, source);
  await page.locator('#button-strip-tag').dispatchEvent('drop', { dataTransfer: data });
  const tags = page.getByRole('dialog', { name: en.tagManagement.setTags, exact: true });
  await expect(tags).toBeVisible();
  await expect(page.getByText('Confirm action', { exact: true })).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('drawer-direct-tag-dialog.png'),
    animations: 'disabled',
  });
  await tags.getByRole('button', { name: en.common.cancel, exact: true }).click();
  await expect(tags).toHaveCount(0);
  data = await dragStart(page, source);
  await page.locator('#button-strip-delete').dispatchEvent('drop', { dataTransfer: data });
  const confirm = page.getByRole('dialog', { name: en.address.deleteConfirmTitle, exact: true });
  await expect(confirm).toBeVisible();
  await expect(page.getByText('Confirm action', { exact: true })).toHaveCount(0);
  await confirm.getByRole('button', { name: en.common.cancel, exact: true }).click();
  expect(
    await page.evaluate(async () => (await chrome.storage.local.get('addresses')).addresses.length)
  ).toBe(3);
});

test('identity usage filters and compact page gutters stay consistent', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=autofill'));
  await page.locator('#button-identities-filter').click();
  await page.getByRole('combobox', { name: en.listRefinements.usage, exact: true }).click();
  await page.getByRole('option', { name: en.listRefinements.unused, exact: true }).click();
  await expect(page.locator('[data-selectable-row="identity-used"]')).toHaveCount(0);
  await expect(page.locator('[data-selectable-row="identity-unused"]')).toBeVisible();
  await page.screenshot({
    path: info.outputPath('identity-filters-360.png'),
    animations: 'disabled',
  });
  const gutter = await page
    .locator('.page-inset')
    .first()
    .evaluate((element) => ({
      start: getComputedStyle(element).paddingInlineStart,
      end: getComputedStyle(element).paddingInlineEnd,
    }));
  expect(gutter).toEqual({ start: '8px', end: '8px' });
  const edges = await page
    .locator('[data-tour="autofill-hub"] .scroll-body')
    .first()
    .evaluate((element) => {
      const region = element.firstElementChild;
      if (!region) throw new Error('Missing identity header');
      const rect = region.getBoundingClientRect();
      return { start: rect.left, end: innerWidth - rect.right };
    });
  expect(Math.abs(edges.start - edges.end)).toBeLessThanOrEqual(1);
  await page.locator('#button-identities-filter').click();
  await page.screenshot({
    path: info.outputPath('identity-filter-results-360.png'),
    animations: 'disabled',
  });
});

test('drawer keyboard selection and group drop update every selected address', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#button-open-dropdown').click();
  const alpha = page.locator('[data-marquee-id="polish-alpha"]');
  const beta = page.locator('[data-marquee-id="polish-beta"]');
  await alpha.getByRole('button', { name: 'Select alpha@example.test', exact: true }).focus();
  await page.keyboard.press('Space');
  await beta.getByRole('button', { name: 'Select beta@example.test', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(
    alpha.getByRole('button', { name: 'Select alpha@example.test', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    beta.getByRole('button', { name: 'Select beta@example.test', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  const data = await dragStart(page, alpha.locator('[draggable="true"]'));
  const target = page.locator('#button-strip-tag');
  await target.dispatchEvent('dragover', { dataTransfer: data, clientX: 80, clientY: 350 });
  await expect(page.locator('[data-item-drag-feedback]')).toContainText('beta@example.test');
  await target.dispatchEvent('drop', { dataTransfer: data });
  const tags = page.getByRole('dialog', { name: en.tagManagement.setTags, exact: true });
  await tags.getByRole('textbox').first().fill('GroupTest');
  await tags.getByRole('button', { name: en.common.add, exact: true }).click();
  await tags.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { addresses } = await chrome.storage.local.get('addresses');
        return addresses
          .filter((address: { tags?: { name: string }[] }) =>
            address.tags?.some((tag) => tag.name === 'GroupTest')
          )
          .map((address: { id: string }) => address.id)
          .sort();
      })
    )
    .toEqual(['polish-alpha', 'polish-beta']);
  await expect(tags).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#account-selector-dialog')).toBeVisible();
  await expect(
    alpha.getByRole('button', { name: 'Select alpha@example.test', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');
});

test('notification rule controls persist and keep a disabled rule disabled', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await seed(page);
  await page.evaluate(async () => {
    await chrome.storage.local.set({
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
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page
    .locator('#rule-row-notify-rule')
    .getByRole('button', { name: en.common.edit, exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  for (const [label, option] of [
    [en.ruleNotifications.mode, en.ruleNotifications.notify],
    [en.ruleNotifications.sound, en.ruleNotifications.silent],
    [en.ruleNotifications.grouping, en.ruleNotifications.separate],
  ]) {
    await dialog.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }
  await dialog.getByText(en.ruleNotifications.hint, { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath('notification-controls-360.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const rule = await readRuleScope(page, 'mailboxRules').then((rules) => rules[0]);
  expect(rule).toMatchObject({
    enabled: false,
    notificationMode: 'notify',
    notificationSound: 'silent',
    notificationGrouping: 'separate',
  });
});
