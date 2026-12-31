/** Ported from the Playwright specs automation-actions and mailbox-rule-label-preview. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { API, button, equals, kit, noOverflow, until, WAIT } from './g4-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
const { stored, rules } = kit(() => ext);
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const DIALOG = '[role="dialog"]';
const inDialog = (name: string | RegExp) => button(name, DIALOG);
const field = (label: string): PageTarget => ({ label, exact: true, within: DIALOG });
const option = (name: string): PageTarget => ({ role: 'option', name, exact: true });

async function choose(page: TestExtensionPage, combobox: string, value: string) {
  await page.click({ role: 'combobox', name: combobox, exact: true, within: DIALOG }, WAIT);
  await page.click(option(value), WAIT);
}

async function automation(settings: object = {}, height = 640) {
  const page = await open(ext, 'popup.html', { height, settings });
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await page.goto('popup.html?view=automation');
  return page;
}

async function addRule(page: TestExtensionPage) {
  await page.click(button('Add rule'), WAIT);
  await page.expect(DIALOG, WAIT).toBeVisible();
}

const firstRule = async (expected: object) => {
  const found = await until(rules, (list) => list.length > 0);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject(expected);
};

const moveUp = (item: string): PageTarget =>
  button('Move up', { css: '[role="dialog"] li', hasText: item });

test(`${BROWSER}: the popup editor can place an EML export before a label`, async () => {
  const page = await automation();
  await addRule(page);
  await page.fill(field('Match text'), 'invoice');
  await page.fill(field('Label (optional)'), 'Recorded');
  await page.fill(field('EML export folder'), 'invoices');
  await page.fill(field('Maximum matches per hour'), '2');
  await page.check(field('Once per UTC day'));
  await page.click(moveUp('EML export folder'));
  await page.check(field('Stop later background actions on error'));
  await page.click(inDialog('Add rule'));
  await firstRule({
    exportFolder: 'invoices',
    label: 'Recorded',
    effectOrder: ['export', 'label'],
    stopOnError: true,
    maxPerHour: 2,
    oncePer: 'day',
  });
  await page.close();
});

test(`${BROWSER}: incoming rules save archive, star and a reviewed workflow at 360px`, async () => {
  const page = await automation({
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
  await addRule(page);
  await page.fill(field('Match text'), 'receipt');
  await page.click({ role: 'combobox', name: 'Message disposition', exact: true }, WAIT);
  await page.expect(option('Archive the message'), WAIT).toBeVisible();
  await page.expect(option('Move message to Bin')).toHaveCount(0);
  await page.click(option('Archive the message'));
  await choose(page, 'Star state', 'Star');
  await choose(page, 'Queue a workflow for review', 'Review receipt');
  await noOverflow(page, 360);
  await page.click(inDialog('Add rule'));
  await firstRule({ messageState: 'archive', starred: 'star', workflowId: 'review-receipt' });
  await page.close();
});

test(`${BROWSER}: the workspace status condition belongs to the email change event`, async () => {
  const page = await open(ext, 'app.html', {
    width: 1200,
    height: 840,
    settings: {
      mailboxTagCatalog: [{ tag: 'Confirmed replacement', color: '#123456', createdAt: 1 }],
    },
  });
  await page.expect('#email-button-demo-seed-1', WAIT).toBeVisible();
  await page.click('[data-sidebar-destination="organize"]');
  const dialog = { role: 'dialog', name: 'Organize', exact: true };
  await page.click({ role: 'tab', name: /^Tags/, within: dialog }, WAIT);
  await page.click(button('Add rule', dialog), WAIT);
  await choose(page, 'Trigger', 'Workspace email change');
  await choose(page, 'Match', 'Workspace change status');
  await choose(page, 'Value', 'Confirmed');
  await page.click(button('Save', dialog));
  const found = await until(
    () => rules('addressTagRules'),
    (list) => list.length > 0
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({
    trigger: 'workspace.changed',
    field: 'workspaceStatus',
    terms: 'confirmed',
  });
  await page.close();
});

const removeFirst = (page: TestExtensionPage) =>
  page.click({ role: 'button', name: 'Remove', exact: true, within: DIALOG, nth: 0 });

test(`${BROWSER}: a mailbox rule saves a workspace status inside a condition group`, async () => {
  const page = await automation({}, 680);
  await addRule(page);
  await page.click(inDialog('Add condition group'));
  await page.click(inDialog('Workspace change status'));
  await removeFirst(page);
  await page.click({ role: 'combobox', name: 'Workspace change status', within: DIALOG });
  await page.click(option('Prepared'), WAIT);
  await page.fill(field('Label (optional)'), 'Migration');
  await page.click(inDialog('Add rule'));
  await firstRule({
    conditionTree: { join: 'all', children: [{ kind: 'workspaceStatus', status: 'prepared' }] },
  });
  await page.close();
});

test(`${BROWSER}: message update rules edit conditions and preview evidence at 360px`, async () => {
  const page = await automation({}, 680);
  await addRule(page);
  await choose(page, 'Trigger', 'Message updated');
  await page.click(inDialog('Add condition group'));
  await page.click(inDialog('Message change'));
  await removeFirst(page);
  await choose(page, 'Message change', 'Body changed');
  await page.click({ role: 'combobox', name: 'Event value to test', within: DIALOG });
  await page.click(option('Body changed'), WAIT);
  await page.fill(field('Label (optional)'), 'Body edits');
  await page.click({ text: 'Local records', exact: true, within: DIALOG });
  await page.fill(field('Activity entry'), 'Invoice changed');
  await page.fill(field('Toast message'), 'Review the change');
  await page.click(moveUp('Toast message'));
  await noOverflow(page, 360);
  await page.click(inDialog('Add rule'));
  await firstRule({
    trigger: 'mail.updated',
    conditionTree: { children: [{ kind: 'mailChange', change: 'body' }] },
    activityText: 'Invoice changed',
    toastText: 'Review the change',
    effectOrder: ['toastText', 'activityText'],
  });
  await page.close();
});

test(`${BROWSER}: a duplicate from an archived inbox is previewed and saved at 360px`, async () => {
  const page = await open(ext, 'popup.html', { height: 680 });
  const [active] = await stored<{ id: string; address: string }[]>('addresses');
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
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await ext.storage.set({
    addresses: [active, archive],
    emailStorageAddressIndex: { [active.id]: active.address, [archive.id]: archive.address },
    [`storedEmailsByAddress_${active.id}`]: [
      receipt,
      { ...receipt, id: 'other-sender', from: 'other@example.test' },
    ],
    [`archivedEmailsByAddress_${archive.id}`]: [
      { ...receipt, id: 'earlier', received_at: now - 50_000 },
    ],
  });
  await page.goto('popup.html?view=automation');
  await addRule(page);
  await page.click(inDialog('Add condition group'));
  await page.click(inDialog('Message property'));
  await removeFirst(page);
  await choose(page, 'Message property', 'Earlier message with the same sender and subject');
  await page.fill(field('Label (optional)'), 'Duplicate');
  await page.click(inDialog('Test rule'));
  await page.expect({ text: 'Matches 1 message', exact: true }, WAIT).toBeVisible();
  await noOverflow(page, 360);
  await page.click(inDialog('Add rule'));
  await firstRule({
    label: 'Duplicate',
    conditionTree: { children: [{ kind: 'fact', fact: 'duplicate' }] },
  });
  await page.close();
});

test(`${BROWSER}: rules save workspace notes, Activity entries and toasts at popup width`, async () => {
  const page = await automation();
  await addRule(page);
  await page.fill(field('Match text'), 'invoice');
  await page.click({ text: 'Local records', exact: true, within: DIALOG });
  await page.fill(field('Workspace note website'), 'shop.example.com');
  await page.fill(field('Append to workspace note'), 'Invoice received');
  await page.fill(field('Activity entry'), 'Invoice on {date}');
  await page.fill(field('Toast message'), 'Check the invoice');
  await page.check(field('Show as a warning'));
  await page.click(inDialog('Add rule'));
  await firstRule({
    workspaceNote: { host: 'shop.example.com', template: 'Invoice received' },
    activityText: 'Invoice on {date}',
    toastText: 'Check the invoice',
    toastMode: 'warning',
  });
  await page.close();
});

test(`${BROWSER}: a typed rule previews, removes and restores a stored label`, async () => {
  const key = 'demo.user@example.com_demo-seed-1';
  const now = Date.now();
  const page = await automation({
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
    emailLabels: { [key]: ['Review', 'Keep'] },
  });
  const row = '#rule-row-remove-review';
  await page.expect(row, WAIT).toContainText('Sender domain equals');
  await page.click({ role: 'button', name: /Apply to stored mail/, within: row });
  const preview = { role: 'dialog', name: /Apply to stored mail/ };
  const labels = async () => (await stored<Record<string, string[]>>('emailLabels'))?.[key];
  await page
    .expect({ text: 'Messages with label changes: 1', within: preview }, WAIT)
    .toBeVisible();
  await page.expect({ text: 'Review, Keep → Keep', exact: true, within: preview }).toBeVisible();
  expect(await labels()).toEqual(['Review', 'Keep']);
  await page.click(button('Apply', preview));
  await equals(labels, ['Keep']);
  await page.click(button('Undo'), WAIT);
  await equals(labels, ['Review', 'Keep']);
  await page.close();
});

test(`${BROWSER}: a stop-only rule is previewed, saved and stops after the first read`, async () => {
  const page = await automation();
  await addRule(page);
  await choose(page, 'Trigger', 'When mail is marked as read');
  await page.fill(field('Match text'), 'github.com');
  await page.expect({ label: /snooze/i, css: 'input', within: DIALOG }).toHaveValue('');
  await page.check(field('Stop after the first run'));
  await page.click(inDialog('Test rule'));
  await page.expect({ text: 'Actions for future matches', within: DIALOG }, WAIT).toBeVisible();
  expect(await rules()).toEqual([]);
  await page.click(inDialog('Add rule'));
  await firstRule({ trigger: 'mail.read', disableAfterRun: true });
  await page.goto('popup.html?view=mailbox');
  await page.click('#email-button-demo-seed-1', WAIT);
  await equals(
    async () =>
      (await stored<[string, { until?: number | null }][]>('automationRuleControls'))?.[0]?.[1]
        ?.until,
    null
  );
  await page.goto('popup.html?view=automation');
  await page
    .expect({ text: 'Stopped after running. Edit the rule to re-enable it.' }, WAIT)
    .toBeVisible();
  await page.close();
});

test(`${BROWSER}: an event-only threshold preview shows its blocker and records nothing`, async () => {
  const page = await automation();
  await addRule(page);
  await choose(page, 'Trigger', 'Mailbox threshold reached');
  await page.fill(field('Matching messages in one hour'), '2');
  await page.fill(field('Match text'), 'github.com');
  await page.fill(field('Label (optional)'), 'Threshold preview');
  const read = () =>
    page.evaluate(
      `${API}.storage.local.get(['automationRules_v1','emailLabels','automationReadJournal','automationThresholdCounters'])`
    );
  const before = await read();
  await page.click(inDialog('Test rule'));
  await page
    .expect({ text: 'The next event would not cross the threshold.', nth: 0 }, WAIT)
    .toBeVisible();
  await page.expect({ text: 'Current count 0 · threshold 2', exact: true, nth: 0 }).toBeVisible();
  expect(await read()).toEqual(before);
  await page.close();
});

test(`${BROWSER}: scheduled actions are previewed and saved with a scoped inbox`, async () => {
  const page = await automation();
  await addRule(page);
  await choose(page, 'Trigger', 'Recurring schedule');
  await choose(page, 'Inbox to scan', 'demo.user@example.com');
  await page.fill(field('Match text'), 'github.com');
  await page.check(field('Send a summary notification after the scheduled run'));
  await page.fill(field('Remove archived mail older than (days)'), '21');
  await page
    .expect({ text: /Qualifying archived or promotional mail is removed permanently\./ })
    .toBeVisible();
  await page.click(inDialog('Test rule'));
  await page.expect({ text: /Deferred\. Next check at/, nth: 0 }, WAIT).toBeVisible();
  expect((await stored('automationRuleEffects')) ?? []).toEqual([]);
  await page.click(inDialog('Add rule'));
  await firstRule({
    trigger: 'schedule.cron',
    schedule: { addressId: 'demo-inbox-1' },
    scheduledSummary: true,
    scheduledCleanup: 21,
  });
  await page.close();
});

test(`${BROWSER}: delivery actions persist and a search link opens the mailbox filter`, async () => {
  const page = await automation({
    savedSearchFilters: [{ id: 'only-github', name: 'GitHub receipts', searchQuery: 'github.com' }],
  });
  await addRule(page);
  await page.fill(field('Match text'), 'github.com');
  await page.fill(field('Digest window (minutes)'), '45');
  await page.fill(field('EML export folder'), 'auth');
  await choose(page, 'Open saved filter', 'GitHub receipts');
  await choose(page, 'Action to condition', 'EML export folder');
  await page.check(field('Unless'));
  await page.fill(field('Must contain'), 'sensitive');
  await page.click(inDialog('Add rule'));
  await firstRule({
    digestMinutes: 45,
    exportFolder: 'auth',
    openSavedSearchId: 'only-github',
    actionGuards: {
      exportFolder: { unless: { children: [{ field: 'subject', text: 'sensitive' }] } },
    },
  });
  await page.goto('app.html?automationSearch=only-github');
  await page.expect({ css: 'p', hasText: /^Loaded filter: GitHub receipts$/ }, WAIT).toBeVisible();
  await page.close();
});
