/** Ported from the Playwright spec strip-dock. Screenshots are not ported. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import ar from '../../src/locales/ar.json' with { type: 'json' };
import {
  click,
  press,
  rect,
  restartBackground,
  retry,
  run,
  start,
  storedMail,
  WAIT,
} from './g3-kit';
import { BROWSER, open } from './launch';
import { activateTab } from './tabs';

setDefaultTimeout(150_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const DOCK = '[data-strip-dock]';
const STRIP = '#verification-strip';
const BELL = '[data-mailbox-strip-toggle]';
const CONTROLS = '[data-mailbox-controls]';
const COPY = `${STRIP} #button-copy-verification`;

test(`${BROWSER}: the floating bell opens the dock on first use and closes it`, async () => {
  const page = await open(ext, 'popup.html');
  await ext.storage.remove('stripsEdgeCollapsed');
  await page.reload();
  const bell = page.expect(BELL, WAIT);
  await bell.toBeEnabled();
  await bell.toHaveAttribute('aria-expanded', 'false');
  await page.expect(DOCK).toBeHidden();
  await click(page, BELL);
  await page.expect(DOCK, WAIT).toBeVisible();
  await bell.toHaveAttribute('aria-expanded', 'true');
  await click(page, BELL);
  await page.expect(DOCK, WAIT).toBeHidden();
  await page.close();
});

test(`${BROWSER}: website context controls ignore extension pages and follow a web tab`, async () => {
  const page = await open(ext, 'popup.html');
  await page.expect('.floating-nav', WAIT).toBeVisible();
  const siteAccess = { role: 'tab', name: 'Site access', exact: true, within: DOCK };
  await page.expect(siteAccess).toHaveCount(0);
  const url = 'https://api.guerrillamail.com/__e2e__/website-context';
  const route = await ext.route(url, {
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><body>Website context fixture</body></html>',
  });
  try {
    const website = await ext.openPage(url);
    // Make the website the active tab, as bringing it to the front does.
    const activate = (match: string) => activateTab(page, match);
    await activate('website-context');
    await page.reload();
    await page.expect(siteAccess, WAIT).toBeVisible();
    await website.close();
    await activate('popup.html');
    await page.reload();
    await page.expect('.floating-nav', WAIT).toBeVisible();
    await page.expect(siteAccess).toHaveCount(0);
  } finally {
    route.unroute();
  }
  await page.close();
});

/** Puts a newer code in front of the stored mail. The write takes the app's mail lock, so a mail check in flight cannot write over it. */
async function arrive(page: TestExtensionPage, id: string, otp: string) {
  const messages = await storedMail(ext);
  const next = [
    {
      ...messages[0],
      id,
      body_plain: `Your verification code is ${otp}.`,
      otp,
      received_at: Date.now(),
    },
    ...messages,
  ];
  await run(
    page,
    async ([key, value]: [string, unknown]) => {
      const api = (globalThis as { browser?: typeof chrome }).browser ?? chrome;
      await navigator.locks.request('1click:emails_storage_lock', () =>
        api.storage.local.set({ [key]: value })
      );
    },
    [KEY, next] as [string, unknown]
  );
}

const text = (page: TestExtensionPage, selector: string) =>
  retry(async () =>
    run(page, (s: string) => document.querySelector(s)?.textContent?.trim() ?? null, selector)
  );

