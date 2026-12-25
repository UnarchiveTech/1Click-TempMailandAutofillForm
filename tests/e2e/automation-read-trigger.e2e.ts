import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('Activity reports immediate action outcomes without a retry button', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      automationRuns: [
        {
          id: 'immediate-mail-result',
          time: Date.now(),
          eventIds: [],
          triggers: ['mail.received'],
          outcome: 'failed',
          plannedActions: 3,
          completedActions: 1,
          failedActions: 1,
        },
      ],
    })
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=analytics'));
  const history = page.locator('details').filter({ hasText: 'Automation runs' });
  await history.locator('summary').click();
  const run = history.getByRole('listitem').filter({ hasText: 'When mail arrives' });
  await expect(run.locator('dd')).toHaveText(['3', '1', '1']);
  await expect(run.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
});

test('read, unread, and star transitions run their own durable label rules', async ({
  extensionPage: page,
}) => {
  await dismissFirstRunTour(page);
  const inboxKey = 'demo.user@example.com_demo-seed-1';
  await page.evaluate(async () => {
    const now = Date.now();
    await chrome.storage.local.set({
      mailboxRules: [
        {
          id: 'read-rule',
          name: 'Read mail',
          enabled: true,
          trigger: 'mail.read',
          field: 'senderDomain',
          contains: 'github.com',
          label: 'Reviewed',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'unread-rule',
          name: 'Unread mail',
          enabled: true,
          trigger: 'mail.unread',
          field: 'senderDomain',
          contains: 'github.com',
          label: 'Unread again',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'star-rule',
          name: 'Starred mail',
          enabled: true,
          trigger: 'mail.starred',
          field: 'senderDomain',
          contains: 'github.com',
          label: 'Favorite',
          createdAt: now,
          updatedAt: now,
        },
      ],
    });
  });
  await page.locator('#email-button-demo-seed-1').click();
  const readResult = () =>
    page.evaluate(async (key) => {
      const { readEmails, emailLabels, automationReadJournal } = await chrome.storage.local.get([
        'readEmails',
        'emailLabels',
        'automationReadJournal',
      ]);
      return {
        read: readEmails?.[key],
        labels: emailLabels?.[key],
        pending: automationReadJournal?.length,
      };
    }, inboxKey);
  await expect.poll(readResult).toEqual({ read: true, labels: ['Reviewed'], pending: 0 });
  await page.locator('#button-star-message').click();
  await expect
    .poll(readResult)
    .toEqual({ read: true, labels: ['Reviewed', 'Favorite'], pending: 0 });
  await page.locator('#button-mark-unread').click();
  await expect
    .poll(readResult)
    .toEqual({ read: undefined, labels: ['Reviewed', 'Favorite', 'Unread again'], pending: 0 });
});

test('a recurring rule applies its nested condition and offers a workflow review in the popup', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    const inbox = addresses.find(
      (address: { address: string }) => address.address === 'demo.user@example.com'
    );
    const now = Date.now();
    const slot = new Date(now - 60_000).toISOString().slice(11, 16);
    await chrome.storage.local.set({
      accountWorkspace_v1: {
        workflows: [
          {
            id: 'review-demo',
            name: 'Demo workflow',
            domain: 'example.com',
            steps: ['open_site'],
            provider: '',
            identityId: '',
            updatedAt: now,
          },
        ],
      },
      mailboxRules: [
        {
          id: 'scheduled-rule',
          name: 'Scheduled review',
          enabled: true,
          trigger: 'schedule.cron',
          schedule: { addressId: inbox.id, utcTime: slot },
          field: 'subject',
          contains: '',
          label: 'Due today',
          workflowId: 'review-demo',
          conditionTree: {
            join: 'all',
            children: [
              { join: 'any', children: [{ field: 'senderDomain', text: 'github.com' }] },
              { join: 'none', children: [{ field: 'subject', text: 'excluded' }] },
            ],
          },
          createdAt: now - 120_000,
          updatedAt: now - 120_000,
        },
      ],
    });
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { emailLabels } = await chrome.storage.local.get('emailLabels');
        return emailLabels?.['demo.user@example.com_demo-seed-1'];
      })
    )
    .toEqual(['Due today']);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await expect(page.locator('#rule-row-scheduled-rule')).toContainText('Recurring schedule');
  await page.getByRole('button', { name: 'Review workflow', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Account workflows' })).toBeVisible();
});

test('Activity can undo the latest intact automation run in the popup', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const now = Date.now();
    await chrome.storage.local.set({
      mailboxRules: [
        {
          id: 'undo-activity',
          name: 'Activity rule',
          trigger: 'mail.read',
          enabled: true,
          field: 'senderDomain',
          contains: 'github.com',
          label: 'Activity label',
          addressTag: 'Activity inbox tag',
          createdAt: now,
          updatedAt: now,
        },
      ],
    });
  });
  await page.locator('#email-button-demo-seed-1').click();
  const currentLabels = () =>
    page.evaluate(async () => {
      const { emailLabels } = await chrome.storage.local.get('emailLabels');
      return emailLabels?.['demo.user@example.com_demo-seed-1'] ?? [];
    });
  const currentTags = () =>
    page.evaluate(async () => {
      const { addresses } = await chrome.storage.local.get('addresses');
      return (
        addresses?.find(
          (address: { address: string }) => address.address === 'demo.user@example.com'
        )?.tags ?? []
      );
    });
  await expect.poll(currentLabels).toEqual(['Activity label']);
  await expect.poll(currentTags).toMatchObject([{ name: 'Activity inbox tag' }]);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=analytics'));
  const history = page.locator('details').filter({ hasText: 'Automation runs' });
  await history.locator('summary').click();
  await expect(history.getByText('Run completed', { exact: true })).toBeVisible();
  await expect(history.getByText('When mail is marked as read', { exact: true })).toBeVisible();
  await expect(
    history.locator('dt').filter({ hasText: 'Actions planned' }).locator('+ dd')
  ).toHaveText('2');
  await history.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(history.getByText('Run undone', { exact: true })).toBeVisible();
  await expect.poll(currentLabels).toEqual([]);
  await expect.poll(currentTags).toEqual([]);
});

test('quiet hours can be saved and reopened at popup width', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  const url = extensionUrl(extensionId, 'popup.html?view=automation');
  await page.goto(url);
  const policy = page
    .locator('details')
    .filter({ hasText: 'Quiet hours for rules and mail alerts (UTC)' });
  await policy.locator('summary').click();
  await policy.getByRole('textbox', { name: 'Active from (UTC)', exact: true }).fill('22:00');
  await policy.getByRole('textbox', { name: 'Active until (UTC)', exact: true }).fill('07:00');
  await policy.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('automationQuietHours')).automationQuietHours
      )
    )
    .toEqual({ from: '22:00', until: '07:00' });
  await page.goto(url);
  await policy.locator('summary').click();
  await expect(policy.getByRole('textbox', { name: 'Active from (UTC)', exact: true })).toHaveValue(
    '22:00'
  );
});
