/**
 * Ported from the Playwright specs automation-saved-search and automation-rules
 * (their screenshots are not ported).
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { decodeRuleCollections } from '../../src/features/automation/action-format';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import en from '../../src/locales/en.json' with { type: 'json' };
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

const wait = { timeoutMs: 10_000 };
/** A saved filter has a `title`, which ExtKitJS takes as its whole name: match its text. */
const chip = (name: string, within: PageTarget): PageTarget => ({
  css: 'button',
  hasText: name,
  within,
});
const visible = (page: TestExtensionPage, target: PageTarget) =>
  page.expect(target, wait).toBeVisible();
const gone = (page: TestExtensionPage, target: PageTarget) =>
  page.expect(target, wait).toHaveCount(0);

async function until(check: () => Promise<boolean>, what: string) {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await Bun.sleep(100);
  }
}

async function rules(scope: 'mailboxRules' | 'siteRules') {
  const { automationRules_v1 } = await ext.storage.get('automationRules_v1');
  return (decodeRuleCollections(automationRules_v1)[scope] ?? []) as {
    id: string;
    enabled: boolean;
  }[];
}

const button = (name: string, within?: PageTarget): PageTarget => ({
  role: 'button',
  name,
  exact: true,
  within,
});

test(`${BROWSER}: an inactive Automation filter matches real rule status and can be saved and restored`, async () => {
  const rule = (id: string, enabled: boolean, name: string) => ({
    id,
    name,
    enabled,
    contains: id,
    field: 'subject',
    matchingVersion: 2,
    silenceNotifications: true,
    createdAt: 1,
    updatedAt: 1,
  });
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1200,
    height: 840,
    settings: {
      mailboxRules: [
        rule('active-test', true, 'Active fixture'),
        rule('inactive-test', false, 'Inactive fixture'),
      ],
    },
  });
  await page.click('[data-sidebar-destination="automation"]');
  const dialog: PageTarget = { role: 'dialog', name: 'Automation', exact: true };
  await page.click({ role: 'tab', name: /^Mailbox rules/, within: dialog });
  const active = '#rule-row-active-test';
  const inactive = '#rule-row-inactive-test';
  await visible(page, active);
  await visible(page, inactive);
  await page.click(button('Filter shortcuts', dialog));
  await page.click({ role: 'button', hasText: /is:inactive/ });
  await gone(page, active);
  await visible(page, inactive);

  const openFilters = button('Saved filters', dialog);
  await page.click(openFilters);
  const filters: PageTarget = 'section[aria-label="Saved filters"]';
  await page.fill({ role: 'textbox', name: 'Filter name', within: filters }, 'Paused rules');
  await page.click(button('Save filter', filters));
  await visible(page, chip('Paused rules', filters));
  await page.keyboard.press('Escape');
  await page.click({ ...(button('Clear search', dialog) as object), nth: 'first' });
  await visible(page, active);
  await page.click(openFilters);
  await page.click(chip('Paused rules', filters));
  await gone(page, active);
  await page.evaluate(`document.querySelector('${inactive}').focus()`);
  await page.keyboard.press(' ');
  await gone(page, inactive);
  await page.close();
});

test(`${BROWSER}: an Addresses preset restores a filter without a search query`, async () => {
  const page = await open(ext, 'app.html?view=addresses', { width: 1200, height: 840 });
  const search: PageTarget = { role: 'textbox', name: 'Search addresses', exact: true };
  await page.expect(search, wait).toHaveValue('');
  await page.click('#button-addresses-filter');
  await page.click({ role: 'menuitemcheckbox', name: 'Has tags' });
  await page.keyboard.press('Escape');
  const saved = button('Saved filters');
  await page.click(saved);
  const panel: PageTarget = 'section[aria-label="Saved filters"]';
  await page.fill({ role: 'textbox', name: 'Filter name', within: panel }, 'Tagged addresses');
  await page.click(button('Save filter', panel));
  await visible(page, chip('Tagged addresses', panel));
  await page.goto('app.html?view=addresses');
  await page.click(saved);
  await page.click(chip('Tagged addresses', panel));
  await page.click('#button-addresses-filter');
  await page
    .expect({ role: 'menuitemcheckbox', name: 'Has tags' }, wait)
    .toHaveAttribute('aria-checked', 'true');
  await page.expect(search, wait).toHaveValue('');
  await page.close();
});

