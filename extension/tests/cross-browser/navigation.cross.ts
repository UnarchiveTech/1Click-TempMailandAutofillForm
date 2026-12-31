/**
 * Ported from the Playwright specs shortcut-settings-nav,
 * navigation-settings-tabs, keytips and settings-overflow.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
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

async function until(page: TestExtensionPage, expression: string) {
  const deadline = Date.now() + 8000;
  while (!(await page.evaluate<boolean>(expression))) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${expression}`);
    await Bun.sleep(100);
  }
}

const SHEET = { role: 'dialog', name: 'Keyboard Shortcuts' };
const GEAR = { role: 'button', name: 'Open keyboard shortcuts settings', within: SHEET };
const SHORTCUT_ROW = '[data-shortcut-action="refreshMailbox"]';

async function openGear(page: TestExtensionPage) {
  await page.evaluate('document.activeElement?.blur?.()');
  await page.keyboard.press('?');
  await page.expect(SHEET, { timeoutMs: 10_000 }).toBeVisible();
  await page.click(GEAR);
  await page.expect(SHEET, { timeoutMs: 10_000 }).toBeHidden();
}

test(`${BROWSER}: the shortcut sheet gear opens the settings page in the popup`, async () => {
  const page = await open(ext, 'popup.html');
  await page.waitFor('.floating-nav', { timeoutMs: 10_000 });
  await openGear(page);
  await page.expect(SHORTCUT_ROW, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect({ role: 'heading', name: 'System & Navigation Shortcuts' }).toHaveCount(0);
  await page.expect({ role: 'button', name: 'Edit', nth: 'first' }).toBeVisible();
  await page.close();
});

test(`${BROWSER}: the shortcut sheet gear docks settings in the wide side panel`, async () => {
  const page = await open(ext, 'sidepanel.html', { width: 1600, height: 1000 });
  await page.waitFor('.sidebar-nav', { timeoutMs: 10_000 });
  await page.waitFor('[data-mainview]', { timeoutMs: 10_000 });
  await openGear(page);
  const detail = { css: `[data-splitview]:has(${SHORTCUT_ROW})`, nth: 'first' } as const;
  await page.expect(detail, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect({ role: 'button', name: 'Edit', within: detail, nth: 'first' }).toBeVisible();
  await page.close();
});

test(`${BROWSER}: settings children get their own tabs and closing one returns to Settings`, async () => {
  const page = await open(ext, 'app.html', {
    width: 1440,
    height: 900,
    settings: { sidebarCollapsed: false, splitPaneCollapsed: false, uiDensity: 'expanded' },
  });
  await page.expect('aside.sidebar-nav', { timeoutMs: 10_000 }).toBeVisible();
  expect((await page.boundingBox('aside.sidebar-nav')).x).toBeLessThan(20);
  await page.click('[data-sidebar-nav-item="autofill"] [data-sidebar-disclosure]');
  const submenu = '[data-sidebar-submenu="autofill"]';
  await page.expect(submenu).toBeVisible();
  await page.expect({ css: `${submenu} button svg` }).toHaveCount(3);
  await page.click({
    css: '[data-sidebar-nav-item="settings"] [data-sidebar-destination]',
    nth: 'first',
  });
  const settings = '[data-utility-page="settings"]';
  const search = `${settings} [data-tour="settings-search"] input`;
  const result = (name: RegExp) =>
    ({ role: 'button', name, within: settings, nth: 'first' }) as const;
  const custom = 'Customize Navigation Bar';
  await page.fill(search, custom);
  await page.click(result(/Customize Navigation Bar/));
  const tabs = '[data-message-tabs]';
  const tab = (name: string) => ({ role: 'tab', name, exact: true, within: tabs });
  await page.expect(tab(custom)).toHaveAttribute('aria-selected', 'true');
  await page.click(tab('Settings'));
  await page.expect(search).toHaveValue(custom);
  await page.click(tab(custom));
  await page.click({ role: 'button', name: `Close tab: ${custom}`, exact: true, within: tabs });
  await page.expect(tab('Settings')).toHaveAttribute('aria-selected', 'true');
  await page.fill(search, 'Keyboard Shortcuts');
  await page.click(result(/Keyboard Shortcuts/));
  const keys = '[data-utility-page="keybindings"]';
  await page.expect({ css: `${keys} [data-shortcut-action]` }).toHaveCount(23);
  await page.expect({ text: 'Browser shortcuts', exact: true, within: keys }).toBeVisible();
  // Narrow and wide again: the open page must still be the one on screen.
  await page.setViewportSize(655, 815);
  await Bun.sleep(500);
  await page.setViewportSize(1000, 900);
  await Bun.sleep(500);
  await page.expect(tab('Keyboard Shortcuts')).toHaveAttribute('aria-selected', 'true');
  await until(
    page,
    `[...document.querySelectorAll('${keys} [data-shortcut-action]')].some((e) => e.checkVisibility())`
  );
  await page.close();
});

test(`${BROWSER}: Open in App lands on the settings child it came from`, async () => {
  const page = await open(ext, 'app.html', {
    width: 1440,
    height: 900,
    settings: { expandedAppState: { currentView: 'keybindings', createdAt: Date.now() } },
  });
  await page
    .expect(
      { role: 'tab', name: 'Keyboard Shortcuts', exact: true, within: '[data-message-tabs]' },
      { timeoutMs: 10_000 }
    )
    .toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(`${BROWSER}: inactive navbar badges sit on labels and active ones on icons`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      minPrimaryItems: 3,
      navIndicatorModes: { mailbox: 'count' },
      customNavOrder: [
        'mailbox',
        'addresses',
        'autofill',
        'organize',
        'automation',
        'activity',
        'settings',
        'about',
      ],
    },
  });
  const mailbox = { css: '.floating-nav .nav-item', hasText: 'Mailbox' };
  await page
    .expect({ css: '.nav-icon .nav-badge', within: mailbox }, { timeoutMs: 10_000 })
    .toBeVisible();
  await page.goto('popup.html?view=addresses');
  await page
    .expect({ css: '.nav-label .nav-badge', within: mailbox }, { timeoutMs: 10_000 })
    .toBeVisible();
  await page.expect({ css: '.nav-icon .nav-badge', within: mailbox }).toHaveCount(0);
  await until(
    page,
    `[...document.querySelectorAll('.floating-nav .nav-item')]
      .find((e) => e.textContent.includes('Mailbox'))
      .querySelector('.nav-icon').getBoundingClientRect().width === 0`
  );
  await page.close();
});

/** The visible KeyTip badges, as rects and text. */
const BADGES = `[...document.querySelectorAll('[data-keytips] kbd')]
  .filter((e) => e.checkVisibility({ visibilityProperty: true }))`;

