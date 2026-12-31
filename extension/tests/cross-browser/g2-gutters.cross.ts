/** Ported from mailbox-dates-tables-and-gutters. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { readMailboxBags } from '../../src/utils/storage/mailbox-record-storage';
import { click, count, goto, truthy, until } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const popup = async (settings: object = {}) => open(ext, 'popup.html', { height: 640, settings });
const mail = (id: string, from: string, subject: string, age: number, body_html?: string) => ({
  id,
  from,
  subject,
  body_html,
  received_at: Date.now() - age,
  original_inbox: 'demo.user@example.com',
});

test(`${BROWSER}: date filters keep native ISO values and uppercase segments`, async () => {
  const page = await popup();
  await goto(page, 'popup.html?view=autofill');
  await click(page, '#button-identities-filter');
  const field = '#id-filter-dob-from';
  await page.expect(field).toBeVisible();
  expect(
    await page.evaluate<string>(
      `getComputedStyle(document.querySelector('${field}')).textTransform`
    )
  ).toBe('uppercase');
  await page.fill(field, '2000-10-22');
  await page.expect(field).toHaveValue('2000-10-22');
  await page.close();
});

/** The first element matching in the document or any open shadow root. */
const deep = (
  selector: string
) => `(() => { const find = (root) => root.querySelector(${JSON.stringify(selector)})
  ?? [...root.querySelectorAll('*')].reduce((hit, el) => hit ?? (el.shadowRoot && find(el.shadowRoot)), null);
  return find(document); })()`;

test(`${BROWSER}: wide email tables scroll by keyboard without widening the popup`, async () => {
  const page = await popup({
    [KEY]: [
      mail(
        'wide-receipt',
        'receipts@example.com',
        'Wide receipt',
        0,
        '<table style="min-width:1200px"><tr><td>Receipt item</td><td>Order total</td></tr></table>'
      ),
    ],
  });
  await click(page, '#email-button-wide-receipt');
  const region = { role: 'region', name: en.emailRendering.scrollTable };
  const table = deep(`[aria-label="${en.emailRendering.scrollTable}"]`);
  await truthy(page, `!!${table}`, 'the table region');
  expect(await page.evaluate<string>(`${table}.getAttribute('role')`)).toBe('region');
  await page.evaluate(`${table}.focus()`);
  await page.keyboard.press('ArrowRight');
  await truthy(page, `${table}.scrollLeft > 0`, 'the table to scroll');
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    360
  );
  expect(await page.find(region)).toBe(true);
  await page.close();
});

