/** Ported from tabs-gestures-and-navigation (screenshots left out). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { match, open, still, stored, T, tap, test_, until } from './g6-kit';
import { BROWSER, launch } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const ROW = '[data-address="demo.user@example.com"]';
const inside = (role: string, name: string | RegExp, within: string) => ({
  role,
  name,
  exact: true,
  within,
});
const run = <V>(page: TestExtensionPage, expression: string) => page.evaluate<V>(expression);
const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
async function pointAt(page: TestExtensionPage, selector: string) {
  await still(page);
  const box = await page.boundingBox(selector, T);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}
const overflows = (page: TestExtensionPage, selector: string) =>
  until(
    () =>
      run<boolean>(
        page,
        `(() => { const n = ${q(selector)}; return n.scrollWidth > n.clientWidth; })()`
      ),
    `${selector} to overflow`
  );
const rect = (page: TestExtensionPage, selector: string) =>
  run<{ x: number; y: number; width: number; height: number }>(
    page,
    `(() => { const r = ${q(selector)}.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`
  );

test(test_('address actions expand inline in two rows and collapse'), async () => {
  const page = await open(ext, 'popup.html?view=addresses', { height: 640 });
  // A hidden copy of the list matches too, so take the first.
  const toggle = { css: `${ROW} [aria-label="More actions"]`, nth: 'first' as const };
  await tap(page, toggle);
  await page.expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const actions = inside('group', 'More actions', ROW);
  await page.expect(actions, T).toBeVisible();
  await still(page);
  const buttons = `[...document.querySelectorAll('${ROW} [role="group"][aria-label="More actions"] button')]`;
  expect(
    await run(
      page,
      `new Set(${buttons}.map((n) => Math.round(n.getBoundingClientRect().top))).size`
    )
  ).toBe(2);
  expect(
    await run(
      page,
      `${buttons}.every((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= 360 && n.scrollWidth <= n.clientWidth + 1; })`
    )
  ).toBe(true);
  await page.expect({ role: 'button', name: 'Delete', within: actions }).toHaveCount(1);
  await tap(page, toggle);
  await page.expect(actions, T).toHaveCount(0);
  await page.close();
});

test(test_('horizontal scrolling selects the reached tab'), async () => {
  const page = await open(ext, 'popup.html?view=organize', { height: 640 });
  const list = '[role="tablist"][aria-label="Organize"]';
  await page.expect(list, T).toBeVisible();
  // The three names fit the popup, so narrow the row to make it scroll.
  await run(page, `${q(list)}.style.maxWidth = '200px'`);
  await overflows(page, list);
  await pointAt(page, list);
  await page.mouse.wheel(1000, 0);
  await page.expect({ role: 'tab', name: /^Filters/ }, T).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(test_('the floating navigation keeps its width when changing pages'), async () => {
  const page = await open(ext, 'popup.html?view=mailbox', { height: 640 });
  if (BROWSER === 'chrome') await page.setReducedMotion('reduce');
  const item = (name: RegExp) => ({ role: 'button', name, within: '.floating-nav' });
  await page.expect(item(/Mailbox/), T).toHaveAttribute('aria-current', 'page');
  await run(page, 'document.fonts.ready.then(() => true)');
  const before = (await rect(page, '.floating-nav')).width;
  await tap(page, item(/Addresses/));
  await page.expect(item(/Addresses/)).toHaveAttribute('aria-current', 'page');
  // Checked once, after the new view has settled: polling would pass before it drew.
  await Bun.sleep(1000);
  await still(page);
  expect(Math.abs((await rect(page, '.floating-nav')).width - before)).toBeLessThanOrEqual(1);
  await page.close();
});

test(test_('settings puts Material contrast directly below theme selection'), async () => {
  const page = await open(ext, 'popup.html?view=settings', { height: 640 });
  await page.expect('#setting-contrast', T).toBeVisible();
  await page.expect('#setting-select-theme #setting-contrast').toBeVisible();
  await page.expect(inside('combobox', 'Contrast level', '#setting-contrast')).toBeVisible();
  expect(
    await run(
      page,
      `${q('#setting-contrast')}.previousElementSibling?.contains(${q('[aria-label="Select Theme"]')})`
    )
  ).toBe(true);
  await page
    .expect({ role: 'button', name: 'Edit', within: '[data-virus-total-settings]' })
    .toHaveCount(1);
  expect(
    await run(
      page,
      `new Set([...document.querySelectorAll('#setting-select-theme, [data-virus-total-settings]')].map((n) => { const h = n.querySelector('div.min-w-0 > div'); return h ? getComputedStyle(h).fontSize : ''; })).size`
    )
  ).toBe(1);
  await page.close();
});

test(test_('mail preview contains a justified body without a timestamp'), async () => {
  const page = await open(ext, 'popup.html?view=mailbox', { height: 640 });
  await pointAt(page, '#email-button-demo-seed-1');
  await page.expect('[data-mail-preview]', T).toBeVisible();
  await page.expect({ css: '[data-mail-preview] time' }).toHaveCount(0);
  expect(
    await run(page, `getComputedStyle(${q('[data-mail-preview] .line-clamp-6')}).textAlign`)
  ).toBe('justify');
  await page.close();
});

test(test_('the toast is above the navigation and leaves the demo control uncovered'), async () => {
  const page = await open(ext, 'popup.html?view=mailbox', { height: 640, legacyDemo: true });
  await tap(page, '#button-copy-email');
  await page.expect({ css: '[data-toast-container] > div', nth: 'last' }, T).toBeVisible();
  await still(page);
  const toast = await page.boundingBox({ css: '[data-toast-container] > div', nth: 'last' });
  const demo = await rect(page, '[data-demo-exit]');
  const nav = await rect(page, '.floating-nav');
  expect(toast.y + toast.height).toBeLessThanOrEqual(demo.y + 1);
  expect(toast.y + toast.height).toBeLessThan(nav.y);
  // The 360px popup less the 8px frame and the navbar's 5px margin.
  // Firefox on Linux can be a hair over the whole pixel.
  expect(toast.x + toast.width).toBeLessThanOrEqual(347.5);
  await page.close();
});

test(test_('horizontal tab scrolling selects the last tab right-to-left'), async () => {
  const page = await open(ext, 'popup.html?view=organize', {
    height: 640,
    settings: { locale: 'ar', preferredLanguage: 'ar', language: 'ar' },
  });
  const filters = '[role="tab"][id$="-tab-filters"]';
  await page.expect(filters, T).toBeVisible();
  const list = `[role="tablist"]:has(${filters})`;
  await match(() => run(page, `getComputedStyle(${q(list)}).direction`), 'rtl');
  await run(page, `${q(list)}.style.maxWidth = '150px'`);
  await overflows(page, list);
  await pointAt(page, list);
  await page.mouse.wheel(-1000, 0);
  await page.expect(filters, T).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(test_('scrolling the message tab row selects the reached message'), async () => {
  const subjects = [
    'First long message title',
    'Second long message title',
    'Third long message title',
    'Fourth long message title',
  ];
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 900,
    height: 720,
    settings: {
      threadGrouping: false,
      [KEY]: subjects.map((subject, index) => ({
        id: `scroll-tab-${index}`,
        subject,
        from: 'sender@example.com',
        body_plain: 'Message content',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    },
  });
  const tab = (subject: string) => ({ role: 'tab', name: subject, within: '[data-message-tabs]' });
  for (const [index, subject] of subjects.entries()) {
    const target = `#email-button-scroll-tab-${index} [data-mail-subject]`;
    await still(page);
    // A page click: the hover preview of the row above can lie over this one.
    await page.click(target, T);
    await page.expect(tab(subject), T).toBeVisible();
  }
  const list = '[data-message-tabs] [role="tablist"]';
  await overflows(page, list);
  await run(page, `${q(list)}.scrollLeft = 0`);
  await page.click(tab(subjects[0] as string));
  await pointAt(page, list);
  await page.mouse.wheel(1000, 0);
  await page.expect(tab(subjects[3] as string), T).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(
  test_('a horizontal wheel acts only on the hovered address, in the saved direction'),
  async () => {
    const page = await open(ext, 'popup.html?view=addresses', { height: 640 });
    const remove = { role: 'dialog', name: 'Delete address' };
    await page.expect(ROW, T).toBeVisible();
    await pointAt(page, ROW);
    await page.mouse.wheel(0, 100);
    await Bun.sleep(300);
    await page.expect(remove).toHaveCount(0);
    await page.goto('popup.html?view=settings');
    const setting = '#setting-horizontal-row-scroll';
    await tap(page, inside('combobox', 'Scroll left', setting));
    await tap(page, { role: 'option', name: 'None' });
    await tap(page, inside('combobox', 'Scroll right', setting));
    await tap(page, { role: 'option', name: 'Delete' });
    await match(
      async () => [
        await stored(ext, 'horizontalRowActionLeft'),
        await stored(ext, 'horizontalRowActionRight'),
      ],
      ['none', 'delete']
    );
    await page.goto('popup.html?view=addresses');
    await page.expect(ROW, T).toBeVisible();
    await pointAt(page, ROW);
    await page.mouse.wheel(-100, 0);
    await Bun.sleep(300); // Finish the first wheel gesture before starting another.
    await page.expect(remove).toHaveCount(0);
    await pointAt(page, ROW);
    await page.mouse.wheel(100, 0);
    await page.expect(remove, T).toContainText('demo.user@example.com');
    await page.close();
  }
);

test(test_('tag and label duplicates open drafts with their colors and blank names'), async () => {
  await open(ext, 'popup.html').then((p) => p.close());
  const addresses = await stored<object[]>(ext, 'addresses');
  const page = await ext.openPage('popup.html');
  await page.setViewportSize(360, 640);
  await ext.storage.set({
    addresses: addresses.map((address) => ({
      ...address,
      tags: [{ name: 'Original tag', color: '#147b58' }],
    })),
    mailboxTagCatalog: [{ tag: 'Original tag', color: '#147b58' }],
    emailLabelCatalog: [{ name: 'Original label', color: '#1b7c74', icon: 'archive' }],
  });
  await page.goto('popup.html?view=organize');
  const duplicate = { role: 'button', name: 'Duplicate' };
  await tap(page, duplicate);
  const tag = { role: 'dialog', name: 'Create mailbox tag' };
  await page.expect({ role: 'textbox', within: tag, nth: 'first' }, T).toHaveValue('');
  await page.expect({ text: '#147b58', exact: true, within: tag }).toBeVisible();
  await page
    .expect({ role: 'checkbox', name: 'demo.user@example.com', within: tag })
    .toHaveAttribute('aria-checked', 'true')
    .catch(() =>
      page.expect({ role: 'checkbox', name: 'demo.user@example.com', within: tag }).toBeChecked()
    );
  await page.keyboard.press('Escape');
  await page.expect({ role: 'dialog' }, T).toHaveCount(0);
  await tap(page, { role: 'tab', name: /Labels/ });
  await tap(page, duplicate);
  const label = { role: 'dialog', name: 'New label name' };
  await page.expect({ role: 'textbox', within: label, nth: 'last' }, T).toHaveValue('');
  await page.expect({ css: 'input[type="color"]', within: label }).toHaveValue('#1b7c74');
  await page
    .expect({ role: 'button', name: 'Archive', exact: true, within: label })
    .toHaveAttribute('aria-pressed', 'true');
  await page.close();
});

test(test_('address status tabs and rows keep their 8px popup gutter'), async () => {
  await open(ext, 'popup.html').then((p) => p.close());
  const [initial] = await stored<Record<string, unknown>[]>(ext, 'addresses');
  const page = await ext.openPage('popup.html');
  await page.setViewportSize(360, 600);
  await ext.storage.set({
    addresses: [
      initial,
      ...Array.from({ length: 12 }, (_, index) => ({
        ...initial,
        id: `gutter-${index}`,
        address: `gutter-${index}@example.com`,
        autoExtend: false,
      })),
    ],
  });
  await page.goto('popup.html?view=addresses');
  const status = '[data-tour="manage-tabs"]';
  const row = '[data-address="gutter-0@example.com"]';
  const bounds = async (selector: string) => {
    const r = await rect(page, selector);
    return [Math.round(r.x), Math.round(r.x + r.width)];
  };
  await page.expect(row, T).toBeVisible();
  await match(() => bounds(status), [8, 352]);
  await match(() => bounds(row), [8, 352]);
  const first = `${status} [role="tab"]`;
  const before = await bounds(first);
  const last = { role: 'tab', within: status, nth: 'last' as const };
  await tap(page, last);
  await page.expect(last).toHaveAttribute('aria-selected', 'true');
  expect(await bounds(first)).toEqual(before);
  await tap(page, { role: 'tab', within: status, nth: 'first' as const });
  await still(page);
  await tap(page, `${row} [aria-label="More actions"]`);
  await still(page);
  await tap(page, { role: 'button', name: 'Open in Mailbox', within: row });
  await page.expect('[data-address-trigger]', T).toHaveAttribute('title', /^gutter-0@example\.com/);
  await page.close();
});

test(test_('mailbox pills keep the wheel, while the message row moves with a swipe'), async () => {
  const page = await open(ext, 'popup.html?view=mailbox', {
    settings: { hideOtpLabels: false, threadGrouping: false },
  });
  if (BROWSER === 'chrome') await page.setReducedMotion('no-preference');
  const row = '#email-item-demo-seed-1';
  const pills = `${row} [data-wheel-scroll]`;
  await page.expect(pills, T).toBeVisible();
  expect(
    await run(
      page,
      `(() => { const s = getComputedStyle(${q(pills)}); return [s.flexWrap, s.scrollbarWidth]; })()`
    )
  ).toEqual(['nowrap', 'none']);
  // Force the one fixture pill to overflow so a real wheel event must scroll it.
  await run(
    page,
    `(() => { const e = ${q(pills)}; e.style.width = '16px'; const p = e.querySelector('[role="button"]'); if (p) p.style.minWidth = '60px'; })()`
  );
  expect(await run<number>(page, `${q(pills)}.scrollWidth`)).toBeGreaterThan(16);
  await pointAt(page, pills);
  await page.mouse.wheel(100, 0);
  await until(() => run(page, `${q(pills)}.scrollLeft > 0`), 'the pills to scroll');
  await page.expect(row).toBeVisible();
  expect(await run(page, `getComputedStyle(${q(row)}).translate`)).toBe('none');
  expect(
    await run(
      page,
      `(() => { const e = ${q(row)}; e.querySelector('[data-mail-subject]').dispatchEvent(new WheelEvent('wheel', { deltaX: 40, bubbles: true, cancelable: true })); return e.style.translate; })()`
    )
  ).toBe('40px');
  await match(() => run(page, `getComputedStyle(${q(row)}).translate`), 'none');
  await run(page, `${q(`${row} [data-star-btn]`)}.click()`);
  await page.expect(`${row} [data-starred-avatar]`, T).toBeVisible();
  await page.close();
});
