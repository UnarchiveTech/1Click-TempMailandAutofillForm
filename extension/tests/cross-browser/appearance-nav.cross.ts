/** Ported from the Playwright specs nav-order and nav-indicators (screenshots not ported). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { run, until } from './appearance-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

/** English labels of the 8 canonical nav items in order-field sequence. */
const DEFAULT_ORDER = [
  'Mailbox',
  'Addresses',
  'Autofill',
  'Organize',
  'Automation',
  'Activity',
  'Settings',
  'About',
];
const KEYS = DEFAULT_ORDER.map((label) => label.toLowerCase());

const labels = (page: TestExtensionPage, selector: string) =>
  run(
    page,
    (css: string) => [...document.querySelectorAll(css)].map((e) => e.textContent?.trim() ?? ''),
    selector
  );

async function pressEnter(page: TestExtensionPage, selector: string) {
  await run(
    page,
    (css: string) => {
      const all = document.querySelectorAll<HTMLElement>(css);
      all[all.length - 1]?.focus();
    },
    selector
  );
  await page.keyboard.press('Enter');
}

async function moreLabels(page: TestExtensionPage) {
  await pressEnter(page, '.floating-nav .nav-item');
  await page.expect({ css: '.more-menu-nav', nth: 'first' }).toBeVisible();
  return labels(page, '[role="group"].more-menu-nav button .nav-label');
}

/** The footer's full sequence: the pill items (minus More), then the More menu. */
async function footerSequence(settings: object) {
  const page = await open(ext, 'popup.html', { settings });
  await page.waitFor('.floating-nav', { timeoutMs: 10_000 });
  const primary = await labels(page, '.floating-nav .nav-item .nav-label');
  const more = await moreLabels(page);
  await page.close();
  return { primary, all: [...primary.filter((label) => label !== 'More'), ...more], more };
}

async function openSidebar(settings: object) {
  const page = await open(ext, 'sidepanel.html', {
    width: 1000,
    height: 700,
    settings: { uiDensity: 'expanded', sidebarCollapsed: false, ...settings },
  });
  await page.expect('.sidebar-nav').toHaveAttribute('data-icon-rail', 'false');
  return page;
}

async function sidebarSequence(settings: object) {
  const page = await openSidebar(settings);
  const found = await labels(page, '.sidebar-nav [data-sidebar-destination] span.truncate');
  await page.close();
  return found;
}

// The More menu may rearrange items by width, which depends on the machine's
// fonts; these tests check the saved order.
const fixed = (minPrimaryItems: number) => ({ minPrimaryItems, autoArrangeMore: false });

test(`${BROWSER}: the footer follows registry order and the sidebar puts utilities last`, async () => {
  expect((await footerSequence(fixed(3))).all).toEqual(DEFAULT_ORDER);
  expect(await sidebarSequence({})).toEqual(DEFAULT_ORDER);
});

test(`${BROWSER}: custom ordering applies within both sidebar groups and the footer`, async () => {
  const custom = [
    'activity',
    'about',
    'automation',
    'settings',
    'organize',
    'addresses',
    'mailbox',
    'autofill',
  ];
  const customLabels = custom.map((key) => DEFAULT_ORDER[KEYS.indexOf(key)]);
  expect((await footerSequence({ customNavOrder: custom })).all).toEqual(customLabels);
  expect(await sidebarSequence({ customNavOrder: custom })).toEqual([
    ...customLabels.slice(5),
    ...customLabels.slice(0, 5),
  ]);

  const page = await openSidebar({
    customNavOrder: custom,
    preferredLanguage: 'ar',
    locale: 'ar',
  });
  // Firefox can take several seconds to load another language.
  await page.expect('html', { timeoutMs: 20_000 }).toHaveAttribute('dir', 'rtl');
  await page.expect('[data-sidebar-utility]').toHaveCount(5);
  const at = await run<{ x: number; y: number }[]>(page, () =>
    [...document.querySelectorAll('[data-sidebar-utility]')].map((item) => {
      const { x, y } = item.getBoundingClientRect();
      return { x, y };
    })
  );
  expect(at[0].y).toBe(at[1].y);
  expect(at[0].x).toBeLessThan(at[1].x);
  expect(at[2].y).toBeGreaterThan(at[1].y);
  expect(at[2].x).toBe(at[0].x);
  expect(at[3].x).toBe(at[1].x);
  expect(at[4].x).toBe(at[0].x);
  await page.close();
});

test(`${BROWSER}: a forced minPrimaryItems leaves a compact footer and a bigger More menu`, async () => {
  const footer = await footerSequence(fixed(2));
  expect(footer.primary).toEqual(['Mailbox', 'Addresses', 'More']);
  expect(footer.more).toEqual(DEFAULT_ORDER.slice(2));
  // The preference governs only the compact footer; the sidebar shows all 8.
  expect(await sidebarSequence(fixed(2))).toEqual(DEFAULT_ORDER);
});

