/** Ported from the Playwright spec activity-explorer. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { click, press, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(200_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const EXPLORER = '[data-activity-explorer]';
const EVENTS = { css: `${EXPLORER} [data-activity-event]` };
const SEARCH = {
  role: 'textbox',
  name: 'Search actions, websites, addresses or providers',
  within: EXPLORER,
};
const inExplorer = (name: string, role = 'button') => ({
  role,
  name,
  exact: true,
  within: EXPLORER,
});
const inEvent = (id: string, name: string) => ({
  role: 'button',
  name,
  exact: true,
  within: `[data-activity-event="${id}"]`,
});

async function activity() {
  const now = Date.now();
  const event = (id: string, type: string, timestamp: number, data: object) => ({
    id,
    type,
    timestamp,
    data,
  });
  const page = await open(ext, 'sidepanel.html?view=analytics', {
    width: 1280,
    height: 720,
    settings: {
      autoRefreshInterval: 0,
      activityEvents: [
        event('site-event', 'auto_fill', now, {
          website: 'github.com',
          address: 'demo.user@example.com',
        }),
        event('message-event', 'email_received', now - 60000, {
          address: 'demo.user@example.com',
          emailId: 'demo-seed-1',
          subject: 'Find this receipt',
          sender: 'GitHub',
        }),
        event('failure-event', 'toast_notification', now - 120000, {
          message: 'Provider unavailable',
          toastType: 'error',
          provider: 'example-provider',
        }),
        event('older-event', 'address_created', now - 10 * 86400000, {
          address: 'old@example.test',
        }),
      ],
    },
  });
  await page.expect(EXPLORER, WAIT).toBeVisible();
  return page;
}

test(`${BROWSER}: Activity search, failure and date filters keep context during refresh`, async () => {
  const page = await activity();
  await page.fill(SEARCH, 'github');
  await page.expect(EVENTS, WAIT).toHaveCount(2);
  const samples = async () =>
    (
      (await ext.storage.get('analytics')).analytics as
        { performance?: { uiRenderTimes?: unknown[] } } | undefined
    )?.performance?.uiRenderTimes?.length ?? 0;
  const before = await samples();
  await run(page, () => {
    (window as unknown as { searchBox: Element | null }).searchBox = document.querySelector(
      '[data-activity-explorer] input'
    );
  });
  await ext.storage.set({ autoRefreshInterval: 25 });
  await retry(async () => expect(await samples()).toBeGreaterThan(before), 30_000);
  await page.expect(SEARCH).toHaveValue('github');
  expect(await page.evaluate<boolean>('window.searchBox.isConnected')).toBe(true);
  await ext.storage.set({ autoRefreshInterval: 0 });
  await page.fill(SEARCH, 'example-provider');
  await page.expect(EVENTS, WAIT).toHaveCount(1);
  await page.fill(SEARCH, '');
  const failures = inExplorer('Failures only', 'checkbox');
  await page.check(failures, true);
  await page.expect(EVENTS, WAIT).toHaveCount(1);
  await click(page, inExplorer('Event details'));
  await page.expect({ role: 'dialog' }, WAIT).toContainText('example-provider');
  await page.keyboard.press('Escape');
  await page.expect({ role: 'dialog' }, WAIT).toHaveCount(0);
  await page.check(failures, false);
  const period = inExplorer('Timeline period', 'combobox');
  await click(page, period);
  await click(page, { role: 'option', name: 'Last 7 days', exact: true });
  await page.expect(EVENTS, WAIT).toHaveCount(3);
  await click(page, period);
  await click(page, { role: 'option', name: 'Custom dates', exact: true });
  await page.fill({ label: 'From', exact: true, within: EXPLORER }, '2026-12-31', WAIT);
  await page.fill({ label: 'To', exact: true, within: EXPLORER }, '2026-01-01');
  await page.expect(EXPLORER, WAIT).toContainText('End date must not precede start date.');
  await page.expect(EVENTS).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: Activity dashboard hide and order persist and can reset`, async () => {
  const page = await activity();
  const customize = { role: 'button', name: 'Customize dashboard', exact: true };
  const dialog = { role: 'dialog' };
  const timeSaved = { css: '[data-activity-card="timeSaved"]' };
  await click(page, customize);
  await page.check({ role: 'checkbox', within: dialog, nth: 'first' }, false);
  await page.expect(timeSaved, WAIT).toHaveCount(0);
  // Not a real click: in Firefox the row above still covers the button when it is scrolled into view.
  await page.click({ role: 'button', name: 'Move up', exact: true, within: dialog, nth: 1 });
  await retry(async () =>
    expect(
      (
        (await ext.storage.get('activityDashboard')).activityDashboard as
          { id: string }[] | undefined
      )?.[0]?.id
    ).toBe('expiry')
  );
  await click(page, { role: 'button', name: 'Done', exact: true, within: dialog });
  await page.reload();
  // Reload returns to the default mailbox; the preference belongs to Activity.
  await page.goto('sidepanel.html?view=analytics');
  await page
    .expect({ css: '[data-activity-card]', nth: 'first' }, WAIT)
    .toHaveAttribute('data-activity-card', 'expiry');
  await page.expect(timeSaved).toHaveCount(0);
  await click(page, customize);
  await click(page, { role: 'button', name: 'Reset to defaults', exact: true, within: dialog });
  await page.expect(timeSaved, WAIT).toHaveCount(1);
  await page.close();
});

test(`${BROWSER}: Activity chart activation filters the timeline with keyboard focus`, async () => {
  const page = await activity();
  await press(page, '[data-activity-card="hours"] [role="button"]', 'Enter');
  const clear = inExplorer('Clear chart filter');
  await page.expect(clear, WAIT).toBeVisible();
  await page.expect(SEARCH, WAIT).toBeFocused();
  await click(page, clear);
  await page.expect(EVENTS, WAIT).toHaveCount(4);
  await page.close();
});

test(`${BROWSER}: an Activity event opens its message and reports a deleted inbox`, async () => {
  const page = await activity();
  await click(page, inEvent('message-event', 'Open message'));
  await page
    .expect({ text: 'Your GitHub verification code is 482901.', nth: 'first' }, WAIT)
    .toBeVisible();
  await page.goto('sidepanel.html?view=analytics');
  await click(page, inEvent('older-event', 'Open inbox'));
  await page.expect({ text: 'Address not found', exact: true, nth: 'first' }, WAIT).toBeVisible();
  await page.close();
});

test(`${BROWSER}: Activity action rows fit the narrow popup in every language`, async () => {
  const page = await activity();
  await page.setViewportSize(360, 640);
  for (const language of ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh']) {
    await ext.storage.set({ preferredLanguage: language, locale: language, language });
    await page.goto('popup.html?view=analytics');
    await page
      .expect({ css: `${EXPLORER} [data-activity-event="site-event"]` }, WAIT)
      .toHaveCount(1);
    await retry(async () =>
      expect(await page.evaluate<string>('document.documentElement.lang')).toBe(language)
    );
    await page.evaluate('document.fonts.ready.then(() => true)');
    await retry(async () =>
      expect({
        language,
        ...(await run(page, () => {
          const node = document.querySelector('[data-activity-explorer]') as HTMLElement;
          return {
            overflow: node.scrollWidth - node.clientWidth > 1,
            clipped: [...node.querySelectorAll('[data-activity-event] button.md-action')]
              .filter((b) => b.scrollWidth > b.clientWidth + 1)
              .map((b) => b.textContent),
          };
        })),
      }).toEqual({ language, overflow: false, clipped: [] })
    );
  }
  await page.close();
});

test(`${BROWSER}: Activity website and failure actions open logins and Diagnostics`, async () => {
  const page = await activity();
  await click(page, inEvent('site-event', 'View logins'));
  await page
    .expect({ role: 'textbox', name: 'Search saved logins' }, WAIT)
    .toHaveValue('github.com');
  await page.goto('sidepanel.html?view=analytics');
  await click(page, inEvent('failure-event', 'Diagnostics'));
  await page.expect({ role: 'heading', name: /^Diagnostics\b/ }, WAIT).toBeVisible();
  await page.close();
});
