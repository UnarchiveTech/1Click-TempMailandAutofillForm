/** Ported from the Playwright specs reader-media-and-popup-layout and guarded-email-image. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import en from '../../src/locales/en.json' with { type: 'json' };
import {
  BROWSER,
  box,
  browserPerFile,
  ext,
  focus,
  type Page,
  q,
  start,
  stored,
  tap,
  truthy,
  until,
} from './g5-kit';

browserPerFile();

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const HEADER = '[data-message-header]';
const mail = (id: string, extra: object) => ({
  id,
  from: 'sender@example.com',
  received_at: Date.now(),
  original_inbox: 'demo.user@example.com',
  ...extra,
});
const narrow = (settings: object = {}, path = 'popup.html') => start(path, { settings });
const body = (page: Page) =>
  page.evaluate<string>(`document.querySelector('.email-body')?.shadowRoot?.textContent ?? ''`);

test(`${BROWSER}: popup decodes subjects and bodies and keeps selection actions by the text`, async () => {
  const page = await narrow({
    showImages: false,
    [KEY]: [
      mail('entities', {
        from: 'shop@example.com',
        subject: ' Don&rsquo;t pay &euro;4 &mdash; &copy; ',
        body_plain: 'Don&rsquo;t pay &euro;4 &mdash; &copy; &amp;lt;script&amp;gt;',
      }),
    ],
  });
  await tap(page, '#email-button-entities');
  await page.expect(HEADER).toContainText('Don’t pay €4 — ©');
  await until(
    () => body(page),
    (text) => text.includes('Don’t pay €4 — © &lt;script&gt;')
  );
  const toolbar = '[data-message-selection-toolbar]';
  for (const shadow of [false, true]) {
    if (shadow) {
      const at = await page.evaluate<{ x: number; y: number }>(
        `(() => { const r = ${q('.email-body')}.shadowRoot.querySelector('.plain-text-email').getBoundingClientRect(); return { x: r.x + 20, y: r.y + 10 }; })()`
      );
      await page.mouse.click(at.x, at.y, { clickCount: 1 });
      await page.mouse.click(at.x, at.y, { clickCount: 2 });
    }
    const selection = await page.evaluate<{ top: number; bottom: number }>(
      (insideShadow: boolean) => {
        const root = insideShadow
          ? document.querySelector('.email-body')?.shadowRoot
          : document.querySelector('[data-message-header]');
        const element = root?.querySelector(insideShadow ? '.plain-text-email' : '[title]');
        if (!element?.firstChild) throw new Error('Missing text selection target');
        const range = document.createRange();
        range.setStart(element.firstChild, 0);
        range.setEnd(element.firstChild, 8);
        const current = window.getSelection();
        if (!insideShadow) {
          current?.removeAllRanges();
          current?.setBaseAndExtent(element.firstChild, 0, element.firstChild, 8);
        }
        document.dispatchEvent(new Event('selectionchange'));
        const rect = range.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      },
      shadow
    );
    await page.expect(toolbar).toBeVisible();
    await until(
      () => box(page, toolbar),
      (b) =>
        b.height <= 42 &&
        b.x >= 7 &&
        b.x + b.width <= 353 &&
        b.y >= 7 &&
        b.y + b.height <= 593 &&
        (Math.abs(b.y + b.height - selection.top) <= 9 || Math.abs(b.y - selection.bottom) <= 9)
    );
    expect(await page.evaluate<number[]>('[innerWidth, innerHeight]')).toEqual([360, 600]);
    if (shadow) {
      await tap(page, {
        role: 'button',
        name: en.inbox.searchMailbox,
        exact: true,
        within: toolbar,
      });
    } else {
      await focus(page, toolbar);
      await page.keyboard.press('Escape');
    }
  }
  await page.close();
});

test(`${BROWSER}: media links form a bounded gallery with one title and no automatic loads`, async () => {
  const route = await ext.route('https://media.example.test/*', 'abort');
  try {
    const page = await narrow({
      showImages: false,
      [KEY]: [
        mail('gallery', {
          from: 'gallery@example.com',
          subject: 'Gallery',
          body_html:
            '<p>Media files</p>' +
            [1, 2, 3, 4]
              .map((n) => `<img src="https://media.example.test/photo${n}.png">`)
              .join(''),
        }),
      ],
    });
    if (BROWSER === 'chrome') await page.setReducedMotion('reduce');
    await tap(page, '#email-button-gallery');
    await tap(page, { role: 'button', name: en.inbox.mediaLinks, exact: true, within: HEADER });
    const dialog = { role: 'dialog', name: `${en.inbox.mediaLinks} (4)`, exact: true };
    await page.expect(dialog).toBeVisible();
    await page.expect({ role: 'heading', within: dialog }).toHaveCount(1);
    const tiles = { css: '[data-email-link]', within: dialog };
    await page.expect(tiles).toHaveCount(4);
    const boxes: Awaited<ReturnType<typeof box>>[] = [];
    // Past the opening animation.
    await Bun.sleep(500);
    for (let nth = 0; nth < 4; nth++) boxes.push(await box(page, { ...tiles, nth }));
    expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(1);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes.every((b) => b.x >= 0 && b.x + b.width <= 360)).toBe(true);
    expect(route.requests.length).toBe(0);
    await page.close();
  } finally {
    route.unroute();
  }
});

test(`${BROWSER}: clipboard countdown lives inside a mailbox strip tab`, async () => {
  const page = await narrow({ stripsEdgeCollapsed: false });
  // Chrome forgets a queued entry once the clipboard holds other text, so copy the text it names.
  // It is then read when the page opens, hence the reload. Firefox does not let the page read.
  const text = 'countdown-fixture';
  if (BROWSER === 'chrome') {
    await page.click('body', { real: true });
    await page.evaluate(`navigator.clipboard.writeText('${text}')`);
  }
  await ext.storage.set({
    clipboardPurgeQueue: [
      {
        hash: new Bun.CryptoHasher('sha256').update(text).digest('hex'),
        copiedAt: Date.now(),
        purgeAt: Date.now() + 60_000,
      },
    ],
  });
  if (BROWSER === 'chrome') await page.reload();
  await tap(page, {
    role: 'tab',
    name: en.privacy.clipboardTitle,
    exact: true,
    within: '[data-strip-dock]',
  });
  await page
    .expect('[data-strip-dock] [data-clipboard-countdown]')
    .toContainText('Automatic clipboard clear in');
  await page.expect({ css: '[data-clipboard-countdown]' }).toHaveCount(1);
  await page.close();
});

test(`${BROWSER}: first-visit guides are local to each page and do not repeat`, async () => {
  const page = await narrow();
  await ext.storage.set({
    demoMode: false,
    pendingProductTour: false,
    productTourCompleted: true,
    pageTourHistory: {},
  });
  await page.goto('popup.html?view=addresses');
  const tour = {
    role: 'dialog',
    name: en.productTour.steps.manageAddresses.title,
    exact: true,
  };
  await page.expect(tour).toBeVisible();
  await tap(page, { role: 'button', name: en.productTour.skip, exact: true, within: tour });
  await until(
    async () =>
      (await stored<Record<string, number> | undefined>(page, 'pageTourHistory'))?.addresses,
    (seen) => seen === 1
  );
  await page.goto('popup.html?view=addresses');
  await page.expect({ css: '[data-address]' }).toHaveCount(1);
  await page.expect({ role: 'dialog' }).toHaveCount(0);
  await page.goto('popup.html?view=analytics');
  await page.expect({ role: 'dialog', name: en.nav.activity, exact: true }).toBeVisible();
  const history = await until(
    () => stored<Record<string, number> | undefined>(page, 'pageTourHistory'),
    (value) => value?.analytics === 1
  );
  expect(history?.addresses).toBe(1);
  await page.close();
});

test(`${BROWSER}: default identity keeps only its avatar mark; order is in Filters; More is above the navbar`, async () => {
  const page = await narrow(
    {
      selectedIdentityId: 'default-fixture',
      identities: [
        {
          id: 'default-fixture',
          name: 'Default identity',
          firstNames: 'Test',
          lastNames: 'User',
          useRandomPassword: true,
          createdAt: Date.now(),
          isDefault: true,
        },
      ],
    },
    'popup.html?view=autofill'
  );
  const row = '[data-selectable-row="default-fixture"]';
  await page.expect(row).toBeVisible();
  expect(await page.evaluate<string>(`${q(row)}.className`)).not.toMatch(
    /row-surface-(selected|active)/
  );
  await page.expect({ css: `${row} .sr-only`, hasText: en.identities.defaultBadge }).toHaveCount(1);
  await page.goto('popup.html?view=addresses');
  await page.expect({ css: '#button-addresses-filter' }).toHaveCount(1);
  await page.expect({ css: '#addresses-sort' }).toHaveCount(0);
  await tap(page, '#button-addresses-filter');
  await page.expect('#addresses-sort').toBeVisible();
  await page.keyboard.press('Escape');
  const more = `[aria-label="${en.nav.more}"]`;
  await page.expect({ css: '#addresses-sort' }).toHaveCount(0);
  await truthy(
    page,
    `[...document.querySelectorAll('button')].some((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === ${JSON.stringify(en.nav.more)})`
  );
  await page.evaluate(
    `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === ${JSON.stringify(en.nav.more)}).focus()`
  );
  await page.keyboard.press('Enter');
  await page.expect('.more-menu-nav').toBeVisible();
  await until(
    async () => {
      const nav = await box(page, 'nav[data-tour="footer-nav"]');
      const menu = await box(page, '.more-menu-nav');
      const intended = Math.max(
        8,
        Math.min(nav.x + (nav.width - menu.width) / 2, 352 - menu.width)
      );
      return { above: menu.y + menu.height - nav.y, off: Math.abs(menu.x - intended), more };
    },
    (value) => value.above <= 0 && value.off <= 1
  );
  await page.close();
});

test(`${BROWSER}: wide Automation and Organize keep their tabs in their own surfaces`, async () => {
  const page = await start('app.html?view=automation', {
    width: 1440,
    height: 900,
    settings: { uiDensity: 'expanded', sidebarCollapsed: false },
  });
  await page.expect('[data-sidebar-nav-item="automation"]').toBeVisible();
  await page
    .expect({ css: '[data-sidebar-nav-item="automation"] [data-sidebar-disclosure]' })
    .toHaveCount(0);
  await page.expect({ role: 'tablist', name: en.nav.automation }).toBeVisible();
  await tap(page, '[data-sidebar-nav-item="organize"] [data-sidebar-destination]');
  await page.expect({ role: 'tablist', name: en.nav.organize }).toBeVisible();
  await page.expect({ css: '[data-sidebar-submenu="organize"]' }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: an empty HTML message shows a notice and can be starred from the toolbar`, async () => {
  const page = await narrow({
    [KEY]: [
      mail('blank-html', { subject: 'Blank message', body_html: '<div><p>&nbsp;<br></p></div>' }),
    ],
  });
  await tap(page, '#email-button-blank-html');
  await until(
    async () => `${await body(page)} ${await page.text('.email-body')}`,
    (text) => text.includes('This message has no body content.')
  );
  await page.expect({ role: 'button', name: 'Star', exact: true, within: HEADER }).toHaveCount(0);
  await page.expect({ css: '#button-create-rule' }).toHaveCount(0);
  await page.expect('#button-star-message').toHaveAttribute('aria-pressed', 'false');
  await tap(page, '#button-star-message');
  await page.expect('#button-star-message').toHaveAttribute('aria-pressed', 'true');
  await page.close();
});

test(`${BROWSER}: permitted remote images load through the background without cookies or referrer`, async () => {
  const source = 'https://api.guerrillamail.com/__e2e__/guarded-image.png';
  const site = 'https://api.guerrillamail.com/__e2e__/cookie';
  const png = new Uint8Array(
    readFileSync(new URL('../../public/icons/icon16.png', import.meta.url))
  );
  const routes = [
    await ext.route('https://dns.google/resolve*', ({ url }) => ({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        Answer: new URL(url).searchParams.get('type') === 'A' ? [{ type: 1, data: '8.8.8.8' }] : [],
      },
    })),
    await ext.route(site, { contentType: 'text/html', body: '<title>cookie</title>' }),
  ];
  const image = await ext.route(source, {
    contentType: 'image/png',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: png,
  });
  try {
    const website = await ext.openPage(site);
    await website.evaluate(
      `document.cookie = 'private-mail-test=must-not-be-sent; Secure; SameSite=None; Path=/'`
    );
    expect(await website.evaluate<string>('document.cookie')).toContain('private-mail-test');
    await website.close();
    const page = await narrow({
      showImages: true,
      htmlRenderingSettings: { guardRemoteImages: true },
      stripsEdgeCollapsed: true,
      [KEY]: [
        mail('guarded-image', {
          subject: 'Guarded image',
          body_html: `<p>Readable message</p><img width="40" height="40" alt="Guarded picture" src="${source}">`,
        }),
      ],
    });
    await tap(page, '#email-button-guarded-image');
    const img = `(() => { const scope = ${q('[data-message-scroll]')}; if (!scope) return null; const find = (root) => root.querySelector('img[alt="Guarded picture"]') || [...root.querySelectorAll('*')].map((n) => n.shadowRoot && find(n.shadowRoot)).find(Boolean); return find(scope); })()`;
    await truthy(page, `${img}?.getAttribute('src')?.startsWith('data:image/png;base64,')`);
    await truthy(page, `${img}.naturalWidth === 16`);
    expect(image.requests.length).toBeGreaterThan(0);
    for (const request of image.requests) {
      const headers = Object.fromEntries(
        Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v])
      );
      expect(headers.cookie).toBeUndefined();
      expect(headers.referer).toBeUndefined();
      if (BROWSER === 'chrome') expect(headers['user-agent']).toBeTruthy();
      else {
        // Firefox does not list Cookie or Referer, so assert what the request asked for.
        expect(request.credentials).toBe('omit');
        expect(request.referrerPolicy).toBe('no-referrer');
      }
    }
    expect(await body(page)).not.toContain('Some remote images or media were blocked');
    await page
      .expect({ text: /Some remote images or media were blocked/, within: '[data-message-scroll]' })
      .toHaveCount(0);
    await page.close();
  } finally {
    image.unroute();
    for (const route of routes) route.unroute();
  }
});
