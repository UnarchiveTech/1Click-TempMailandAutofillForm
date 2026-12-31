/** Ported from the Playwright spec organize-address-ux. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { API, button, kit, pressOn, until, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
const { stored } = kit(() => ext);
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const ROWS = '[data-address][data-selectable-row]';
const TABS = { role: 'tablist', name: 'Provider', exact: true };
const address = () => demoSeedStorage().addresses[0];
const text = (value: string | RegExp): PageTarget => ({ text: value });

test(`${BROWSER}: address sections show renewal guidance and explain a missing token`, async () => {
  const page = await open(ext, 'popup.html');
  const encryptedToken = await page.evaluate<string>(`(async () => {
    const storage = ${API}.storage.local;
    const name = '1click_master_encryption_key';
    const saved = (await storage.get(name))[name];
    const usage = ['encrypt', 'decrypt'];
    let key;
    if (typeof saved === 'string') {
      key = await crypto.subtle.importKey('jwk', JSON.parse(saved), 'AES-GCM', true, usage);
    } else {
      key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, usage);
      await storage.set({ [name]: JSON.stringify(await crypto.subtle.exportKey('jwk', key)) });
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
      new TextEncoder().encode('renewal-test-token'));
    const all = new Uint8Array(iv.length + cipher.byteLength);
    all.set(iv);
    all.set(new Uint8Array(cipher), iv.length);
    return '_enc_:' + btoa(String.fromCharCode(...all));
  })()`);
  const [live] = await stored<object[]>('addresses');
  const expired = {
    ...live,
    token: encryptedToken,
    status: 'expired',
    autoExtend: false,
    expiresAt: Date.now() - 60_000,
  };
  await ext.storage.set({ addresses: [expired] });
  await page.goto('popup.html?view=addresses');
  await page
    .expect(text('1 inactive address can be renewed from the Inactive tab.'), WAIT)
    .toBeVisible();
  await page.expect(button('Generate new address')).toBeVisible();
  await page.click(button('View Inactive Addresses'));
  await page.expect({ css: ROWS }, WAIT).toHaveCount(1);
  await page.click(button('More actions'));
  await page.expect(button('Renew'), WAIT).toBeVisible();
  await page.expect(TABS).toHaveCount(0);

  await ext.storage.set({ addresses: [{ ...expired, token: undefined, sidToken: undefined }] });
  await page.goto('popup.html?view=addresses');
  await page.expect({ role: 'tab', name: /Inactive/ }, WAIT).toBeVisible();
  await page.expect(button('View Inactive Addresses')).toHaveCount(0);
  await page.click({ role: 'tab', name: /Inactive/ });
  await page.click(button('More actions'), WAIT);
  await page.expect(text('No token is available for renewal'), WAIT).toBeVisible();
  await page.expect(button('Renew')).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: provider tabs and no-match recovery follow the available addresses`, async () => {
  const page = await open(ext, 'popup.html');
  const live = {
    ...address(),
    status: 'active',
    accountStatus: 'active',
    expiresAt: Date.now() + 3_600_000,
  };
  const tabs = { role: 'tab', within: TABS };
  // Work left from page load can rewrite the addresses, so set them until both providers show.
  let shown = 0;
  for (let attempt = 0; attempt < 5 && shown !== 2; attempt++) {
    await ext.storage.set({
      addresses: [
        live,
        {
          ...live,
          id: 'other-provider',
          address: 'other@example.test',
          provider: 'burner',
          status: 'expired',
          expiresAt: Date.now() - 60_000,
        },
      ],
    });
    await page.goto('popup.html?view=addresses');
    await page.expect({ css: ROWS, nth: 0 }, WAIT).toBeVisible();
    shown = (await page.find(TABS)) ? await page.count(tabs) : 0;
  }
  await page.expect(tabs).toHaveCount(2);
  await page.fill({ role: 'textbox', name: 'Search addresses' }, 'no-such-address');
  await page.expect(text('No matching email addresses'), WAIT).toBeVisible();
  await page.click(
    button('Clear filters', {
      css: ':has(> h1, > h2, > h3, > h4)',
      hasText: 'No matching email addresses',
      nth: -1,
    })
  );
  await page.expect({ css: ROWS }, WAIT).toHaveCount(1);
  await page.close();
});

test(`${BROWSER}: addresses keep the search and position after visiting the mailbox`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      addresses: Array.from({ length: 25 }, (_, index) => ({
        ...address(),
        id: `restore-${index}`,
        address: `restore-${index}@example.test`,
      })),
    },
  });
  await page.goto('popup.html?view=addresses');
  const search = { role: 'textbox', name: 'Search addresses' };
  await page.expect({ css: ROWS }, WAIT).toHaveCount(25);
  const scrollTop = () =>
    page.evaluate<number>("document.querySelector('.address-list-scroll')?.scrollTop ?? 0");
  await page.evaluate(`(() => {
    const list = document.querySelector('.address-list-scroll');
    list.scrollTop = 450;
    list.dispatchEvent(new Event('scroll'));
  })()`);
  expect(await scrollTop()).toBeGreaterThan(100);
  // Closing the search screen drops its text and returns to the same place.
  // Click first: the screen remembers the text from before it opened.
  await page.click(search, WAIT);
  await page.fill(search, 'restore-1', WAIT);
  // The first Escape closes the suggestions, the second leaves the search screen.
  await Bun.sleep(500);
  await page.keyboard.press('Escape');
  await Bun.sleep(500);
  await page.keyboard.press('Escape');
  await page.expect(search).toHaveValue('');
  expect(await until(scrollTop, (top) => top > 100)).toBeGreaterThan(100);
  const nav = { role: 'navigation', name: 'Main navigation' };
  // A page Chrome calls hidden never finishes the change of screen.
  if (BROWSER === 'chrome') await page.bringToFront();
  await page.click(button('Mailbox', nav));
  await page.expect('.address-list-scroll', WAIT).toHaveCount(0);
  await page.click(button('Addresses', nav));
  expect(await until(scrollTop, (top) => top > 100)).toBeGreaterThan(100);
  await page.close();
});

const size = (shell: string) => ({
  width: shell === 'app' ? 1440 : 360,
  height: shell === 'app' ? 900 : 640,
});

async function attribute(page: TestExtensionPage, target: string, name: string, value: string) {
  await page.expect(target, WAIT).toHaveAttribute(name, value);
}

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${BROWSER}: ${shell}: address filters, sorting, stats and site navigation`, async () => {
    const now = Date.now();
    const page = await open(ext, 'popup.html', {
      ...size(shell),
      settings: {
        addresses: [
          { ...address(), tags: [{ name: 'Work', color: '#6750a4' }], expiresAt: now + 3600000 },
          {
            ...address(),
            id: 'second',
            address: 'second@example.com',
            tags: [],
            expiresAt: now + 600000,
          },
        ],
        emailStorageAddressIndex: {
          'demo-inbox-1': 'demo.user@example.com',
          second: 'second@example.com',
        },
        storedEmailsByAddress_second: [],
        siteProfiles: {
          'shop.example': {
            domain: 'shop.example',
            lastEmail: 'demo.user@example.com',
            lastAddressId: 'demo-inbox-1',
            updatedAt: now,
            successCount: 1,
            failureCount: 0,
            fieldKindsSeen: [],
          },
        },
      },
    });
    await page.goto(`${shell}.html?view=addresses`);
    const rows = { css: ROWS };
    const first = { css: ROWS, nth: 0 };
    await page.expect(rows, WAIT).toHaveCount(2);
    await page.click('#button-addresses-filter');
    const sort = { role: 'combobox', name: 'Sort addresses', exact: true };
    const option = (name: string) => ({ role: 'option', name, exact: true });
    await page.click(sort, WAIT);
    await page.click(option('Expiring soon'), WAIT);
    await page.expect(first, WAIT).toHaveAttribute('data-address', 'second@example.com');
    await page.expect(first).toHaveAttribute('draggable', 'false');
    await page.click(sort);
    await page.click(option('Custom order'), WAIT);
    await page.expect(first, WAIT).toHaveAttribute('data-address', 'demo.user@example.com');
    await page.click({ role: 'menuitemcheckbox', name: 'Has tags', exact: true });
    await page.expect('button.fixed.inset-0').toBeVisible();
    await page.mouse.click(4, 4);
    await page.expect(rows, WAIT).toHaveCount(1);
    await page.expect('[data-filter-chip="tags"]').toBeVisible();
    await page.click('[data-filter-chip="tags"]');
    await page.expect(rows, WAIT).toHaveCount(2);
    await page.click({
      role: 'button',
      hasText: 'demo.user@example.com',
      within: first,
    });
    const lifecycle = '[data-address-stats="lifecycle"]';
    await page.expect(lifecycle, WAIT).toBeVisible();
    expect(await page.evaluate(`document.querySelector('${lifecycle}').hasAttribute('open')`)).toBe(
      false
    );
    await pressOn(page, `${lifecycle} summary`, 'Enter');
    await attribute(page, lifecycle, 'open', '');
    await page.click({ role: 'button', name: /Used on .* site/ });
    await page.click('[title="Open site details for shop.example"]', WAIT);
    await page
      .expect({ role: 'tab', name: 'Sites', exact: true }, WAIT)
      .toHaveAttribute('aria-selected', 'true');
    const site = '[data-sites-view]';
    await page
      .expect({ role: 'textbox', name: 'Search saved sites', within: site })
      .toHaveValue('shop.example');
    await page
      .expect({ role: 'button', name: /shop\.example/, within: site, nth: 0 }, WAIT)
      .toHaveAttribute('aria-expanded', 'true');
    await page.close();
  });

  test(`${BROWSER}: ${shell}: Organize search, usage drilldowns and saved filters`, async () => {
    const page = await open(ext, 'popup.html', {
      ...size(shell),
      settings: {
        addresses: [{ ...address(), tags: [{ name: 'Work', color: '#6750a4' }] }],
        emailLabels: { 'demo.user@example.com_demo-seed-1': ['Receipts'] },
        emailLabelCatalog: [{ name: 'Receipts', color: '#6750a4' }],
        savedSearchFilters: [
          {
            id: 'work-filter',
            name: 'Work messages',
            searchQuery: 'verification',
            hasOTP: false,
            senderDomain: '',
            dateFrom: '',
            dateTo: '',
            sortBy: 'newest',
            createdAt: Date.now(),
          },
        ],
      },
    });
    await page.goto(`${shell}.html?view=organize`);
    const textbox = (name: string) => ({ role: 'textbox', name, exact: true });
    const search = textbox('Search tags or linked addresses…');
    await page.fill(search, 'demo.user@example.com', WAIT);
    await pressOn(page, search, 'Tab');
    const usage = button('Show addresses tagged Work');
    await page.expect(usage, WAIT).toBeVisible();
    await page.click(usage);
    await page.expect('[data-organize-usage="tag"]', WAIT).toContainText('demo.user@example.com');
    await page.keyboard.press('Escape');
    await page.expect('[data-organize-usage]', WAIT).toHaveCount(0);
    await page.click({ role: 'tab', name: /^Labels/ });
    await page.fill(textbox('Search labels…'), 'missing', WAIT);
    await page.expect({ text: 'No results match your search', exact: true }, WAIT).toBeVisible();
    await page.click({ ...(button('Clear search') as object), nth: -1 } as PageTarget);
    await page.click(button('Show messages labeled Receipts'), WAIT);
    const label = '[data-organize-usage="label"]';
    await page.expect(label, WAIT).toContainText('Your verification code');
    await page.click({ role: 'button', name: /Your verification code/, within: label });
    await page.expect('[data-organize-usage]', WAIT).toHaveCount(0);
    await page.expect({ text: 'Your verification code', exact: true, nth: 0 }, WAIT).toBeVisible();
    await page.goto(`${shell}.html?view=organize`);
    await page.click({ role: 'tab', name: /^Filters/ }, WAIT);
    const filters = textbox('Search saved filters or criteria…');
    await page.fill(filters, 'verification', WAIT);
    await pressOn(page, filters, 'Tab');
    await page.click(button('Edit filter Work messages'), WAIT);
    await page.expect('#edit-filter-q', WAIT).toHaveValue('verification');
    await page.keyboard.press('Escape');
    await page.expect({ css: '[role="dialog"]' }, WAIT).toHaveCount(0);
    await page.click(button('Apply saved filter Work messages'));
    await page.click('[data-mailbox-open-search]', WAIT);
    await page
      .expect({ role: 'textbox', name: /Search emails/i, nth: 0 }, WAIT)
      .toHaveValue('verification');
    await page.close();
  });
}
