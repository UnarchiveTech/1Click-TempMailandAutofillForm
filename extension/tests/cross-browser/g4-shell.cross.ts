/** Ported from the Playwright specs lazy-shell, verification-history and email-image-privacy. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { initSanitize, sanitizeHtml } from '../../src/utils/email/sanitize-html';
import { demoSeedStorage } from '../e2e/seed';
import { API, button, equals, kit, pressOn, until, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;
const { stored } = kit(() => ext);
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

// Firefox shows no moz-extension: script loads to a test, so which chunks loaded is checked in Chrome.
const SEES_SCRIPTS = BROWSER === 'chrome';

/** Script URLs the page asked for. */
async function scripts(page: TestExtensionPage) {
  const requests = new Set<string>();
  if (BROWSER === 'chrome') {
    await page.cdp.send('Network.enable');
    page.cdp.on('Network.requestWillBeSent', (event) => requests.add(event.request.url));
  }
  return async () => {
    for (const name of await page.evaluate<string[]>(
      "performance.getEntriesByType('resource').map((entry) => entry.name)"
    ))
      requests.add(name);
    return [...requests];
  };
}

const palette = { role: 'dialog', name: 'Command palette', exact: true };
const sheet = { role: 'dialog', name: 'Keyboard Shortcuts', exact: true };
const failure = { role: 'dialog', name: 'Failed to load view', exact: true };
const OPENER = '[aria-label="Open full page"]';

test(`${BROWSER}: boot defers optional overlays, and keyboard opening focuses and dismisses them`, async () => {
  const page = await open(ext, 'popup.html');
  const requests = await scripts(page);
  await page.reload();
  await page.expect({ css: '[id^="email-button-"]', nth: 0 }, WAIT).toBeVisible();
  const resources = await requests();
  // Proves script requests are observed, so the absences below mean something.
  if (SEES_SCRIPTS)
    expect(resources.filter((name) => /\/chunks\/.+\.js$/.test(name)).length).toBeGreaterThan(0);
  const loaded = [
    'CommandPalette-',
    'KeyboardShortcutsCheatSheet-',
    'Onboarding-',
    'ProviderCreateMenu-',
    'AddressesSplitView-',
    'AutofillSplitView-',
    'SettingsView-',
    'SettingsSplitView-',
    'SecondaryViews-',
  ].filter((chunk) => resources.some((name) => name.includes(chunk)));
  expect(loaded).toEqual([]);

  await page.expect(OPENER, WAIT).toBeVisible();
  await page.evaluate(`document.querySelector('${OPENER}').focus()`);
  await page.keyboard.press('Control+k');
  await page.expect(palette, WAIT).toBeVisible();
  await page.expect({ css: 'input', within: palette }, WAIT).toBeFocused();
  await page.keyboard.press('Escape');
  await page.expect(palette, WAIT).toBeHidden();
  await page.expect(OPENER, WAIT).toBeFocused();

  await page.keyboard.press('?');
  await page.expect(sheet, WAIT).toBeVisible();
  await page.keyboard.press('Escape');
  await page.expect(sheet, WAIT).toBeHidden();
  await page.close();
});

test(`${BROWSER}: deferred route wrappers load on first and repeated direct entry`, async () => {
  const page = await open(ext, 'popup.html');
  const requests = await scripts(page);
  for (const [view, chunk, control] of [
    ['addresses', 'AddressesSplitView-', '[data-tour="manage-tabs"]'],
    ['autofill', 'AutofillSplitView-', '[data-tour="autofill-hub"]'],
    ['settings', 'SettingsView-', '[data-tour="settings-search"] input'],
    ['analytics', 'SecondaryViews-', '[data-activity-grid="totals"]'],
  ]) {
    await page.goto(`popup.html?view=${view}`);
    await page.expect({ css: control, nth: 0 }, WAIT).toBeVisible();
    if (SEES_SCRIPTS)
      expect((await requests()).filter((url) => url.includes(chunk)).length).toBeGreaterThan(0);
    await page.goto('popup.html?view=mailbox');
    await page.expect('[data-mailbox-open-search]', WAIT).toBeVisible();
    await page.goto(`popup.html?view=${view}`);
    await page.expect({ css: control, nth: 0 }, WAIT).toBeVisible();
  }
  await page.close();
});

async function block(page: TestExtensionPage, chunk: string) {
  if (BROWSER === 'chrome') {
    await page.cdp.send('Network.enable');
    await page.cdp.send('Network.setBlockedURLs', { urls: [`*${chunk}-*.js`] });
    return () => page.cdp.send('Network.setBlockedURLs', { urls: [] });
  }
  const route = await ext.route(new RegExp(`/chunks/${chunk}-.*\\.js`), 'abort');
  return async () => route.unroute();
}

