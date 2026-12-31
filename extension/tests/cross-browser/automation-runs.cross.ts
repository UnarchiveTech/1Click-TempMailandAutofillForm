/** Ported from the Playwright spec automation-read-trigger. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const wait = { timeoutMs: 10_000 };
const KEY = 'demo.user@example.com_demo-seed-1';

/** Waits until what `read` gives looks like `matcher` says. */
async function eventually(read: () => Promise<unknown>, matcher: (value: unknown) => void) {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const value = await read();
    try {
      matcher(value);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(100);
    }
  }
}

const labels = async () =>
  ((await ext.storage.get('emailLabels')).emailLabels as Record<string, string[]> | undefined)?.[
    KEY
  ];

const history: PageTarget = { css: 'details', hasText: 'Automation runs' };

async function openHistory(page: TestExtensionPage) {
  await page.click({ css: 'summary', within: history });
}

const rule = (id: string, extra: object) => ({
  id,
  name: id,
  enabled: true,
  field: 'senderDomain',
  contains: 'github.com',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...extra,
});

test(`${BROWSER}: Activity reports immediate action outcomes without a retry button`, async () => {
  const page = await open(ext, 'popup.html?view=analytics', {
    height: 640,
    settings: {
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
    },
  });
  await openHistory(page);
  const run: PageTarget = { css: 'li', hasText: 'When mail arrives', within: history };
  await page.expect({ css: 'dd', within: run }, wait).toHaveCount(3);
  for (const [index, value] of ['3', '1', '1'].entries()) {
    await page.expect({ css: 'dd', within: run, nth: index }, wait).toHaveText(value);
  }
  await page
    .expect({ role: 'button', name: 'Retry', exact: true, within: run }, wait)
    .toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: read, unread, and star transitions run their own durable label rules`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      mailboxRules: [
        rule('read-rule', { trigger: 'mail.read', label: 'Reviewed' }),
        rule('unread-rule', { trigger: 'mail.unread', label: 'Unread again' }),
        rule('star-rule', { trigger: 'mail.starred', label: 'Favorite' }),
      ],
    },
  });
  await page.click('#email-button-demo-seed-1');
  const result = async () => {
    const stored = await ext.storage.get(['readEmails', 'emailLabels', 'automationReadJournal']);
    return {
      read: (stored.readEmails as Record<string, boolean> | undefined)?.[KEY],
      labels: (stored.emailLabels as Record<string, string[]> | undefined)?.[KEY],
      pending: (stored.automationReadJournal as unknown[] | undefined)?.length,
    };
  };
  await eventually(result, (value) =>
    expect(value).toEqual({ read: true, labels: ['Reviewed'], pending: 0 })
  );
  await page.click('#button-star-message');
  await eventually(result, (value) =>
    expect(value).toEqual({ read: true, labels: ['Reviewed', 'Favorite'], pending: 0 })
  );
  await page.click('#button-mark-unread');
  await eventually(result, (value) =>
    expect(value).toEqual({
      read: undefined,
      labels: ['Reviewed', 'Favorite', 'Unread again'],
      pending: 0,
    })
  );
  await page.close();
});

test(`${BROWSER}: a recurring rule applies its nested condition and offers a workflow review in the popup`, async () => {
  const [inbox] = demoSeedStorage().addresses;
  const now = Date.now();
  const page = await open(ext, 'popup.html', { height: 640 });
  await ext.storage.set({ automationActiveTab: 'mailbox' }, 'session');
  await ext.storage.set({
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
        schedule: {
          addressId: inbox.id,
          utcTime: new Date(now - 60_000).toISOString().slice(11, 16),
        },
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
  await eventually(labels, (value) => expect(value).toEqual(['Due today']));
  await page.goto('popup.html?view=automation');
  await page.expect('#rule-row-scheduled-rule', wait).toContainText('Recurring schedule');
  await page.click({ role: 'button', name: 'Review workflow', exact: true, nth: 'first' });
  await page.expect({ role: 'dialog', name: 'Account workflows' }, wait).toBeVisible();
  await page.close();
});

test(`${BROWSER}: Activity can undo the latest intact automation run in the popup`, async () => {
  const page = await open(ext, 'popup.html', {
    height: 640,
    settings: {
      mailboxRules: [
        rule('undo-activity', {
          name: 'Activity rule',
          trigger: 'mail.read',
          label: 'Activity label',
          addressTag: 'Activity inbox tag',
        }),
      ],
    },
  });
  await page.click('#email-button-demo-seed-1');
  const tags = async () => {
    const { addresses } = await ext.storage.get('addresses');
    return (
      (addresses as { address: string; tags?: object[] }[]).find(
        (address) => address.address === 'demo.user@example.com'
      )?.tags ?? []
    );
  };
  const currentLabels = async () => (await labels()) ?? [];
  await eventually(currentLabels, (value) => expect(value).toEqual(['Activity label']));
  await eventually(tags, (value) => expect(value).toMatchObject([{ name: 'Activity inbox tag' }]));
  await page.goto('popup.html?view=analytics');
  await openHistory(page);
  const text = (value: string): PageTarget => ({ text: value, exact: true, within: history });
  await page.expect(text('Run completed'), wait).toBeVisible();
  await page.expect(text('When mail is marked as read'), wait).toBeVisible();
  const planned = `[...document.querySelectorAll('details dt')]
    .find((dt) => dt.textContent.includes('Actions planned'))?.nextElementSibling.textContent.trim()`;
  await eventually(
    () => page.evaluate(planned),
    (value) => expect(value).toBe('2')
  );
  await page.click({ role: 'button', name: 'Undo', exact: true, within: history });
  await page.expect(text('Run undone'), wait).toBeVisible();
  await eventually(currentLabels, (value) => expect(value).toEqual([]));
  await eventually(tags, (value) => expect(value).toEqual([]));
  await page.close();
});

test(`${BROWSER}: quiet hours can be saved and reopened at popup width`, async () => {
  const page = await open(ext, 'popup.html?view=automation', { height: 640 });
  const policy: PageTarget = {
    css: 'details',
    hasText: 'Quiet hours for rules and mail alerts (UTC)',
  };
  const field = (name: string): PageTarget => ({
    role: 'textbox',
    name,
    exact: true,
    within: policy,
  });
  await page.click({ css: 'summary', within: policy });
  await page.fill(field('Active from (UTC)'), '22:00');
  await page.fill(field('Active until (UTC)'), '07:00');
  await page.click({ role: 'button', name: 'Save', exact: true, within: policy });
  await eventually(
    async () => (await ext.storage.get('automationQuietHours')).automationQuietHours,
    (value) => expect(value).toEqual({ from: '22:00', until: '07:00' })
  );
  await page.goto('popup.html?view=automation');
  await page.click({ css: 'summary', within: policy });
  await page.expect(field('Active from (UTC)'), wait).toHaveValue('22:00');
  await page.close();
});
