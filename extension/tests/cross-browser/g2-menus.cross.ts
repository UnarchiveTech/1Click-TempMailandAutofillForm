/** Ported from menu-layering. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import {
  API,
  click,
  count,
  FLYOUT,
  focus,
  gone,
  goto,
  keyOn,
  LAST_FLYOUT,
  lastFlyoutNode,
  q,
  rightClick,
  truthy,
  usable,
} from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(120_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const FILTERS = { role: 'menu', name: 'Filters', exact: true };
const node = (selector: string) => q(selector);
const flyoutsGone = (page: TestExtensionPage) => gone(page, FLYOUT);

for (const shell of ['popup', 'sidepanel', 'app']) {
  const width = shell === 'app' ? 1000 : 360;
  const at = async (view: string, settings: object = {}) => {
    const page = await open(ext, `${shell}.html`, { width, settings });
    await goto(page, `${shell}.html?view=${view}`);
    return page;
  };
  const submenu = (page: TestExtensionPage, target: object) =>
    shell === 'app' ? page.hover(target as never) : click(page, target as never);

  test(`${BROWSER} ${shell}: mailbox menus and nested filters stay above navigation`, async () => {
    const page = await at('mailbox', {
      savedSearchFilters: [
        {
          id: 'test-filter',
          name: 'Verification',
          searchQuery: 'is:otp',
          hasOTP: true,
          senderDomain: '',
          dateFrom: '',
          dateTo: '',
          createdAt: Date.now(),
        },
      ],
    });
    await click(page, '#button-mailbox-filter');
    await usable(page, lastFlyoutNode);
    for (const name of ['From', 'Sort', 'Date range', 'Saved Filters']) {
      await submenu(page, { role: 'menuitem', name, exact: true, within: FILTERS });
      await page
        .expect({ role: 'button', name: 'Back', exact: true, within: LAST_FLYOUT })
        .toBeVisible();
      await usable(page, lastFlyoutNode);
      await click(page, { role: 'button', name: 'Back', exact: true, within: LAST_FLYOUT });
    }
    await page.keyboard.press('Escape');
    await page.expect({ ...FILTERS, hidden: true }).toHaveCount(0);
    await click(page, '#button-tab-view');
    await usable(page, lastFlyoutNode);
    await page.keyboard.press('Escape');
    const bell = '#button-account-notifications';
    if (shell === 'app') {
      await click(page, bell);
      const panel = { role: 'dialog', name: 'Notifications', exact: true };
      await page.expect(panel).toBeVisible();
      const panelNode = `[...document.querySelectorAll('[role="dialog"]')].find((n) =>
        (n.getAttribute('aria-label') ?? document.getElementById(n.getAttribute('aria-labelledby'))?.textContent?.trim()) === 'Notifications')`;
      await usable(page, panelNode);
      await click(page, { text: 'Snooze notifications for', exact: true, within: panel });
      await page
        .expect({ role: 'button', name: 'Custom', exact: true, within: panel })
        .toBeVisible();
      await page.keyboard.press('Escape');
    } else {
      expect(await count(page, bell)).toBe(0);
    }
    await flyoutsGone(page);
    await click(page, '[data-mailbox-open-search]');
    await page.expect('#inbox-search-input').toBeFocused();
    for (const chip of ['from-filter', 'date-filter', 'saved-filters', 'sort']) {
      await click(page, `#button-${chip}`);
      await page.expect(LAST_FLYOUT).toBeVisible();
      await usable(page, lastFlyoutNode);
      await page.keyboard.press('Escape');
      await flyoutsGone(page);
    }
    await page.close();
  });

  test(`${BROWSER} ${shell}: address, saved-login, activity and contrast menus are reachable`, async () => {
    const page = await at('mailbox');
    await page.evaluate(`(async () => {
      const api = ${API};
      const { addresses } = await api.storage.local.get('addresses');
      await api.storage.local.set({
        addresses: Array.from({ length: 12 }, (_, i) => ({ ...addresses[0],
          id: i ? 'inbox-' + i : addresses[0].id,
          address: i ? 'user' + i + '@example.com' : addresses[0].address })),
        loginInfo: [{ id: 'test-login', domain: 'shop.example', email: addresses[0].address,
          password: '', timestamp: Date.now() }],
      });
    })()`);
    await goto(page, `${shell}.html?view=addresses`);
    const row = '[data-address="user11@example.com"]';
    const actions = `${row} [aria-label="More actions"][aria-expanded]`;
    await page.expect(row, { timeoutMs: 10_000 }).toBeVisible();
    await page.evaluate(`${node(row)}.scrollIntoView({ block: 'nearest' })`);
    await click(page, actions);
    await page.expect(actions).toHaveAttribute('aria-expanded', 'true');
    const group = `${row} [role="group"][aria-label="More actions"]`;
    const inbox = { role: 'button', name: 'Open in Mailbox', exact: true, within: group };
    await page.expect(inbox).toBeVisible();
    // Playwright's trial click: the button is what the pointer would hit.
    await truthy(
      page,
      `(() => { const b = [...document.querySelectorAll('${group} button')].find((n) =>
          (n.getAttribute('aria-label') ?? n.textContent.trim()) === 'Open in Mailbox');
        // Centred, clear of the floating navigation, as Playwright scrolls until it can be hit.
        b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`,
      'Open in Mailbox to be clickable'
    );
    await keyOn(page, actions, 'Enter');
    await page.expect(actions).toHaveAttribute('aria-expanded', 'false');
    await gone(page, group);
    await goto(page, `${shell}.html?view=loginInfo`);
    await click(page, '#button-savedlogin-filter');
    await usable(page, lastFlyoutNode);
    await page.keyboard.press('Escape');
    await goto(page, `${shell}.html?view=analytics`);
    const activity = { role: 'combobox', name: 'Filter by action type', exact: true };
    await click(page, activity);
    const list = { role: 'listbox', name: 'Filter by action type', exact: true };
    await page.expect(list).toBeVisible();
    await usable(page, node('[role="listbox"]'));
    await page.keyboard.press('Escape');
    await page.expect(list).toBeHidden();
    await rightClick(page, { role: 'group', name: 'Theme mode', exact: true });
    const contrast = { role: 'menu', name: 'Contrast', exact: true };
    await page.expect(contrast).toBeVisible();
    await usable(page, node('[role="menu"]'));
    await click(page, { role: 'menuitemradio', name: 'Medium', exact: true });
    await page.expect({ ...contrast, hidden: true }).toHaveCount(0);
    await page.close();
  });

  test(`${BROWSER} ${shell}: slash suggestions and More menu escape page clipping`, async () => {
    const page = await at('addresses');
    const input = { role: 'textbox', name: 'Search addresses', exact: true };
    await page.expect(input, { timeoutMs: 10_000 }).toBeVisible();
    await click(page, input);
    await page.keyboard.type('/');
    await page.expect(LAST_FLYOUT).toBeVisible();
    await usable(page, lastFlyoutNode);
    await page.keyboard.press('Escape');
    if (shell !== 'app') {
      await page.expect(input).toBeFocused();
      await flyoutsGone(page);
      await page.fill(input, '');
      await page.keyboard.type('/tag');
      await page.expect(LAST_FLYOUT).toBeVisible();
      await usable(page, lastFlyoutNode);
      await page.keyboard.press('Escape');
      await flyoutsGone(page);
      // The search screen hides the bottom bar; a second Escape leaves it.
      await page.keyboard.press('Escape');
      await page.hover({ role: 'button', name: 'More', exact: true });
      const more = '[role="group"][aria-label="More destinations"]';
      await page.expect(more).toBeVisible();
      await usable(page, node(more));
      expect(
        await page.evaluate(`(() => {
          const el = ${node(more)};
          const style = getComputedStyle(el);
          const item = getComputedStyle(el.querySelector('button'));
          return { rounded: parseFloat(style.borderTopLeftRadius) > 0,
            padded: parseFloat(item.paddingLeft) > 0,
            iconGap: parseFloat(item.getPropertyValue('--nav-icon-gap')) > 0 };
        })()`)
      ).toEqual({ rounded: true, padded: true, iconGap: true });
      await page.keyboard.press('Escape');
      await gone(page, more);
    }
    await page.close();
  });

  test(`${BROWSER} ${shell}: dark RTL menus stay reachable after resize`, async () => {
    const page = await at('mailbox', {
      language: 'ar',
      locale: 'ar',
      preferredLanguage: 'ar',
      themeMode: 'dark',
      contrastLevel: 'standard',
    });
    // A write left over from the page before can put English back after the seed.
    await ext.storage.set({ locale: 'ar', preferredLanguage: 'ar' });
    // Firefox can take several seconds to load another language.
    await page.expect('html', { timeoutMs: 30_000 }).toHaveAttribute('dir', 'rtl');
    await page.expect('html').toHaveAttribute('data-theme', 'dark-standard');
    await click(page, '#button-mailbox-filter');
    await page.expect(LAST_FLYOUT).toBeVisible();
    await usable(page, lastFlyoutNode);
    await submenu(page, { role: 'menuitem', within: LAST_FLYOUT, nth: 0 });
    await usable(page, lastFlyoutNode);
    await page.keyboard.press('Escape');
    await page.expect({ css: FLYOUT }).toHaveCount(1);
    await page.setViewportSize(width + 20, 700);
    await usable(page, node(FLYOUT));
    await page.keyboard.press('Escape');
    if (shell !== 'app') {
      await page.hover('.floating-nav button[aria-expanded]');
      await page.expect('.more-menu-nav').toBeVisible();
      await usable(page, node('.more-menu-nav'));
    }
    await focus(page, 'html');
    await page.close();
  });
}
