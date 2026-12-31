/** Ported from the Playwright spec keyboard-accessibility. Every control is reached by keyboard. */

import { expect, test } from 'bun:test';
import { demoSeedStorage } from '../e2e/seed';
import {
  BROWSER,
  browserPerFile,
  focus,
  named,
  type Page,
  q,
  quiet,
  start,
  stored,
  tabTo,
  truthy,
  until,
} from './g5-kit';

browserPerFile();

const STRIP = '[data-selection-strip]';
const SELECTABLE = q('[data-selectable-row] button[aria-pressed]');
const CONTROL_OR_META = process.platform === 'darwin' ? 'Meta' : 'Control';

async function show(view: string, shell = 'app', width = 360, settings: object = {}) {
  const height = width > 800 ? 900 : 640;
  const page = await start(`${shell}.html?view=${view}`, { width, height, settings });
  await ready(page);
  return page;
}

async function ready(page: Page) {
  await truthy(page, q('.view-crossfade'));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await truthy(page, `!${q('.app-loading-skeleton')} && document.querySelector('nav, footer')`);
  await quiet(page);
}

async function selectFirst(page: Page, avatar = SELECTABLE) {
  await tabTo(page, `[${avatar}]`);
  await page.evaluate(`window.__avatar = document.activeElement`);
  await page.keyboard.press('Space');
  await page.expect(STRIP).toBeVisible();
  await truthy(page, `window.__avatar.getAttribute('aria-pressed') === 'true'`);
}

const inDialog = (selector: string) => `${q(selector)}?.contains(document.activeElement)`;
const dialogByName = (name: string) =>
  `[...document.querySelectorAll('[role="dialog"]')].find((d) => (d.getAttribute('aria-label') || document.getElementById(d.getAttribute('aria-labelledby'))?.textContent || '').trim() === ${JSON.stringify(name)})`;
const rowOrder = (page: Page, attribute = 'data-selectable-row', scope = '') =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll('${scope} [${attribute}]')].map((n) => n.getAttribute('${attribute}'))`
  );
const expectOrder = (page: Page, ids: string[], attribute?: string, scope?: string) =>
  until(
    () => rowOrder(page, attribute, scope),
    (order) => order.join() === ids.join()
  );
const focused = (page: Page, expression: string) =>
  truthy(page, `document.activeElement === ${expression}`);
const primary = (id: string | number) => q(`[data-selectable-row="${id}"] [data-row-primary]`);
const pressed = (page: Page, id: string | number) =>
  truthy(
    page,
    `${q(`[data-selectable-row="${id}"] button[aria-pressed]`)}?.getAttribute('aria-pressed') === 'true'`
  );

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${BROWSER} ${shell}: Enter on Deselect never runs Archive`, async () => {
    const page = await show('addresses', shell);
    await selectFirst(page);
    await tabTo(page, named(`${STRIP} button`, 'Deselect'));
    await page.keyboard.press('Enter');
    await page.expect({ css: STRIP }).toHaveCount(0);
    const addresses = await stored<{ id: string; accountStatus?: string }[]>(page, 'addresses');
    expect(addresses.find((a) => a.id === 'demo-inbox-1')?.accountStatus).toBe('active');
    await page.close();
  });

  test(`${BROWSER} ${shell}: palette Close preserves the current page`, async () => {
    const page = await show('settings', shell);
    await page.keyboard.press('Control+k');
    const palette = { role: 'dialog', name: 'Command palette', exact: true };
    await page.expect(palette).toBeVisible();
    await tabTo(page, named('[role="dialog"] button', 'Close'));
    await page.keyboard.press('Enter');
    await page.expect(palette).toHaveCount(0);
    await page.expect({ role: 'combobox', name: 'Select Theme', exact: true }).toBeVisible();
    await page.expect({ css: '#inbox-search-input' }).toHaveCount(0);
    await page.close();
  });

  test(`${BROWSER} ${shell}: avatar Space selects mail and identities`, async () => {
    const page = await show('mailbox', shell);
    const primaries = { css: '[data-selectable-row] [data-row-primary]' };
    const nested = { css: '[data-selectable-row] [data-row-primary] button' };
    await page.expect(primaries).toHaveCount(1);
    await page.expect(nested).toHaveCount(0);
    await selectFirst(
      page,
      q('[data-selectable-row] button[aria-pressed], [data-marquee-id] button[aria-pressed]')
    );
    await page.goto(`${shell}.html?view=autofill`);
    await ready(page);
    await page.expect(nested).toHaveCount(0);
    await selectFirst(page);
    await page.expect({ css: '.identity-overlay' }).toHaveCount(0);
    await page.close();
  });
}

