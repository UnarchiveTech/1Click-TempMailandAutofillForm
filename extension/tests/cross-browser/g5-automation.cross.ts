/** Ported from the Playwright specs automation-schedules-and-batches and analytics-performance. */

import { expect, test } from 'bun:test';
import { decodeRuleCollections } from '../../src/features/automation/action-format';
import {
  BROWSER,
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

type Rule = { actions: { kind: string }[] } & Record<string, unknown>;
const DIALOG = { role: 'dialog' };

async function rules(page: Page, scope: 'mailboxRules' | 'addressTagRules') {
  const value = await stored(page, 'automationRules_v1');
  return (decodeRuleCollections(value)[scope] ?? []) as Rule[];
}
const savedRule = async (
  page: Page,
  scope: 'mailboxRules' | 'addressTagRules',
  expected: object
) => {
  const list = await until(
    () => rules(page, scope),
    (value) => value.length > 0
  );
  expect(list[0]).toMatchObject(expected);
};

const within = (scope: object) => ({
  button: (name: string | RegExp) => ({ role: 'button', name, exact: true, within: scope }),
  field: (label: string | RegExp) => ({ label, exact: true, within: scope }),
  textbox: (name: string | RegExp) => ({ role: 'textbox', name, within: scope }),
  combo: (name: string) => ({ role: 'combobox', name, exact: true, within: scope }),
  check: (name: string) => ({ role: 'checkbox', name, exact: true, within: scope }),
  tab: (name: RegExp) => ({ role: 'tab', name, within: scope }),
});

async function choose(page: Page, combo: object, option: string | RegExp) {
  await tap(page, combo);
  await tap(page, { role: 'option', name: option, exact: true });
}

/** The move button of one action in the "Background action order" list. */
const move = (scope: object, action: string, direction: 'Move up' | 'Move down') => ({
  role: 'button',
  name: direction,
  within: { css: 'li', hasText: action, within: scope },
});

async function popupEditor(height: number, settings: object = {}) {
  const page = await start('popup.html', { height, settings });
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await page.goto('popup.html?view=automation');
  await tap(page, { role: 'button', name: 'Add rule', exact: true });
  return page;
}

const editor = within(DIALOG);

test(`${BROWSER}: incoming actions can be reordered at popup width`, async () => {
  const page = await popupEditor(640);
  await page.fill(editor.textbox('Match text'), 'review');
  await page.fill(editor.textbox('Label (optional)'), 'Reviewed');
  await page.fill(editor.textbox('Open forwarding draft to'), 'review@example.com');
  // Not a real click: the dialog scrolls smoothly and a pointer aimed mid-scroll misses.
  await page.click(move(DIALOG, 'Label action', 'Move up'));
  await page.check(editor.check('Stop later background actions on error'));
  await tap(page, editor.button('Add rule'));
  await savedRule(page, 'mailboxRules', { effectOrder: ['label', 'forward'], stopOnError: true });
  await page.close();
});

test(`${BROWSER}: saved-search forwarding drafts need no second action`, async () => {
  const page = await popupEditor(680, {
    savedSearchFilters: [{ id: 'receipts', name: 'Receipts', searchQuery: 'receipt' }],
  });
  await choose(page, editor.combo('Trigger'), 'Saved filter matched');
  await choose(page, editor.combo('Saved filter matched'), 'Receipts');
  await page.fill(editor.textbox('Open forwarding draft to'), 'mail@example.com');
  await tap(page, editor.button('Add rule'));
  await savedRule(page, 'mailboxRules', {
    trigger: 'savedSearch.matched',
    savedSearchId: 'receipts',
    forwardTo: 'mail@example.com',
  });
  await page.close();
});

test(`${BROWSER}: mailbox rule saves a monthly schedule at popup width`, async () => {
  const page = await popupEditor(680);
  await choose(page, editor.combo('Trigger'), /Recurring schedule/);
  await choose(page, editor.combo('Inbox to scan'), /demo\.user@example\.com/);
  await choose(page, editor.combo('Repeat on'), /Monthly/);
  await page.fill(editor.field('Day of the month'), '31');
  await page.fill(editor.field('Retire after this many days if the rule has matched'), '30');
  await page.fill(editor.textbox('Match text'), 'verification');
  for (const name of [
    'Save a report for each scheduled run',
    'Report rules with failures only',
    'Send a summary notification after the scheduled run',
    'Run the configured automatic WebDAV backup',
  ])
    await page.check(editor.check(name));
  // Not a real click: the dialog scrolls smoothly and a pointer aimed mid-scroll misses.
  await page.click(move(DIALOG, 'Run the configured automatic WebDAV backup', 'Move up'));
  await page.check(editor.check('Stop later background actions on error'));
  await tap(page, editor.button('Add rule'));
  await savedRule(page, 'mailboxRules', {
    trigger: 'schedule.cron',
    schedule: { utcMonthDay: 31, retireAfterDays: 30, failuresOnly: true },
    scheduledReport: true,
    scheduledSummary: true,
    scheduledBackup: true,
    effectOrder: ['backup', 'summary'],
    stopOnError: true,
  });
  const saved = await stored<{ mailboxRules: Rule[] }>(page, 'automationRules_v1');
  const kinds = saved.mailboxRules[0].actions.map((action: { kind: string }) => action.kind);
  expect(
    kinds.filter((kind: string) => kind === 'scheduledBackup' || kind === 'scheduledSummary')
  ).toEqual(['scheduledBackup', 'scheduledSummary']);
  await page.close();
});

test(`${BROWSER}: previews and saves an inactivity alert for all tagged inboxes at 360px`, async () => {
  const page = await start('popup.html', { height: 700 });
  await page.evaluate(async () => {
    const { addresses } = (await chrome.storage.local.get('addresses')) as {
      addresses: { id: string; address: string }[];
    };
    const [inbox] = addresses;
    // Under the mail lock, so a check that read before this write cannot put mail back.
    await navigator.locks.request('1click:emails_storage_lock', () =>
      chrome.storage.local.set({
        addresses: [
          {
            ...inbox,
            createdAt: Date.now() - 4 * 86_400_000,
            tags: [{ name: 'Critical', color: '#ff0000' }],
          },
        ],
        [`storedEmailsByAddress_${inbox.id}`]: [],
        seenEmailIds: { [inbox.address]: ['demo-seed-1'] },
        lastMessageTimestamps: {},
      })
    );
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
  });
  await page.goto('popup.html?view=automation');
  await tap(page, { role: 'button', name: 'Add rule', exact: true });
  await choose(page, editor.combo('Trigger'), /Recurring schedule/);
  await page.check(editor.check('Send a summary notification after the scheduled run'));
  await page.fill(editor.field('Alert after inactivity (days)'), '3');
  await page.check(editor.check('Check all inboxes with this tag'));
  await page.fill(editor.textbox('Required inbox tag'), 'Critical');
  await page.expect(editor.combo('Inbox to scan')).toHaveCount(0);
  await tap(page, editor.button('Test rule'));
  await page
    .expect(
      { css: '[role="dialog"] [aria-live="polite"]', hasText: 'demo.user@example.com' },
      { timeoutMs: 20_000 }
    )
    .toBeVisible();
  await truthy(page, 'document.documentElement.scrollWidth === 360');
  await tap(page, editor.button('Add rule'));
  const list = await until(
    () => rules(page, 'mailboxRules'),
    (value) => value.length > 0
  );
  expect(list).toMatchObject([
    {
      trigger: 'schedule.cron',
      scheduledSummary: true,
      schedule: { addressId: '', inactivity: { days: 3, tag: 'Critical', allTagged: true } },
    },
  ]);
  await page.close();
});

async function organizeTagRule(tag: string, keyboard = false) {
  const page = await start('app.html?view=mailbox', {
    width: 1200,
    height: 840,
    settings: { mailboxTagCatalog: [{ tag, color: '#123456', createdAt: Date.now() }] },
  });
  const opener = '[data-sidebar-destination="organize"]';
  if (keyboard) {
    await focus(page, opener);
    await page.keyboard.press('Enter');
  } else await tap(page, opener);
  const dialog = { role: 'dialog', name: 'Organize', exact: true };
  const scoped = within(dialog);
  await tap(page, scoped.tab(/^Tags/));
  await tap(page, scoped.button('Add rule'));
  return { page, dialog, scoped };
}

test(`${BROWSER}: an address rule stores an earlier inbox check as an ordered action`, async () => {
  const { page, dialog, scoped } = await organizeTagRule('Priority inbox', true);
  await page.fill(scoped.textbox('Match any term (comma-separated)'), 'example.com');
  await page.fill(scoped.field('Check inbox sooner (minutes)'), '10');
  await page.fill(scoped.field('Minimum minutes between matches'), '15');
  await page.fill(scoped.field('Delay in minutes'), '5');
  await choose(page, scoped.combo('Run once per'), 'Once per inbox until the rule is edited');
  // Not a real click: the dialog scrolls smoothly and a pointer aimed mid-scroll misses.
  await page.click(move(dialog, 'Check inbox sooner', 'Move down'));
  await tap(page, scoped.button('Save'));
  const list = await until(
    () => rules(page, 'addressTagRules'),
    (value) => value.length > 0
  );
  expect(list).toMatchObject([
    {
      pollSoonMinutes: 10,
      actionOrder: ['tag', 'pollSoonMinutes'],
      executionTiming: { cooldownMinutes: 15, delayMinutes: 5, onceScope: 'target' },
    },
  ]);
  await page.close();
});

test(`${BROWSER}: polling pause editor saves a provider quota condition`, async () => {
  const { page, scoped } = await organizeTagRule('Provider budget');
  await choose(page, scoped.combo('Trigger'), 'Provider check failed');
  await choose(page, scoped.combo('Match'), 'Numeric condition');
  await choose(page, scoped.combo('Numeric condition'), 'Provider quota remaining');
  await choose(page, scoped.combo('Comparison'), 'Greater than');
  await page.fill(scoped.field('Pause automatic polling (minutes)'), '15');
  await tap(page, scoped.button('Save'));
  await savedRule(page, 'addressTagRules', {
    trigger: 'provider.pollFailed',
    pollBackoffMinutes: 15,
    metric: { field: 'providerQuotaRemaining', compare: 'greaterThan' },
  });
  await page.close();
});

test(`${BROWSER}: schedule and cancel a batch from the Automation dialog`, async () => {
  const page = await start('app.html?view=mailbox', { width: 1200, height: 840 });
  await tap(page, '[data-sidebar-destination="automation"]');
  const dialog = { role: 'dialog', name: 'Automation', exact: true };
  const scoped = within(dialog);
  await tap(page, scoped.tab(/^Mailbox rules/));
  await tap(page, { ...scoped.button('Add rule'), nth: 0 });
  await tap(page, scoped.button('Schedule address creation'));
  await page.fill(scoped.field(/Number of addresses/), '2');
  await page.fill(scoped.field('Delay in minutes'), '30');
  await tap(page, scoped.button('Save'));
  await until(
    () => stored<{ count: number } | undefined>(page, 'scheduledAddressBatch'),
    (batch) => batch?.count === 2
  );
  await page.expect(DIALOG).toHaveCount(1);
  await tap(page, scoped.button('Schedule address creation'));
  await tap(page, scoped.button('Cancel scheduled batch'));
  await until(
    async () => !(await stored(page, 'scheduledAddressBatch')),
    (gone) => gone
  );
  await page.close();
});

const SEED = {
  activityEvents: [{ id: 'e2e-reset-sentinel', type: 'hard_reset', timestamp: 1, data: {} }],
  analytics: {
    createdAt: Date.now(),
    accountsCreated: 3,
    emailsReceived: 5,
    otpsDetected: 2,
    notificationsSent: 1,
    extensionOpens: 4,
    emailsRead: 2,
    pageVisits: { mailbox: 1 },
    performance: {
      emailFetchTimes: [100, 200, 300],
      providerLatency: { gmail: [400, 600], outlook: [100] },
      uiRenderTimes: [50, 150],
    },
  },
};
const PERFORMANCE = '#activity-section-performance';
const sidepanel = (settings: object = {}) =>
  start('sidepanel.html', { width: 1280, height: 720, settings });
// Numbers and units can be joined by a non-breaking space.
const section = async (page: Page) =>
  (await page.evaluate<string>(`${q(PERFORMANCE)}?.textContent ?? ''`)).replace(/\s+/g, ' ');

/** The background caches its record briefly, so seed until the production reader sees it. */
async function seedPerformance(page: Page) {
  await until(
    () =>
      page.evaluate(async (seed: Record<string, unknown>) => {
        const result = await chrome.runtime.sendMessage({ type: 'getAnalytics' });
        const average = result?.performanceSummary?.avgEmailFetchTime;
        if (average !== 200) await chrome.storage.local.set(seed);
        return average;
      }, SEED) as Promise<unknown>,
    (average) => average === 200,
    15_000
  );
}

test(`${BROWSER}: Activity shows the background-computed averages`, async () => {
  // A successful mail check records its own fetch time and moves the average.
  const down = await ext.route('https://*', 'abort');
  const page = await sidepanel();
  let text = '';
  // A mail check still running from page load can move the averages, so seed again.
  for (let attempt = 0; attempt < 5 && !text.includes('200 ms'); attempt++) {
    await seedPerformance(page);
    await page.goto('sidepanel.html?view=analytics');
    text = await until(
      () => section(page),
      (value) => value.includes('200 ms'),
      2000
    ).catch(() => '');
  }
  expect(text).toContain('200 ms');
  expect(text).toContain('100 ms');
  expect(text).toContain('500 ms');
  await page.close();
  down.unroute();
});

test(`${BROWSER}: Activity reset returns the performance section to its empty state`, async () => {
  const page = await sidepanel();
  await seedPerformance(page);
  await page.goto('sidepanel.html?view=analytics');
  await page.expect(PERFORMANCE, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(PERFORMANCE, { timeoutMs: 10_000 }).toContainText(/Avg Email Fetch\s+\d+\s*ms/);
  await tap(page, { role: 'button', name: 'Reset Activity' });
  await page.expect(DIALOG).toBeVisible();
  const confirm = { role: 'button', name: 'Reset', exact: true, within: DIALOG };
  await page.expect(confirm).toBeVisible();
  await page.evaluate(
    `window.__confirm = [...document.querySelectorAll('[role="dialog"] button')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === 'Reset')`
  );
  await page.evaluate(async () => {
    const { analytics } = await chrome.storage.local.get('analytics');
    await chrome.storage.local.set({ analytics: { ...analytics, emailsReceived: 6 } });
  });
  await page.expect('#activity-section-visual').toContainText('6');
  expect(await page.evaluate<boolean>('window.__confirm.isConnected')).toBe(true);
  await tap(page, confirm);
  await page.expect(DIALOG).toHaveCount(0);
  await until(
    async () => {
      const events = (await stored<{ id?: string }[] | undefined>(page, 'activityEvents')) ?? [];
      const analytics = await stored<{ performance?: { emailFetchTimes?: number[] } } | undefined>(
        page,
        'analytics'
      );
      return {
        sentinel: events.some((e: { id?: string }) => e.id === 'e2e-reset-sentinel'),
        times: analytics?.performance?.emailFetchTimes ?? null,
      };
    },
    (value) => !value.sentinel && Array.isArray(value.times) && value.times.length === 0
  );
  await page.expect(PERFORMANCE, { timeoutMs: 10_000 }).toContainText('N/A');
  await page.expect(PERFORMANCE).not.toContainText('200 ms');
  await page.close();
});

test(`${BROWSER}: Activity grids adapt to pane width without overflowing`, async () => {
  const page = await sidepanel({ ...SEED, uiDensity: 'expanded' });
  await page.setViewportSize(360, 820);
  await page.goto('sidepanel.html?view=analytics');
  // Measure the interactive view only; an outgoing transition keeps an inert copy.
  const charts = '.view-crossfade:not([inert]) [data-activity-grid="charts"]';
  await page.expect(charts).toBeVisible();
  const report = () =>
    page.evaluate<{
      columns: number;
      contained: boolean;
      readable: boolean;
      fullWidth: boolean;
    }>(`(() => {
      const grid = ${q(charts)};
      const box = grid.getBoundingClientRect();
      const children = Array.from(grid.children).map((c) => ({ full: c.classList.contains('activity-full-row'), box: c.getBoundingClientRect() }));
      const rest = children.filter((c) => !c.full), full = children.filter((c) => c.full);
      return {
        columns: new Set(rest.map((c) => Math.round(c.box.left))).size,
        contained: children.every((c) => c.box.left >= box.left - 1 && c.box.right <= box.right + 1),
        readable: rest.every((c) => c.box.width >= Math.min(320, box.width) - 1),
        fullWidth: full.length === 1 && full.every((c) => Math.abs(c.box.width - box.width) < 1),
      };
    })()`);
  const good = { contained: true, readable: true, fullWidth: true };
  const columns = (ok: (n: number) => boolean) => until(report, (value) => ok(value.columns));
  expect(await columns((n) => n === 1)).toEqual({ columns: 1, ...good });
  await page.setViewportSize(1800, 1000);
  await page.expect('.sidebar-nav').toBeVisible();
  await columns((n) => n > 2);
  expect(await report()).toMatchObject(good);
  await page.setViewportSize(1180, 820);
  const expanded = (await columns((n) => n === 2)).columns;
  await tap(page, { role: 'button', name: 'Collapse sidebar', exact: true });
  await columns((n) => n > expanded);
  expect(await report()).toMatchObject(good);
  await page.close();
});

test(`${BROWSER}: Activity polling preferences reschedule without reloading the snapshot`, async () => {
  await ext.installClock();
  try {
    const page = await start('sidepanel.html', { width: 1440, height: 900 });
    await page.evaluate(async () => {
      await chrome.storage.local.set({ autoRefreshInterval: 0 });
      const state = window as Window & { activityRenderWrites?: number };
      state.activityRenderWrites = 0;
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      (chrome.runtime as { sendMessage: unknown }).sendMessage = new Proxy(send, {
        apply(target, thisArg, args) {
          if ((args[0] as { type?: string } | undefined)?.type === 'recordUIRenderTime')
            state.activityRenderWrites = (state.activityRenderWrites ?? 0) + 1;
          return Reflect.apply(target, thisArg, args);
        },
      });
    });
    await tap(page, '.sidebar-nav [data-sidebar-destination="analytics"]');
    await page.expect('#activity-section-feed').toBeVisible();
    const writes = () => page.evaluate<number>('window.activityRenderWrites');
    await until(writes, (n) => n === 2);
    await page.clock.pause();
    await page.evaluate(() => chrome.storage.local.set({ autoRefreshInterval: 60000 }));
    await Bun.sleep(300);
    await page.clock.tick(1000);
    expect(await writes()).toBe(2);
    await page.clock.tick(59500);
    await until(writes, (n) => n === 3);
    await page.evaluate(() => chrome.storage.local.set({ autoRefreshInterval: 0 }));
    await Bun.sleep(300);
    await page.clock.tick(1000);
    expect(await writes()).toBe(3);
    await page.clock.tick(61000);
    await Bun.sleep(300);
    expect(await writes()).toBe(3);
    await page.close();
  } finally {
    await ext.clearInitScripts();
  }
});