/** The indicator's bottom-left sits at the icon's centre, inside its upper-right quarter. */
function cornered(selector: string) {
  const badge = document.querySelector<HTMLElement>(selector);
  if (!badge) return false;
  const anchor = badge.parentElement;
  const b = badge.getBoundingClientRect();
  if (anchor?.classList.contains('nav-label')) {
    const text = anchor.querySelector('.nav-label-text');
    if (!text) return false;
    const t = text.getBoundingClientRect();
    const box = anchor.getBoundingClientRect();
    const rtl = getComputedStyle(anchor).direction === 'rtl';
    return (
      b.width > 0 &&
      b.height > 0 &&
      Math.abs(b.bottom - (box.top + box.bottom) / 2) < 0.6 &&
      (rtl ? b.right <= t.left + 0.6 : b.left >= t.right - 0.6)
    );
  }
  const icon = anchor?.querySelector('svg');
  if (!icon) return false;
  const i = icon.getBoundingClientRect();
  return (
    Math.abs(b.left - (i.left + i.right) / 2) < 0.6 &&
    Math.abs(b.bottom - (i.top + i.bottom) / 2) < 0.6 &&
    b.right <= i.right + 0.6 &&
    b.top >= i.top - 0.6 &&
    b.width > 0 &&
    b.height > 0 &&
    i.width > 0
  );
}

async function assertCorner(page: TestExtensionPage, indicator: string, label?: string) {
  await page.expect({ css: indicator, nth: 'first' }).toBeVisible();
  await until(
    () => run(page, cornered, indicator),
    (ok) => ok
  );
  if (!label) return;
  const size = await run(
    page,
    ([count, text]: string[]) => {
      const c = getComputedStyle(document.querySelector(count) as Element);
      const l = getComputedStyle(document.querySelector(text) as Element);
      return {
        font: parseFloat(c.fontSize),
        height: parseFloat(c.height),
        label: parseFloat(l.fontSize),
      };
    },
    [indicator, label]
  );
  expect(size.font).toBeGreaterThan(0);
  expect(size.font).toBeLessThanOrEqual(size.label * 0.8);
  expect(size.height).toBeLessThan(size.label);
}

const marked = ':has(.nav-icon-dot, .nav-badge)';
const mark = ':is(.nav-icon-dot, .nav-badge)';

for (const lang of ['en', 'ar', 'th']) {
  test(`${BROWSER}: indicators stay in the upper-right quarter and counts fit: ${lang}`, async () => {
    const page = await open(ext, 'popup.html');
    const configure = async (target: TestExtensionPage, settings: Record<string, unknown>) => {
      await ext.storage.set(settings);
      await target.reload();
      await target.waitFor({ css: '#app nav, #app footer', nth: 'first' }, { timeoutMs: 10_000 });
    };
    for (const mode of ['dot', 'count']) {
      await configure(page, {
        language: lang,
        locale: lang,
        preferredLanguage: lang,
        navIndicatorModes: { mailbox: mode },
        customNavOrder: KEYS,
        minPrimaryItems: 1,
        'storedEmailsByAddress_demo-inbox-1': Array.from({ length: 100 }, (_, index) => ({
          id: `nav-indicator-${index}`,
          from: 'sender@example.com',
          subject: 'Unread message',
          received_at: Date.now(),
          unread: true,
          original_inbox: 'demo.user@example.com',
        })),
        emailStorageMetadata: {
          'demo-inbox-1': { messageCount: 100, unreadCount: 100, revision: 2 },
        },
      });
      const item = `.floating-nav .nav-item${marked}`;
      await assertCorner(
        page,
        `${item} ${mark}`,
        mode === 'count' ? `${item} .nav-label` : undefined
      );
      if (mode === 'count') {
        await page.expect({ css: `${item} .nav-badge`, nth: 'first' }).toHaveText('99+');
      }

      await configure(page, { customNavOrder: ['addresses', 'mailbox', ...KEYS.slice(2)] });
      await assertCorner(page, '.floating-nav .nav-item:last-of-type .nav-icon-dot');
      await pressEnter(page, '.floating-nav .nav-item');
      const entry = `.more-menu-item${marked}`;
      await assertCorner(
        page,
        `${entry} ${mark}`,
        mode === 'count' ? `${entry} .nav-label` : undefined
      );
    }

    // The fitted popup can use a smaller label than the roomy one-item layout.
    await configure(page, { minPrimaryItems: 'auto', customNavOrder: KEYS });
    const fitted = '.floating-nav .nav-item.has-badge';
    await assertCorner(page, `${fitted} .nav-badge`, `${fitted} .nav-label`);
    await page.close();

    for (const sidebarCollapsed of [false, true]) {
      const wide = await ext.openPage('sidepanel.html');
      await wide.setViewportSize(1000, 800);
      await configure(wide, { sidebarCollapsed, uiDensity: 'expanded' });
      await assertCorner(wide, '.sidebar-nav .nav-badge');
      const fonts = await run<number[]>(wide, () => {
        const badge = document.querySelector('.sidebar-nav .nav-badge') as Element;
        return [badge, badge.closest('button') as Element].map((e) =>
          parseFloat(getComputedStyle(e).fontSize)
        );
      });
      expect(fonts[0]).toBeLessThan(fonts[1]);
      await wide.close();
    }
  });
}
