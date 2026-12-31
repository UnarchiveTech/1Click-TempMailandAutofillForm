/** Ported from mailbox-sidebar-refresh (screenshots left out). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { DEFAULT_KEYBINDINGS } from '../../src/utils/types';
import { focus, hittable, match, open, T, tap, test_, until } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const WIDE = { width: 1440, height: 900 };
const EXPANDED = { sidebarCollapsed: false, uiDensity: 'expanded' };
const UTILITY = '.sidebar-nav [data-sidebar-utility="true"]';
const classOf = (page: TestExtensionPage, selector: string) =>
  page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.className ?? ''`);

test(
  test_('Activity has one visible title in the popup and a heading in the wide pane'),
  async () => {
    const page = await open(ext, 'popup.html?view=analytics', {
      settings: { minPrimaryItems: 3, pageTourHistory: { analytics: 1 } },
    });
    const heading = { css: 'h1', hasText: 'Activity' };
    await page.expect(heading, T).toHaveAttribute('class', /sr-only/);
    // The partial tour history lets a first-run tour start; skip it as the original did.
    if (await page.find({ role: 'button', name: 'Skip tour' })) {
      await tap(page, { role: 'button', name: 'Skip tour' });
    }
    await ext.storage.set({ productTourCompleted: true });
    await page.setViewportSize(1440, 900);
    await page.goto('app.html?view=mailbox');
    const nav = '[data-sidebar-nav-item="analytics"] [data-sidebar-destination]';
    await page.expect('.sidebar-nav', T).toBeVisible();
    await Bun.sleep(1000); // A tour, if one starts, opens after the view has drawn.
    if (await page.find({ role: 'button', name: 'Skip tour' })) {
      await page.click({ role: 'button', name: 'Skip tour' });
    }
    await hittable(page, nav);
    await tap(page, nav);
    await page.expect('[data-utility-page="analytics"] h1', T).toBeVisible();
    expect(await classOf(page, '[data-utility-page="analytics"] h1')).not.toContain('sr-only');
    await page.close();
  }
);

test(test_('the sidebar bottom group reserves five positions for utilities'), async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    ...WIDE,
    settings: {
      sidebarCollapsed: false,
      customNavOrder: [
        'mailbox',
        'addresses',
        'autofill',
        'organize',
        'activity',
        'settings',
        'about',
        'automation',
      ],
    },
  });
  await page.expect({ css: UTILITY }, T).toHaveCount(5);
  for (const item of ['automation', 'analytics']) {
    await page
      .expect(`.sidebar-nav [data-sidebar-nav-item="${item}"]`)
      .toHaveAttribute('data-sidebar-utility', 'true');
  }
  await tap(page, '.sidebar-nav [data-sidebar-nav-item="automation"] [data-sidebar-destination]');
  await page.expect({ role: 'dialog' }, T).toBeVisible();
  await page.expect({ role: 'button', name: 'Add rule', within: '.sidebar-nav' }).toHaveCount(0);
  await page.close();
});

test(test_('utilities and collapse controls sit below the header preferences'), async () => {
  const page = await open(ext, 'app.html?view=mailbox', { ...WIDE, settings: EXPANDED });
  await page.expect({ css: UTILITY }, T).toHaveCount(5);
  const last = await page.boundingBox({ css: UTILITY, nth: 'last' });
  const prefs = await page.boundingBox('[data-workspace-preferences]');
  const control = await page.boundingBox('.sidebar-nav [data-sidebar-collapse]');
  expect(prefs.y + prefs.height).toBeLessThanOrEqual(last.y);
  expect(control.y).toBeGreaterThanOrEqual(last.y + last.height);
  expect(
    await page.evaluate(
      `(() => { const s = getComputedStyle(document.querySelector('.sidebar-nav [data-sidebar-utilities]')); return [s.borderTopWidth, s.borderBottomWidth]; })()`
    )
  ).toEqual(['1px', '1px']);
  await tap(page, '.sidebar-nav [data-sidebar-collapse]');
  await page.expect('.sidebar-nav', T).toHaveAttribute('data-icon-rail', 'true');
  const language = '[data-workspace-preferences] button[aria-haspopup="listbox"]';
  await page.expect(language).toHaveText('EN');
  const flag = await page.boundingBox(language);
  const theme = await page.boundingBox({
    role: 'button',
    name: 'Light mode',
    within: '[data-workspace-preferences]',
  });
  expect(theme.x).toBeGreaterThanOrEqual(flag.x + flag.width);
  await focus(page, language);
  await page.keyboard.press('Enter');
  await page.expect({ role: 'option' }, T).toHaveCount(8);
  await page.expect({ css: '[role="listbox"] [data-country-flag]' }).toHaveCount(8);
  await page.close();
});

test(test_('shortcut help starts on its container; settings has no repeated heading'), async () => {
  const page = await open(ext, 'popup.html');
  await page.expect('.floating-nav', T).toBeVisible();
  await page.keyboard.press('?');
  const help = { role: 'dialog', name: 'Keyboard Shortcuts', exact: true };
  await page.expect(help, T).toBeVisible();
  const focusIn = (check: string) =>
    page.evaluate<boolean>(`(() => {
      const d = [...document.querySelectorAll('[role="dialog"]')].at(-1);
      const f = document.activeElement;
      const buttons = [...d.querySelectorAll('button')].filter((b) => b.checkVisibility());
      return ${check};
    })()`);
  await until(
    () => focusIn(`d.contains(f) && f.getAttribute('tabindex') === '-1'`),
    'focus on the dialog'
  );
  await page.keyboard.press('Tab');
  await until(() => focusIn('f === buttons[0]'), 'focus on the first button');
  await page.keyboard.press('Shift+Tab');
  await until(() => focusIn('f === buttons.at(-1)'), 'focus on the last button');
  await page.keyboard.press('Escape');
  await page.expect({ role: 'dialog' }, T).toHaveCount(0);
  await page.goto('app.html?view=settings');
  const card = '#setting-keybindings';
  const count = Object.keys(DEFAULT_KEYBINDINGS).length;
  await page.expect(card, T).toContainText(`${count} hotkeys`);
  await page.expect(card).not.toContainText('Refresh Mailbox');
  await tap(page, card);
  await page.expect({ css: '[data-shortcut-action]' }, T).toHaveCount(count);
  await page.expect({ text: 'Customize hotkeys for quick actions', exact: true }).toHaveCount(0);
  await page.expect({ css: '.shortcut-grid h1' }).toHaveCount(0);
  await page.close();
});

const rect = (page: TestExtensionPage, script: string) =>
  page.evaluate<{ x: number; y: number; width: number; height: number }>(
    `(() => { const r = ${script}.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`
  );
const PRIMARY = `document.querySelector('[role="dialog"] button.bg-md-primary')`;
/** The box once it has stopped moving, as the intro animates in. */
async function resting(page: TestExtensionPage) {
  let last = '';
  let box = await rect(page, PRIMARY);
  await until(async () => {
    box = await rect(page, PRIMARY);
    const same = JSON.stringify(box) === last;
    last = JSON.stringify(box);
    if (!same) await Bun.sleep(300);
    return same;
  }, 'the main button to rest');
  return box;
}

