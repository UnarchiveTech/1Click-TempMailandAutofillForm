/** Ported from locale-state, rule-action-and-review-focus and mailbox-navigation. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { focus, match, open, still, stored, T, tap, test_, until } from './g6-kit';
import { launch } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(test_(`${shell}: a language load preserves the mounted Settings page`), async () => {
    const page = await open(ext, `${shell}.html?view=settings`);
    await page.expect('.settings-scroll', T).toBeVisible();
    const search = { role: 'textbox', name: 'Search settings' };
    await page.fill(search, 'language:japanese');
    await page.expect({ role: 'option', nth: 'first' }, T).toBeVisible();
    await page.evaluate(
      "window.__g6 = { settings: document.querySelector('.settings-scroll'), search: document.activeElement }"
    );
    expect(await page.evaluate('window.__g6.search.value')).toBe('language:japanese');
    await page.press('ArrowDown', search);
    await page.press('Enter', search);
    await match(() => page.evaluate('document.documentElement.lang'), 'ja');
    await page.expect('.settings-scroll').toBeVisible();
    expect(
      await page.evaluate(
        '[window.__g6.settings.isConnected, window.__g6.search.isConnected, window.__g6.search.value]'
      )
    ).toEqual([true, true, '']);
    await page.close();
  });
}

const dialog = { role: 'dialog' };
const visibleTabs = (page: TestExtensionPage) =>
  page.evaluate<number>(
    `[...document.querySelectorAll('[role="tab"]')].filter((t) => /^\\s*Saved Logins/.test(t.textContent) && t.checkVisibility({ visibilityProperty: true })).length`
  );
const button = (name: string, within?: object) => ({ role: 'button', name, exact: true, within });

test(test_('SPA navigation and rule tabs keep the rule action registered'), async () => {
  const page = await open(ext, 'popup.html', { height: 640 });
  const more = `.floating-nav [aria-label="${en.nav.more}"]`;
  await focus(page, more).catch(async () => {
    await page.evaluate(
      `[...document.querySelectorAll('.floating-nav button')].find((b) => b.textContent.includes(${JSON.stringify(en.nav.more)})).focus()`
    );
  });
  await page.keyboard.press('Enter');
  await tap(page, button(en.nav.automation, { role: 'group', name: en.nav.moreMenu }));
  const add = button(en.automation.ruleAdd);
  await page.expect(add, T).toBeVisible();
  await tap(page, add);
  await page.expect(dialog, T).toBeVisible();
  await page.keyboard.press('Escape');
  await page.expect(dialog, T).toHaveCount(0);
  const tab = (index: number) => ({
    role: 'tab',
    within: { role: 'tablist', nth: 'first' as const },
    nth: index,
  });
  await page.expect({ css: '[role="tablist"]' }, T).toHaveCount(1);
  await page.click(tab(1), T);
  await page.click(tab(0), T);
  await page.expect(add, T).toBeVisible();
  await tap(page, add);
  await page.expect(dialog, T).toBeVisible();
  await page.close();
});

test(
  test_('returning focus opens the pending sender review; closing keeps the queue'),
  async () => {
    const url = 'https://api.guerrillamail.com/__e2e__/return-unsubscribe';
    const route = await ext.route(url, { contentType: 'text/html', body: '<h1>Sender page</h1>' });
    const page = await open(ext, 'popup.html', {
      height: 640,
      settings: {
        'storedEmailsByAddress_demo-inbox-1': [
          {
            id: 'return-review',
            from: 'news@example.com',
            subject: 'Sender update',
            body_html: `<a href="${url}">Unsubscribe</a>`,
            received_at: Date.now(),
            original_inbox: 'demo.user@example.com',
          },
        ],
      },
    });
    await tap(page, '#email-button-return-review');
    const sender = await ext.waitForPage(
      () => tap(page, { css: '[data-unsubscribe-badge]', nth: 'first' }),
      { url: /return-unsubscribe/, timeoutMs: 15_000 }
    );
    await match(() => sender.currentUrl(), url);
    await page.evaluate("window.dispatchEvent(new Event('blur'))");
    await sender.close();
    await page.evaluate("window.dispatchEvent(new Event('focus'))");
    const review = { role: 'dialog', name: en.postUnsubscribe.title };
    await page.expect(review, T).toBeVisible();
    await still(page);
    await tap(page, button(en.common.close, review));
    await page.expect(review, T).toBeHidden();
    expect(await stored<unknown[]>(ext, 'postUnsubscribeReviews_v1')).toHaveLength(1);
    route.unroute();
    await page.close();
  }
);

test(test_('mailbox folders stay in the sidebar during search and follow collapse'), async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1440,
    height: 900,
    settings: { uiDensity: 'expanded' },
  });
  const submenu = '[data-sidebar-submenu="mailbox"]';
  const tabs = '[data-tour="email-list-tabs"]';
  await page.expect(submenu, T).toBeVisible();
  await page.expect(tabs).toHaveCount(0);
  await page.fill('#inbox-search-input', 'GitHub');
  await page.expect(tabs).toHaveCount(0);
  await page.expect(submenu).toBeVisible();
  await tap(page, button('Close', { css: '[data-search-actions]' }));
  await page.expect(submenu).toBeVisible();
  await tap(page, button('Collapse sidebar'));
  await page.expect(tabs, T).toBeVisible();
  await tap(page, button('Expand sidebar'));
  await page.expect(tabs, T).toHaveCount(0);
  // Rows above drop out shortly after the sidebar expands; click once the arrow has stopped moving.
  const disclosure = '[data-sidebar-nav-item="mailbox"] [data-sidebar-disclosure]';
  let top = -1;
  let since = 0;
  await until(async () => {
    const next = await page.evaluate<number>(
      `document.querySelector(${JSON.stringify(disclosure)}).getBoundingClientRect().y`
    );
    if (next !== top) [top, since] = [next, Date.now()];
    return Date.now() - since > 500;
  }, 'the Mailbox arrow to stop moving');
  await tap(page, disclosure);
  await page.expect(tabs, T).toBeVisible();
  await page.close();
});

test(test_('refresh failure is the first dock category and goes after recovery'), async () => {
  // Every provider request fails, so no successful check clears the planted failure.
  const down = await ext.route('https://*', 'abort');
  const page = await open(ext, 'popup.html', { height: 640 });
  await page.expect('#email-button-demo-seed-1', T).toBeVisible();
  const addresses = await stored<Record<string, unknown>[]>(ext, 'addresses');
  const now = Date.now();
  await ext.storage.set({
    stripsEdgeCollapsed: false,
    addresses: addresses.map((address) => ({
      ...address,
      providerPollBackoffUntil: now + 60_000,
      mailboxRefreshFailure: {
        kind: 'provider',
        failedAt: now,
        errorKey: 'errors.networkErrorGeneric',
      },
    })),
  });
  await page
    .expect({ css: '[data-strip-dock] [role="tab"]', nth: 'first' }, T)
    .toHaveAttribute('id', 'strip-tab-health');
  await focus(page, '[data-strip-dock] #strip-tab-health');
  await page.keyboard.press('Enter');
  await page.expect('[data-strip-dock] [role="status"]', T).toBeVisible();
  await page.expect({ css: '[role="status"]', hasText: 'Mailbox refresh failed' }).toHaveCount(0);
  const latest = await stored<Record<string, unknown>[]>(ext, 'addresses');
  await ext.storage.set({
    addresses: latest.map(({ mailboxRefreshFailure, providerPollBackoffUntil, ...rest }) => rest),
  });
  await page.expect('[data-strip-dock] #strip-tab-health', T).toHaveCount(0);
  down.unroute();
  await page.close();
});

test(test_('saved login dialog dismisses; full page keeps the selected tab'), async () => {
  const page = await open(ext, 'popup.html?view=autofill', {
    height: 640,
    settings: {
      uiDensity: 'expanded',
      loginInfo: [
        {
          id: 'details-login',
          domain: 'example.com',
          email: 'demo.user@example.com',
          username: 'demouser',
          name: 'Demo User',
          password: '',
          filledFields: ['email', 'name'],
          timestamp: Date.now(),
        },
      ],
    },
  });
  const saved = { role: 'tab', hasText: /^\s*Saved Logins/ };
  await tap(page, saved);
  await tap(page, '[data-login-row="details-login"] [data-row-primary]');
  await page.expect(dialog, T).toBeVisible();
  await page.expect(dialog).toContainText('Demo User');
  await page.keyboard.press('Escape');
  await page.expect(dialog, T).toHaveCount(0);
  const full = await ext.waitForPage(() => tap(page, button('Open full page')), {
    url: /app\.html/,
    timeoutMs: 15_000,
  });
  await full.setViewportSize(1440, 900);
  const row = '[data-login-row="details-login"]';
  await full.expect(row, T).toBeVisible();
  const submenu = { css: '[data-sidebar-submenu="autofill"]' };
  await full.expect(submenu, T).toBeVisible();
  await match(() => visibleTabs(full), 0);
  await tap(full, { role: 'button', hasText: /^\s*Identities/, within: submenu });
  await full.expect(row, T).toHaveCount(0);
  await tap(full, { role: 'button', hasText: /^\s*Saved Logins/, within: submenu });
  await full.expect(row, T).toBeVisible();
  await tap(full, button('Collapse sidebar'));
  await full.expect(saved, T).toBeVisible();
  await tap(full, button('Expand sidebar'));
  await match(() => visibleTabs(full), 0);
  await full.close();
  await page.close();
});