test(`${BROWSER}: Alt shows page KeyTips and Control keeps them inside the dialog`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1200,
    height: 840,
    settings: { uiDensity: 'expanded', sidebarCollapsed: false },
  });
  await page
    .expect({ role: 'button', name: 'Collapse sidebar' }, { timeoutMs: 10_000 })
    .toBeVisible();
  const tip = { css: '[data-keytips] kbd', nth: 'first' } as const;
  await page.keyboard.down('Alt');
  await page.expect(tip).toBeVisible();
  await page.keyboard.up('Alt');
  await page.expect('[data-keytips]').toHaveCount(0);

  // The badge at the Organize button's lower left corner names its keys.
  const code = `(() => {
    const at = document.querySelector('[data-sidebar-destination="organize"]').getBoundingClientRect();
    return ${BADGES}.find((badge) => {
      const r = badge.getBoundingClientRect();
      return Math.abs(r.left - at.x) < 1 && Math.abs(r.top - (at.y + at.height - 10)) < 1;
    })?.textContent ?? '';
  })()`;
  await page.keyboard.down('Alt');
  await until(page, `/^[A-Z]+$/.test(${code})`);
  for (const letter of await page.evaluate<string>(code)) {
    await page.keyboard.press(letter.toLowerCase());
  }
  await page.keyboard.up('Alt');
  await page.expect({ role: 'dialog', name: 'Organize', exact: true }).toBeVisible();
  await page.keyboard.down('Control');
  await page.expect(tip).toBeVisible();
  const outside = await page.evaluate<number>(`(() => {
    const d = document.querySelector('[aria-modal="true"]').getBoundingClientRect();
    return ${BADGES}.filter((badge) => {
      const r = badge.getBoundingClientRect();
      return r.left < d.left || r.top < d.top || r.left >= d.right || r.top >= d.bottom;
    }).length;
  })()`);
  expect(outside).toBe(0);
  await page.keyboard.up('Control');
  await page.expect('[data-keytips]').toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: one or several selected emails show one Del KeyTip`, async () => {
  const key = 'storedEmailsByAddress_demo-inbox-1';
  const emails = demoSeedStorage()[key] as Record<string, unknown>[];
  const page = await open(ext, 'popup.html?view=mailbox', {
    settings: {
      [key]: [...emails, { ...emails[0], id: 'keytip-second', subject: 'Second selection' }],
    },
  });
  const del = `${BADGES}.filter((e) => e.textContent.trim() === 'Del').length`;
  for (const [index, id] of ['demo-seed-1', 'keytip-second'].entries()) {
    await page.click(
      { css: `#email-item-${id} button[aria-pressed]`, nth: 'first' },
      { timeoutMs: 10_000 }
    );
    await page
      .expect('[data-selection-strip]')
      .toHaveAttribute('aria-label', new RegExp(String(index + 1)));
    await page.keyboard.down('Alt');
    await until(page, `${del} === 1`);
    await page.keyboard.up('Alt');
  }
  await page.close();
});

for (const width of [380, 720, 1280]) {
  test(`${BROWSER}: no settings section overflows sideways at ${width}px`, async () => {
    const page = await open(ext, 'popup.html?view=settings', { width, height: 800 });
    await page.waitFor('.settings-scroll', { timeoutMs: 10_000 });
    await page.waitFor('section[data-settings-section]', { timeoutMs: 10_000 });
    const wide = await page.evaluate<string[]>(`[
      document.documentElement,
      document.querySelector('.settings-scroll'),
      ...document.querySelectorAll('section[data-settings-section]'),
    ].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.id || e.className)`);
    expect(wide).toEqual([]);
    await page.close();
  });
}
