import { readRuleScope } from './automation-rule-storage';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('a typed mailbox rule previews, removes and restores a stored label', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  const key = 'demo.user@example.com_demo-seed-1';
  await page.evaluate(async (labelKey) => {
    const now = Date.now();
    await chrome.storage.local.set({
      mailboxRules: [
        {
          id: 'remove-review',
          name: 'Remove review',
          enabled: true,
          field: 'senderDomain',
          contains: 'github.com',
          label: 'Review',
          labelOperation: 'remove',
          createdAt: now,
          updatedAt: now,
        },
      ],
      emailLabels: { [labelKey]: ['Review', 'Keep'] },
    });
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
  }, key);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  const row = page.locator('#rule-row-remove-review');
  await expect(row).toContainText('Sender domain equals');
  await row.getByRole('button', { name: /Apply to stored mail/ }).click();
  const preview = page.getByRole('dialog', { name: /Apply to stored mail/ });
  const readLabels = () =>
    page.evaluate(async (labelKey) => {
      const { emailLabels } = await chrome.storage.local.get('emailLabels');
      return emailLabels?.[labelKey];
    }, key);
  await expect(preview.getByText('Messages with label changes: 1')).toBeVisible();
  await expect(preview.getByText('Review, Keep → Keep', { exact: true })).toBeVisible();
  expect(await readLabels()).toEqual(['Review', 'Keep']);
  await preview.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect.poll(readLabels).toEqual(['Keep']);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(readLabels).toEqual(['Review', 'Keep']);
});

test('a stop-only rule can be previewed, saved, and stops after the first read', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  const automationUrl = extensionUrl(extensionId, 'popup.html?view=automation');
  await page.goto(automationUrl);
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger' }).click();
  await page.getByRole('option', { name: 'When mail is marked as read' }).click();
  await editor.getByRole('textbox', { name: 'Match text' }).fill('github.com');
  await expect(editor.getByRole('spinbutton', { name: /snooze/i })).toHaveValue('');
  await editor.getByRole('checkbox', { name: 'Stop after the first run' }).check();
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(editor.getByText('Actions for future matches')).toBeVisible();
  const rules = () => readRuleScope(page, 'mailboxRules');
  expect(await rules()).toEqual([]);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect.poll(rules).toMatchObject([{ trigger: 'mail.read', disableAfterRun: true }]);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#email-button-demo-seed-1').click();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('automationRuleControls'))
            .automationRuleControls?.[0]?.[1]?.until
      )
    )
    .toBeNull();
  await page.goto(automationUrl);
  await expect(
    page.getByText('Stopped after running. Edit the rule to re-enable it.')
  ).toBeVisible();
});

test('an event-only threshold preview shows its blocker without recording an event', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger' }).click();
  await page.getByRole('option', { name: 'Mailbox threshold reached', exact: true }).click();
  await editor.getByRole('spinbutton', { name: 'Matching messages in one hour' }).fill('2');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('github.com');
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Threshold preview');
  const readState = () =>
    page.evaluate(() =>
      chrome.storage.local.get([
        'automationRules_v1',
        'emailLabels',
        'automationReadJournal',
        'automationThresholdCounters',
      ])
    );
  const before = await readState();
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(
    editor.getByText('The next event would not cross the threshold.').first()
  ).toBeVisible();
  await expect(
    editor.getByText('Current count 0 · threshold 2', { exact: true }).first()
  ).toBeVisible();
  expect(await readState()).toEqual(before);
});

test('scheduled actions can be previewed and saved with a scoped inbox', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger' }).click();
  await page.getByRole('option', { name: 'Recurring schedule', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Inbox to scan' }).click();
  await page.getByRole('option', { name: 'demo.user@example.com', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Match text' }).fill('github.com');
  await editor
    .getByRole('checkbox', { name: 'Send a summary notification after the scheduled run' })
    .check();
  await editor
    .getByRole('spinbutton', { name: 'Remove archived mail older than (days)' })
    .fill('21');
  await expect(
    editor.getByText(/Qualifying archived or promotional mail is removed permanently\./)
  ).toBeVisible();
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(editor.getByText(/Deferred\. Next check at/).first()).toBeVisible();
  expect(
    await page.evaluate(
      async () =>
        (await chrome.storage.local.get('automationRuleEffects')).automationRuleEffects ?? []
    )
  ).toEqual([]);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        trigger: 'schedule.cron',
        schedule: { addressId: 'demo-inbox-1' },
        scheduledSummary: true,
        scheduledCleanup: 21,
      },
    ]);
});

test('delivery actions and an action condition persist, and a search link opens the mailbox filter', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
    await chrome.storage.local.set({
      savedSearchFilters: [
        { id: 'only-github', name: 'GitHub receipts', searchQuery: 'github.com' },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('github.com');
  await editor.getByRole('spinbutton', { name: 'Digest window (minutes)' }).fill('45');
  await editor.getByRole('textbox', { name: 'EML export folder' }).fill('auth');
  await editor.getByRole('combobox', { name: 'Open saved search' }).click();
  await page.getByRole('option', { name: 'GitHub receipts' }).click();
  await editor.getByRole('combobox', { name: 'Action to condition' }).click();
  await page.getByRole('option', { name: 'EML export folder' }).click();
  await editor.getByRole('checkbox', { name: 'Unless', exact: true }).check();
  await editor.getByRole('textbox', { name: 'Must contain', exact: true }).fill('sensitive');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules').then((rules) => rules[0]))
    .toMatchObject({
      digestMinutes: 45,
      exportFolder: 'auth',
      openSavedSearchId: 'only-github',
      actionGuards: {
        exportFolder: { unless: { children: [{ field: 'subject', text: 'sensitive' }] } },
      },
    });
  await page.goto(extensionUrl(extensionId, 'app.html?automationSearch=only-github'));
  await expect(
    page.locator('p').filter({ hasText: /^Loaded filter: GitHub receipts$/ })
  ).toBeVisible();
});
