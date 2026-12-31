/**
 * Ported from the Playwright specs workspace-reputation, message-links-access,
 * popup-layout-spacing and webmcp-unavailable.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import en from '../../src/locales/en.json' with { type: 'json' };
import {
  BROWSER,
  box,
  browserPerFile,
  ext,
  noOverflow,
  type Page,
  q,
  start,
  stored,
  tap,
  truthy,
  until,
} from './g5-kit';
import { activateTab } from './tabs';

browserPerFile();

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const HEADER = '[data-message-header]';
const DIALOG = { role: 'dialog' };
const nav = (view: string) => `[data-sidebar-nav-item="${view}"] [data-sidebar-destination]`;
const button = (name: string | RegExp, within: object | string) => ({
  role: 'button',
  name,
  exact: true,
  within,
});
const wide = (settings: object = {}) =>
  start('app.html', {
    width: 1440,
    height: 900,
    settings: { sidebarCollapsed: false, splitPaneCollapsed: false, ...settings },
  });
const css = (page: Page, selector: string, property: string) =>
  page.evaluate<string>(`getComputedStyle(${q(selector)}).${property}`);
const mail = (id: string, extra: object) => ({
  id,
  original_inbox: 'demo.user@example.com',
  received_at: Date.now(),
  ...extra,
});

test(`${BROWSER}: a utility tab can expand into the main view`, async () => {
  const page = await wide();
  await tap(page, { css: nav('settings'), nth: 0 });
  const settings = '[data-utility-page="settings"]';
  await page.expect(settings).toBeVisible();
  await tap(page, button('Expand', settings));
  await page.expect(settings).toBeHidden();
  await page.expect('[data-tour="settings-search"] input').toBeVisible();
  await page.expect('[data-sidebar-nav-item="settings"] [aria-current="page"]').toBeVisible();
  await page.close();
});

test(`${BROWSER}: closable utility pages share message tabs and keep mailbox and settings search`, async () => {
  const page = await wide();
  const row = '[id^="email-button-"]';
  await page.expect({ css: row, nth: 0 }).toBeVisible();
  const rowId = await page.evaluate<string>(`${q(row)}.id`);
  await tap(page, { css: row, nth: 0 });
  const tabs = '[data-message-tabs]';
  const allTabs = { css: `${tabs} [role="tab"]` };
  const tab = (name: string) => ({ role: 'tab', name, exact: true, within: tabs });
  const selected = (name: string) =>
    page.expect(tab(name)).toHaveAttribute('aria-selected', 'true');
  await page.expect(allTabs).toHaveCount(1);
  await tap(page, { css: nav('settings'), nth: 0 });
  await selected('Settings');
  await page.expect({ css: nav('settings'), nth: 0 }).toHaveAttribute('aria-current', 'page');
  await page.expect({ css: nav('mailbox'), nth: 0 }).not.toHaveAttribute('aria-current', 'page');
  await page.expect(`#${rowId}`).toBeVisible();
  const settings = '[data-utility-page="settings"]';
  const search = `${settings} [data-tour="settings-search"] input`;
  await page.fill(search, 'VirusTotal');
  const card = `${settings} [data-virus-total-settings]`;
  await page.expect(card).toBeVisible();
  await page.expect(`${card} [role="switch"]`).toHaveAttribute('aria-checked', 'false');
  await tap(page, { css: nav('about'), nth: 0 });
  await selected('About');
  await tap(page, { css: nav('analytics'), nth: 0 });
  await selected('Activity');
  await page.expect(allTabs).toHaveCount(4);
  // The strip scrolls smoothly, and a real click aims before the scroll ends.
  await page.click(tab('Settings'));
  await selected('Settings');
  await page.expect(search).toHaveValue('VirusTotal');
  await page.click({ role: 'button', name: /Edit/, within: card });
  // The full name: `exact` on a target also applies to its `within`.
  const dialog = { role: 'dialog', name: 'VirusTotal attachment checks' };
  const key = { label: 'VirusTotal API key', exact: true, within: dialog };
  await page.expect(key).toBeVisible();
  await page.fill(key, 'a'.repeat(64));
  await tap(page, button('Save', dialog));
  await until(
    () => stored<string | undefined>(page, 'virusTotalApiKey'),
    (value) => /^_enc_:/.test(value ?? '')
  );
  await page.expect(dialog).toBeHidden();
  await page.click({ role: 'button', name: /Edit/, within: card });
  await tap(page, button('Remove API key', dialog));
  await until(
    () => stored(page, 'virusTotalApiKey'),
    (value) => value === ''
  );
  await page.click(tab('Settings'));
  await page.expect(allTabs).toHaveCount(4);
  await page.click(button('Close tab: Settings', tabs));
  await page.expect(allTabs).toHaveCount(3);
  await page.expect({ css: settings }).toHaveCount(0);
  await page.evaluate(`[...document.querySelectorAll('${tabs} [role="tab"]')].at(-1).focus()`);
  await page.keyboard.press('Home');
  await page.expect({ ...allTabs, nth: 0 }).toHaveAttribute('aria-selected', 'true');
  await page.expect(HEADER).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Delete');
  await page.expect(allTabs).toHaveCount(2);
  // Closing a message while a utility is active must not revive that message.
  await page.click({ role: 'button', name: /^Close tab:/, within: tabs, nth: 0 });
  await page.expect(allTabs).toHaveCount(1);
  await page.click(button('Close tab: About', tabs));
  await page.expect({ css: HEADER }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: brand and timestamp keep their row while the lower star reveals on hover`, async () => {
  const page = await start('popup.html', {
    settings: {
      threadGrouping: false,
      emailPreviewMode: 'expanded',
      preferences: { emailPreviewStyle: 'expanded' },
      [KEY]: [
        mail('reddit-hover', {
          from: 'reply@redditmail.com',
          from_name: 'Reddit',
          subject: 'You got a reply to your post with a longer subject for the preview',
          body: 'Message preview body.',
        }),
      ],
    },
  });
  const row = '#email-button-reddit-hover';
  const brand = `${row} [data-mail-brand]`;
  const star = `${row} [data-star-btn]`;
  await page.expect(row).toBeVisible();
  await page.mouse.move(2, 2);
  await page.expect(brand).toHaveText('Reddit');
  await page.expect({ css: `${row} .mail-subject-prefix` }).toHaveCount(0);
  const before = await box(page, brand);
  await page.hover(row);
  await page.expect(brand).toBeVisible();
  expect(await css(page, `${row} .mail-subject`, 'textAlign')).toBe('justify');
  await truthy(page, `getComputedStyle(${q(star)}).opacity === '1'`);
  const after = await box(page, brand);
  const subject = await box(page, `${row} [data-mail-subject]`);
  const starBox = await box(page, star);
  expect(after.width).toBeCloseTo(before.width, 0);
  expect(subject.y).toBeGreaterThanOrEqual(after.y + after.height);
  expect(starBox.y).toBeGreaterThanOrEqual(after.y + after.height);
  await page.mouse.move(2, 2);
  await page.expect(brand).toBeVisible();
  const select = `${row} button[aria-pressed]:not([data-star-btn])`;
  await tap(page, { css: select, nth: 0 });
  await page.expect({ css: select, nth: 0 }).toHaveAttribute('aria-pressed', 'true');
  await tap(page, { css: select, nth: 0 });
  await page.mouse.move(2, 2);
  await truthy(page, `getComputedStyle(${q(star)}).opacity === '0'`);
  await page.close();
});

test(`${BROWSER}: attachment checks stay absent while disabled and offer a hash action when on`, async () => {
  const page = await start('popup.html', {
    settings: {
      threadGrouping: false,
      virusTotalEnabled: false,
      [KEY]: [
        mail('vt-attachment', {
          from: 'person@example.com',
          subject: 'A document',
          body: 'Attachment test.',
          attachments: [{ filename: 'invoice.pdf', mimeType: 'application/pdf' }],
        }),
      ],
    },
  });
  await tap(page, '#email-button-vt-attachment');
  await page.expect(HEADER).toBeVisible();
  const check = { role: 'button', name: 'Check hash', exact: true };
  await page.expect(check).toHaveCount(0);
  await ext.storage.set({ virusTotalEnabled: true });
  await page.expect(check).toBeVisible();
  expect((await stored(page, 'virusTotalQuota')) ?? null).toBeNull();
  await page.close();
});

const SITE = 'https://api.guerrillamail.com/__e2e__';

test(`${BROWSER}: ordinary links open and media links stay separate from attachments`, async () => {
  const route = await ext.route(`${SITE}/ordinary`, {
    contentType: 'text/html',
    body: '<h1>Ordinary destination</h1>',
  });
  try {
    const page = await start('popup.html', {
      settings: {
        [KEY]: [
          mail('links-fixture', {
            from: 'mail@example.com',
            subject: 'Your documents',
            body_html: `<a href="${SITE}/ordinary">Account</a><img src="${SITE}/photo.png"><a href="${SITE}/receipt.pdf">Receipt</a>`,
            attachments: [
              {
                filename: 'receipt.pdf',
                mimeType: 'application/pdf',
                downloadUrl: `${SITE}/receipt.pdf`,
              },
            ],
          }),
        ],
      },
    });
    await tap(page, '#email-button-links-fixture');
    const links = button('Links in this email (1)', HEADER);
    await page.expect(links).toContainText('Links');
    await page.expect(button('Attachments', HEADER)).toBeVisible();
    const pills = await page.evaluate<[number, string][]>(
      `[...document.querySelectorAll('${HEADER} .message-pills > *')].map((p) => [p.getBoundingClientRect().height, getComputedStyle(p).fontSize])`
    );
    expect(pills.length).toBeGreaterThan(0);
    expect(pills).toEqual(pills.map(() => [24, '11px']));
    await tap(page, links);
    const items = { css: '[role="dialog"] [data-email-link]' };
    await page.expect(items).toHaveCount(1);
    await page.expect(DIALOG).toContainText('Account');
    const destination = await ext.waitForPage(() => tap(page, button('Open link', DIALOG)), {
      url: /__e2e__\/ordinary/,
    });
    await destination.waitForURL(`${SITE}/ordinary`);
    await destination.close();
    await tap(page, button('Close', DIALOG));
    await page.expect(DIALOG).toHaveCount(0);
    await tap(page, button('Media', HEADER));
    await page.expect({ role: 'dialog', name: 'Media (1)', exact: true }).toBeVisible();
    await page.expect(items).toHaveCount(1);
    await page.expect(DIALOG).toContainText('/photo.png');
    await page.expect(DIALOG).not.toContainText('receipt.pdf');
    await page.close();
  } finally {
    route.unroute();
  }
});

test(`${BROWSER}: site choices enforce permanent, tab-only and denied access; renewal is a full border`, async () => {
  const url = `${SITE}/consent`;
  const route = await ext.route(`${SITE}/consent*`, {
    contentType: 'text/html',
    body: '<!doctype html><html><body>Consent test</body></html>',
  });
  try {
    if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
    const page = await start('popup.html');
    const [address] = await stored<Record<string, unknown>[]>(page, 'addresses');
    const website = await ext.openPage(url);
    const tabId = await page.evaluate(
      async () =>
        (await chrome.tabs.query({})).find((t: { url?: string }) =>
          t.url?.includes('__e2e__/consent')
        )?.id
    );
    expect(typeof tabId).toBe('number');
    const front = () => activateTab(page, '__e2e__/consent');
    await ext.storage.set({
      addresses: [
        {
          ...address,
          provider: 'guerrilla',
          autoExtend: true,
          createdAt: Date.now() - 3_500_000,
          expiresAt: Date.now() + 100_000,
        },
      ],
      stripsEdgeCollapsed: false,
    });
    await page.evaluate(async () => {
      const own = await chrome.tabs.getCurrent();
      if (own?.id) await chrome.tabs.update(own.id, { active: true });
    });
    await page.reload();
    // Checked while the popup is in front: a tab in the background does not draw.
    const border = '.account-selector-outer';
    await page.expect(`${border} path.track`).toHaveAttribute('stroke-opacity', '0');
    await page.expect(`${border} path.progress`).toHaveAttribute('stroke', 'var(--md-primary)');
    const dash = async (part: string) =>
      (
        await page.evaluate<string>(
          `${q(`${border} path.${part}`)}.getAttribute('stroke-dasharray')`
        )
      )
        .split(' ')
        .map(Number);
    const progress = await dash('progress');
    const track = await dash('track');
    expect(progress).toHaveLength(2);
    expect(track).toHaveLength(2);
    expect(progress[0]).toBeCloseTo(track[0] as number, 10);
    expect(progress[1]).toBeCloseTo(track[1] as number, 10);
    await front();
    await page.reload();
    // The popup is not the tab in front, so these clicks are the page's own.
    const accessTab = {
      role: 'tab',
      name: 'Site access',
      exact: true,
      within: '[data-strip-dock]',
    };
    await page.expect(accessTab, { timeoutMs: 10_000 }).toBeVisible();
    await page.click(accessTab);
    const strip = '.bottom-strip-webmcp';
    const choice = (name: string) => button(name, strip);
    const pick = async (name: string) => page.click(choice(name), { timeoutMs: 10_000 });
    const pressed = (name: string) =>
      page.expect(choice(name), { timeoutMs: 10_000 }).toHaveAttribute('aria-pressed', 'true');
    const readTool = async (): Promise<boolean> =>
      page.evaluate(async (id: number) => {
        const [result] = await chrome.scripting.executeScript({
          target: { tabId: id },
          func: async () =>
            chrome.runtime.sendMessage({ type: 'webmcpTool', tool: 'get_active_email', args: {} }),
        });
        return !!(result.result as { success?: boolean } | undefined)?.success;
      }, tabId);
    const allowed = (value: boolean) => until(readTool, (now) => now === value);
    await pick('Allow once');
    await pressed('Allow once');
    expect(await readTool()).toBe(true);
    await website.goto(`${url}?navigation=1`);
    await allowed(false);
    await pick('Allow all');
    // The old URL is no longer current: stale consent controls must fail visibly.
    await page.expect({ text: /Operation failed/, nth: 0 }, { timeoutMs: 10_000 }).toBeVisible();
    await front();
    await page.reload();
    await page.click(accessTab, { timeoutMs: 10_000 });
    await pick('Allow once');
    await pressed('Allow once');
    expect(await readTool()).toBe(true);
    await website.reload();
    await allowed(false);
    await pick('Allow all');
    await pressed('Allow all');
    expect(await readTool()).toBe(true);
    await pick('Never');
    await pressed('Never');
    expect(await readTool()).toBe(false);
    await pick('Allow once');
    await pressed('Allow once');
    await website.close();
    await until(
      async () => (await stored(page, `webmcpOnce_${tabId}`, 'session')) ?? null,
      (value) => value === null
    );
    await page.close();
  } finally {
    route.unroute();
  }
});

const expandWidth = `${q(`[aria-label="${en.header.expandView}"]`)}?.getBoundingClientRect().width`;

test(`${BROWSER}: compact pages keep their controls within 360 pixels with consistent spacing`, async () => {
  const page = await start('popup.html');
  for (const view of ['addresses', 'autofill', 'automation', 'organize', 'settings']) {
    await page.goto(`popup.html?view=${view}`);
    await page.expect({ css: '.view-crossfade', nth: 0 }).toBeVisible();
    await truthy(page, `${expandWidth} === 28`);
    await noOverflow(page, 360);
    if (view === 'settings') {
      await page.expect('#setting-language').toBeVisible();
      await truthy(
        page,
        `(() => { const r = ${q('#setting-language')}.getBoundingClientRect(); return Math.round(r.left) === 8 && Math.round(360 - r.right) === 8; })()`
      );
      await page.evaluate(`${q('.settings-scroll')}.scrollTop = 200`);
      await truthy(page, `${q('.settings-scroll')}.scrollTop > 0`);
    }
    if (['addresses', 'autofill', 'automation'].includes(view)) {
      await page.expect({ css: '[role="tablist"]', nth: 0 }).toBeVisible();
      await page.expect({ css: '[data-app-search]', nth: 0 }).toBeVisible();
      await truthy(
        page,
        `(() => { const tab = ${q('[role="tablist"]')}, input = ${q('[data-app-search]')}; const field = input.closest('label, [class*="rounded"]') ?? input; return field.getBoundingClientRect().top - tab.getBoundingClientRect().bottom <= 12; })()`
      );
    }
    if (view === 'organize') {
      for (const [name, hint] of [
        [/Tags/, en.organize.tagsHint],
        [/Labels/, en.organize.labelsHint],
        [/^Filters/, en.organize.filtersHint],
      ] as const)
        await page.expect({ role: 'tab', name }).toHaveAttribute('title', hint);
      await page.expect({ text: en.organize.tagsHint, exact: true }).toHaveCount(0);
    }
  }
  await page.close();
});

test(`${BROWSER}: every popup route stays within the 360 pixel viewport`, async () => {
  const page = await start('popup.html');
  for (const view of ACTIVITY_PAGE_KEYS) {
    await page.goto(`popup.html?view=${view}`);
    await page.expect({ css: '.view-crossfade', nth: 0 }).toBeVisible();
    await noOverflow(page, 360);
    const expand = `[aria-label="${en.header.expandView}"]`;
    if (await page.evaluate<boolean>(`!!${q(expand)}?.checkVisibility()`)) {
      await truthy(page, `${expandWidth} === 28`);
      const b = await box(page, expand);
      expect(b.x >= 0 && b.x + b.width <= 360).toBe(true);
    }
  }
  await page.close();
});

const HOST = 'api.guerrillamail.com';

test(`${BROWSER}: WebMCP-unavailable engines leave signup usable without registration errors`, async () => {
  const url = `https://${HOST}/__e2e__/webmcp-signup`;
  const route = await ext.route(url, {
    contentType: 'text/html',
    body: readFileSync(
      new URL('../fixtures/demo-pages/signup-checkout.html', import.meta.url),
      'utf8'
    ),
  });
  const popup = await start('popup.html', {
    settings: {
      developerSettings: { enableLogging: true },
      webmcpSiteDecisions: { [HOST]: 'always' },
      webmcpInboxScopes: { [HOST]: 'demo-inbox-1' },
    },
  });
  try {
    if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
    await popup.evaluate(
      async (host: string) =>
        chrome.scripting.registerContentScripts([
          {
            id: 'g5-webmcp-host',
            matches: [`https://${host}/*`],
            js: ['content-scripts/webmcp-bridge.js'],
            runAt: 'document_start',
          },
        ]),
      HOST
    );
    // Recorded from the first line, so nothing logged during injection is missed.
    await ext.addInitScript(() => {
      const state = window as unknown as { __messages: string[]; __errors: string[] };
      state.__messages = [];
      state.__errors = [];
      for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) {
        const original = console[level].bind(console);
        console[level] = (...args: unknown[]) => {
          state.__messages.push(args.map(String).join(' '));
          original(...args);
        };
      }
      window.addEventListener('error', (event) => state.__errors.push(event.message));
      window.addEventListener('unhandledrejection', (event) =>
        state.__errors.push(String(event.reason))
      );
    });
    const page = await ext.openPage(url);
    const supported = await page.evaluate<boolean>(
      '!!(document.modelContext ?? navigator.modelContext)'
    );
    // An engine with WebMCP is covered by the registration suite instead.
    if (!supported) {
      await page
        .expect('html', { timeoutMs: 10_000 })
        .toHaveAttribute('data-oneclick-webmcp-injected', '1');
      await truthy(
        page,
        `window.__messages.some((m) => m.includes('WebMCP registration is unavailable'))`
      );
      await page.fill('#email', 'feature-check@example.com');
      await page.expect('#email').toHaveValue('feature-check@example.com');
      expect(await page.evaluate<string[]>('window.__errors')).toEqual([]);
    }
    await page.close();
  } finally {
    await ext.clearInitScripts();
    await popup.evaluate(async () => {
      await chrome.scripting.unregisterContentScripts({ ids: ['g5-webmcp-host'] });
    });
    await popup.close();
    route.unroute();
  }
});