test(`${BROWSER}: unsubscribe review preserves unchecked and unrelated messages`, async () => {
  const url = 'https://api.guerrillamail.com/__e2e__/unsubscribe';
  await ext.route(url, {
    contentType: 'text/html',
    body: '<h1>Sender unsubscribe page</h1>',
  });
  const page = await popup({
    stripsEdgeCollapsed: false,
    [KEY]: [
      mail(
        'unsubscribe-first',
        'News <news@example.com>',
        ' First newsletter ',
        0,
        `<a href="${url}">Unsubscribe</a>`
      ),
      mail('unsubscribe-second', 'offers@example.com', 'Second newsletter', 1000),
      mail('unsubscribe-other', 'offers@other.example.com', 'Other sender', 2000),
    ],
  });
  await click(page, '#email-button-unsubscribe-first');
  const destination = await ext.waitForPage(() =>
    click(page, { css: '[data-unsubscribe-badge]', nth: 0 })
  );
  await until(
    () => destination.currentUrl(),
    (at) => at === url,
    'the sender page'
  );
  await destination.close();
  // Reopening simulates a popup that closed when the sender tab opened.
  await goto(page, 'popup.html?view=mailbox');
  const dock = '[data-strip-dock]';
  const reviewTab = { role: 'tab', name: new RegExp(en.postUnsubscribe.strip), within: dock };
  // ExtKitJS counts the aria-hidden avatar letter in the name, so match the text instead.
  const sender = { role: 'button', hasText: 'example.com', within: dock };
  await page.expect(dock, { timeoutMs: 10_000 }).toBeVisible();
  await until(
    async () => (await page.find(reviewTab)) || (await page.find(sender)),
    Boolean,
    'the review dock'
  );
  if (await page.find(reviewTab)) await click(page, reviewTab);
  await click(page, sender);
  const dialog = { role: 'dialog', name: en.postUnsubscribe.title };
  const box = (name: string) => ({ role: 'checkbox', name, exact: true, within: dialog });
  await page.expect({ role: 'checkbox', within: dialog }).toHaveCount(3);
  await page.expect(box('First newsletter')).toBeChecked();
  await page.expect(box('Second newsletter')).toBeChecked();
  await page.check(box('Second newsletter'), false);
  await click(page, { role: 'button', name: en.common.archive, exact: true, within: dialog });
  await page.expect(dialog).toBeHidden();
  const bags = await readMailboxBags(
    { get: (keys: string[]) => ext.storage.get(keys) } as Parameters<typeof readMailboxBags>[0],
    [KEY]
  );
  const messages = (bags[KEY] ?? []) as { id: string; local_archived?: boolean }[];
  const ids = messages.map((message) => message.id);
  for (const id of ['unsubscribe-first', 'unsubscribe-second', 'unsubscribe-other']) {
    expect(ids).toContain(id);
  }
  const archived = (id: string) => messages.find((message) => message.id === id)?.local_archived;
  expect(archived('unsubscribe-first')).toBe(true);
  expect(archived('unsubscribe-second')).toBeFalsy();
  expect(archived('unsubscribe-other')).toBeFalsy();
  expect((await ext.storage.get('postUnsubscribeReviews_v1')).postUnsubscribeReviews_v1).toEqual(
    []
  );
  await page.close();
});

test(`${BROWSER}: mailbox rules offer Add rule on first entry and after navigation`, async () => {
  const page = await popup();
  for (const view of ['automation', 'settings', 'automation']) {
    await goto(page, `popup.html?view=${view}`);
    if (view !== 'automation') continue;
    const add = { role: 'button', name: en.automation.ruleAdd, exact: true };
    await click(page, add);
    await page.expect({ role: 'dialog' }).toBeVisible();
    await page.keyboard.press('Escape');
    await truthy(page, `!document.querySelector('[role="dialog"]')`, 'the dialog to close');
  }
  await page.close();
});

const metrics = (page: TestExtensionPage) =>
  page.evaluate<Record<string, string | null>>(`(() => {
    const root = document.querySelector('.view-crossfade:not([inert])');
    const shell = root.closest('.page-inset, .page-inset-wide');
    const style = shell ? getComputedStyle(shell) : null;
    const body = root.querySelector('.scroll-body-framed');
    const edge = root.querySelector('.scroll-edge');
    return { left: style?.paddingLeft ?? null, right: style?.paddingRight ?? null,
      bodyTop: body ? getComputedStyle(body).paddingTop : null,
      headerTop: edge ? getComputedStyle(edge).paddingTop : null };
  })()`);

test(`${BROWSER}: page gutters and headers are measured from the rendered UI`, async () => {
  const page = await popup();
  const views = [
    'mailbox',
    'addresses',
    'autofill',
    'organize',
    'automation',
    'analytics',
    'settings',
  ];
  for (const view of views) {
    await goto(page, `popup.html?view=${view}`);
    await page.expect({ css: '.view-crossfade:not([inert])', nth: 0 }).toBeVisible();
    const found = await metrics(page);
    expect({ view, left: found.left, right: found.right }).toEqual({
      view,
      left: '8px',
      right: '8px',
    });
    if (found.headerTop !== null) expect(found.headerTop).toBe('8px');
    if (found.bodyTop !== null) expect(found.bodyTop).toBe('8px');
  }
  expect(await count(page, '.view-crossfade')).toBeGreaterThan(0);
  await page.close();
});
