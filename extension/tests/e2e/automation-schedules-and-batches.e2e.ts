import { readRuleScope } from './automation-rule-storage';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('incoming actions can be reordered at popup width', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('review');
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Reviewed');
  await editor
    .getByRole('textbox', { name: 'Open forwarding draft to' })
    .fill('review@example.com');
  const order = editor.getByRole('group', { name: 'Background action order' });
  await order
    .getByRole('listitem')
    .filter({ hasText: 'Label action' })
    .getByRole('button', { name: 'Move up' })
    .click();
  await order.getByRole('checkbox', { name: 'Stop later background actions on error' }).check();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules').then((rules) => rules[0]))
    .toMatchObject({ effectOrder: ['label', 'forward'], stopOnError: true });
});

test('saved-search forwarding drafts can be configured without a second action', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(async () => {
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
    await chrome.storage.local.set({
      savedSearchFilters: [{ id: 'receipts', name: 'Receipts', searchQuery: 'receipt' }],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Saved filter matched', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Saved filter matched', exact: true }).click();
  await page.getByRole('option', { name: 'Receipts', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Open forwarding draft to' }).fill('mail@example.com');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules').then((rules) => rules[0]))
    .toMatchObject({
      trigger: 'savedSearch.matched',
      savedSearchId: 'receipts',
      forwardTo: 'mail@example.com',
    });
});

test('mailbox rule saves a monthly schedule at popup width', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Recurring schedule' }).click();
  await editor.getByRole('combobox', { name: 'Inbox to scan' }).click();
  await page.getByRole('option', { name: 'demo.user@example.com' }).click();
  await editor.getByRole('combobox', { name: 'Repeat on' }).click();
  await page.getByRole('option', { name: 'Monthly' }).click();
  await editor.getByRole('spinbutton', { name: 'Day of the month' }).fill('31');
  await editor
    .getByRole('spinbutton', { name: 'Retire after this many days if the rule has matched' })
    .fill('30');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('verification');
  await editor.getByRole('checkbox', { name: 'Save a report for each scheduled run' }).check();
  await editor.getByRole('checkbox', { name: 'Report rules with failures only' }).check();
  await editor
    .getByRole('checkbox', { name: 'Send a summary notification after the scheduled run' })
    .check();
  await editor
    .getByRole('checkbox', { name: 'Run the configured automatic WebDAV backup' })
    .check();
  const order = editor.getByRole('group', { name: 'Background action order' });
  await order
    .getByRole('listitem')
    .filter({ hasText: 'Run the configured automatic WebDAV backup' })
    .getByRole('button', { name: 'Move up' })
    .click();
  await order.getByRole('checkbox', { name: 'Stop later background actions on error' }).check();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules').then((rules) => rules[0]))
    .toMatchObject({
      trigger: 'schedule.cron',
      schedule: { utcMonthDay: 31, retireAfterDays: 30, failuresOnly: true },
      scheduledReport: true,
      scheduledSummary: true,
      scheduledBackup: true,
      effectOrder: ['backup', 'summary'],
      stopOnError: true,
    });
  const kinds = await page.evaluate(async () => {
    const saved = (await chrome.storage.local.get('automationRules_v1')).automationRules_v1;
    return saved?.mailboxRules[0]?.actions.map(({ kind }: { kind: string }) => kind);
  });
  expect(
    kinds.filter((kind: string) => kind === 'scheduledBackup' || kind === 'scheduledSummary')
  ).toEqual(['scheduledBackup', 'scheduledSummary']);
});