// ExtKitJS cannot fail a moz-extension: script load in Firefox.
const blocking = test.skipIf(BROWSER === 'firefox');

blocking(`${BROWSER}: a failed deferred route reports an error and keeps navigation`, async () => {
  const page = await open(ext, 'popup.html');
  const unblock = await block(page, 'AddressesSplitView');
  await page.goto('popup.html?view=addresses');
  await page.expect({ role: 'alert', hasText: 'Failed to load view' }, WAIT).toBeVisible();
  await page.goto('popup.html?view=mailbox');
  await page.expect('[data-mailbox-open-search]', WAIT).toBeVisible();
  await unblock();
  await page.close();
});

blocking(`${BROWSER}: a failed deferred overlay can be dismissed`, async () => {
  const page = await open(ext, 'popup.html');
  const unblock = await block(page, 'CommandPalette');
  await page.expect(OPENER, WAIT).toBeVisible();
  await page.evaluate(`document.querySelector('${OPENER}').focus()`);
  await page.keyboard.press('Control+k');
  await page.expect(failure, WAIT).toBeVisible();
  await page.keyboard.press('Escape');
  await page.expect(failure, WAIT).toBeHidden();
  await page.expect('[data-mailbox-open-search]').toBeVisible();
  await unblock();
  await page.close();
});

const STRIP = '#verification-strip';
const HISTORY = `${STRIP} [data-verification-history]`;
const ITEM = `${HISTORY} [data-verification-item]`;
const GROUP = `${HISTORY} [data-verification-group]`;
const toggle = button('Verification history', STRIP);
const byWebsite = button('By website', HISTORY);

test(`${BROWSER}: verification groups keep recipients and switch by keyboard`, async () => {
  const seed = demoSeedStorage();
  const now = Date.now();
  const messages = [0, 1, 2, 3].map((offset) => ({
    id: `github-${offset}`,
    from: 'security@github.com',
    from_name: 'GitHub',
    subject: 'Verification',
    body_plain: `Your verification code: 12345${offset}`,
    received_at: now - (4 - offset) * 60_000,
    otp: `12345${offset}`,
    original_inbox: 'demo.user@example.com',
  }));
  const page = await open(ext, 'popup.html', {
    settings: {
      locale: 'en',
      preferredLanguage: 'en',
      verificationPreferences: { maxAgeMinutes: 30, grouping: 'address' },
      addresses: [
        ...seed.addresses,
        { ...seed.addresses[0], id: 'second', address: 'second@example.com' },
      ],
      emailStorageAddressIndex: { ...seed.emailStorageAddressIndex, second: 'second@example.com' },
      'storedEmailsByAddress_demo-inbox-1': messages,
      storedEmailsByAddress_second: [
        {
          ...messages[3],
          id: 'other',
          subject: 'Second inbox source',
          otp: '654321',
          body_plain: 'Your verification code: 654321',
          original_inbox: 'second@example.com',
        },
      ],
    },
  });
  await pressOn(page, toggle, 'Enter');
  await page.expect({ css: ITEM }, WAIT).toHaveCount(2);
  await page.click(button('Show earlier and expired items', HISTORY));
  await page.expect({ css: ITEM }, WAIT).toHaveCount(5);
  await page.expect({ css: GROUP }).toHaveCount(2);
  await page
    .expect({ css: '[data-verification-item]', within: { css: GROUP, nth: 0 } })
    .toHaveCount(4);
  await pressOn(page, byWebsite, 'Enter');
  await page.expect({ css: GROUP }, WAIT).toHaveCount(1);
  await page.expect({ css: `${HISTORY} h4` }).toHaveCount(2);
  await page.expect({ css: `${HISTORY} h4`, hasText: 'second@example.com' }).toBeVisible();
  const groupState = () => page.evaluate<boolean>(`document.querySelector('${GROUP}').open`);
  const firstItem = { css: `${ITEM}`, nth: 0, hidden: true };
  await pressOn(page, `${GROUP} summary`, 'Enter');
  await equals(groupState, false);
  expect(await page.evaluate(`document.querySelector('${ITEM}').checkVisibility()`)).toBe(false);
  await pressOn(page, `${GROUP} summary`, 'Enter');
  await equals(groupState, true);
  await page.expect(firstItem as PageTarget).toBeVisible();
  await page.expect(byWebsite).toHaveAttribute('aria-pressed', 'true');
  await equals(
    async () => (await stored<{ grouping: string }>('verificationPreferences')).grouping,
    'website'
  );
  expect(
    await page.evaluate(
      `(() => { const e = document.querySelector('${HISTORY}'); return e.scrollWidth <= e.clientWidth + 1; })()`
    )
  ).toBe(true);
  await page.reload();
  await pressOn(page, toggle, 'Enter');
  await page.expect(byWebsite, WAIT).toHaveAttribute('aria-pressed', 'true');
  await pressOn(page, button('Open source message', { css: ITEM, hasText: '654321' }), 'Enter');
  await equals(() => stored('activeAddressId'), 'second');
  await page.expect({ text: 'Second inbox source', exact: true, nth: 0 }, WAIT).toBeVisible();
  await page.close();
});