const mail = (now: number, offset: number) => ({
  id: `dock-${offset}`,
  from: 'security@github.com',
  from_name: 'GitHub',
  subject: 'Verification',
  received_at: now - (offset + 1) * 60_000,
  body_plain: `Your verification code is 12345${offset}.`,
  otp: `12345${offset}`,
  isOtp: true,
  original_inbox: 'demo.user@example.com',
});

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${BROWSER}: ${shell}: compact dock, verification browsing and stable selection`, async () => {
    const width = shell === 'app' ? 1100 : 360;
    const now = Date.now();
    const page = await open(ext, 'popup.html', {
      width,
      height: shell === 'app' ? 800 : 640,
      settings: {
        locale: 'en',
        preferredLanguage: 'en',
        stripsEdgeCollapsed: false,
        [KEY]: [0, 1, 2].map((offset) => mail(now, offset)),
      },
    });
    // The check made as the page opened still holds the demo mail.
    const seeded = [0, 1, 2].map((offset) => mail(now, offset));
    await restartBackground(ext, page);
    // A check still running at the restart may have written the demo mail back.
    await ext.storage.set({ [KEY]: seeded });
    await page.goto(`${shell}.html?view=mailbox`);
    const bell = `${CONTROLS} ${BELL}`;
    const expanded = (value: string) =>
      page.expect(bell, WAIT).toHaveAttribute('aria-expanded', value);
    const shows = (selector: string, value: string) =>
      retry(async () => expect(await text(page, selector)).toBe(value));
    await page.expect(DOCK, WAIT).toBeVisible();
    await page.expect({ css: `${CONTROLS} button, ${CONTROLS} [role="button"]` }).toHaveCount(4);
    await expanded('true');
    const toolbar = await rect(page, CONTROLS);
    const dockBox = await rect(page, DOCK);
    expect(toolbar.bottom).toBeLessThan(dockBox.y);
    expect(toolbar.x).toBeGreaterThanOrEqual(0);
    expect(toolbar.right).toBeLessThanOrEqual(width);
    // One category has a heading, not a redundant tab selector.
    await page.expect({ css: `${DOCK} [role="tablist"]` }).toHaveCount(0);
    const code = `${STRIP} #button-copy-current-otp`;
    await shows(code, '123450');
    await page.expect({ css: `${code} svg` }).toHaveCount(1);
    const copyWidth = (await rect(page, code)).width;
    await click(page, code);
    await page.expect(code, WAIT).toHaveAttribute('aria-label', 'Copied!');
    expect(Math.abs((await rect(page, code)).width - copyWidth)).toBeLessThanOrEqual(2);
    const previous = `${STRIP} [aria-label="Previous verification item"]`;
    await page.expect(previous).toBeDisabled();
    await click(page, `${STRIP} [aria-label="Next verification item"]`);
    await page.expect({ css: `${previous} svg` }, WAIT).toHaveCount(1);
    expect((await rect(page, `${previous} svg`)).width).toBe(16);
    await shows(COPY, '123451');
    await page
      .expect(`${STRIP} [data-verification-status]`)
      .toHaveAttribute('data-verification-status', 'earlier');
    const history = `${STRIP} [aria-label="Verification history"]`;
    await page.expect(history).toHaveText('See all');
    // New arrivals change the count without replacing the selected item.
    await arrive(page, 'dock-new', '999999');
    await Bun.sleep(500);
    await shows(COPY, '123451');
    // The "Copied" toast covers the button until it leaves.
    await page.expect({ css: '[data-toast-container] > *' }, { timeoutMs: 20_000 }).toHaveCount(0);
    await click(page, history);
    const list = `${STRIP} [data-verification-history]`;
    await page.expect(list, WAIT).toBeVisible();
    await click(page, {
      role: 'button',
      name: 'Show earlier and expired items',
      exact: true,
      within: STRIP,
    });
    await page.expect({ css: `${STRIP} [data-verification-item]` }, WAIT).toHaveCount(4);
    await page.expect({ role: 'button', name: '999999', exact: true, within: STRIP }).toBeVisible();
    await click(page, { role: 'button', name: '123452', exact: true, within: list });
    await page.expect({ css: list }, WAIT).toHaveCount(0);
    await shows(COPY, '123452');
    await click(page, bell);
    await page.expect(DOCK, WAIT).toBeHidden();
    await expanded('false');
    await page.expect(CONTROLS).toBeVisible();
    await press(page, bell, 'Enter');
    await shows(COPY, '123452');

    // Sorting creates a second category without opening the search view.
    await click(page, { role: 'button', name: 'Filters', exact: true, within: CONTROLS });
    const sort = { role: 'menuitem', name: 'Sort', exact: true };
    if (shell === 'app') await page.hover(sort);
    else await click(page, sort);
    await click(page, { role: 'button', name: 'Oldest (date)', exact: true });
    const filters = { role: 'tab', name: 'Filters applied', exact: true, within: DOCK };
    await page.expect(filters, WAIT).toBeVisible();
    await click(page, filters);
    await retry(async () =>
      expect(
        await run(
          page,
          () =>
            [...document.querySelectorAll('[data-strip-dock] [role="tabpanel"]')].filter((e) =>
              e.checkVisibility({ checkVisibilityCSS: true })
            ).length
        )
      ).toBe(1)
    );
    await page.expect({ css: STRIP }).toHaveCount(0);
    const verification = `${DOCK} #strip-tab-verification`;
    await press(page, verification, 'Enter');
    await page.expect(verification).toHaveAttribute('aria-selected', 'true');
    await page.expect(STRIP, WAIT).toBeVisible();
    await shows(COPY, '123452');
    const height = (await rect(page, DOCK)).height;
    await page.hover(DOCK);
    expect((await rect(page, DOCK)).height).toBe(height);
    expect(
      await run(page, () => {
        const n = document.querySelector('[data-strip-dock]') as HTMLElement;
        return n.scrollWidth <= n.clientWidth + 1;
      })
    ).toBe(true);
    await click(page, bell);
    await page.expect(filters, WAIT).toBeHidden();
    await click(page, bell);
    await click(page, filters);
    await page.expect(`${DOCK} [data-strip-dock-content]`, WAIT).toBeVisible();
    await page.expect(filters).toHaveAttribute('aria-selected', 'true');
    await click(page, bell);
    await arrive(page, 'dock-collapsed', '777777');
    await Bun.sleep(500);
    await page.expect(`${DOCK} #strip-tab-filter`).toHaveAttribute('aria-selected', 'true');
    await page.expect(DOCK).toBeHidden();
    await page.reload();
    await page.expect(CONTROLS, WAIT).toBeVisible();
    await page.expect(DOCK).toBeHidden();
    await expanded('false');
    await page.close();
  });
}