test('gallery 59 previews and saves an inactivity alert for all tagged inboxes at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 700 });
  await page.evaluate(async () => {
    const { addresses } = (await chrome.storage.local.get('addresses')) as {
      addresses: { id: string; address: string; createdAt: number }[];
    };
    const [inbox] = addresses;
    // Under the mail lock, and with the seeded message marked seen: a check that
    // read it before this write must not put it back.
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
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Recurring schedule' }).click();
  await editor
    .getByRole('checkbox', { name: 'Send a summary notification after the scheduled run' })
    .check();
  await editor.getByRole('spinbutton', { name: 'Alert after inactivity (days)' }).fill('3');
  await editor.getByRole('checkbox', { name: 'Check all inboxes with this tag' }).check();
  await editor.getByRole('textbox', { name: 'Required inbox tag', exact: true }).fill('Critical');
  await expect(editor.getByRole('combobox', { name: 'Inbox to scan' })).toHaveCount(0);
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(
    editor.locator('[aria-live="polite"]').getByText('demo.user@example.com', { exact: true })
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        trigger: 'schedule.cron',
        scheduledSummary: true,
        schedule: { addressId: '', inactivity: { days: 3, tag: 'Critical', allTagged: true } },
      },
    ]);
});

test('an address rule stores an earlier inbox check as an ordered action', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      mailboxTagCatalog: [{ tag: 'Priority inbox', color: '#123456', createdAt: Date.now() }],
    })
  );
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await dialog.getByRole('tab', { name: /^Tags/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).click();
  await dialog
    .getByRole('textbox', { name: 'Match any term (comma-separated)' })
    .fill('example.com');
  await dialog.getByRole('spinbutton', { name: 'Check inbox sooner (minutes)' }).fill('10');
  await dialog.getByRole('spinbutton', { name: 'Minimum minutes between matches' }).fill('15');
  await dialog.getByRole('spinbutton', { name: 'Delay in minutes', exact: true }).fill('5');
  await dialog.getByRole('combobox', { name: 'Run once per', exact: true }).click();
  await page
    .getByRole('option', { name: 'Once per inbox until the rule is edited', exact: true })
    .click();
  await dialog
    .getByRole('group', { name: 'Background action order' })
    .getByRole('listitem')
    .filter({ hasText: 'Check inbox sooner' })
    .getByRole('button', { name: 'Move down' })
    .click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'addressTagRules'))
    .toMatchObject([
      {
        pollSoonMinutes: 10,
        actionOrder: ['tag', 'pollSoonMinutes'],
        executionTiming: { cooldownMinutes: 15, delayMinutes: 5, onceScope: 'target' },
      },
    ]);
});

test('polling pause editor saves a provider quota condition', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.evaluate(async () =>
    chrome.storage.local.set({
      mailboxTagCatalog: [{ tag: 'Provider budget', color: '#123456', createdAt: Date.now() }],
    })
  );
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const editor = page.getByRole('dialog', { name: 'Organize', exact: true });
  await editor.getByRole('tab', { name: /^Tags/ }).click();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Provider check failed', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Match', exact: true }).click();
  await page.getByRole('option', { name: 'Numeric condition', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Numeric condition', exact: true }).click();
  await page.getByRole('option', { name: 'Provider quota remaining', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Comparison', exact: true }).click();
  await page.getByRole('option', { name: 'Greater than', exact: true }).click();
  await editor.getByRole('spinbutton', { name: 'Pause automatic polling (minutes)' }).fill('15');
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'addressTagRules').then((rules) => rules[0]))
    .toMatchObject({
      trigger: 'provider.pollFailed',
      pollBackoffMinutes: 15,
      metric: { field: 'providerQuotaRemaining', compare: 'greaterThan' },
    });
});

test('schedule and cancel a batch from the Automation management dialog', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="automation"]').click();
  const dialog = page.getByRole('dialog', { name: 'Automation', exact: true });
  await dialog.getByRole('tab', { name: /^Mailbox rules/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).first().click();
  await dialog.getByRole('button', { name: 'Schedule address creation' }).click();
  await dialog.getByRole('spinbutton', { name: /Number of addresses/ }).fill('2');
  await dialog.getByRole('spinbutton', { name: 'Delay in minutes' }).fill('30');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('scheduledAddressBatch')).scheduledAddressBatch
      )
    )
    .toMatchObject({ count: 2 });
  await expect(page.getByRole('dialog')).toHaveCount(1);

  await dialog.getByRole('button', { name: 'Schedule address creation' }).click();
  await dialog.getByRole('button', { name: 'Cancel scheduled batch' }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('scheduledAddressBatch')).scheduledAddressBatch
      )
    )
    .toBeUndefined();
});