test(`${BROWSER}: an expired code does not revive an earlier one; the limit can change`, async () => {
  await ext.installClock();
  const now = Date.now();
  const code = (id: string, otp: string, age: number, life: number) => ({
    id,
    from: 'security@github.com',
    subject: 'Verification',
    received_at: now - age,
    otp,
    body_plain: `Your verification code: ${otp}`,
    otpExpiresAt: now + life,
  });
  const page = await open(ext, 'popup.html', {
    settings: {
      verificationPreferences: { maxAgeMinutes: 30, grouping: 'address' },
      stripsEdgeCollapsed: false,
      'storedEmailsByAddress_demo-inbox-1': [
        code('older', '111111', 20 * 60_000, 40 * 60_000),
        code('newer', '222222', 10 * 60_000, 5 * 60_000),
      ],
    },
  });
  await page.expect('#button-copy-current-otp', WAIT).toHaveText('222222');
  await page.clock.set(now + 6 * 60_000);
  await page.expect('#button-copy-current-otp', WAIT).toHaveCount(0);
  await pressOn(page, toggle, 'Enter');
  await page.click(button('Show earlier and expired items', STRIP), WAIT);
  const item = (otp: string) => ({ css: `${STRIP} [data-verification-item]`, hasText: otp });
  await page.expect(item('111111'), WAIT).toHaveAttribute('data-status', 'earlier');
  await page.expect(item('222222')).toHaveAttribute('data-status', 'expired');
  await page.clock.set(Date.now());
  await page.evaluate(`${API}.storage.local.set({ openView: 'settings', openViewAt: Date.now() })`);
  const limit = '#verification-time-limit';
  // Wait for the saved value, or it can load over what is typed.
  await page.expect(limit, WAIT).toHaveValue('30');
  await page.fill(limit, '15');
  await pressOn(page, limit, 'Enter');
  expect(
    await until(
      async () =>
        (await stored<{ maxAgeMinutes: number }>('verificationPreferences')).maxAgeMinutes,
      (value) => value === 15
    )
  ).toBe(15);
  await page.close();
  await ext.clearInitScripts();
});

test(`${BROWSER}: sanitized email markup causes no remote image requests`, async () => {
  const captured: string[] = [];
  await ext.route('https://mail-capture.test/*', {
    contentType: 'text/html',
    body: '<!doctype html><html><body><div id="mail"></div></body></html>',
  });
  await ext.route('https://evil.example/*', ({ url }) => {
    captured.push(url);
    return 'abort';
  });
  const page = await ext.openPage('https://mail-capture.test/message');
  // An unsafe control first: it proves this capture sees real browser loads.
  const control = 'https://evil.example/capture-control.png';
  await page.expect({ css: '#mail', hidden: true }, WAIT).toHaveCount(1);
  await page.evaluate(`(() => {
    const image = document.createElement('img');
    image.src = '${control}';
    document.querySelector('#mail').append(image);
  })()`);
  expect(
    await until(
      async () => captured,
      (list) => list.includes(control)
    )
  ).toContain(control);
  captured.length = 0;
  await initSanitize();
  const attack = [
    '<p style="background-image:url(https://evil.example/inline-url.png)">inline url</p>',
    '<p style="background-image:image-set(\'https://evil.example/inline-image-set.png\' 1x)">inline image-set</p>',
    '<style>.block-url { background-image: url(https://evil.example/block-url.png) }</style>',
    "<style>.block-image-set { background-image: -webkit-image-set('https://evil.example/block-image-set.png' 1x) }</style>",
    '<table background="https://evil.example/background-attribute.png"><tr><td>legacy background</td></tr></table>',
  ].join('');
  const clean = sanitizeHtml(attack, { allowStyleBlocks: true });
  expect(clean).not.toContain('evil.example');
  await page.evaluate(`(() => {
    const shadow = document.querySelector('#mail').attachShadow({ mode: 'open' });
    shadow.innerHTML = ${JSON.stringify(clean)};
  })()`);
  await Bun.sleep(750);
  expect(captured).toEqual([]);
  await page.close();
});
