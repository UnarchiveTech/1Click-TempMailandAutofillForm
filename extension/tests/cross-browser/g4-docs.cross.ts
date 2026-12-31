/**
 * Ported from the Playwright spec docs-screenshots, without the image capture (that
 * stays in Playwright, which publishes the images): every documented view opens in
 * light and dark themes without reaching the error boundary.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { button, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(300_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

// The part of the screenshot seed that fills views which would otherwise be empty.
function richSeed() {
  const [address] = demoSeedStorage().addresses;
  const now = Date.now();
  return {
    addresses: [
      { ...address, tags: [{ name: 'Shopping', color: '#7c4dff' }] },
      {
        ...address,
        id: 'demo-inbox-2',
        address: 'checkout.temp@example.com',
        autoExtend: false,
        tags: [{ name: 'Trials', color: '#0b8043' }],
      },
    ],
    emailStorageAddressIndex: {
      'demo-inbox-1': address.address,
      'demo-inbox-2': 'checkout.temp@example.com',
    },
    analytics: {
      createdAt: now - 7 * 86400_000,
      accountsCreated: 2,
      emailsReceived: 4,
      otpsDetected: 1,
      notificationsSent: 3,
      extensionOpens: 12,
      emailsRead: 3,
      pageVisits: { mailbox: 9, addresses: 4, autofill: 3 },
      performance: {
        emailFetchTimes: [180, 240, 210, 260],
        providerLatency: { demo: [320, 290, 310] },
        uiRenderTimes: [18, 22, 16, 20],
      },
    },
    mailboxRules: [
      {
        id: 'demo-rule-1',
        name: 'Silence store promos',
        enabled: true,
        field: 'sender',
        contains: 'store.example',
        silenceNotifications: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    emailLabelCatalog: [
      { name: 'Receipts', color: '#0b8043' },
      { name: 'Security', color: '#d32f2f' },
    ],
    savedSearchFilters: [
      {
        id: 'demo-filter-1',
        name: 'OTP only',
        searchQuery: '',
        hasOTP: true,
        senderDomain: '',
        selectedSenders: [],
        dateFrom: '',
        dateTo: '',
        createdAt: now,
      },
    ],
    siteRules: [
      {
        id: 'demo-site-1',
        name: 'GitHub uses Alex Rivera',
        enabled: true,
        domainPattern: 'github.com',
        identityId: 'demo-identity-1',
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

async function healthy(page: TestExtensionPage, view: string, crashed: string[]) {
  await page.expect({ css: '#app > *', nth: 0 }, WAIT).toBeVisible();
  await Bun.sleep(300);
  if (await page.find({ text: 'Something went wrong', nth: 0 })) crashed.push(view);
}

test(`${BROWSER}: every documented view opens in light and dark without crashing`, async () => {
  const page = await open(ext, 'popup.html', { settings: richSeed() });
  const crashed: string[] = [];
  const nav = { role: 'navigation', name: 'Main navigation' };
  const go = async (name: string) => {
    if (await page.find(button(name, nav))) await page.click(button(name, nav));
    else {
      await page.expect(button('More', nav), WAIT).toBeVisible();
      await page.evaluate(`[...document.querySelectorAll('nav button')]
        .find((b) => b.textContent.trim() === 'More').focus()`);
      await page.keyboard.press('Enter');
      await page.click({ role: 'menuitem', name: new RegExp(name, 'i') }, WAIT);
    }
  };
  const tab = async (name: RegExp) => {
    await page.click({ role: 'tab', name, nth: 0 }, WAIT);
  };
  const view = async (name: string) => {
    await page.goto(`popup.html?view=${name}`);
    await healthy(page, name, crashed);
  };
  const spy = async (section: string) => {
    await page.click({ css: `[data-spy-id="${section}"]`, nth: 0 }, WAIT);
    await healthy(page, section, crashed);
  };

  for (const theme of ['light', 'dark']) {
    await ext.storage.set({ themeMode: theme, contrastLevel: 'standard' });
    await page.reload();
    await healthy(page, `mailbox ${theme}`, crashed);
    await page.expect('#email-button-demo-seed-1', WAIT).toBeVisible();
    await page.click('#email-button-demo-seed-1 [data-row-primary]');
    await page.expect({ ...(button('Back') as object), nth: 0 }, WAIT).toBeVisible();
    await healthy(page, `message ${theme}`, crashed);
    await page.click({ ...(button('Back') as object), nth: 0 });
    for (const name of ['Addresses', 'Autofill']) {
      await go(name);
      await healthy(page, `${name} ${theme}`, crashed);
    }
    await tab(/Saved Logins/i);
    await healthy(page, `logins ${theme}`, crashed);
    await view('organize');
    await tab(/^Labels/);
    await healthy(page, `labels ${theme}`, crashed);
    await tab(/^Filters/);
    await healthy(page, `filters ${theme}`, crashed);
    await view('automation');
    await tab(/Site rules/i);
    await healthy(page, `site rules ${theme}`, crashed);
    await view('analytics');
    for (const section of ['performance', 'storage', 'feed']) await spy(section);
    await view('settings');
    for (const section of ['appearance', 'autofill', 'privacy']) await spy(section);
    await page.expect({ css: '#settings-section-data', hidden: true }).toHaveCount(1);
    await view('about');
    await page.goto('popup.html?view=mailbox');
  }
  expect(crashed).toEqual([]);
  await page.close();
});
