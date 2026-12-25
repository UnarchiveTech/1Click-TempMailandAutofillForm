import { readRuleScope } from './automation-rule-storage';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('popup rule editor can place an EML export before a label', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('invoice');
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Recorded');
  await editor.getByRole('textbox', { name: 'EML export folder' }).fill('invoices');
  await editor.getByRole('spinbutton', { name: 'Maximum matches per hour' }).fill('2');
  await editor.getByRole('checkbox', { name: 'Once per UTC day' }).check();
  const order = editor.getByRole('group', { name: 'Background action order' });
  await order
    .getByRole('listitem')
    .filter({ hasText: 'EML export folder' })
    .getByRole('button', { name: 'Move up' })
    .click();
  await order.getByRole('checkbox', { name: 'Stop later background actions on error' }).check();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        exportFolder: 'invoices',
        label: 'Recorded',
        effectOrder: ['export', 'label'],
        stopOnError: true,
        maxPerHour: 2,
        oncePer: 'day',
      },
    ]);
});

test('incoming rules save archive, star, and a reviewed workflow at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
    await chrome.storage.local.set({
      accountWorkspace_v1: {
        workflows: [
          {
            id: 'review-receipt',
            name: 'Review receipt',
            domain: 'example.com',
            identityId: '',
            provider: '',
            steps: ['open_site'],
            updatedAt: 1,
          },
        ],
      },
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('receipt');
  await editor.getByRole('combobox', { name: 'Message disposition', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Move message to Bin', exact: true })).toHaveCount(
    0
  );
  await page.getByRole('option', { name: 'Archive the message', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Star state', exact: true }).click();
  await page.getByRole('option', { name: 'Star', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Queue a workflow for review' }).click();
  await page.getByRole('option', { name: 'Review receipt', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        messageState: 'archive',
        starred: 'star',
        workflowId: 'review-receipt',
      },
    ]);
});

test('workspace status condition is available only for an email change event', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      mailboxTagCatalog: [
        { tag: 'Confirmed replacement', color: '#123456', createdAt: Date.now() },
      ],
    })
  );
  await page.goto(extensionUrl(extensionId, 'app.html'));
  await expect(page.locator('#email-button-demo-seed-1')).toBeVisible();
  await page.locator('[data-sidebar-destination="organize"]').press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await dialog.getByRole('tab', { name: /^Tags/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Workspace email change', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Match', exact: true }).click();
  await page.getByRole('option', { name: 'Workspace change status', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Value', exact: true }).click();
  await page.getByRole('option', { name: 'Confirmed', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'addressTagRules'))
    .toMatchObject([
      {
        trigger: 'workspace.changed',
        field: 'workspaceStatus',
        terms: 'confirmed',
      },
    ]);
});

test('mailbox rules save a workspace status inside a condition group', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('button', { name: 'Add condition group', exact: true }).click();
  await editor.getByRole('button', { name: 'Workspace change status', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await editor.getByRole('combobox', { name: 'Workspace change status' }).click();
  await page.getByRole('option', { name: 'Prepared', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Migration');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        conditionTree: { join: 'all', children: [{ kind: 'workspaceStatus', status: 'prepared' }] },
      },
    ]);
});

test('message update rules edit conditions and their preview evidence at 360px', async ({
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
  await page.getByRole('option', { name: 'Message updated', exact: true }).click();
  await editor.getByRole('button', { name: 'Add condition group', exact: true }).click();
  await editor.getByRole('button', { name: 'Message change', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await editor.getByRole('combobox', { name: 'Message change', exact: true }).click();
  await page.getByRole('option', { name: 'Body changed', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Event value to test' }).click();
  await page.getByRole('option', { name: 'Body changed', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Body edits');
  await editor.getByText('Local records', { exact: true }).click();
  await editor.getByRole('textbox', { name: 'Activity entry' }).fill('Invoice changed');
  await editor.getByRole('textbox', { name: 'Toast message' }).fill('Review the change');
  await editor
    .getByRole('group', { name: 'Background action order' })
    .getByRole('listitem')
    .filter({ hasText: 'Toast message' })
    .getByRole('button', { name: 'Move up' })
    .click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        trigger: 'mail.updated',
        conditionTree: { children: [{ kind: 'mailChange', change: 'body' }] },
        activityText: 'Invoice changed',
        toastText: 'Review the change',
        effectOrder: ['toastText', 'activityText'],
      },
    ]);
});

test('gallery 53 previews a duplicate from an archived inbox and saves the rule at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(async () => {
    const { addresses } = (await chrome.storage.local.get('addresses')) as {
      addresses: { id: string; address: string; accountStatus: string }[];
    };
    const [active] = addresses;
    const archive = {
      ...active,
      id: 'gallery-archived',
      address: 'older@example.test',
      accountStatus: 'archived',
    };
    const now = Date.now();
    const receipt = {
      id: 'receipt',
      subject: 'Gallery receipt',
      from: 'billing@example.test',
      received_at: now,
    };
    await chrome.storage.session.set({ automationActiveTab: 'mailbox' });
    await chrome.storage.local.set({
      addresses: [active, archive],
      emailStorageAddressIndex: { [active.id]: active.address, [archive.id]: archive.address },
      [`storedEmailsByAddress_${active.id}`]: [
        receipt,
        {
          ...receipt,
          id: 'other-sender',
          from: 'other@example.test',
        },
      ],
      [`archivedEmailsByAddress_${archive.id}`]: [
        { ...receipt, id: 'earlier', received_at: now - 50_000 },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('button', { name: 'Add condition group', exact: true }).click();
  await editor.getByRole('button', { name: 'Message property', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await editor.getByRole('combobox', { name: 'Message property', exact: true }).click();
  await page
    .getByRole('option', {
      name: 'Earlier message with the same sender and subject',
      exact: true,
    })
    .click();
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Duplicate');
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(editor.getByText('Matches 1 message', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        label: 'Duplicate',
        conditionTree: { children: [{ kind: 'fact', fact: 'duplicate' }] },
      },
    ]);
});

test('incoming rules save workspace notes, Activity entries, and toast messages at popup width', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Match text' }).fill('invoice');
  await editor.getByText('Local records', { exact: true }).click();
  await editor.getByRole('textbox', { name: 'Workspace note website' }).fill('shop.example.com');
  await editor.getByRole('textbox', { name: 'Append to workspace note' }).fill('Invoice received');
  await editor.getByRole('textbox', { name: 'Activity entry' }).fill('Invoice on {date}');
  await editor.getByRole('textbox', { name: 'Toast message' }).fill('Check the invoice');
  await editor.getByRole('checkbox', { name: 'Show as a warning' }).check();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        workspaceNote: { host: 'shop.example.com', template: 'Invoice received' },
        activityText: 'Invoice on {date}',
        toastText: 'Check the invoice',
        toastMode: 'warning',
      },
    ]);
});