test(`${BROWSER}: dark RTL verification browsing marks expired items and magic links`, async () => {
  const now = Date.now();
  const page = await open(ext, 'popup.html', {
    width: 360,
    height: 640,
    settings: {
      locale: 'ar',
      preferredLanguage: 'ar',
      language: 'ar',
      themeMode: 'dark',
      stripsEdgeCollapsed: false,
      [KEY]: [
        {
          id: 'expired',
          from: 'security@github.com',
          subject: 'Verification',
          body_plain: 'Your verification code is 100000.',
          otp: '100000',
          received_at: now - 60 * 60_000,
        },
        {
          id: 'magic',
          from: 'login@example.org',
          received_at: now - 60_000,
          magicLinks: [
            { url: 'https://example.org/verify?token=test', host: 'example.org', score: 1 },
          ],
        },
      ],
    },
  });
  const seeded = (await ext.storage.get(KEY))[KEY];
  await restartBackground(ext, page);
  await ext.storage.set({ [KEY]: seeded, locale: 'ar', preferredLanguage: 'ar', language: 'ar' });
  await page.reload();
  await retry(async () =>
    expect(await page.evaluate<string>('document.documentElement.dir')).toBe('rtl')
  );
  await page
    .expect({ role: 'button', name: ar.inbox.openMagicLink, exact: true, within: STRIP }, WAIT)
    .toBeVisible();
  const search = await rect(page, `${CONTROLS} [data-mailbox-open-search]`);
  const bell = await rect(page, `${CONTROLS} ${BELL}`);
  expect(search.x).toBeGreaterThan(bell.x);
  await click(page, { role: 'button', name: ar.stripDock.next, exact: true, within: STRIP });
  await page.expect(COPY, WAIT).toHaveText('100000');
  await page
    .expect(`${STRIP} [data-verification-status]`)
    .toHaveAttribute('data-verification-status', 'expired');
  await page.close();
});