test(`${BROWSER}: provider tabs count and filter the addresses in the current section`, async () => {
  const [address] = demoSeedStorage().addresses;
  const page = await open(ext, 'popup.html?view=addresses', {
    settings: {
      addresses: [
        address,
        {
          ...address,
          id: 'raceco-fixture',
          address: 'raceco-fixture@example.test',
          provider: 'burner',
          instanceUrl: 'https://raceco.dpdns.org/api/v2',
        },
      ],
    },
  });
  const tabs: PageTarget = { role: 'tablist', name: /Provider/i };
  await page
    .expect({ role: 'tab', name: /^All/, within: tabs }, wait)
    .toHaveAttribute('aria-selected', 'true');
  const raceco: PageTarget = { role: 'tab', name: /Raceco.*1/i, within: tabs };
  await visible(page, { css: '[data-tab-avatar]', within: raceco });
  await page.click(raceco);
  await visible(page, button('raceco-fixture@example.test'));
  await gone(page, button('demo.user@example.com'));
  await page.click('#button-addresses-filter');
  await visible(page, { role: 'menuitemradio', name: 'Raceco', exact: true });
  await page.close();
});

test(`${BROWSER}: Identity actions fit on the default picker strip at 360px`, async () => {
  const page = await open(ext, 'popup.html?view=autofill');
  await page.click({ role: 'tab', name: /^Identities/ });
  const strip = '.identity-default-strip';
  await visible(page, { role: 'combobox', name: 'Default', within: strip });
  await visible(page, { role: 'button', name: 'Export CSV', within: strip });
  const importButton = button('Import', strip);
  await page.click(importButton);
  await visible(page, strip);
  const box = await page.boundingBox(importButton);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.close();
});

for (const [language, messages] of [
  ['en', en],
  ['ar', ar],
] as const) {
  test(`${BROWSER}: automation editors preserve state and preview priority at popup width: ${language}`, async () => {
    const now = Date.now();
    const mailRule = { field: 'sender', matchingVersion: 2, enabled: false };
    const stamps = { createdAt: now, updatedAt: now };
    const page = await open(ext, 'popup.html', {
      height: 640,
      settings: {
        language,
        locale: language,
        preferredLanguage: language,
        mailboxRules: [
          {
            ...mailRule,
            ...stamps,
            id: 'mail-rule',
            name: 'github',
            contains: 'github',
            label: 'Work',
          },
          { ...mailRule, ...stamps, id: 'empty-rule', name: 'empty', contains: 'nothing' },
        ],
        mailboxRuleMatchStats: {
          'mail-rule': {
            count: 1,
            field: 'sender',
            lastMatchedAt: now,
            failedActions: 1,
            lastSucceeded: ['label'],
          },
        },
        siteRules: [
          {
            ...stamps,
            id: 'broad',
            name: 'example.com',
            domainPattern: 'example.com',
            enabled: true,
            providerId: 'guerrilla',
          },
          {
            ...stamps,
            id: 'specific',
            name: 'accounts.example.com',
            domainPattern: 'accounts.example.com',
            includeSubdomains: false,
            enabled: false,
            providerId: 'burner',
          },
        ],
      },
    });
    await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (BROWSER === 'chrome') await page.setReducedMotion('reduce');
    await page.goto('app.html?view=automation');
    const mailRow = '#rule-row-mail-rule';
    await visible(page, {
      text: messages.automation.ruleSucceededActions.replace(
        '{actions}',
        messages.automation.ruleSucceededLabel
      ),
      exact: true,
      within: mailRow,
    });
    await page.click(button(messages.common.edit, mailRow));
    const dialog: PageTarget = { role: 'dialog' };
    await page.click(button(messages.automation.rulePreview, dialog));
    await visible(page, { text: 'Your verification code', exact: true, within: dialog });
    await page.click(button(messages.common.save, dialog));
    await gone(page, dialog);
    await until(async () => (await rules('mailboxRules'))[0]?.enabled === false, 'the saved rule');
    const toggle: PageTarget = { role: 'checkbox', within: '#rule-row-empty-rule' };
    await page.click(toggle);
    await page.expect(toggle, wait).not.toBeChecked();

    await page.click({ role: 'tab', name: new RegExp(messages.intelligence.rulesTitle) });
    const specific = '#rule-row-specific';
    await page.click(button(messages.automation.ruleMoveUp, specific));
    await until(async () => (await rules('siteRules'))[0]?.id === 'specific', 'the new order');
    await page.click(button(messages.common.edit, specific));
    await page.fill(
      { label: messages.automation.rulePreviewWebsite, exact: true, within: dialog },
      'accounts.example.com'
    );
    await page.click(button(messages.automation.rulePreview, dialog));
    await visible(page, {
      text: messages.automation.rulePreviewWinner.replace('{rule}', 'accounts.example.com'),
      exact: true,
      within: dialog,
    });
    await page.click(button(messages.common.save, dialog));
    await gone(page, dialog);
    await until(async () => (await rules('siteRules'))[0]?.enabled === false, 'the site rule');
    expect(errors).toEqual([]);
    await page.close();
  });
}