for (const language of ['en', 'de', 'ar']) {
  test(
    test_(`onboarding keeps its main button in place across both pages: ${language}`),
    async () => {
      const page = await open(ext, 'popup.html', {
        settings: {
          demoMode: true,
          addresses: [],
          activeAddressId: '',
          selectedEmail: '',
          locale: language,
          preferredLanguage: language,
          onboardingComplete: false,
        },
      });
      const primary = '[role="dialog"] button.bg-md-primary';
      await page.expect({ css: primary }, T).toHaveCount(1);
      const onWelcome = await resting(page);
      await hittable(page, primary);
      await tap(page, primary);
      await page.expect('.provider-comparison', T).toBeVisible();
      const scroller = `document.querySelector('.provider-comparison').parentElement`;
      const label = `document.querySelector('.provider-comparison tbody th')`;
      await page.evaluate(`${scroller}.style.maxWidth = '220px'`);
      const before = await rect(page, label);
      await page.evaluate(
        `(() => { const n = ${scroller}; n.scrollLeft = getComputedStyle(n).direction === 'rtl' ? -n.scrollWidth : n.scrollWidth; })()`
      );
      expect(Math.abs(await page.evaluate<number>(`${scroller}.scrollLeft`))).toBeGreaterThan(0);
      await match(async () => Math.abs((await rect(page, label)).x - before.x) <= 1, true);
      const onProviders = await resting(page);
      for (const edge of ['x', 'y', 'width', 'height'] as const)
        expect(Math.abs(onProviders[edge] - onWelcome[edge])).toBeLessThan(1);
      await page.close();
    }
  );
}