test(`${BROWSER}: Create Profile contains focus, handles Escape, and restores its opener`, async () => {
  const page = await show('autofill');
  await tabTo(page, `[${q('#footer-contextual-fab')}]`);
  await page.keyboard.press('Enter');
  await truthy(page, inDialog('.identity-overlay'));
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press(i % 3 === 0 ? 'Shift+Tab' : 'Tab');
    expect(await page.evaluate<boolean>(`!!${inDialog('.identity-overlay')}`)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await page.expect({ css: '.identity-overlay' }).toHaveCount(0);
  await focused(page, q('#footer-contextual-fab'));
  await page.close();
});

test(`${BROWSER}: untouched Create mailbox tag closes with Escape`, async () => {
  const page = await show('organize');
  await tabTo(page, named('button', 'New tag'));
  await page.evaluate('window.__trigger = document.activeElement');
  await page.keyboard.press('Enter');
  const modal = dialogByName('Create mailbox tag');
  await truthy(page, `${modal}?.contains(document.activeElement)`);
  await page.keyboard.press('Escape');
  await truthy(page, `!${modal}`);
  await focused(page, 'window.__trigger');
  await page.close();
});

test(`${BROWSER}: nested custom color keeps Tab inside and restores its trigger`, async () => {
  const page = await show('mailbox');
  await tabTo(page, named('button', 'Add tags'));
  await page.keyboard.press('Enter');
  await truthy(page, dialogByName('Set Tags'));
  await tabTo(page, named('[role="dialog"] button', 'Custom color'));
  await page.evaluate('window.__trigger = document.activeElement');
  await page.keyboard.press('Enter');
  const picker = dialogByName('Custom color');
  await truthy(page, `${picker}?.contains(document.activeElement)`);
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press(i % 2 ? 'Shift+Tab' : 'Tab');
    expect(await page.evaluate<boolean>(`${picker}.contains(document.activeElement)`)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await truthy(page, `!${picker}`);
  await truthy(page, `${dialogByName('Set Tags')}?.checkVisibility()`);
  await focused(page, 'window.__trigger');
  await page.close();
});

test(`${BROWSER}: mailbox arrows and range selection cross virtual windows`, async () => {
  const key = 'storedEmailsByAddress_demo-inbox-1';
  const [existing] = (demoSeedStorage() as unknown as Record<string, Record<string, unknown>[]>)[
    key
  ];
  const page = await show('mailbox', 'popup', 360, {
    [key]: Array.from({ length: 100 }, (_, i) => ({
      ...existing,
      id: `keyboard-${i}`,
      subject: `Keyboard message ${i}`,
      received_at: Date.now() - i * 60_000,
    })),
    emailStorageMetadata: {
      'demo-inbox-1': { messageCount: 100, unreadCount: 100, revision: 2 },
    },
  });
  await focus(page, '[data-selectable-row="keyboard-0"] [data-row-primary]');
  for (let i = 1; i <= 60; i++) {
    await page.keyboard.press('ArrowDown');
    await focused(page, primary(`keyboard-${i}`));
  }
  await truthy(
    page,
    `getComputedStyle(${q('#email-button-keyboard-60')}).outlineStyle === 'solid'`
  );
  await page.keyboard.press('Shift+ArrowDown');
  await pressed(page, 'keyboard-61');
  await page.keyboard.press('x');
  await page.expect({ css: STRIP }).toHaveCount(0);
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
  await focused(page, primary('keyboard-41'));
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  for (const id of [42, 43, 44]) await pressed(page, `keyboard-${id}`);
  await page.keyboard.press('Escape');
  await page.expect({ css: STRIP }).toHaveCount(0);
  // Another tab can take over meanwhile, and a hidden page never finishes the toolbar's fade.
  if (BROWSER === 'chrome') await page.bringToFront();
  await page.expect('[data-mailbox-open-search]').toBeVisible();
  await page.close();
});

test(`${BROWSER}: provider chooser focuses its contents and closes with Escape`, async () => {
  const page = await show('mailbox');
  await focus(page, '#button-mailbox-create-address');
  // ExtKitJS has no F10 or ContextMenu key, so the app's keydown handler gets a made event.
  await page.evaluate(
    `${q('#button-mailbox-create-address')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }))`
  );
  const menu = `${named('[role="menu"]', /./)}.find((m) => m.getAttribute("aria-label") === "New address")`;
  await truthy(page, `${menu}?.contains(document.activeElement)`);
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate<boolean>(`${menu}.contains(document.activeElement)`)).toBe(true);
  await page.keyboard.press('Escape');
  await truthy(page, `!${menu}`);
  await focused(page, q('#button-mailbox-create-address'));
  await page.close();
});

test(`${BROWSER}: search history survives Tab and can be removed from the keyboard`, async () => {
  const page = await show('mailbox');
  const search = q('#inbox-search-input');
  await tabTo(page, `[${q('[data-mailbox-open-search]')}]`);
  await page.keyboard.press('Enter');
  await focused(page, search);
  await page.keyboard.type('github');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  // Let the search close behind the focus before returning to it.
  await Bun.sleep(400);
  // Back the way it came: tabbing forward past the end leaves Firefox's window unfocused.
  await page.keyboard.press('Shift+Tab');
  await focused(page, search);
  await page.keyboard.press(`${CONTROL_OR_META}+a`);
  await page.keyboard.press('Backspace');
  const history = named('button', 'github');
  await tabTo(page, history);
  // Past the former blur timeout.
  await Bun.sleep(350);
  expect(await page.evaluate<boolean>(`${history}.includes(document.activeElement)`)).toBe(true);
  const remove = named('button', 'Remove search');
  await tabTo(page, remove);
  await page.keyboard.press('Enter');
  await truthy(page, `${remove}.length === 0`);
  await focused(page, search);
  await page.close();
});

test(`${BROWSER}: focused Undo remains available beyond the ordinary expiry`, async () => {
  const page = await show('addresses');
  await selectFirst(page);
  await tabTo(page, named(`${STRIP} button`, 'Archive'));
  await page.keyboard.press('Space');
  const undo = named('button', 'Undo');
  await tabTo(page, undo);
  await Bun.sleep(11_500);
  await truthy(page, `${undo}.some((n) => n.checkVisibility() && n === document.activeElement)`);
  await page.keyboard.press('Enter');
  await until(
    async () =>
      (await stored<{ id: string; accountStatus?: string }[]>(page, 'addresses'))[0].accountStatus,
    (status) => status === 'active'
  );
  await truthy(page, 'document.activeElement !== document.body');
  await page.close();
});

const SLIDER = '[role="slider"][aria-label="Resize panes"]';
const attr = async (page: Page, name: string) =>
  Number(await page.evaluate<string>(`${q(SLIDER)}.getAttribute('${name}')`));

test(`${BROWSER}: pane size changes with arrows and respects Home/End limits`, async () => {
  const page = await show('mailbox', 'app', 1440);
  await tabTo(page, `[${q(SLIDER)}]`);
  const before = await attr(page, 'aria-valuenow');
  await page.keyboard.press('ArrowLeft');
  await until(
    () => attr(page, 'aria-valuenow'),
    (now) => now < before
  );
  await page.keyboard.press('Home');
  const min = await attr(page, 'aria-valuemin');
  await until(
    () => attr(page, 'aria-valuenow'),
    (now) => now === min
  );
  await page.keyboard.press('End');
  const max = Math.round(await attr(page, 'aria-valuemax'));
  await until(
    () => attr(page, 'aria-valuenow'),
    (now) => now === max
  );
  await page.close();
});

async function threeAddresses(extra: object = {}) {
  const seed = await show('addresses');
  const [first] = await stored<{ id: string; accountStatus?: string }[]>(seed, 'addresses');
  await seed.close();
  return {
    addresses: ['a', 'b', 'c'].map((id) => ({ ...first, id, address: `${id}@example.com` })),
    ...extra,
  };
}

async function moveDownThenUp(page: Page) {
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expectOrder(page, ['b', 'a', 'c']);
  await focused(page, primary('a'));
  await page.keyboard.press('Alt+Shift+ArrowUp');
  await expectOrder(page, ['a', 'b', 'c']);
}

test(`${BROWSER}: address keyboard reorder moves one position and keeps the focused record`, async () => {
  const page = await show('addresses', 'app', 360, await threeAddresses());
  await tabTo(page, `[${primary('a')}]`);
  await moveDownThenUp(page);
  await page.close();
});

test(`${BROWSER}: profiles reorder by keyboard both ways without opening the editor`, async () => {
  const page = await show('autofill', 'app', 360, {
    identities: ['a', 'b', 'c'].map((id) => ({
      id,
      name: `Profile ${id}`,
      firstNames: 'Test',
      lastNames: id,
      useRandomPassword: true,
      isDefault: id === 'a',
      createdAt: Date.now(),
    })),
    selectedIdentityId: 'a',
  });
  await tabTo(page, `[${primary('a')}]`);
  await moveDownThenUp(page);
  await page.expect({ css: '.identity-overlay' }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: saved logins reorder by keyboard within their site`, async () => {
  const page = await show('autofill', 'app', 360, {
    loginInfo: ['a', 'b', 'c'].map((id) => ({
      id,
      domain: 'example.com',
      email: `${id}@example.com`,
      username: id,
      password: '',
      timestamp: Date.now(),
      website: 'https://example.com/signup',
    })),
  });
  await tabTo(page, `[${q('[role="tab"][aria-selected="true"]')}]`);
  await page.keyboard.press('ArrowRight');
  await truthy(
    page,
    `${named('[role="tab"]', /^Saved Logins/)}[0]?.getAttribute('aria-selected') === 'true'`
  );
  await tabTo(page, `[${primary('a')}]`);
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expectOrder(page, ['b', 'a', 'c']);
  await focused(page, primary('a'));
  await page.close();
});

test(`${BROWSER}: account drawer reorders from a focused row without dragging`, async () => {
  const page = await show(
    'mailbox',
    'app',
    360,
    await threeAddresses({ activeAddressId: 'a', selectedEmail: 'a@example.com' })
  );
  await tabTo(page, `[${q('#button-open-dropdown')}]`);
  await page.keyboard.press('Enter');
  const scope = '[data-account-selector-pane]';
  const control = q(
    `${scope} [data-marquee-id="a"] button, ${scope} [data-marquee-id="a"] [role="button"][tabindex="0"]`
  );
  await tabTo(page, `[${control}]`);
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expectOrder(page, ['b', 'a', 'c'], 'data-marquee-id', scope);
  await focused(page, control);
  await page.close();
});

test(`${BROWSER}: vertical and RTL horizontal pane resizing follow their orientation`, async () => {
  const page = await show('mailbox', 'app', 1000);
  await tabTo(page, `[${q(SLIDER)}]`);
  await page.expect(SLIDER).toHaveAttribute('aria-orientation', 'vertical');
  await page.keyboard.press('Home');
  const before = await attr(page, 'aria-valuenow');
  await page.keyboard.press('Shift+ArrowDown');
  await until(
    () => attr(page, 'aria-valuenow'),
    (now) => now === before + 50
  );
  await page.close();
  const wide = await show('mailbox', 'app', 1440);
  await wide.evaluate(`document.documentElement.dir = 'rtl'`);
  await tabTo(wide, `[${q(SLIDER)}]`);
  await wide.keyboard.press('Home');
  const width = await attr(wide, 'aria-valuenow');
  await wide.keyboard.press('ArrowLeft');
  await until(
    () => attr(wide, 'aria-valuenow'),
    (now) => now === width + 10
  );
  await wide.close();
});
