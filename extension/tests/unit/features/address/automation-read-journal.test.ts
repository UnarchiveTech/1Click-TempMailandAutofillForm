import { afterAll, afterEach, beforeEach, expect, mock, setSystemTime, test } from 'bun:test';
import type { Address, Email } from '@/utils/types.js';

const storage: Record<string, unknown> = {};
let rejectCommit = false;
let rejectIntakeFinish = false;
let rejectBeforeIntakeAction: string | undefined;
let rejectAfterIntakeAction: string | undefined;
let rejectEffectAcknowledgement = false;
let rejectBudget = false;
let rejectArchiveAcknowledgement = false;
let rejectHistoryRead = false;
let failAutomaticBackup = false;
let failForwardDraft = false;
let automaticBackups = 0;
const summaryNotifications: { id: string; message: string }[] = [];
const downloads: { url: string; filename: string }[] = [];
const labelsWhenDownloading: unknown[] = [];
let failDownload = false;
const openedSearches: { url: string; active: boolean }[] = [];
const deliveredToasts: unknown[] = [];
const storedBatches: Record<string, unknown>[] = [];
const alarmHandlers: ((alarm: { name: string }) => Promise<void>)[] = [];
// These cases exercise several real mailbox writes with asynchronous record
// hashing. Keep the normal Bun deadline for the in-memory rule tests.
const MAILBOX_TRANSACTION_TIMEOUT_MS = 15_000;
const local = {
  get: async (keys: string | string[]) => {
    const requested = typeof keys === 'string' ? [keys] : keys;
    if (rejectHistoryRead && requested.includes('emailStorageAddressIndex'))
      throw new Error('history unavailable');
    return Object.fromEntries(requested.map((key) => [key, structuredClone(storage[key])]));
  },
  remove: async (keys: string | string[]) => {
    for (const key of typeof keys === 'string' ? [keys] : keys) delete storage[key];
  },
  set: async (patch: Record<string, unknown>) => {
    const next = patch.automationReadJournal;
    const before = storage.automationReadJournal;
    if (Array.isArray(next) && Array.isArray(before)) {
      if (
        rejectBeforeIntakeAction &&
        next.some(
          (event) =>
            event.intake?.cursor?.pending?.endsWith(rejectBeforeIntakeAction) ||
            (('emailLabels' in patch || 'addresses' in patch) &&
              Object.keys(event.intake?.cursor?.steps ?? {}).some((step) =>
                step.endsWith(rejectBeforeIntakeAction ?? '')
              ))
        )
      )
        throw new Error('extension context invalidated');
      if (
        rejectAfterIntakeAction &&
        before.some((event) => event.intake?.cursor?.pending?.endsWith(rejectAfterIntakeAction)) &&
        !next.some((event) => event.intake?.cursor?.pending?.endsWith(rejectAfterIntakeAction))
      )
        throw new Error('extension context invalidated');
    }
    if (
      rejectIntakeFinish &&
      Array.isArray(patch.automationReadJournal) &&
      Array.isArray(storage.automationReadJournal) &&
      storage.automationReadJournal.some((event) => event.intake?.claimed) &&
      !patch.automationReadJournal.some((event) => event.intake?.claimed)
    ) {
      throw new Error('extension context invalidated');
    }
    if (
      rejectEffectAcknowledgement &&
      Array.isArray(patch.automationRuleEffects) &&
      Array.isArray(storage.automationRuleEffects) &&
      storage.automationRuleEffects.some(
        (job) =>
          job.attemptState === 'claimed' &&
          !(patch.automationRuleEffects as { id: string }[]).some(({ id }) => id === job.id)
      )
    )
      throw new Error('extension context invalidated');
    if (rejectArchiveAcknowledgement && 'siteRuleArchiveSchedule' in patch)
      throw new Error('extension context invalidated');
    if (rejectBudget && 'automationActionBudget' in patch)
      throw new Error('extension context invalidated');
    if (rejectCommit && 'automationReadJournal' in patch) throw new Error('access denied');
    storedBatches.push(structuredClone(patch));
    Object.assign(storage, structuredClone(patch));
  },
};
mock.module('wxt/browser', () => ({
  browser: {
    storage: { local },
    alarms: {
      get: async () => undefined,
      create: async () => {},
      clear: async () => true,
      onAlarm: {
        addListener: (handler: (alarm: { name: string }) => Promise<void>) =>
          alarmHandlers.push(handler),
      },
    },
    runtime: {
      getURL: (path: string) => `chrome-extension://test${path}`,
      sendMessage: async (message: unknown) => {
        deliveredToasts.push(message);
        return true;
      },
    },
    downloads: {
      download: async (options: { url: string; filename: string }) => {
        labelsWhenDownloading.push(structuredClone(storage.emailLabels));
        if (failDownload) throw new Error('download rejected');
        return downloads.push(options);
      },
    },
    tabs: {
      query: async () => openedSearches,
      create: async (options: { url: string; active: boolean }) => {
        if (failForwardDraft && options.url.startsWith('mailto:'))
          throw new Error('draft unavailable');
        return openedSearches.push(options);
      },
    },
    notifications: {
      create: async (id: string, options: { message: string }) => {
        summaryNotifications.push({ id, message: options.message });
        return id;
      },
    },
  },
}));
mock.module('@/features/backup/webdav-sync.js', () => ({
  runAutoWebDAVBackup: async () => {
    automaticBackups++;
    return { success: !failAutomaticBackup };
  },
}));
afterAll(() => mock.restore());

const { commitReadOperations, drainReadJournal, READ_JOURNAL_KEY } =
  await import('@/features/automation/mail-state-journal.js');
const { applyMailboxRulesToNewMessages, ruleMatchesMessage, upsertMailboxRule } =
  await import('@/features/address/mailbox-rules.js');
const { storedEmailsByAddressKey, updateEmailLabelsMap } =
  await import('@/utils/storage/storage-keys.js');

const inbox = {
  id: 'mailbox-1',
  address: 'one@example.test',
  provider: 'guerrilla',
  createdAt: 100,
  expiresAt: 10_000,
} as Address;
const other = { ...inbox, id: 'mailbox-2', address: 'two@example.test' };
const message = {
  id: 'provider-id',
  from: 'sender@example.com',
  subject: 'Invoice',
  received_at: 1000,
} as Email;
const key = `${inbox.address}_${message.id}`;
const read = { emailId: message.id, casings: [inbox.address], read: true };
const makeRule = () =>
  upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Receipts',
  });

/** Holds the clock mid-minute so a per-minute budget bucket cannot roll over. */
const pinMinute = () => setSystemTime(new Date('2026-11-24T08:00:30Z'));
afterEach(() => {
  setSystemTime();
});

beforeEach(() => {
  for (const key of Object.keys(storage)) delete storage[key];
  rejectCommit = false;
  rejectIntakeFinish = false;
  rejectBeforeIntakeAction = undefined;
  rejectAfterIntakeAction = undefined;
  rejectEffectAcknowledgement = false;
  rejectBudget = false;
  rejectArchiveAcknowledgement = false;
  rejectHistoryRead = false;
  failAutomaticBackup = false;
  failForwardDraft = false;
  automaticBackups = 0;
  summaryNotifications.length = 0;
  downloads.length = 0;
  labelsWhenDownloading.length = 0;
  failDownload = false;
  openedSearches.length = 0;
  deliveredToasts.length = 0;
  storedBatches.length = 0;
  storage.featureMode = { mode: 'extended' };
  storage.addresses = [inbox, other];
  storage.emailStorageAddressIndex = { [inbox.id]: inbox.address, [other.id]: other.address };
  storage[storedEmailsByAddressKey(inbox.id)] = [message];
  storage[storedEmailsByAddressKey(other.id)] = [message];
});

test('message labels, stars, and thread size use the same mailbox scope in preview and execution', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  storage.emailLabels = { [key]: ['Review'] };
  storage.starredEmails = [key];
  storage[storedEmailsByAddressKey(inbox.id)] = [message, { ...message, id: 'same-thread' }];
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    field: 'subject',
    contains: 'invoice',
    label: 'Receipts',
    conditionTree: {
      join: 'all',
      children: [
        { field: 'messageLabel', text: 'Review', operator: 'equals' },
        { kind: 'fact', fact: 'starred' },
        { kind: 'metric', field: 'threadSize', compare: 'equals', count: 2 },
      ],
    },
  });
  const preview = await previewMailboxDraft(rule, [rule]);
  expect(preview.matches).toBe(1);
  expect(preview.samples[0]?.labelDiff).toEqual([['Review'], ['Review', 'Receipts']]);
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Review', 'Receipts'] });
});

test('a permanently closed rule does not keep waking the durable journal', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    field: 'subject',
    contains: 'invoice',
    label: 'Receipts',
    activeWindow: { from: '09:00', until: '17:00', endsOn: '2000-01-01' },
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect(storage.emailLabels).toBeUndefined();
});

test('action guards gate individual actions in draft preview and execution', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Receipts',
    exportFolder: 'receipts',
    actionGuards: {
      label: {
        if: { join: 'all', children: [{ field: 'senderEmail', text: 'sender@example.com' }] },
      },
      exportFolder: { unless: { join: 'all', children: [{ field: 'subject', text: 'invoice' }] } },
    },
  });
  const preview = await previewMailboxDraft(rule, [rule]);
  expect(preview.samples[0]?.labelDiff).toEqual([[], ['Receipts']]);
  expect(preview.samples[0]?.receipt).not.toContain('export');
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Receipts'] });
  expect(storage.automationRuleEffects).toBeUndefined();
});

test('address guard conditions apply independently to tags and local inbox changes', async () => {
  const { applyAddressTagRules, previewAddressTagRule } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Invoices',
    color: '#123456',
    terms: 'example.test',
    pinned: true,
    actionGuards: { tag: { unless: 'one@' }, pinned: { if: 'one@' } },
  };
  expect(applyAddressTagRules(inbox, [rule])).toMatchObject({ pinned: true });
  expect(applyAddressTagRules(inbox, [rule]).tags).toBeUndefined();
  expect(applyAddressTagRules(other, [rule])).toMatchObject({ tags: [{ name: 'Invoices' }] });
  expect(applyAddressTagRules(other, [rule]).pinned).toBeUndefined();
  expect((await previewAddressTagRule(rule, false, false)).samples).toEqual([
    expect.objectContaining({ address: inbox.address, pinned: true, tags: undefined }),
    expect.objectContaining({
      address: other.address,
      pinned: undefined,
      tags: [[], ['Invoices']],
    }),
  ]);
});

test('nested address guards agree in preview and execution and disabled rules stay inert', async () => {
  const { applyAddressTagRules, previewAddressTagRule } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Invoices',
    color: '#123456',
    terms: 'example.test',
    pinned: true,
    enabled: false,
    actionGuards: {
      pinned: {
        if: {
          join: 'all' as const,
          children: [
            { join: 'any' as const, children: ['one@', 'three@'] },
            { join: 'none' as const, children: ['two@'] },
          ],
        },
      },
    },
  };
  expect(applyAddressTagRules(inbox, [rule])).toBe(inbox);
  expect(applyAddressTagRules(inbox, [{ ...rule, enabled: true }]).pinned).toBe(true);
  expect(applyAddressTagRules(other, [{ ...rule, enabled: true }]).pinned).toBeUndefined();
  expect(
    (await previewAddressTagRule(rule, false, false)).samples.map(({ pinned }) => pinned)
  ).toEqual([true, undefined]);
});

async function journalArrivals(messages: Email[], holdReceipt = false) {
  const { withIncomingMailJournal } = await import('@/features/automation/mail-state-journal.js');
  const { observeIncomingMail } = await import('@/features/automation/incoming-mail.js');
  await withIncomingMailJournal(async (subscribed, patch) => {
    const arrivals = messages.map((email) => observeIncomingMail(email, subscribed));
    await local.set({
      [storedEmailsByAddressKey(inbox.id)]: arrivals.map((arrival) => arrival.message),
      ...patch(
        inbox.id,
        arrivals.flatMap((arrival) => arrival.events)
      ),
    });
  }, holdReceipt);
}

test('catalog v3 recipe 53 labels repeated threads only for the same sender in the same inbox', async () => {
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  const prior = { ...message, id: 'prior' };
  const repeated = { ...message, id: 'repeated', received_at: 2000 };
  const otherSender = { ...repeated, id: 'other-sender', from: 'different@example.com' };
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    label: 'Duplicate',
    silenceNotifications: true,
    conditionTree: {
      join: 'all',
      children: [{ kind: 'metric', field: 'threadSize', compare: 'greaterThan', count: 1 }],
    },
  });
  await journalArrivals([repeated, otherSender], true);
  const arrivals = storage[storedEmailsByAddressKey(inbox.id)] as Email[];
  await local.set({
    [storedEmailsByAddressKey(inbox.id)]: [prior, ...arrivals],
  });

  const result = await runDurableIncomingMailboxRules(inbox.id, arrivals);

  expect(result?.silencedIds).toEqual(new Set([repeated.id]));
  expect(storage.emailLabels).toEqual({ [`${inbox.address}_${repeated.id}`]: ['Duplicate'] });
});

test.each([44, 53] as const)(
  'catalog v3 recipe %i matches retained sender history in preview and receipt execution',
  async (recipe) => {
    const { runDurableIncomingMailboxRules } =
      await import('@/features/automation/mail-state-journal.js');
    const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
    const { archivedEmailsByAddressKey } = await import('@/utils/storage/storage-keys.js');
    const label = recipe === 44 ? 'Noisy' : 'Duplicate';
    const rule = await upsertMailboxRule({
      contains: '',
      field: 'subject',
      label,
      silenceNotifications: true,
      conditionTree: {
        join: 'all',
        children: [
          recipe === 44
            ? { kind: 'metric', field: 'senderMessagesHour', compare: 'atLeast', count: 5 }
            : { kind: 'fact', fact: 'duplicate' },
        ],
      },
    });
    const receipt = { ...message, id: 'receipt', received_at: 1_800_000_000 };
    const history = Array.from({ length: 4 }, (_, index) => ({
      ...receipt,
      id: `old-${index}`,
      received_at: receipt.received_at - 60 * (index + 1),
    }));
    storage[storedEmailsByAddressKey(other.id)] = [history[0]];
    storage[archivedEmailsByAddressKey(other.id)] = [
      ...history,
      { ...receipt, id: 'deleted', local_deleted: true, received_at: receipt.received_at - 1 },
    ];
    const unrelated = { ...receipt, id: 'unrelated', from: 'different@example.com' };
    await journalArrivals([receipt, unrelated], true);
    const preview = await previewMailboxDraft(rule, [rule]);
    expect(
      preview.samples.some(
        ({ address, labelDiff }) => address === inbox.address && labelDiff?.[1].includes(label)
      )
    ).toBe(true);
    const arrivals = storage[storedEmailsByAddressKey(inbox.id)] as Email[];
    const result = await runDurableIncomingMailboxRules(inbox.id, arrivals);
    expect(result?.silencedIds).toEqual(new Set([receipt.id]));
    expect(storage.emailLabels).toEqual({ [`${inbox.address}_${receipt.id}`]: [label] });
  }
);

test.each([13, 57] as const)(
  'catalog v3 recipe %i archives the classified receipt only after its other actions',
  async (recipe) => {
    const { runDurableIncomingMailboxRules } =
      await import('@/features/automation/mail-state-journal.js');
    const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
    await upsertMailboxRule({
      contains: recipe === 57 ? 'survey' : '',
      field: 'subject',
      ...(recipe === 57
        ? {
            conditionTree: {
              join: 'all' as const,
              children: [{ kind: 'fact' as const, fact: 'newsletter' as const }],
            },
          }
        : {
            messageType: 'coupon' as const,
            label: 'Coupons',
            forwardTo: 'coupons@example.com',
            forwardTemplate: '{sender}',
            effectOrder: ['label', 'forward', 'message'],
            stopOnError: true,
          }),
      messageState: 'archive',
    });
    const matching =
      recipe === 13
        ? { ...message, couponCode: 'WEEKEND' }
        : { ...message, isNewsletter: true, subject: 'Member survey' };
    await journalArrivals([matching, { ...message, id: 'plain', subject: matching.subject }], true);
    await runDurableIncomingMailboxRules(
      inbox.id,
      storage[storedEmailsByAddressKey(inbox.id)] as Email[]
    );
    const retained = await getStoredEmailsForAddress(inbox.id);
    expect(retained.filter((item) => item.local_archived).map(({ id }) => id)).toEqual([
      message.id,
    ]);
    expect(openedSearches).toHaveLength(recipe === 13 ? 1 : 0);
    if (recipe === 13) {
      expect(storage.emailLabels).toEqual({ [key]: ['Coupons'] });
      expect(new URL(openedSearches[0].url).searchParams.get('body')).toContain(
        'sender@example.com'
      );
    }
  }
);

test.each([14, 16] as const)(
  'catalog v3 recipe %i respects its evidence threshold',
  async (recipe) => {
    const { runDurableIncomingMailboxRules } =
      await import('@/features/automation/mail-state-journal.js');
    const isDeal = recipe === 14;
    const label = isDeal ? 'Deals/Hot' : 'Bulk';
    await upsertMailboxRule({
      contains: '',
      field: 'subject',
      label,
      notificationMode: isDeal ? 'notify' : 'silence',
      conditionTree: {
        join: 'all',
        children: [
          { kind: 'fact', fact: isDeal ? 'deal' : 'attachment' },
          isDeal
            ? { kind: 'metric', field: 'dealDiscount', compare: 'atLeast', count: 40 }
            : { kind: 'attachmentCount', compare: 'atLeast', count: 4 },
        ],
      },
    });
    const receipt = (id: string, count: number): Email => ({
      ...message,
      id,
      isDeal,
      ...(isDeal
        ? { dealSummary: { kind: 'percentage' as const, min: count, max: count } }
        : {
            hasAttachment: true,
            attachments: Array.from({ length: count }, (_, index) => ({
              filename: `file-${index}.pdf`,
              mimeType: 'application/pdf',
              partNumber: String(index + 1),
            })) as Email['attachments'],
          }),
    });
    await journalArrivals(
      [receipt(message.id, isDeal ? 40 : 4), receipt('below', isDeal ? 39 : 3)],
      true
    );
    const result = await runDurableIncomingMailboxRules(
      inbox.id,
      storage[storedEmailsByAddressKey(inbox.id)] as Email[]
    );
    expect(result?.notificationPreferences.get(message.id)?.mode).toBe(
      isDeal ? 'notify' : 'silence'
    );
    expect(result?.notificationPreferences.has('below')).toBe(false);
    expect(storage.emailLabels).toEqual({ [key]: [label] });
  }
);

test('catalog v3 recipe 15 labels and exports PDF intake, excluding other attachments', async () => {
  const { drainRuleEffects, runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    messageType: 'attachment',
    conditions: [{ field: 'attachmentType', text: 'application/pdf', operator: 'startsWith' }],
    label: 'Documents',
    exportFolder: 'documents',
  });
  const attachment = (id: string, mimeType: string): Email => ({
    ...message,
    id,
    hasAttachment: true,
    attachments: [{ filename: 'statement', mimeType, partNumber: '2' }] as Email['attachments'],
  });
  await journalArrivals(
    [attachment(message.id, 'application/pdf'), attachment('image', 'image/png')],
    true
  );
  await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  await drainReadJournal();
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
  expect(downloads[0].filename).toMatch(/^1Click\/documents\/.*\.eml$/);
  expect(labelsWhenDownloading).toEqual([{ [key]: ['Documents'] }]);
});

test('catalog v3 recipe 17 applies the first matching security policy', async () => {
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: 'account',
    field: 'subject',
    label: 'Account',
    notificationMode: 'silence',
  });
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    conditions: [{ field: 'subject', operator: 'regex', text: 'password|sign-in|new device' }],
    label: 'Security',
    notificationMode: 'notify',
  });
  await journalArrivals(
    [
      { ...message, subject: 'Account sign-in' },
      { ...message, id: 'routine', subject: 'Account statement' },
    ],
    true
  );
  const result = await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  expect(result?.notificationPreferences.get(message.id)?.mode).toBe('notify');
  expect(result?.silencedIds).toEqual(new Set(['routine']));
  expect(storage.emailLabels).toEqual({
    [key]: ['Security'],
    [`${inbox.address}_routine`]: ['Account'],
  });
});

test('catalog v3 recipe 8 archives only magic links older than the configured message age', async () => {
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const now = Date.UTC(2026, 10, 25, 7);
  const link = { ...message, hasMagicLink: true, received_at: now - 25 * 3_600_000 };
  storage[storedEmailsByAddressKey(inbox.id)] = [
    link,
    { ...link, id: 'fresh', received_at: now - 60_000 },
    { ...link, id: 'plain', hasMagicLink: false },
  ];
  const clock = Date.now;
  Date.now = () => now;
  try {
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      contains: '',
      field: 'subject',
      messageType: 'magicLink',
      messageState: 'archive',
      schedule: { addressId: inbox.id, utcTime: '08:00' },
      conditionTree: {
        join: 'all',
        children: [{ kind: 'age', compare: 'atLeast', minutes: 1441 }],
      },
    });
    Date.now = () => now + 3_600_000;
    const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
    await drainReadJournal();
    await drainRuleEffects();
    const retained = await getStoredEmailsForAddress(inbox.id);
    expect(retained.filter((item) => item.local_archived).map(({ id }) => id)).toEqual([link.id]);
  } finally {
    Date.now = clock;
  }
});

test.each([9, 19] as const)(
  'catalog v3 recipe %i commits receipt archive or star with the cursor and scopes the message to its inbox',
  async (recipe) => {
    const { runDurableIncomingMailboxRules, recoverIncomingMailboxRules } =
      await import('@/features/automation/mail-state-journal.js');
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      label: 'Receipts',
      ...(recipe === 9 ? { messageState: 'archive' } : { starred: 'star' }),
    });
    const step = recipe === 9 ? 'messageState' : 'starred';
    const targetKey = recipe === 9 ? storedEmailsByAddressKey(inbox.id) : 'starredEmails';
    await journalArrivals([message], true);
    rejectIntakeFinish = true;
    await expect(
      runDurableIncomingMailboxRules(
        inbox.id,
        storage[storedEmailsByAddressKey(inbox.id)] as Email[]
      )
    ).rejects.toThrow();
    const commits = () => storedBatches.filter((patch) => targetKey in patch);
    const [committed] = commits().slice(-1);
    expect(committed).toMatchObject({
      [READ_JOURNAL_KEY]: [
        {
          intake: {
            cursor: {
              steps: { [JSON.stringify([rule.id, step])]: 'completed' },
            },
          },
        },
      ],
    });
    rejectIntakeFinish = false;
    const writes = commits().length;
    await recoverIncomingMailboxRules(Date.now());
    expect(commits()).toHaveLength(writes);
    const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
    expect(await getStoredEmailsForAddress(other.id)).toEqual([message]);
    if (recipe === 9)
      expect(await getStoredEmailsForAddress(inbox.id)).toMatchObject([{ local_archived: true }]);
    else expect(storage.starredEmails).toEqual([key]);
  }
);

test('an incoming matching message queues one revision-pinned review without executing the playbook', async () => {
  const { runDurableIncomingMailboxRules, recoverIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  storage.accountWorkspace_v1 = {
    workflows: [
      {
        id: 'review',
        name: 'Review invoice',
        domain: 'example.com',
        identityId: '',
        provider: '',
        steps: ['open_site'],
        updatedAt: 99,
      },
    ],
  };
  await upsertMailboxRule({ contains: 'invoice', field: 'subject', workflowId: 'review' });
  await journalArrivals([message], true);
  rejectIntakeFinish = true;
  await expect(
    runDurableIncomingMailboxRules(inbox.id, storage[storedEmailsByAddressKey(inbox.id)] as Email[])
  ).rejects.toThrow();
  rejectIntakeFinish = false;
  await recoverIncomingMailboxRules(Date.now());
  expect(openedSearches).toEqual([]);
  expect(storage.automationWorkflowReviews).toMatchObject([
    {
      workflowId: 'review',
      addressId: inbox.id,
      emailId: message.id,
      receipt: { address: inbox.address, createdAt: inbox.createdAt, workflowRevision: 99 },
    },
  ]);
});

test('incoming recovery resumes untouched messages and never repeats a claimed side effect', async () => {
  const { runDurableIncomingMailboxRules, recoverIncomingMailboxRules, drainRuleEffects } =
    await import('@/features/automation/mail-state-journal.js');
  const first = { ...message, subject: 'first' };
  const second = { ...message, id: 'second', subject: 'second' };
  await upsertMailboxRule({ contains: 'first', field: 'subject', forwardTo: 'work@example.com' });
  await upsertMailboxRule({
    contains: 'second',
    field: 'subject',
    label: 'Recovered',
    exportFolder: 'receipts',
  });
  await journalArrivals([first, second], true);
  const retained = storage[storedEmailsByAddressKey(inbox.id)] as Email[];
  rejectIntakeFinish = true;
  await expect(runDurableIncomingMailboxRules(inbox.id, retained)).rejects.toThrow();
  expect(openedSearches).toHaveLength(1);
  expect(storage[READ_JOURNAL_KEY]).toMatchObject([
    { emailId: first.id, intake: { claimed: true } },
    { emailId: second.id },
  ]);
  rejectIntakeFinish = false;
  await recoverIncomingMailboxRules(Date.now());
  await recoverIncomingMailboxRules(Date.now());
  expect(openedSearches).toHaveLength(1);
  expect(storage.emailLabels).toEqual({ [`${inbox.address}_second`]: ['Recovered'] });
  await drainReadJournal();
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
});

test('restart recovery ignores an intake event when inbox contents or rule revision change', async () => {
  const { recoverIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  const rule = await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Original',
  });
  await journalArrivals([message], true);
  storage[storedEmailsByAddressKey(inbox.id)] = [
    { ...message, local_automation_content: 'replacement' },
  ];
  await recoverIncomingMailboxRules(Date.now());
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  await journalArrivals([message], true);
  await upsertMailboxRule({ ...rule, label: 'Edited' });
  await recoverIncomingMailboxRules(Date.now());
  expect(storage.emailLabels).toBeUndefined();
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test('receipt restart discards pending actions for a replacement using the same inbox id and address', async () => {
  const { recoverIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Old inbox',
    addressTag: 'Old inbox',
  });
  await journalArrivals([message], true);
  const replacement = { ...inbox, createdAt: inbox.createdAt + 1 };
  storage.addresses = [replacement, other];

  await recoverIncomingMailboxRules(Date.now());

  expect(storage.addresses).toEqual([replacement, other]);
  expect(storage.emailLabels).toBeUndefined();
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test.each(['label', 'addressTag', 'forwardTo'] as const)(
  'ordered intake recovers after a durable step without guessing a lost acknowledgement (%s)',
  async (interruptedAction) => {
    const lostAcknowledgement = interruptedAction === 'forwardTo';
    const { runDurableIncomingMailboxRules, recoverIncomingMailboxRules } =
      await import('@/features/automation/mail-state-journal.js');
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      forwardTo: 'work@example.com',
      label: 'Processed',
      addressTag: 'Bills',
      effectOrder: ['forward', 'label', 'addressTag'],
    });
    await journalArrivals([message], true);
    if (lostAcknowledgement) rejectAfterIntakeAction = '"forwardTo"]';
    else rejectBeforeIntakeAction = `"${interruptedAction}"]`;
    await expect(
      runDurableIncomingMailboxRules(
        inbox.id,
        storage[storedEmailsByAddressKey(inbox.id)] as Email[]
      )
    ).rejects.toThrow();
    expect(openedSearches).toHaveLength(1);
    expect(storage.emailLabels).toEqual(
      interruptedAction === 'addressTag' ? { [key]: ['Processed'] } : undefined
    );
    expect((storage.addresses as Address[])[0].tags).toBeUndefined();
    const budget = structuredClone(storage.automationActionBudget);
    rejectBeforeIntakeAction = undefined;
    rejectAfterIntakeAction = undefined;
    await recoverIncomingMailboxRules(Date.now());
    expect(openedSearches).toHaveLength(1);
    expect(storage.automationActionBudget).toEqual(budget);
    if (lostAcknowledgement) {
      expect(storage.emailLabels).toBeUndefined();
      expect(storage[READ_JOURNAL_KEY]).toMatchObject([
        { intake: { cursor: { pending: JSON.stringify([rule.id, 'forwardTo']) } } },
      ]);
    } else {
      expect(storage.emailLabels).toEqual({ [key]: ['Processed'] });
      const [changed, untouched] = storage.addresses as Address[];
      expect(changed.tags?.map(({ name }) => name)).toEqual(['Bills']);
      expect(untouched.tags).toBeUndefined();
      expect(storedBatches.filter((patch) => 'addresses' in patch)).toMatchObject([
        {
          [READ_JOURNAL_KEY]: [
            {
              intake: {
                cursor: { steps: { [JSON.stringify([rule.id, 'addressTag'])]: 'completed' } },
              },
            },
          ],
        },
      ]);
      expect(storage[READ_JOURNAL_KEY]).toEqual([]);
    }
  }
);

test('queued delivery waits for the incoming run and uses its pre-action conditions', async () => {
  const { completeIncomingMailboxRules, drainRuleEffects } =
    await import('@/features/automation/mail-state-journal.js');
  const { readRuleEffects } = await import('@/features/automation/effects.js');
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Processed',
    exportFolder: 'receipts',
    actionGuards: {
      exportFolder: {
        if: { join: 'all', children: [{ field: 'messageLabel', operator: 'missing', text: '' }] },
      },
    },
  });
  await journalArrivals([message], true);
  await drainReadJournal();
  expect(await readRuleEffects()).toEqual([]);
  const result = await applyMailboxRulesToNewMessages(inbox, [message]);
  expect(storage.emailLabels).toEqual({ [key]: ['Processed'] });
  await completeIncomingMailboxRules(inbox.id, [message], result.receipts);
  await drainReadJournal();
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test('an explicitly ordered export runs before the label and is never replayed by the queue', async () => {
  const { completeIncomingMailboxRules, drainRuleEffects } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Processed',
    exportFolder: 'receipts',
    effectOrder: ['export', 'label'],
    stopOnError: true,
  });
  await journalArrivals([message], true);
  const result = await applyMailboxRulesToNewMessages(inbox, [message]);
  expect(labelsWhenDownloading).toEqual([undefined]);
  expect(storage.emailLabels).toEqual({ [key]: ['Processed'] });
  await completeIncomingMailboxRules(inbox.id, [message], result.receipts);
  await drainReadJournal();
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
});

test('a rejected leading export stops subsequent immediate actions when enabled', async () => {
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Must not apply',
    exportFolder: 'receipts',
    effectOrder: ['export', 'label'],
    stopOnError: true,
  });
  failDownload = true;
  expect((await applyMailboxRulesToNewMessages(inbox, [message])).failedActions).toBe(1);
  expect(storage.emailLabels).toBeUndefined();
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  await drainRuleEffects();
  expect(labelsWhenDownloading).toHaveLength(1);
});

test('address rules receive form type, exact tag changes, and trigger-scoped poll and batch counts', async () => {
  const {
    applyAddressTagRules,
    applySiteAddressAutomation,
    isAddressTagRule,
    manualTagChangeFacts,
  } = await import('@/features/address/address-automation.js');
  const typed = {
    tag: 'Signup',
    color: '#123456',
    trigger: 'autofill.completed',
    field: 'formType',
    terms: 'signup',
  } as const;
  expect(isAddressTagRule(typed)).toBe(true);
  expect(isAddressTagRule({ ...typed, trigger: 'site.visited' })).toBe(true);
  expect(isAddressTagRule({ ...typed, trigger: 'poll.completed' })).toBe(false);
  storage.addressTagRules = [typed];
  await applySiteAddressAutomation('autofill.completed', 'shop.example.com', {
    addressId: inbox.id,
    email: other.address,
    facts: { formType: 'signup' },
  });
  expect(storage.addresses).toEqual([inbox, other]);
  await applySiteAddressAutomation('autofill.completed', 'shop.example.com', {
    addressId: inbox.id,
    email: inbox.address,
    facts: { formType: 'signup' },
  });
  expect(storage.addresses).toMatchObject([{ tags: [{ name: 'Signup' }] }, { id: other.id }]);
  const tagged = { ...inbox, tags: [{ name: 'Old', color: '#123456' }] };
  const delta = manualTagChangeFacts(tagged, inbox);
  const removal = {
    ...typed,
    tag: 'Observed',
    field: 'tagRemoved',
    trigger: 'address.tagChanged',
    terms: 'old',
  } as const;
  expect(
    applyAddressTagRules(
      inbox,
      [removal],
      'address.tagChanged',
      undefined,
      undefined,
      undefined,
      delta
    ).tags
  ).toMatchObject([{ name: 'Observed' }]);
  for (const [trigger, field] of [
    ['poll.completed', 'pollMessageCount'],
    ['batch.completed', 'batchCreated'],
  ] as const) {
    const rule = {
      ...typed,
      trigger,
      field: undefined,
      metric: { field, compare: 'atLeast', count: 2 },
    } as const;
    expect(isAddressTagRule(rule)).toBe(true);
    expect(applyAddressTagRules(inbox, [rule], trigger)).toBe(inbox);
    expect(
      applyAddressTagRules(inbox, [rule], trigger, undefined, undefined, undefined, { [field]: 2 })
        .tags
    ).toMatchObject([{ name: 'Signup' }]);
  }
});

test('incoming rules can record custom Activity and display a warning toast without copying mail text', async () => {
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    activityText: 'Invoice on {date}',
    toastText: 'Check the inbox {subject}',
    toastMode: 'warning',
  });
  await applyMailboxRulesToNewMessages(inbox, [
    { ...message, subject: 'Invoice, private subject' },
  ]);
  expect(storage.activityEvents).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'automation_rule',
        data: expect.objectContaining({ message: 'Invoice on 1970-01-01' }),
      }),
    ])
  );
  expect(deliveredToasts).toEqual([
    { type: 'automationToast', text: 'Check the inbox {subject}', warning: true },
  ]);
});

test('attachment-only updates emit a mail update once and URL rotations alone do not', async () => {
  const { observeIncomingMail } = await import('@/features/automation/incoming-mail.js');
  const subscribed = new Set(['mail.updated' as const]);
  const attachments = [
    {
      filename: 'invoice.pdf',
      mimeType: 'application/pdf',
      downloadUrl: 'https://example.test/first',
    },
  ];
  const update = observeIncomingMail({ ...message, attachments }, subscribed, message);
  expect(update.events).toMatchObject([{ trigger: 'mail.updated', emailId: message.id }]);
  expect(update.message.attachments).toEqual(attachments);
  expect(
    observeIncomingMail(
      {
        ...message,
        attachments: [{ ...attachments[0], downloadUrl: 'https://example.test/next' }],
      },
      subscribed,
      update.message
    ).events
  ).toEqual([]);
});

test('the verification lifetime condition uses advertised link and code deadlines', async () => {
  const { messageMetric } = await import('@/features/automation/fields.js');
  const now = Date.UTC(2026, 10, 25);
  const verification = {
    ...message,
    messageExpiresAt: now + 30 * 60_000,
    magicLinks: [{ url: 'https://example.test/link', expiresAt: now + 5 * 60_000 }],
  } as Email;
  expect(messageMetric(verification, 'verificationMinutes', now)).toBe(5);
  expect(
    messageMetric(
      { ...verification, magicLinks: [], otp: '123456', otpExpiresAt: now - 60_000 },
      'verificationMinutes',
      now
    )
  ).toBe(-1);
  expect(
    messageMetric({ ...verification, magicLinks: [] }, 'verificationMinutes', now)
  ).toBeUndefined();
});

test('stop-on-error and interrupted receipt handoffs do not release queued exports', async () => {
  const { completeIncomingMailboxRules, drainRuleEffects } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    forwardTo: 'work@example.com',
    exportFolder: 'receipts',
    effectOrder: ['forward', 'export'],
    stopOnError: true,
  });
  const otherMessage = { ...message, id: 'interrupted' };
  await journalArrivals([message, otherMessage], true);
  failForwardDraft = true;
  const result = await applyMailboxRulesToNewMessages(inbox, [message]);
  expect(result.failedActions).toBe(1);
  await completeIncomingMailboxRules(inbox.id, [message], result.receipts);
  storage[READ_JOURNAL_KEY] = (storage[READ_JOURNAL_KEY] as { intake?: object }[]).map((event) => ({
    ...event,
    intake: { ...event.intake, claimed: true },
    wakeAt: Date.now() - 1,
  }));
  await drainReadJournal();
  await drainRuleEffects();
  expect(downloads).toEqual([]);
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect((storage.automationRuns as unknown[])[0]).toMatchObject({
    outcome: 'failed',
    eventIds: [],
    triggers: ['mail.received'],
    failedActions: 1,
  });
});

test('gallery 45 labels saved-search matches and opens one forwarding draft', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  storage.savedSearchFilters = [{ id: 'invoice', name: 'Invoices', searchQuery: 'invoice' }];
  await upsertMailboxRule({
    trigger: 'savedSearch.matched',
    savedSearchId: 'invoice',
    contains: '',
    field: 'subject',
    forwardTo: 'accounting@example.com',
    forwardTemplate: 'Review {subject}',
    label: 'Finance',
  });
  await journalArrivals([message, { ...message, id: 'other', subject: 'Newsletter' }]);
  await drainReadJournal();
  await drainRuleEffects();
  await drainRuleEffects();
  expect(openedSearches).toHaveLength(1);
  const draft = new URL(openedSearches[0].url);
  expect(draft.pathname).toBe('accounting@example.com');
  expect(draft.searchParams.get('body')).toContain('Review Invoice');
  expect(storage.emailLabels).toEqual({ [key]: ['Finance'] });
  await journalArrivals([{ ...message, id: 'changed' }]);
  await drainReadJournal();
  storage.savedSearchFilters = [{ id: 'invoice', name: 'Invoices', searchQuery: 'edited' }];
  await drainRuleEffects();
  expect(openedSearches).toHaveLength(1);
  expect(Object.values(storage.mailboxRuleMatchStats as Record<string, unknown>)).toMatchObject([
    { lastEffect: { kind: 'forward', outcome: 'skipped' } },
  ]);
});

test('a saved-search match queues export before the forwarding draft when reordered', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  storage.savedSearchFilters = [{ id: 'invoice', name: 'Invoices', searchQuery: 'invoice' }];
  await upsertMailboxRule({
    trigger: 'savedSearch.matched',
    savedSearchId: 'invoice',
    contains: '',
    field: 'subject',
    forwardTo: 'accounting@example.com',
    exportFolder: 'invoices',
    effectOrder: ['export', 'forward'],
  });
  await journalArrivals([message]);
  await drainReadJournal();
  const jobs = await import('@/features/automation/effects.js').then(({ readRuleEffects }) =>
    readRuleEffects()
  );
  expect(jobs.map(({ kind }) => kind)).toEqual(['export', 'forward']);
  expect(jobs[0]?.sequence).toBeDefined();
  expect(jobs[1]?.sequence).toBe(jobs[0]?.sequence);
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
  expect(openedSearches).toHaveLength(1);
  expect(storage.automationRuleEffects).toEqual([]);
});

test('gallery 40 backs off after three failures in 30 minutes and preserves missing quota', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const { inboxMetrics } = await import('@/features/automation/fields.js');
  const now = Date.now();
  const target = {
    ...inbox,
    providerQuota: { remaining: 0, observedAt: now },
    providerPollFailures: [now - 31 * 60_000, now - 2_000, now - 1_000, now],
  };
  expect(inboxMetrics(target, undefined, () => false, now)).toMatchObject({
    providerQuotaRemaining: 0,
    pollFailures30m: 3,
  });
  expect(
    inboxMetrics(target, undefined, () => false, now + 5 * 60_000).providerQuotaRemaining
  ).toBeUndefined();
  const rule = {
    tag: 'Test',
    terms: '',
    color: '#123456',
    operation: 'keep',
    trigger: 'provider.pollFailed',
    metric: { field: 'pollFailures30m', compare: 'atLeast', count: 3 },
    pollBackoffMinutes: 15,
  } as const;
  expect(
    applyAddressTagRules(target, [rule], 'provider.pollFailed', undefined, now)
      .providerPollBackoffUntil
  ).toBe(now + 15 * 60_000);
  const guarded = { ...rule, actionGuards: { pollBackoffMinutes: { unless: 'one@' } } };
  expect(applyAddressTagRules(target, [guarded], 'provider.pollFailed', undefined, now)).toBe(
    target
  );
});

test('gallery 11 labels newsletters and batches a single notification in the configured digest window', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { readRuleEffects, RULE_EFFECTS_KEY } = await import('@/features/automation/effects.js');
  storage.notificationSettings = { enabled: true };
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    label: 'Reading',
    digestMinutes: 60,
    conditionTree: { join: 'all', children: [{ kind: 'fact', fact: 'newsletter' }] },
  });
  const newsletter = { ...message, isNewsletter: true };
  await journalArrivals(
    [newsletter, { ...newsletter, id: 'second' }, { ...message, id: 'plain' }],
    true
  );
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  await drainReadJournal();
  await drainReadJournal();
  const jobs = await readRuleEffects();
  expect(jobs).toEqual([expect.objectContaining({ kind: 'digest', matched: 2 })]);
  expect(storage.emailLabels).toEqual({
    [key]: ['Reading'],
    [`${inbox.address}_second`]: ['Reading'],
  });
  await drainRuleEffects();
  expect(summaryNotifications).toHaveLength(0);
  storage[RULE_EFFECTS_KEY] = jobs.map((job) => ({ ...job, retryAt: Date.now() - 1 }));
  await drainRuleEffects();
  await drainRuleEffects();
  expect(summaryNotifications.map(({ id }) => id)).toEqual([jobs[0]?.id]);
});

test('automatic EML exports use a scoped filename and skip a Bin message', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  await expect(
    upsertMailboxRule({ contains: 'invoice', field: 'subject', exportFolder: '../bad' })
  ).rejects.toThrow('rule-invalid-match');
  storage.mailboxRules = [
    { id: 'invalid', enabled: true, field: 'subject', contains: 'invoice', exportFolder: '../bad' },
  ];
  const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
  expect(await loadMailboxRules()).toEqual([]);
  await upsertMailboxRule({ contains: 'invoice', field: 'subject', exportFolder: 'receipts' });
  await journalArrivals([
    { ...message, body: 'Résumé' },
    { ...message, id: 'binned' },
  ]);
  await drainReadJournal();
  const bagKey = storedEmailsByAddressKey(inbox.id);
  storage[bagKey] = (storage[bagKey] as Email[]).map((mail) =>
    mail.id === 'binned' ? { ...mail, local_deleted: true } : mail
  );
  await drainRuleEffects();
  await drainRuleEffects();
  expect(downloads).toHaveLength(1);
  expect(downloads[0]?.filename).toMatch(/^1Click\/receipts\/[a-f0-9]{64}\.eml$/);
  const body = Buffer.from(downloads[0]?.url.split(',')[1] ?? '', 'base64').toString('utf8');
  expect(body).toContain('To: one@example.test');
  expect(body).toContain('Résumé');
});

test('saved-search actions resolve the ID at execution and reuse an existing search tab', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  storage.savedSearchFilters = [{ id: 'invoice&from=', name: 'Invoices', searchQuery: 'invoice' }];
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    openSavedSearchId: 'invoice&from=',
  });
  await journalArrivals([message]);
  await drainReadJournal();
  await drainRuleEffects();
  expect(openedSearches).toEqual([
    { url: 'chrome-extension://test/app.html?automationSearch=invoice%26from%3D', active: false },
  ]);
  await journalArrivals([{ ...message, id: 'another' }]);
  await drainReadJournal();
  await drainRuleEffects();
  expect(openedSearches).toHaveLength(1);
  await journalArrivals([{ ...message, id: 'deleted-search' }]);
  await drainReadJournal();
  openedSearches.length = 0;
  delete storage.savedSearchFilters;
  await drainRuleEffects();
  expect(openedSearches).toHaveLength(0);
});

test('the shared inbox metrics feed queued mailbox rules, address rules, and draft previews', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const { previewAddressTagRule } = await import('@/features/address/address-automation.js');
  const now = Date.now();
  storage.addresses = [{ ...inbox, createdAt: now - 3 * 86_400_000 }, other];
  storage[storedEmailsByAddressKey(inbox.id)] = [
    message,
    { ...message, id: 'code', otp: '123456', received_at: now },
  ];
  storage[storedEmailsByAddressKey(other.id)] = [
    message,
    { ...message, id: 'old', otp: '654321', received_at: now - 2 * 86_400_000 },
  ];
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Fresh codes',
    conditionTree: {
      join: 'all',
      children: [
        { kind: 'metric', field: 'ageDays', compare: 'atLeast', count: 2 },
        { kind: 'metric', field: 'unreadCount', compare: 'equals', count: 1 },
        { kind: 'metric', field: 'otpCount24h', compare: 'equals', count: 1 },
      ],
    },
  });
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  const preview = await previewMailboxDraft(rule, [rule], now);
  expect(preview.samples.map(({ address }) => address)).toEqual([inbox.address, inbox.address]);
  const addressPreview = await previewAddressTagRule(
    {
      tag: 'Recent',
      color: '#123456',
      terms: '',
      metric: { field: 'otpCount24h', compare: 'atLeast', count: 1 },
    },
    false,
    false
  );
  expect(addressPreview.samples.map(({ address }) => address)).toEqual([inbox.address]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Fresh codes'] });
});

test('deferred message effects are durable, inbox-scoped, and emit no descendant events', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    messageState: 'archive',
    readState: 'unread',
    starred: 'star',
  });
  await upsertMailboxRule({
    trigger: 'mail.archived',
    contains: 'invoice',
    field: 'subject',
    label: 'Descendant',
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.automationRuleEffects).toMatchObject([
    { kind: 'message', addressId: inbox.id, emailId: message.id },
  ]);
  rejectEffectAcknowledgement = true;
  await drainRuleEffects();
  expect(await getStoredEmailsForAddress(inbox.id)).toEqual([message]);
  expect(storage.readEmails).toMatchObject({ [key]: true });
  expect(storage.starredEmails).toBeUndefined();
  expect(storage.automationRuleEffects).toMatchObject([{ kind: 'message', attemptState: 'retry' }]);
  rejectEffectAcknowledgement = false;
  for (const job of storage.automationRuleEffects as { retryAt: number }[]) job.retryAt = 0;
  await drainRuleEffects();
  expect(await getStoredEmailsForAddress(inbox.id)).toMatchObject([{ local_archived: true }]);
  expect(await getStoredEmailsForAddress(other.id)).toEqual([message]);
  expect(storage.readEmails).toEqual({});
  expect(storage.starredEmails).toHaveLength(1);
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect(storage.automationRuleEffects).toEqual([]);
  expect(storage.emailLabels).toBeUndefined();
});

test.each(['inbox', 'message'] as const)(
  'a queued message effect cannot mutate a replacement %s',
  async (replacement) => {
    const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
    await upsertMailboxRule({
      trigger: 'mail.read',
      contains: 'invoice',
      field: 'subject',
      starred: 'star',
    });
    await commitReadOperations([read]);
    await drainReadJournal();
    expect(storage.automationRuleEffects).toHaveLength(1);
    if (replacement === 'inbox')
      storage.addresses = [{ ...inbox, createdAt: inbox.createdAt + 1 }, other];
    else
      storage[storedEmailsByAddressKey(inbox.id)] = [
        { ...message, received_at: message.received_at + 1 },
      ];
    await drainRuleEffects();
    expect(storage.starredEmails).toBeUndefined();
    expect(storage.automationRuleEffects).toEqual([]);
  }
);

test('losing the acknowledgement for an external effect stops its sequence after restart', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const restoreClock = Date.now;
  let now = Date.UTC(2026, 10, 24, 8);
  Date.now = () => now;
  try {
    storage.notificationSettings = { enabled: true };
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:01' },
      contains: 'invoice',
      field: 'subject',
      scheduledBackup: true,
      scheduledSummary: true,
      effectOrder: ['backup', 'summary'],
    });
    now += 60_000;
    await drainReadJournal();
    rejectEffectAcknowledgement = true;
    await expect(drainRuleEffects()).rejects.toThrow('Failed to write to local storage');
    expect(automaticBackups).toBe(1);
    expect(storage.automationRuleEffects).toMatchObject([
      { kind: 'backup', attemptState: 'claimed' },
      { kind: 'summary' },
    ]);
    rejectEffectAcknowledgement = false;
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(0);
    now += 5 * 60_000;
    await drainRuleEffects();
    expect(automaticBackups).toBe(1);
    expect(summaryNotifications).toHaveLength(0);
    expect(storage.automationRuleEffects).toEqual([]);
    expect((storage.automationRuns as unknown[])[0]).toMatchObject({
      outcome: 'failed',
      eventIds: [],
      completedActions: 0,
      failedActions: 1,
    });
  } finally {
    Date.now = restoreClock;
  }
});

test('label replacement explains the exact diff and only changes messages with the old label', async () => {
  const { applyStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
  storage.emailLabels = { [key]: ['Old', 'Keep'], [otherKey]: ['Keep'] };
  const rule = await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'New',
    replacesLabel: 'old',
  });
  const preview = await previewStoredMailboxRule(rule.id);
  if (!preview) throw new Error('missing-preview');
  expect([...preview.labelDiff]).toEqual([
    [key, { before: ['Old', 'Keep'], after: ['Keep', 'New'] }],
  ]);
  await applyStoredMailboxRule(preview, { label: true, archive: false });
  expect(storage.emailLabels).toEqual({ [key]: ['Keep', 'New'], [otherKey]: ['Keep'] });
});

test('workspace conditions match only an unambiguous replacement message in preview and execution', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const now = Date.now();
  const matched = { ...message, from: 'account@shop.example.com', received_at: now };
  const wrongSite = { ...matched, id: 'wrong-site', from: 'account@other.example.com' };
  const early = { ...matched, id: 'old-mail', received_at: now - 2000 };
  const change = {
    id: 'migration',
    loginId: 'login',
    domain: 'shop.example.com',
    fromEmail: 'old@example.com',
    toEmail: inbox.address,
    toAddressId: inbox.id,
    status: 'prepared',
    updatedAt: now - 1000,
  };
  storage.accountWorkspace_v1 = { changes: [change] };
  storage[storedEmailsByAddressKey(inbox.id)] = [matched, wrongSite, early];
  storage[storedEmailsByAddressKey(other.id)] = [matched];
  const condition = { kind: 'workspaceStatus', status: 'prepared' } as const;
  const rule = await upsertMailboxRule({
    label: 'Migration',
    trigger: 'mail.read',
    contains: '',
    field: 'subject',
    conditionTree: { join: 'all', children: [condition] },
  });
  expect(await previewMailboxDraft(rule, [rule], now)).toMatchObject({ matches: 1 });
  expect(
    ruleMatchesMessage(
      { ...rule, contains: 'invoice', conditionTree: { join: 'none', children: [condition] } },
      wrongSite,
      inbox.address
    )
  ).toBe(false);
  storage.accountWorkspace_v1 = {
    changes: [change, { ...change, id: 'duplicate', loginId: 'other' }],
  };
  expect(await previewMailboxDraft(rule, [rule], now)).toMatchObject({ matches: 0 });
  storage.accountWorkspace_v1 = { changes: [change] };
  await commitReadOperations([
    read,
    { ...read, emailId: wrongSite.id },
    { ...read, emailId: early.id },
    { ...read, casings: [other.address] },
  ]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Migration'] });
  const immediate = await upsertMailboxRule({
    label: 'On receipt',
    contains: '',
    field: 'subject',
    conditionTree: { join: 'all', children: [condition] },
  });
  expect(immediate.enabled).toBe(true);
  await applyMailboxRulesToNewMessages(inbox, [matched, wrongSite]);
  expect(storage.emailLabels).toEqual({ [key]: ['Migration', 'On receipt'] });
});

test('scheduled cleanup waits for backup retry and respects the selected inbox', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const starting = Date.UTC(2026, 10, 24, 8);
  let now = starting;
  const restoreClock = Date.now;
  Date.now = () => now;
  try {
    const archived = { ...message, local_archived: true, received_at: now - 10 * 86_400_000 };
    storage[storedEmailsByAddressKey(inbox.id)] = [
      archived,
      { ...archived, id: 'kept', local_archived: false },
    ];
    storage[storedEmailsByAddressKey(other.id)] = [archived];
    storage.notificationSettings = { enabled: true };
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:01' },
      contains: 'invoice',
      field: 'subject',
      scheduledSummary: true,
      scheduledBackup: true,
      scheduledCleanup: 7,
    });
    failAutomaticBackup = true;
    now += 60_000;
    await drainReadJournal();
    expect(storage.automationRuleEffects).toMatchObject([
      { kind: 'summary', matched: 2 },
      { kind: 'backup', matched: 2 },
      { kind: 'cleanup', matched: 2 },
    ]);
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(1);
    expect(automaticBackups).toBe(1);
    expect(await getStoredEmailsForAddress(inbox.id)).toMatchObject([
      { id: archived.id },
      { id: 'kept' },
    ]);
    expect(await getStoredEmailsForAddress(other.id)).toEqual([archived]);
    expect(storage.automationRuleEffects).toMatchObject([
      { kind: 'backup', attempts: 1 },
      { kind: 'cleanup' },
    ]);
    await drainRuleEffects();
    expect(automaticBackups).toBe(1);
    failAutomaticBackup = false;
    now += 5 * 60_000;
    await drainRuleEffects();
    expect(automaticBackups).toBe(2);
    expect(summaryNotifications).toHaveLength(1);
    expect(await getStoredEmailsForAddress(inbox.id)).toMatchObject([{ id: 'kept' }]);
    expect(await getStoredEmailsForAddress(other.id)).toEqual([archived]);
    expect(storage.automationRuleEffects).toEqual([]);
  } finally {
    Date.now = restoreClock;
  }
});

test.each([true, false])(
  'ordered scheduled effects keep successors behind backup retry, stop on error %s',
  async (stopOnError) => {
    const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
    const start = Date.UTC(2026, 10, 24, 8);
    const restoreClock = Date.now;
    let now = start;
    Date.now = () => now;
    try {
      storage.notificationSettings = { enabled: true };
      const rule = await upsertMailboxRule({
        trigger: 'schedule.cron',
        schedule: { addressId: inbox.id, utcTime: '08:01' },
        contains: 'invoice',
        field: 'subject',
        scheduledSummary: true,
        scheduledBackup: true,
        effectOrder: ['backup', 'summary'],
        stopOnError: stopOnError ? true : undefined,
      });
      failAutomaticBackup = true;
      now += 60_000;
      await drainReadJournal();
      expect(storage.automationRuleEffects).toMatchObject([
        { kind: 'backup' },
        { kind: 'summary' },
      ]);
      await drainRuleEffects();
      expect(automaticBackups).toBe(1);
      expect(summaryNotifications).toHaveLength(0);
      expect(storage.automationRuleEffects).toHaveLength(stopOnError ? 1 : 2);
      expect(storage.mailboxRuleMatchStats).toMatchObject({
        [rule.id]: { lastEffect: { kind: 'backup', outcome: 'failed' }, failedActions: 1 },
      });
      failAutomaticBackup = false;
      now += 5 * 60_000;
      await drainRuleEffects();
      expect(automaticBackups).toBe(2);
      expect(summaryNotifications).toHaveLength(stopOnError ? 0 : 1);
      expect(storage.automationRuleEffects).toEqual([]);
    } finally {
      Date.now = restoreClock;
    }
  }
);

test('scheduled cleanup keeps starred mail', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const restoreClock = Date.now;
  let now = Date.UTC(2026, 10, 24, 8);
  Date.now = () => now;
  try {
    const archived = { ...message, local_archived: true, received_at: now - 10 * 86_400_000 };
    storage[storedEmailsByAddressKey(inbox.id)] = [archived, { ...archived, id: 'starred' }];
    storage.starredEmails = ['starred'];
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:01' },
      contains: 'invoice',
      field: 'subject',
      scheduledCleanup: 7,
    });
    now += 60_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect(await getStoredEmailsForAddress(inbox.id)).toMatchObject([{ id: 'starred' }]);
  } finally {
    Date.now = restoreClock;
  }
});

test('scheduled cleanup does not delete mail until its queue cursor can commit', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const restoreClock = Date.now;
  let now = Date.UTC(2026, 10, 24, 8);
  Date.now = () => now;
  try {
    const archived = { ...message, local_archived: true, received_at: now - 10 * 86_400_000 };
    storage[storedEmailsByAddressKey(inbox.id)] = [archived];
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:01' },
      contains: 'invoice',
      field: 'subject',
      scheduledCleanup: 7,
    });
    now += 60_000;
    await drainReadJournal();
    rejectEffectAcknowledgement = true;
    await drainRuleEffects();
    expect(await getStoredEmailsForAddress(inbox.id)).toEqual([archived]);
    expect(storage.automationRuleEffects).toMatchObject([
      { kind: 'cleanup', attemptState: 'retry' },
    ]);
    rejectEffectAcknowledgement = false;
    now += 5 * 60_000;
    await drainRuleEffects();
    expect(await getStoredEmailsForAddress(inbox.id)).toEqual([]);
    expect(storage.automationRuleEffects).toEqual([]);
  } finally {
    Date.now = restoreClock;
  }
});

test('the hard mailbox action cap stops the revision without applying its next action', async () => {
  pinMinute();
  const rule = await makeRule();
  storage.notificationSettings = { enabled: true };
  const bucket = Math.floor(Date.now() / 60_000);
  storage.automationActionBudget = { rules: [[rule.id, [[bucket, 1000]]]], addresses: [] };
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.emailLabels).toBeUndefined();
  expect(summaryNotifications).toHaveLength(1);
  expect(summaryNotifications[0]?.id).toBe(`automation-budget:${bucket}`);
  expect(storage.automationRuleControls).toEqual([
    [
      rule.id,
      {
        revision: rule.updatedAt,
        until: null,
        reason: 'budget',
      },
    ],
  ]);
});

test('deferred address tag mutations share the cap across rules and inboxes', async () => {
  pinMinute();
  const policy = await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    trigger: 'mail.read',
    addressTag: 'Invoices',
  });
  const bucket = Math.floor(Date.now() / 60_000);
  storage.automationActionBudget = { rules: [], addresses: [[bucket, 100]] };
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  expect(storage.addresses).toEqual([inbox, other]);
  expect(storage.automationRuleControls).toEqual([
    [
      policy.id,
      {
        revision: policy.updatedAt,
        until: null,
        reason: 'budget',
      },
    ],
  ]);
});

test('concurrent address automation shares its address cap with durable mailbox rules', async () => {
  pinMinute();
  const { runAddressAutomation } = await import('@/features/address/address-automation.js');
  const tagRule = { tag: 'Address event', terms: 'example.test', color: '#123456' };
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    trigger: 'mail.read',
    addressTag: 'Mailbox event',
  });
  const bucket = Math.floor(Date.now() / 60_000);
  storage.automationActionBudget = { rules: [], addresses: [[bucket, 99]] };
  await commitReadOperations([read]);
  const [candidate] = await Promise.all([
    runAddressAutomation(other, [tagRule]),
    drainReadJournal(),
  ]);
  const addressChanged = Number(Boolean(candidate.tags?.length));
  const mailboxChanged = Number(
    (storage.addresses as Address[]).some((address) =>
      address.tags?.some((tag) => tag.name === 'Mailbox event')
    )
  );
  expect(addressChanged + mailboxChanged).toBe(1);
  expect(storage.automationActionBudget).toMatchObject({ addresses: [[bucket, 100]] });
  expect(storage.automationRuleControls).toHaveLength(1);
});

test('a synchronous address change is skipped when its reservation cannot be stored', async () => {
  const { runAddressAutomation } = await import('@/features/address/address-automation.js');
  const rules = [{ tag: 'Recovered', terms: 'example.test', color: '#123456' }];
  rejectBudget = true;
  expect(await runAddressAutomation(inbox, rules)).toBe(inbox);
  expect(storage.automationActionBudget).toBeUndefined();
  rejectBudget = false;
  expect(await runAddressAutomation(inbox, rules)).toMatchObject({ tags: [{ name: 'Recovered' }] });
});

test('records a read transition with its journal event and recovers an interrupted label commit', async () => {
  await makeRule();
  await commitReadOperations([read]);
  expect(storedBatches[storedBatches.length - 1]).toMatchObject({
    readEmails: { [key]: true },
    [READ_JOURNAL_KEY]: [expect.objectContaining({ addressId: inbox.id })],
  });
  rejectCommit = true;
  await expect(drainReadJournal()).rejects.toThrow();
  expect(storage.emailLabels).toBeUndefined();
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  expect(storage.automationActionBudget).toBeUndefined();
  rejectCommit = false;
  await drainReadJournal();
  expect(storage.automationActionBudget).toMatchObject({
    rules: [[expect.any(String), [[expect.any(Number), 1]]]],
  });
  expect(storedBatches.find((batch) => 'emailLabels' in batch)).toMatchObject({
    emailLabels: { [key]: ['Receipts'] },
    [READ_JOURNAL_KEY]: [],
  });
});

test('duplicate delivery and changes produced by the label action do not re-enter the queue', async () => {
  await makeRule();
  await Promise.all([commitReadOperations([read]), commitReadOperations([read])]);
  const pending = storage[READ_JOURNAL_KEY] as unknown[];
  expect(pending).toHaveLength(1);
  storage[READ_JOURNAL_KEY] = Array.from({ length: 40 }, () => pending[0]);
  await Promise.all([drainReadJournal(), drainReadJournal()]);
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect(storage.emailLabels).toEqual({ [key]: ['Receipts'] });
  await updateEmailLabelsMap(() => ({}));
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({});
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test('editing another rule keeps a queued action for the unchanged rule', async () => {
  setSystemTime(new Date('2026-11-24T08:00:00Z'));
  await makeRule();
  setSystemTime(new Date('2026-11-24T08:00:01Z'));
  await commitReadOperations([read]);
  setSystemTime(new Date('2026-11-24T08:00:02Z'));
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Added later',
  });
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Receipts'] });
});

test('changing the rule or marking the message unread supersedes a queued action', async () => {
  const rule = await makeRule();
  await commitReadOperations([read]);
  await upsertMailboxRule({ ...rule, label: 'Different' });
  await drainReadJournal();
  expect(storage.emailLabels).toBeUndefined();
  await commitReadOperations([{ ...read, read: false }]);
  await commitReadOperations([read]);
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  await commitReadOperations([{ ...read, read: false }]);
  await drainReadJournal();
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect(storage.emailLabels).toBeUndefined();
});

test('mail receipt does not run read rules and a read rule cannot request external effects', async () => {
  await makeRule();
  expect((await applyMailboxRulesToNewMessages(inbox, [message])).matchedCount).toBe(0);
  await expect(
    upsertMailboxRule({
      trigger: 'mail.read',
      contains: 'invoice',
      label: 'Review',
      autoCopyOtp: true,
    })
  ).rejects.toThrow('rule-no-action');
});

test('a delayed label survives while an immediate label is acknowledged once', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    readDelayMinutes: 5,
    contains: 'invoice',
    field: 'subject',
    label: 'Later',
    continueMatching: true,
  });
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Now',
    continueMatching: true,
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Now'] });
  const [event] = storage[READ_JOURNAL_KEY] as Array<{ time: number; wakeAt: number }>;
  expect(event.wakeAt - event.time).toBe(5 * 60_000);
  await updateEmailLabelsMap(() => ({}));
  const now = Date.now;
  Date.now = () => event.wakeAt + 1;
  try {
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Later'] });
    expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  } finally {
    Date.now = now;
  }
});

test('a provider restriction preserves the behavior of unscoped address tag rules', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Provider only',
    color: '#123456',
    terms: 'example.test',
    provider: 'guerrilla',
  };
  expect(applyAddressTagRules(inbox, [rule]).tags).toEqual([{ name: rule.tag, color: rule.color }]);
  const alternate = { ...inbox, provider: 'burner' };
  expect(applyAddressTagRules(alternate, [rule])).toBe(alternate);
  expect(applyAddressTagRules(alternate, [{ ...rule, provider: undefined }]).tags).toHaveLength(1);
});

test('any additional condition preserves the primary match and exception veto', () => {
  const rule = {
    trigger: 'mail.read',
    field: 'senderDomain',
    contains: 'example.com',
    label: 'Reviewed',
    conditionJoin: 'any',
    conditions: [
      { field: 'subject', text: 'Invoice' },
      { field: 'subject', text: 'Receipt' },
      { field: 'subject', text: 'Reminder', exclude: true },
    ],
  } as const;
  expect(
    ruleMatchesMessage(
      {
        ...rule,
        id: 'group',
        name: 'Group',
        enabled: true,
        createdAt: 0,
        updatedAt: 0,
        conditions: [...rule.conditions],
      },
      message
    )
  ).toBe(true);
  expect(
    ruleMatchesMessage(
      {
        ...rule,
        id: 'group',
        name: 'Group',
        enabled: true,
        createdAt: 0,
        updatedAt: 0,
        conditions: [...rule.conditions],
      },
      { ...message, subject: 'Invoice reminder' }
    )
  ).toBe(false);
});

test('unread is a separate trigger and a newer transition replaces pending work for the opposite state', async () => {
  await makeRule();
  await upsertMailboxRule({
    trigger: 'mail.unread',
    contains: 'invoice',
    field: 'subject',
    label: 'Unread for review',
  });
  await commitReadOperations([read]);
  await commitReadOperations([{ ...read, read: false }]);
  expect(storage[READ_JOURNAL_KEY]).toEqual([expect.objectContaining({ trigger: 'mail.unread' })]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Unread for review'] });
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

const { updateEmailLocalState } = await import('@/features/address/email-local-action.js');
const { mailboxScheduleSlots } = await import('@/features/automation/mailbox-schedule.js');
const { editEmailLabel } = await import('@/utils/email/email-label-catalog.js');
const { previewStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
const { getAutomationWorkflowReviews, dismissAutomationWorkflowReview } =
  await import('@/features/automation/mail-state-journal.js');
const otherKey = `${other.address}_${message.id}`;

test('a weekly UTC slot crosses midnight without replaying older slots', () => {
  expect(
    mailboxScheduleSlots(
      { addressId: inbox.id, utcTime: '23:45', utcWeekday: 0 },
      Date.UTC(2026, 10, 23, 0, 5)
    )
  ).toEqual({
    latest: Date.UTC(2026, 10, 22, 23, 45),
    next: Date.UTC(2026, 10, 29, 23, 45),
  });
});

test('a scheduled rule scopes preview and recovery to one inbox and commits the slot once', async () => {
  let now = Date.UTC(2026, 10, 23, 8);
  const original = Date.now;
  Date.now = () => now;
  try {
    const rule = await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '09:00' },
      contains: 'invoice',
      field: 'subject',
      label: 'Scheduled',
    });
    expect([...((await previewStoredMailboxRule(rule.id))?.matches.keys() ?? [])]).toEqual([key]);
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    now = Date.UTC(2026, 10, 26, 9, 1);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Scheduled'] });
    const commit = storedBatches.find((patch) => 'automationScheduleSlots' in patch);
    expect(commit?.automationScheduleSlots).toEqual([[rule.id, Date.UTC(2026, 10, 26, 9)]]);
    expect(commit?.[READ_JOURNAL_KEY]).toHaveLength(1);
    await updateEmailLabelsMap(() => ({}));
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({});
  } finally {
    Date.now = original;
  }
});

test('a persisted quota defers the second transition until the rolling hour opens', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Capped',
    maxPerHour: 1,
  });
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Capped'] });
  const [pending] = storage[READ_JOURNAL_KEY] as Array<{ wakeAt: number; addressId: string }>;
  expect(pending.addressId).toBe(other.id);
  const original = Date.now;
  Date.now = () => pending.wakeAt;
  try {
    await drainReadJournal();
    expect(storage.emailLabels).toMatchObject({ [otherKey]: ['Capped'] });
    expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  } finally {
    Date.now = original;
  }
});

test('label expiry follows a rename and leaves a manually re-added membership alone', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    labelExpiryDays: 1,
    contains: 'invoice',
    field: 'subject',
    label: 'Temporary',
  });
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  const [timer] = storage.automationLabelExpiries as Array<{ expiresAt: number }>;
  await editEmailLabel('Temporary', { name: 'Renamed', color: '#123456' });
  await updateEmailLabelsMap((current) => ({ ...current, [otherKey]: [] }));
  await updateEmailLabelsMap((current) => ({ ...current, [otherKey]: ['Renamed'] }));
  storage.featureMode = { mode: 'minimal' };
  const original = Date.now;
  Date.now = () => timer.expiresAt;
  try {
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [otherKey]: ['Renamed'] });
    expect(storage.automationLabelExpiries).toEqual([]);
  } finally {
    Date.now = original;
  }
});

test('restore supersedes queued archive work and a repeat restore creates no second event', async () => {
  for (const [trigger, label] of [
    ['mail.archived', 'Archived'],
    ['mail.restored', 'Restored'],
  ] as const) {
    await upsertMailboxRule({ trigger, contains: 'invoice', field: 'subject', label });
  }
  const target = { ...message, original_inbox: inbox.address };
  await updateEmailLocalState([target], 'archive');
  await updateEmailLocalState([target], 'restore');
  await updateEmailLocalState([target], 'restore');
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(2);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Restored'] });
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  await updateEmailLocalState([target], 'archive');
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Restored', 'Archived'] });
});

test('a matching message queues one workflow review that can be dismissed', async () => {
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    workflowId: 'workflow-1',
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  await drainReadJournal();
  const reviews = await getAutomationWorkflowReviews();
  expect(reviews).toEqual([
    expect.objectContaining({
      workflowId: 'workflow-1',
      ruleId: rule.id,
      addressId: inbox.id,
    }),
  ]);
  expect(storage.emailLabels).toBeUndefined();
  await dismissAutomationWorkflowReview(reviews[0].id);
  expect(await getAutomationWorkflowReviews()).toEqual([]);
});

test('nested any and none groups compose and empty groups are invalid', async () => {
  const rule = await upsertMailboxRule({
    contains: '',
    field: 'subject',
    label: 'Bills',
    conditionTree: {
      join: 'all',
      children: [
        {
          join: 'any',
          children: [
            { field: 'subject', text: 'invoice' },
            { field: 'subject', text: 'receipt' },
          ],
        },
        { join: 'none', children: [{ field: 'senderDomain', text: 'spam.test' }] },
      ],
    },
  });
  expect(ruleMatchesMessage(rule, message)).toBe(true);
  expect(ruleMatchesMessage(rule, { ...message, from: 'fake@spam.test' })).toBe(false);
  expect(ruleMatchesMessage(rule, { ...message, subject: 'Unknown' })).toBe(false);
  await expect(
    upsertMailboxRule({
      ...rule,
      conditionTree: { join: 'any', children: [] },
    })
  ).rejects.toThrow('rule-invalid-match');
});
test('cross-entity tags and the journal acknowledgement commit together', async () => {
  storage.addresses = [{ ...inbox, token: '_enc_:existing' }, other];
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    addressTag: 'Finance',
  });
  await commitReadOperations([read]);
  rejectCommit = true;
  await expect(drainReadJournal()).rejects.toThrow();
  expect(storage.addresses).toEqual([{ ...inbox, token: '_enc_:existing' }, other]);
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  rejectCommit = false;
  await drainReadJournal();
  const commit = storedBatches.find((patch) => 'addresses' in patch);
  expect(commit).toMatchObject({
    addresses: [{ ...inbox, token: '_enc_:existing', tags: [{ name: 'Finance' }] }, other],
    [READ_JOURNAL_KEY]: [],
  });
});

test('deletion can remove a label from the tombstone once', async () => {
  storage.emailLabels = { [key]: ['To review'] };
  const definition = {
    trigger: 'mail.deleted',
    contains: 'invoice',
    field: 'subject',
    label: 'To review',
  } as const;
  await expect(upsertMailboxRule(definition)).rejects.toThrow('rule-invalid-match');
  await upsertMailboxRule({ ...definition, labelOperation: 'remove' });
  const target = { ...message, original_inbox: inbox.address };
  await updateEmailLocalState([target], 'delete');
  await updateEmailLocalState([target], 'delete');
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({});
});

test('cooldown is recovered even when it lasts longer than an hourly window', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Slow',
    cooldownMinutes: 120,
  });
  const original = Date.now;
  const jobTime = Date.UTC(2026, 10, 23, 11);
  let now = jobTime;
  Date.now = () => now;
  try {
    await commitReadOperations([read]);
    await drainReadJournal();
    now += 90 * 60_000;
    await commitReadOperations([{ ...read, casings: [other.address] }]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Slow'] });
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ wakeAt: jobTime + 120 * 60_000 }]);
    now += 30 * 60_000;
    await drainReadJournal();
    expect(storage.emailLabels).toMatchObject({ [otherKey]: ['Slow'] });
  } finally {
    Date.now = original;
  }
});

test('starring is scoped to the inbox and an unstar cancels a delayed action', async () => {
  const { commitStarOperations } = await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    trigger: 'mail.starred',
    contains: 'invoice',
    field: 'subject',
    label: 'Favorite',
  });
  const first = { address: inbox.address, emailId: message.id };
  const second = { ...first, address: other.address };
  await commitStarOperations([first, second]);
  await commitStarOperations([first]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [otherKey]: ['Favorite'] });
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test('a deferred action waits for its overnight UTC window', async () => {
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Night',
    activeWindow: { from: '22:00', until: '02:00' },
  });
  const original = Date.now;
  let now = Date.UTC(2026, 10, 23, 2);
  Date.now = () => now;
  try {
    await commitReadOperations([read]);
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ wakeAt: Date.UTC(2026, 10, 23, 22) }]);
    now = Date.UTC(2026, 10, 24, 1);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Night'] });
  } finally {
    Date.now = original;
  }
});

test('age conditions reject missing or future timestamps and compare seconds and milliseconds equally', async () => {
  const rule = await upsertMailboxRule({
    contains: '',
    field: 'subject',
    label: 'Old',
    conditionTree: { join: 'all', children: [{ kind: 'age', compare: 'atLeast', minutes: 60 }] },
  });
  const now = Date.now();
  expect(ruleMatchesMessage(rule, { ...message, received_at: now - 3_700_000 })).toBe(true);
  expect(ruleMatchesMessage(rule, { ...message, received_at: (now - 3_700_000) / 1000 })).toBe(
    true
  );
  expect(ruleMatchesMessage(rule, { ...message, received_at: now + 1_000 })).toBe(false);
  expect(ruleMatchesMessage(rule, { ...message, received_at: 0 })).toBe(false);
});

test(
  'restoring a message from Offline Saved moves the message and queues its rule atomically',
  async () => {
    const { restoreArchivedAddress } = await import('@/features/archived-mail/archived-actions.js');
    const { archivedEmailsByAddressKey } = await import('@/utils/storage/storage-keys.js');
    storage[storedEmailsByAddressKey(inbox.id)] = [];
    storage[archivedEmailsByAddressKey(inbox.id)] = [
      { ...message, original_inbox: inbox.address, archived: true },
    ];
    await upsertMailboxRule({
      trigger: 'mail.restored',
      contains: 'invoice',
      field: 'subject',
      label: 'Restored',
    });
    const { browser } = await import('wxt/browser');
    await restoreArchivedAddress(
      browser,
      { ...message, original_inbox: inbox.address },
      { archivedEmails: [message] },
      {
        loadAddresses: async () => {},
        setArchivedEmails: () => {},
        setShowToast: () => {},
      }
    );
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([
      { trigger: 'mail.restored', emailId: message.id },
    ]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Restored'] });
  },
  MAILBOX_TRANSACTION_TIMEOUT_MS
);

test('catalog expiry applies to existing, manual, and ruled assignments', async () => {
  storage.emailLabels = { [key]: ['Review'] };
  const original = Date.now;
  const day = 86_400_000;
  let now = 1_800_000_000_000;
  Date.now = () => now;
  try {
    await editEmailLabel('Review', { name: 'Review', color: '#123456', expiresAfterDays: 2 });
    expect(storage.automationLabelExpiries).toMatchObject([
      { key, catalogDays: 2, expiresAt: now + 2 * day },
    ]);
    now += day;
    await updateEmailLabelsMap((map) => ({ ...map, [otherKey]: ['Review'] }));
    await upsertMailboxRule({
      trigger: 'mail.read',
      contains: 'invoice',
      field: 'subject',
      label: 'Temporary',
    });
    await editEmailLabel('Temporary', { name: 'Temporary', color: '#123456', expiresAfterDays: 2 });
    await commitReadOperations([read]);
    await drainReadJournal();
    expect(storage.automationLabelExpiries).toHaveLength(3);
    now += day;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Temporary'], [otherKey]: ['Review'] });
    now += day;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({});
  } finally {
    Date.now = original;
  }
});

test('changing or clearing a catalog expiry does not leave old deadlines armed', async () => {
  await editEmailLabel('Review', { name: 'Review', color: '#123456', expiresAfterDays: 1 });
  await updateEmailLabelsMap(() => ({ [key]: ['Review'] }));
  await editEmailLabel('Review', { name: 'Renamed', color: '#123456', expiresAfterDays: 3 });
  expect(storage.automationLabelExpiries).toMatchObject([{ label: 'Renamed', catalogDays: 3 }]);
  await editEmailLabel('Renamed', { name: 'Renamed', color: '#123456' });
  expect(storage.automationLabelExpiries).toEqual([]);
  expect(storage.emailLabels).toEqual({ [key]: ['Renamed'] });
});

test('Activity retries a failed commit and reverses its intact label delta once', async () => {
  const { readAutomationRuns } = await import('@/features/automation/run-history.js');
  const { undoAutomationRun } = await import('@/features/automation/mail-state-journal.js');
  await makeRule();
  await commitReadOperations([read]);
  rejectCommit = true;
  await expect(drainReadJournal()).rejects.toThrow();
  const [failed] = await readAutomationRuns();
  expect(failed.outcome).toBe('failed');
  expect(storage.emailLabels).toBeUndefined();
  rejectCommit = false;
  await drainReadJournal(failed.id);
  const [applied] = await readAutomationRuns();
  expect(applied.outcome).toBe('applied');
  expect(await undoAutomationRun(applied.id)).toBe(true);
  expect(storage.emailLabels).toEqual({});
  expect(await undoAutomationRun(applied.id)).toBe(false);
  expect(await readAutomationRuns()).toMatchObject([{ outcome: 'undone' }]);
  await drainReadJournal(failed.id);
  expect(storage.emailLabels).toEqual({});
});

test('Activity undo preserves a newer label edit', async () => {
  const { readAutomationRuns } = await import('@/features/automation/run-history.js');
  const { undoAutomationRun } = await import('@/features/automation/mail-state-journal.js');
  await makeRule();
  await commitReadOperations([read]);
  await drainReadJournal();
  const [last] = await readAutomationRuns();
  await updateEmailLabelsMap((map) => ({ ...map, [key]: ['Manual'] }));
  expect(await undoAutomationRun(last.id)).toBe(false);
  expect(storage.emailLabels).toEqual({ [key]: ['Manual'] });
});

test('address rules apply only on their lifecycle event, with idempotent expiry per lease', async () => {
  const { applyAddressExpiryRules, applyAddressTagRules } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Review',
    color: '#123456',
    terms: 'example.test',
    trigger: 'address.archived',
    field: 'domain',
  } as const;
  expect(applyAddressTagRules(inbox, [rule])).toBe(inbox);
  const archived = applyAddressTagRules(inbox, [rule], 'address.archived');
  expect(archived.tags).toEqual([{ name: 'Review', color: '#123456' }]);
  const expiry = { ...rule, trigger: 'address.expiring', operation: 'remove' } as const;
  const marked = applyAddressExpiryRules(archived, [expiry], 9_000, 2_000);
  expect(marked.tags).toEqual([]);
  expect(marked.automationExpiryAt).toBe(archived.expiresAt);
  const manuallyRestored = { ...marked, tags: archived.tags };
  expect(applyAddressExpiryRules(manuallyRestored, [expiry], 9_500, 2_000)).toBe(manuallyRestored);
  const renewed = { ...manuallyRestored, expiresAt: 20_000 };
  expect(applyAddressExpiryRules(renewed, [expiry], 19_000, 2_000).tags).toEqual([]);
});

test('incoming code and edited content persist their events with the mailbox bag', async () => {
  const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
  await upsertMailboxRule({
    trigger: 'otp.detected',
    contains: 'invoice',
    field: 'subject',
    label: 'OTP',
  });
  await upsertMailboxRule({
    trigger: 'mail.updated',
    contains: '',
    field: 'subject',
    conditionTree: { join: 'all', children: [{ kind: 'mailChange', change: 'subject' }] },
    label: 'Edited',
  });
  const update = {
    ...message,
    subject: 'Invoice verification code',
    body_plain: 'Your verification code: 715292',
    otp: '715292',
  };
  await storeNewMessages(inbox.address, [update]);
  const journalCommit = storedBatches.find((patch) => READ_JOURNAL_KEY in patch);
  expect(journalCommit?.[READ_JOURNAL_KEY]).toMatchObject([
    { trigger: 'mail.updated', addressId: inbox.id, changes: { fields: ['subject', 'body'] } },
    { trigger: 'otp.detected', addressId: inbox.id },
  ]);
  expect(Object.keys(journalCommit ?? {})).toContain(storedEmailsByAddressKey(inbox.id));
  expect(JSON.stringify(journalCommit?.[READ_JOURNAL_KEY])).not.toContain('715292');
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Edited', 'OTP'] });
  await storeNewMessages(inbox.address, [update]);
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
});

test('manual label changes fire once and automation label writes cannot feed the trigger', async () => {
  const { saveMessageLabels } = await import('@/utils/email/email-label-catalog.js');
  await upsertMailboxRule({
    trigger: 'mail.labelChanged',
    field: 'subject',
    contains: '',
    conditionTree: {
      join: 'all',
      children: [
        { kind: 'mailChange', change: 'labelAdded', label: 'Recent' },
        { kind: 'mailChange', change: 'labelRemoved', label: 'Manual' },
      ],
    },
    label: 'Derived',
  });
  const target = { key, address: inbox.address, emailId: message.id };
  await saveMessageLabels(key, ['Manual'], '#123456', {}, [], target);
  expect(storage[READ_JOURNAL_KEY]).toMatchObject([
    { trigger: 'mail.labelChanged', addressId: inbox.id },
  ]);
  await updateEmailLabelsMap((map) => ({ ...map, [key]: ['Recent'] }), undefined, [target]);
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  expect(storage[READ_JOURNAL_KEY]).toMatchObject([
    { changes: { labels: { added: ['recent'], removed: ['manual'] } } },
  ]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Recent', 'Derived'] });
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  await updateEmailLabelsMap((map) => ({ ...map, [key]: ['Recent'] }));
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Recent'] });
});

test('message-change preview uses only the supplied trigger evidence', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const rule = await upsertMailboxRule({
    trigger: 'mail.updated',
    contains: '',
    label: 'Subject had changed',
    conditionTree: { join: 'all', children: [{ kind: 'mailChange', change: 'subject' }] },
  });
  expect((await previewMailboxDraft(rule, [rule])).matches).toBe(0);
  expect((await previewMailboxDraft(rule, [rule], Date.now(), { fields: ['body'] })).matches).toBe(
    0
  );
  expect(
    (await previewMailboxDraft(rule, [rule], Date.now(), { fields: ['subject'] })).matches
  ).toBe(2);
  expect(storage.emailLabels).toBeUndefined();
});

test('provider failure and successful poll can drive distinct provider-scoped address tags', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const review = {
    tag: 'Provider',
    color: '#123456',
    terms: 'example.test',
    provider: inbox.provider,
    trigger: 'provider.pollFailed',
  } as const;
  const clear = { ...review, trigger: 'poll.completed', operation: 'remove' } as const;
  expect(
    applyAddressTagRules({ ...inbox, provider: 'other' }, [review], 'provider.pollFailed').tags
  ).toBeUndefined();
  const tagged = applyAddressTagRules(inbox, [review, clear], 'provider.pollFailed');
  expect(tagged.tags).toEqual([{ name: 'Provider', color: '#123456' }]);
  expect(applyAddressTagRules(tagged, [review, clear], 'poll.completed').tags).toEqual([]);
});

async function makeCrossEntityRun() {
  const { readAutomationRuns } = await import('@/features/automation/run-history.js');
  await upsertMailboxRule({
    trigger: 'mail.read',
    field: 'subject',
    contains: 'invoice',
    label: 'Automation label',
    addressTag: 'Automation tag',
    workflowId: 'queued-workflow',
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  const [run] = await readAutomationRuns();
  return run;
}

test('undo restores labels, inbox tags and unopened review together', async () => {
  const { undoAutomationRun, getAutomationWorkflowReviews } =
    await import('@/features/automation/mail-state-journal.js');
  const run = await makeCrossEntityRun();
  expect(storage.emailLabels).toEqual({ [key]: ['Automation label'] });
  expect(await getAutomationWorkflowReviews()).toHaveLength(1);
  expect(await undoAutomationRun(run.id)).toBe(true);
  expect(storedBatches[storedBatches.length - 1]).toMatchObject({
    addresses: [inbox, other],
    emailLabels: {},
    automationWorkflowReviews: [],
    automationRuns: [{ outcome: 'undone' }],
  });
  expect(await undoAutomationRun(run.id)).toBe(false);
});

test('opening a workflow review or changing its inbox tags blocks every part of undo', async () => {
  const { undoAutomationRun, getAutomationWorkflowReviews, openAutomationWorkflowReview } =
    await import('@/features/automation/mail-state-journal.js');
  const run = await makeCrossEntityRun();
  const [review] = await getAutomationWorkflowReviews();
  const saved = structuredClone(storage.addresses);
  const raw = storage.addresses as Address[];
  raw[0].tags = [{ name: 'User tag', color: '#123456' }];
  expect(await undoAutomationRun(run.id)).toBe(false);
  expect(storage.emailLabels).toEqual({ [key]: ['Automation label'] });
  expect(await getAutomationWorkflowReviews()).toHaveLength(1);
  storage.addresses = saved;
  expect(await openAutomationWorkflowReview(review.id)).toBe(true);
  expect(await undoAutomationRun(run.id)).toBe(false);
  expect(storage.emailLabels).toEqual({ [key]: ['Automation label'] });
});

test(
  'OTP use events deduplicate per mailbox and action and store no code',
  async () => {
    const { queueOtpUse } = await import('@/features/automation/mail-state-journal.js');
    for (const [trigger, label] of [
      ['otp.copied', 'Copied'],
      ['otp.filled', 'Filled'],
    ] as const) {
      await upsertMailboxRule({ trigger, label, field: 'subject', contains: 'invoice' });
    }
    const source = { ...message, otp: '715292' };
    storage[storedEmailsByAddressKey(inbox.id)] = [source];
    await queueOtpUse(source, other.address, 'otp.copied');
    expect(storage[READ_JOURNAL_KEY]).toBeUndefined();
    await queueOtpUse(source, inbox.address, 'otp.copied');
    await drainReadJournal();
    await queueOtpUse(source, inbox.address, 'otp.copied');
    expect(storage[READ_JOURNAL_KEY]).toEqual([]);
    await queueOtpUse(source, inbox.address, 'otp.filled', 'www.sender.example.com');
    expect(JSON.stringify(storage[READ_JOURNAL_KEY])).not.toContain(source.otp);
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ verificationSite: 'sender.example.com' }]);
    expect(JSON.stringify(storage.automationOtpUsage)).not.toContain(source.otp);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Copied', 'Filled'] });
  },
  MAILBOX_TRANSACTION_TIMEOUT_MS
);

test(
  'verification status follows the active sender lane in preview and execution',
  async () => {
    const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
    const now = Date.now();
    const earlier = { ...message, otp: '715292', received_at: now - 120_000 };
    const latest = { ...earlier, id: 'latest', otp: '891123', received_at: now - 60_000 };
    storage[storedEmailsByAddressKey(inbox.id)] = [latest, earlier];
    storage[storedEmailsByAddressKey(other.id)] = [earlier];
    const rule = await upsertMailboxRule({
      trigger: 'mail.read',
      contains: '',
      field: 'subject',
      label: 'Superseded',
      conditionTree: {
        join: 'all',
        children: [
          { kind: 'verificationStatus', status: 'earlier' },
          { kind: 'metric', field: 'verificationAgeMinutes', compare: 'atLeast', count: 1 },
        ],
      },
    });
    expect(await previewMailboxDraft(rule, [rule], now)).toMatchObject({ matches: 1 });
    await commitReadOperations([read, { ...read, casings: [other.address] }]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Superseded'] });
  },
  MAILBOX_TRANSACTION_TIMEOUT_MS
);

test('deferred record actions use only the exact retained source message', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    activityText: 'Invoice read',
    toastText: 'Invoice ready',
    effectOrder: ['activityText', 'toastText'],
  });
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  expect(storage.automationRuleEffects).toMatchObject([
    { kind: 'activityText', addressId: inbox.id },
    { kind: 'toastText', addressId: inbox.id },
    { kind: 'activityText', addressId: other.id },
    { kind: 'toastText', addressId: other.id },
  ]);
  storage[storedEmailsByAddressKey(other.id)] = [
    { ...message, local_automation_content: 'new-revision' },
  ];
  await drainRuleEffects();
  expect(deliveredToasts).toEqual([
    { type: 'automationToast', text: 'Invoice ready', warning: false },
  ]);
  expect(storage.activityEvents).toMatchObject([
    { type: 'automation_rule', data: { message: 'Invoice read', address: inbox.address } },
  ]);
});

test('batch completion names only created inboxes and can disable their renewal without tagging', async () => {
  const { applyAddressTagRules, runAddressBatch } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Batch',
    terms: 'example.test',
    trigger: 'batch.completed',
    color: '#123456',
    operation: 'keep',
    nickname: 'Batch inbox',
    autoRenew: 'disable',
  } as const;
  storage.addressTagRules = [rule];
  storage.addresses = [{ ...inbox, autoExtend: true, renewalFailCount: 3 }, other];
  storage.scheduledAddressBatch = { count: 1, due: Date.now() - 1 };
  await runAddressBatch(async () => inbox);
  expect(storage.addresses).toMatchObject([
    { id: inbox.id, autoExtend: false, renewalFailCount: 0, nickname: 'Batch inbox' },
    other,
  ]);
  expect(storedBatches[storedBatches.length - 1]).toMatchObject({
    scheduledAddressBatchResult: { created: 1, requested: 1 },
    addresses: expect.any(Array),
  });
  const disabled = {
    ...inbox,
    provider: 'missing-provider',
    autoExtend: false,
    token: 'secret',
    expiresAt: Date.now() + 10000,
  };
  expect(
    applyAddressTagRules(
      disabled,
      [{ ...rule, nickname: undefined, autoRenew: 'enable' }],
      'batch.completed'
    )
  ).toBe(disabled);
});

test('site and autofill automation require the original mailbox identity and exact site scope', async () => {
  const { applySiteAddressAutomation } = await import('@/features/address/address-automation.js');
  const host = 'account.example.com';
  storage.addressTagRules = [
    {
      tag: 'Opened',
      terms: 'example.com',
      color: '#123456',
      trigger: 'site.visited',
      field: 'website',
    },
    {
      tag: 'Filled',
      terms: host,
      color: '#123456',
      trigger: 'autofill.completed',
      field: 'website',
    },
  ];
  const profiles = { [host]: { lastAddressId: inbox.id, lastEmail: other.address } };
  storage.siteProfiles = profiles;
  await applySiteAddressAutomation('site.visited', host);
  expect(storage.addresses).toEqual([inbox, other]);
  profiles[host].lastEmail = inbox.address;
  await applySiteAddressAutomation('site.visited', 'account.example.com.invalid');
  expect(storage.addresses).toEqual([inbox, other]);
  await applySiteAddressAutomation('site.visited', host);
  await applySiteAddressAutomation('autofill.completed', host);
  expect(storage.addresses).toMatchObject([
    { id: inbox.id, tags: [{ name: 'Opened' }, { name: 'Filled' }] },
    other,
  ]);
});

test('tag automation reacts to membership edits without reacting to color edits', async () => {
  const { applyManualAddressTagRules } = await import('@/features/address/address-automation.js');
  const before = { ...inbox, tags: [{ name: 'User', color: '#123456' }] };
  const rules = [
    { tag: 'Derived', terms: 'example.test', color: '#123456', trigger: 'address.tagChanged' },
  ] as const;
  const recolored = { ...before, tags: [{ name: 'User', color: '#234567' }] };
  expect(await applyManualAddressTagRules(before, recolored, rules)).toBe(recolored);
  expect((await applyManualAddressTagRules(before, { ...before, tags: [] }, rules)).tags).toEqual([
    { name: 'Derived', color: '#123456' },
  ]);
});

test('verification warning waits for the configured deadline and drops an expired code', async () => {
  const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
  const start = Date.UTC(2026, 10, 23, 12);
  let now = start;
  const original = Date.now;
  Date.now = () => now;
  try {
    storage.verificationPreferences = { maxAgeMinutes: 5 };
    await upsertMailboxRule({
      trigger: 'verification.expiring',
      field: 'subject',
      contains: 'verification',
      label: 'Expires soon',
    });
    const source = {
      ...message,
      subject: 'Your verification code',
      received_at: start,
      otp: '715292',
      body_plain: 'Your verification code: 715292',
    };
    await storeNewMessages(inbox.address, [source]);
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ wakeAt: start + 3 * 60_000 }]);
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    now = start + 3 * 60_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Expires soon'] });
    await storeNewMessages(inbox.address, [
      { ...source, otp: '715293', body_plain: 'Your verification code: 715293' },
    ]);
    await updateEmailLabelsMap(() => ({}));
    now = start + 5 * 60_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({});
    expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  } finally {
    Date.now = original;
  }
});

test('magic-link expiry warns once and keeps the link out of the durable journal', async () => {
  const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const start = Date.UTC(2026, 10, 23, 12);
  const original = Date.now;
  let now = start;
  Date.now = () => now;
  try {
    storage.verificationPreferences = { maxAgeMinutes: 5 };
    const rule = await upsertMailboxRule({
      trigger: 'verification.expiring',
      field: 'verificationKind',
      contains: 'link',
      label: 'Expires soon',
    });
    const url = 'https://example.com/verify?token=secret-link-value';
    const source = {
      ...message,
      subject: 'Sign in',
      received_at: start,
      body_plain: 'Click the link to sign in.',
      magicLinks: [{ url, score: 1, expiresAt: start + 4 * 60_000 }],
    };
    await storeNewMessages(inbox.address, [source]);
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ wakeAt: start + 2 * 60_000 }]);
    expect(JSON.stringify(storage[READ_JOURNAL_KEY])).not.toContain('secret-link-value');
    expect((await previewMailboxDraft(rule, [rule])).matches).toBe(1);
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    now = start + 2 * 60_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Expires soon'] });
    expect(storage[READ_JOURNAL_KEY]).toEqual([]);
    expect(storage.automationRuns).toMatchObject([
      { outcome: 'applied', triggers: ['verification.expiring'] },
    ]);
  } finally {
    Date.now = original;
  }
});

test('scheduled archiving and journal drain complete together and apply the address archive rule', async () => {
  const { upsertSiteRule, scheduleArchiveFromRule, SITE_RULE_ARCHIVE_ALARM } =
    await import('@/features/intelligence/site-rules.js');
  await import('@/entrypoints/background/address/periodic-checks.js');
  const realNow = Date.now;
  let now = Date.UTC(2026, 10, 25, 2);
  Date.now = () => now;
  try {
    storage.addressTagRules = [
      {
        tag: 'Archived by schedule',
        color: '#123456',
        terms: 'example.test',
        trigger: 'address.archived',
      },
    ];
    await upsertSiteRule({ domainPattern: 'example.com', autoArchiveDays: 1 });
    const deadline = await scheduleArchiveFromRule('example.com', inbox.id);
    expect(deadline).not.toBeNull();
    now += 86_400_000;
    await Promise.all([
      drainReadJournal(),
      ...alarmHandlers.map((handle) => handle({ name: SITE_RULE_ARCHIVE_ALARM })),
    ]);
    expect((storage.addresses as Address[]).find(({ id }) => id === inbox.id)).toMatchObject({
      accountStatus: 'archived',
      tags: [{ name: 'Archived by schedule' }],
    });
  } finally {
    Date.now = realNow;
  }
});

test('an address rule requests one earlier poll without restarting an existing deadline or creating a poll loop', async () => {
  const { applyAddressTagRules, isAddressTagRule } =
    await import('@/features/address/address-automation.js');
  const now = Date.now();
  const live: Address = { ...inbox, accountStatus: 'active', expiresAt: now + 3_600_000 };
  const rule = {
    tag: 'Check',
    terms: 'example.test',
    operation: 'keep' as const,
    color: '#123456',
    trigger: 'signup.completed' as const,
    pollSoonMinutes: 2,
  };
  expect(isAddressTagRule(rule)).toBe(true);
  const next = applyAddressTagRules(live, [rule], 'signup.completed', undefined, now);
  expect(next.providerPollSoonAt).toBe(now + 120_000);
  expect(applyAddressTagRules(next, [rule], 'signup.completed', undefined, now + 5_000)).toBe(next);
  const loop = { ...rule, trigger: 'poll.completed' as const };
  expect(isAddressTagRule(loop)).toBe(false);
  expect(applyAddressTagRules(live, [loop], 'poll.completed', undefined, now)).toBe(live);
});

test('address and mailbox conditions use the current device-local hour and weekday', async () => {
  const { inboxMetrics } = await import('@/features/automation/fields.js');
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const sunday = new Date(2026, 10, 29, 20, 45).getTime();
  const values = inboxMetrics(inbox, undefined, () => false, sunday);
  expect(values).toMatchObject({ localHour: 20, localWeekday: 0 });
  const clockRule = {
    tag: 'Weekend',
    color: '#123456',
    terms: '',
    metric: {
      field: 'localWeekday' as const,
      compare: 'equals' as const,
      count: 0,
    },
  };
  expect(
    applyAddressTagRules(inbox, [clockRule], 'address.created', undefined, sunday).tags
  ).toMatchObject([{ name: 'Weekend' }]);
  const rule = await upsertMailboxRule({
    field: 'subject',
    contains: 'invoice',
    label: 'Evening',
    conditionTree: {
      join: 'all',
      children: [{ kind: 'metric', field: 'localHour', compare: 'equals', count: 20 }],
    },
  });
  expect(ruleMatchesMessage(rule, message, inbox.address, undefined, values)).toBe(true);
});

test('a scheduled archive retries acknowledgement after restart without replaying its actions', async () => {
  const { upsertSiteRule, scheduleArchiveFromRule, loadArchiveSchedule } =
    await import('@/features/intelligence/site-rules.js');
  const { archiveDueAddresses } =
    await import('@/entrypoints/background/address/periodic-checks.js');
  const realNow = Date.now;
  let now = Date.UTC(2026, 10, 25, 2);
  Date.now = () => now;
  try {
    storage.addressTagRules = [
      { tag: 'Scheduled', terms: 'example.test', color: '#123456', trigger: 'address.archived' },
    ];
    await upsertSiteRule({ domainPattern: 'example.com', autoArchiveDays: 1 });
    await scheduleArchiveFromRule('example.com', inbox.id);
    now += 86_400_000;
    rejectBudget = true;
    await expect(archiveDueAddresses()).rejects.toThrow();
    expect(storage.addresses).toEqual([inbox, other]);
    expect((await loadArchiveSchedule())[inbox.id]).toBeDefined();
    rejectBudget = false;
    rejectArchiveAcknowledgement = true;
    await expect(archiveDueAddresses()).rejects.toThrow();
    expect((await loadArchiveSchedule())[inbox.id]).toBeDefined();
    expect(storage.addresses).toMatchObject([
      { id: inbox.id, accountStatus: 'archived', tags: [{ name: 'Scheduled' }] },
      { id: other.id },
    ]);
    const budget = structuredClone(storage.automationActionBudget);
    const address = structuredClone(storage.addresses);
    const runs = structuredClone(storage.automationRuns);
    const archiveCommit = storedBatches.find(
      (batch) => batch.addresses && batch.automationActionBudget
    );
    expect(archiveCommit?.automationRuns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          triggers: ['address.archived'],
          plannedActions: 2,
          eventIds: [],
        }),
      ])
    );
    rejectArchiveAcknowledgement = false;
    await archiveDueAddresses();
    expect(await loadArchiveSchedule()).toEqual({});
    expect(storage.addresses).toEqual(address);
    expect(storage.automationActionBudget).toEqual(budget);
    expect(storage.automationRuns).toEqual(runs);
  } finally {
    Date.now = realNow;
  }
});

test('an immediate address rule commits its receipt and budget with the address change', async () => {
  const { applyAddressAutomationEvent } = await import('@/features/address/address-automation.js');
  storage.addressTagRules = [
    { tag: 'Verified', terms: 'example.test', color: '#123456', trigger: 'verification.completed' },
  ];
  rejectBudget = true;
  await expect(
    applyAddressAutomationEvent('verification.completed', new Set([inbox.id]))
  ).rejects.toThrow();
  expect(storage.automationRuns).toMatchObject([
    {
      outcome: 'failed',
      ruleResults: [{ scope: 'address', completed: 0, failed: 1 }],
    },
  ]);
  expect(storage.addresses).toEqual([inbox, other]);
  rejectBudget = false;
  await applyAddressAutomationEvent('verification.completed', new Set([inbox.id]));
  const commit = storedBatches.find((batch) => batch.addresses && batch.automationActionBudget);
  expect(commit?.addresses).toMatchObject([{ tags: [{ name: 'Verified' }] }, { id: other.id }]);
  expect(commit?.automationRuns).toMatchObject([
    {
      triggers: ['verification.completed'],
      plannedActions: 1,
      completedActions: 1,
      failedActions: 0,
      outcome: 'applied',
      eventIds: [],
    },
    { outcome: 'failed' },
  ]);
  await applyAddressAutomationEvent('verification.completed', new Set([inbox.id]));
  expect(storage.automationRuns).toEqual(commit?.automationRuns);
});

test(
  'permanent deletion atomically queues an opaque review and never replays a missing message',
  async () => {
    const { deleteArchivedEmail } = await import('@/features/archived-mail/archived-actions.js');
    const { archivedEmailsByAddressKey } = await import('@/utils/storage/storage-keys.js');
    const { getAutomationWorkflowReviews } =
      await import('@/features/automation/mail-state-journal.js');
    const { browser } = await import('wxt/browser');
    const original = { ...message, original_inbox: inbox.address, body_plain: 'private text' };
    storage[storedEmailsByAddressKey(inbox.id)] = [];
    const archivedKey = archivedEmailsByAddressKey(inbox.id);
    storage[archivedKey] = [original];
    await upsertMailboxRule({
      trigger: 'mail.purged',
      contains: 'invoice',
      field: 'subject',
      workflowId: 'audit',
    });
    const remove = () =>
      deleteArchivedEmail(
        browser,
        original,
        { archivedEmails: [original] },
        { setArchivedEmails: () => {}, setShowToast: () => {}, loadAddresses: async () => {} }
      );
    await remove();
    const patch = storedBatches.find((batch) => 'automationWorkflowReviews' in batch);
    expect(patch?.[archivedKey]).toEqual([]);
    expect(patch?.automationWorkflowReviews).toMatchObject([
      { workflowId: 'audit', emailId: message.id },
    ]);
    expect(JSON.stringify(patch?.automationWorkflowReviews)).not.toContain('private text');
    await remove();
    expect(await getAutomationWorkflowReviews()).toHaveLength(1);
  },
  MAILBOX_TRANSACTION_TIMEOUT_MS
);

test(
  'saved searches match newly ingested mail and edits invalidate a captured query',
  async () => {
    const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
    const filter = {
      id: 'search',
      name: 'Bills',
      searchQuery: 'invoice',
      hasOTP: false,
      senderDomain: '',
    };
    storage.savedSearchFilters = [filter];
    await upsertMailboxRule({
      trigger: 'savedSearch.matched',
      savedSearchId: 'search',
      contains: '',
      field: 'subject',
      label: 'Bills',
    });
    await storeNewMessages(inbox.address, [
      { ...message, id: 'first' },
      { ...message, id: 'unrelated', subject: 'Hello' },
    ]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [`${inbox.address}_first`]: ['Bills'] });
    await storeNewMessages(inbox.address, [{ ...message, id: 'pending' }]);
    storage.savedSearchFilters = [{ ...filter, searchQuery: 'changed' }];
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [`${inbox.address}_first`]: ['Bills'] });
  },
  MAILBOX_TRANSACTION_TIMEOUT_MS
);

test('mailbox counters fire on a crossing and keep different inboxes independent', async () => {
  const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
  await upsertMailboxRule({
    trigger: 'counter.threshold',
    threshold: 2,
    contains: 'invoice',
    field: 'subject',
    label: 'Threshold',
  });
  await storeNewMessages(inbox.address, [{ ...message, id: 'first' }]);
  await storeNewMessages(other.address, [{ ...message, id: 'first' }]);
  await drainReadJournal();
  expect(storage.emailLabels).toBeUndefined();
  await storeNewMessages(inbox.address, [
    { ...message, id: 'second' },
    { ...message, id: 'third' },
  ]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [`${inbox.address}_second`]: ['Threshold'] });
});

test('activity thresholds record one workflow review with the crossing event', async () => {
  const { addActivityEvents } = await import('@/utils/activity/activity-tracker.js');
  await upsertMailboxRule({
    trigger: 'activity.threshold',
    activityType: 'email_received',
    threshold: 2,
    field: 'recipient',
    contains: '',
    workflowId: 'review',
  });
  await addActivityEvents(
    [inbox.address, other.address, inbox.address, inbox.address].map((address, index) => ({
      type: 'email_received' as const,
      data: { address, emailId: String(index) },
    }))
  );
  const patch = storedBatches.find((batch) => 'automationWorkflowReviews' in batch);
  expect(patch?.automationWorkflowReviews).toMatchObject([
    { workflowId: 'review', addressId: inbox.id, emailId: '2' },
  ]);
  expect(patch?.activityEvents).toHaveLength(4);
});

test('quiet hours defer an action and once-per-message survives a new matching transition', async () => {
  const { saveAutomationQuietHours } = await import('@/features/automation/execution-policy.js');
  await saveAutomationQuietHours({ from: '22:00', until: '07:00' });
  await upsertMailboxRule({
    trigger: 'mail.read',
    field: 'subject',
    contains: 'invoice',
    label: 'Later',
    oncePer: 'message',
  });
  const original = Date.now;
  let now = Date.UTC(2026, 10, 24, 6, 30);
  Date.now = () => now;
  try {
    await commitReadOperations([read]);
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([{ wakeAt: Date.UTC(2026, 10, 24, 7) }]);
    now = Date.UTC(2026, 10, 24, 7);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Later'] });
    await updateEmailLabelsMap(() => ({}));
    await commitReadOperations([{ ...read, read: false }]);
    await commitReadOperations([read]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({});
  } finally {
    Date.now = original;
  }
});

test('address rules pin locally and queue a review that can be claimed only once', async () => {
  const { claimAddressAutomationReview, applyAddressTagRules } =
    await import('@/features/address/address-automation.js');
  const { orderAddressList } = await import('@/features/address/address-list-order.js');
  const rule = {
    tag: 'Review',
    color: '#123456',
    terms: 'example.test',
    operation: 'keep',
    pinned: true,
    reviewAction: 'delete',
  } as const;
  const proposed = applyAddressTagRules(inbox, [rule]);
  expect(proposed.automationAddressReview?.action).toBe('delete');
  expect(orderAddressList([other, proposed], 'custom', {}, () => 0).map(({ id }) => id)).toEqual([
    inbox.id,
    other.id,
  ]);
  storage.addresses = [proposed, other];
  storage.addressTagRules = [rule];
  const review = proposed.automationAddressReview;
  if (!review) throw new Error('Expected a review');
  const outcomes = await Promise.all([
    claimAddressAutomationReview(proposed, review),
    claimAddressAutomationReview(proposed, review),
  ]);
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  expect(storage.addresses).toHaveLength(2);
});

test('a confirmed batch preserves an existing schedule and commits a new job with its claim', async () => {
  const { claimAddressAutomationReview, applyAddressTagRules } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Review batch',
    color: '#123456',
    terms: 'example.test',
    operation: 'keep',
    reviewAction: 'batch',
    reviewBatch: { count: 2, minutes: 5 },
  } as const;
  const proposed = applyAddressTagRules(inbox, [rule]);
  const review = proposed.automationAddressReview;
  if (!review) throw new Error('Expected a review');
  storage.addresses = [proposed, other];
  storage.addressTagRules = [rule];
  storage.scheduledAddressBatch = { count: 1, due: Date.now() + 300_000 };
  await expect(claimAddressAutomationReview(proposed, review)).rejects.toThrow(
    'address-batch-already-scheduled'
  );
  expect(storage.addresses).toEqual([proposed, other]);
  delete storage.scheduledAddressBatch;
  await claimAddressAutomationReview(proposed, review);
  expect(storedBatches[storedBatches.length - 1]).toMatchObject({
    scheduledAddressBatch: { count: 2 },
    addresses: [{ id: inbox.id, automationAddressReview: { handled: true } }, other],
  });
});

test('copy and share proposals bind to the exact inbox and cannot be replayed', async () => {
  const { applyAddressTagRules, claimAddressAutomationReview } =
    await import('@/features/address/address-automation.js');
  for (const action of ['copy', 'share'] as const) {
    const rule = { tag: 'Review', color: '#123456', terms: 'example.test', reviewAction: action };
    const proposed = applyAddressTagRules(inbox, [rule]);
    const review = proposed.automationAddressReview;
    if (!review) throw new Error('Expected a review');
    storage.addresses = [proposed, other];
    storage.addressTagRules = [rule];
    expect(await claimAddressAutomationReview(other, review)).toBeNull();
    expect(await claimAddressAutomationReview(proposed, review)).toMatchObject({
      id: inbox.id,
      automationAddressReview: { action, handled: true },
    });
    expect(await claimAddressAutomationReview(proposed, review)).toBeNull();
  }
});

test('condition operators match exact values, attachment collections, counts and UTC dates', async () => {
  const rule = await upsertMailboxRule({
    contains: '',
    label: 'Billing',
    conditionTree: {
      join: 'all',
      children: [
        { field: 'senderDomain', text: 'example.com', operator: 'equals' },
        { field: 'subject', text: 'Invoice', operator: 'startsWith' },
        { field: 'attachmentName', text: 'invoice-*.pdf', operator: 'glob' },
        { field: 'attachmentType', text: 'pdf', operator: 'endsWith' },
        { kind: 'attachmentCount', compare: 'equals', count: 1 },
        { kind: 'receivedDate', compare: 'on', date: '2026-11-23' },
        { kind: 'fact', fact: 'attachment' },
      ],
    },
  });
  const mail = {
    ...message,
    subject: 'Invoice 123',
    attachments: [{ filename: 'Invoice-123.PDF', mimeType: 'application/pdf; version=1' }],
    received_at: Date.UTC(2026, 10, 23, 23, 59) / 1000,
  };
  expect(ruleMatchesMessage(rule, mail)).toBe(true);
  expect(ruleMatchesMessage(rule, { ...mail, from: 'user@notexample.com' })).toBe(false);
  expect(ruleMatchesMessage(rule, { ...mail, attachments: undefined, hasAttachment: true })).toBe(
    false
  );
  expect(ruleMatchesMessage(rule, { ...mail, received_at: mail.received_at + 60 })).toBe(false);
  const { validMailboxConditionTree } = await import('@/features/intelligence/rule-validation.js');
  expect(
    validMailboxConditionTree({
      join: 'all',
      children: [{ kind: 'receivedDate', compare: 'on', date: '2026-02-30' }],
    })
  ).toBe(false);
});

test('inherited labels are searchable per inbox and leave the durable map unchanged', async () => {
  const { visibleEmailLabels, virtualLabelsByInbox } =
    await import('@/utils/email/virtual-email-labels.js');
  const { matchesAutomationSearch } = await import('@/features/automation/saved-search.js');
  const tagged = { ...inbox, tags: [{ name: 'Banking', color: '#123456' }] };
  const labels = { [key]: ['Receipts'] };
  const inherited = virtualLabelsByInbox([tagged, other]);
  expect(visibleEmailLabels(message, inbox.address, labels, inherited)).toEqual([
    'Receipts',
    '@Banking',
  ]);
  expect(
    visibleEmailLabels(
      { ...message, original_inbox: other.address },
      inbox.address,
      labels,
      inherited
    )
  ).toEqual([]);
  expect(
    matchesAutomationSearch(message, inbox.address, true, [], { searchQuery: '@banking' }, tagged)
  ).toBe(true);
  expect(
    matchesAutomationSearch(message, inbox.address, true, [], { searchQuery: '@banking' }, inbox)
  ).toBe(false);
  expect(labels).toEqual({ [key]: ['Receipts'] });
});

test('notification quiet hours use the same overnight UTC interval as queued rules', async () => {
  const { isAutomationQuietNow } = await import('@/features/automation/execution-policy.js');
  storage.automationQuietHours = { from: '22:30', until: '07:15' };
  expect(await isAutomationQuietNow(Date.UTC(2026, 10, 23, 22, 29))).toBe(false);
  expect(await isAutomationQuietNow(Date.UTC(2026, 10, 23, 22, 30))).toBe(true);
  expect(await isAutomationQuietNow(Date.UTC(2026, 10, 24, 7, 14))).toBe(true);
  expect(await isAutomationQuietNow(Date.UTC(2026, 10, 24, 7, 15))).toBe(false);
});

test('gallery 18 suppresses notification delivery across inboxes only during quiet hours', async () => {
  const { storeNewMessages } = await import('@/entrypoints/background/address/email-storage.js');
  const { saveAutomationQuietHours } = await import('@/features/automation/execution-policy.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 28, 22);
  Date.now = () => now;
  try {
    storage.notificationSettings = { enabled: true, soundEnabled: false };
    await saveAutomationQuietHours({ from: '22:00', until: '07:00' });
    await storeNewMessages(inbox.address, [{ ...message, id: 'quiet-a', received_at: now }]);
    await storeNewMessages(other.address, [{ ...message, id: 'quiet-b', received_at: now }]);
    expect(summaryNotifications).toEqual([]);

    now = Date.UTC(2026, 10, 29, 7);
    await storeNewMessages(inbox.address, [{ ...message, id: 'morning', received_at: now }]);
    expect(summaryNotifications).toHaveLength(1);
  } finally {
    Date.now = clock;
  }
});

test('catalog v3 recipe 60 silences non-verification mail during an overnight interval', async () => {
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    silenceNotifications: true,
    conditionTree: {
      join: 'all',
      children: [
        {
          join: 'any',
          children: [
            { kind: 'metric', field: 'localHour', compare: 'atLeast', count: 22 },
            { kind: 'metric', field: 'localHour', compare: 'lessThan', count: 7 },
          ],
        },
        { join: 'none', children: [{ kind: 'fact', fact: 'otp' }] },
      ],
    },
  });
  const clock = Date.now;
  try {
    Date.now = () => new Date(2026, 10, 25, 23).getTime();
    const otp = { ...message, id: 'code', otp: '482901' };
    expect((await applyMailboxRulesToNewMessages(inbox, [message, otp])).silencedIds).toEqual(
      new Set([message.id])
    );
    Date.now = () => new Date(2026, 10, 26, 12).getTime();
    expect((await applyMailboxRulesToNewMessages(inbox, [message])).silencedIds.size).toBe(0);
  } finally {
    Date.now = clock;
  }
});

test('catalog v3 recipe 54 routes reliably detected non-English mail without mislabeling unknown text', async () => {
  await upsertMailboxRule({
    contains: '',
    label: 'Intl',
    conditions: [{ field: 'messageLanguage', operator: 'notEquals', text: 'en' }],
  });
  const en = {
    ...message,
    id: 'english',
    body_plain: 'Please read this message and let us know if you have your copy.',
  };
  const fr = {
    ...message,
    id: 'french',
    body_plain: 'Merci pour votre demande. Veuillez vérifier cette facture avec nous.',
  };
  const unknown = { ...message, id: 'unknown', subject: 'OK', body_plain: '42' };
  const declared = { ...en, id: 'declared', raw_source: 'Content-Language: fr-CA\r\n\r\nBody' };
  const result = await applyMailboxRulesToNewMessages(inbox, [en, fr, unknown, declared]);
  expect(result.matchedCount).toBe(2);
  expect(storage.emailLabels).toEqual({
    [`${inbox.address}_french`]: ['Intl'],
    [`${inbox.address}_declared`]: ['Intl'],
  });
});

test('catalog v3 recipe 38 requests one earlier poll for a remembered signup inbox', async () => {
  const { applySiteAddressAutomation } = await import('@/features/address/address-automation.js');
  const now = Date.now();
  const host = 'shop.example.com';
  const active: Address = { ...inbox, accountStatus: 'active', expiresAt: now + 3_600_000 };
  storage.addresses = [active, other];
  storage.siteProfiles = { [host]: { lastAddressId: inbox.id, lastEmail: inbox.address } };
  storage.addressTagRules = [
    {
      tag: 'Signup boost',
      terms: 'signup',
      field: 'formType',
      trigger: 'site.visited',
      operation: 'keep',
      pollSoonMinutes: 5,
      color: '#123456',
    },
  ];
  await applySiteAddressAutomation('site.visited', host);
  await applySiteAddressAutomation('site.visited', host, { facts: { formType: 'checkout' } });
  expect(storage.addresses).toEqual([active, other]);
  await applySiteAddressAutomation('site.visited', host, { facts: { formType: 'signup' } });
  const [changed, untouched] = storage.addresses as Address[];
  expect(changed.providerPollSoonAt).toBeGreaterThanOrEqual(now + 300_000);
  expect(untouched).toEqual(other);
  await applySiteAddressAutomation('site.visited', host, { facts: { formType: 'signup' } });
  expect(storage.addresses).toEqual([changed, untouched]);
});

test('catalog v3 recipe 59 alerts once for an empty tagged inbox and skips fresh mail', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const base = Date.UTC(2026, 10, 25, 7);
  const clock = Date.now;
  Date.now = () => base;
  const active: Address = {
    ...inbox,
    accountStatus: 'active',
    createdAt: base - 4 * 86_400_000,
    tags: [{ name: 'Critical', color: '#123456' }],
  };
  storage.addresses = [active, other];
  storage[storedEmailsByAddressKey(inbox.id)] = [];
  storage.notificationSettings = { enabled: true };
  try {
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      contains: '',
      name: 'Inbox inactivity',
      schedule: { addressId: inbox.id, utcTime: '08:00', inactivity: { days: 3, tag: 'critical' } },
      scheduledSummary: true,
    });
    Date.now = () => base + 3_600_000;
    await drainReadJournal();
    await drainRuleEffects();
    await drainReadJournal();
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(1);
    Date.now = () => base + 86_400_000 + 3_600_000;
    await drainReadJournal();
    storage[storedEmailsByAddressKey(inbox.id)] = [{ ...message, received_at: Date.now() - 5000 }];
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(1);
  } finally {
    Date.now = clock;
  }
});

test('regular-expression conditions reject unsafe syntax and bound work', async () => {
  const { validMailboxCondition } = await import('@/features/intelligence/rule-validation.js');
  const condition = {
    field: 'subject',
    operator: 'regex',
    text: '^(security|new device)\\D+$',
  } as const;
  const rule = await upsertMailboxRule({
    contains: '',
    conditions: [condition],
    label: 'Security',
  });
  expect(ruleMatchesMessage(rule, { ...message, subject: 'New Device detected' })).toBe(true);
  expect(ruleMatchesMessage(rule, { ...message, subject: 'SECURITY 123' })).toBe(false);
  expect(ruleMatchesMessage(rule, { ...message, subject: `SECURITY ${'a'.repeat(17_000)}` })).toBe(
    false
  );
  expect(validMailboxCondition({ ...condition, text: '(?<=prefix)x' })).toBe(false);
  expect(validMailboxCondition({ ...condition, text: '(a+)\\1' })).toBe(false);
  expect(validMailboxCondition({ ...condition, text: 'a{1000}' })).toBe(false);
  await expect(
    upsertMailboxRule({
      contains: '',
      conditions: [condition, condition],
      label: 'Too many',
      conditionTree: { join: 'all', children: [condition] },
    })
  ).rejects.toThrow('rule-invalid-match');
  const hostile = await upsertMailboxRule({
    contains: '',
    conditions: [{ ...condition, text: '^(a+)+$' }],
    label: 'Safe matcher',
  });
  expect(ruleMatchesMessage(hostile, { ...message, subject: `${'a'.repeat(15_000)}!` })).toBe(
    false
  );
});

test('gallery 10 labels first contact across archived inbox history and matching delivery identity', async () => {
  const { archivedEmailsByAddressKey } = await import('@/utils/storage/storage-keys.js');
  const { firstContactKeys } = await import('@/utils/email/first-contact.js');
  const previous = { ...message, from: 'Display <SENDER@EXAMPLE.COM>', received_at: 500 };
  storage[archivedEmailsByAddressKey(other.id)] = [previous];
  const earliest = firstContactKeys(
    { [inbox.address]: [message] },
    { [other.address]: [previous] }
  );
  expect(earliest).toEqual(new Set([`${other.address}_${message.id}`]));
  const rule = await upsertMailboxRule({
    contains: '',
    label: 'New sender',
    conditionTree: { join: 'all', children: [{ kind: 'fact', fact: 'firstContact' }] },
  });
  expect(ruleMatchesMessage(rule, message, inbox.address)).toBe(false);
  expect((await applyMailboxRulesToNewMessages(inbox, [message])).matchedCount).toBe(0);
  expect((await applyMailboxRulesToNewMessages(other, [previous])).matchedCount).toBe(1);
  expect(storage.emailLabels).toEqual({ [`${other.address}_${message.id}`]: ['New sender'] });
});

test('provider fallback is confirmed once and atomically changes only the default', async () => {
  const { applyAddressTagRules, claimAddressAutomationReview } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Provider fallback',
    color: '#123456',
    terms: 'example.test',
    operation: 'keep',
    trigger: 'provider.pollFailed',
    reviewAction: 'switchProvider',
    reviewProvider: 'burner',
  } as const;
  const current = applyAddressTagRules(inbox, [rule], 'provider.pollFailed');
  const review = current.automationAddressReview;
  if (!review) throw new Error('Expected provider review');
  storage.addressTagRules = [rule];
  storage.addresses = [current, other];
  storage.selectedProvider = 'guerrilla';
  expect(
    await claimAddressAutomationReview(current, { ...review, providerId: 'unknown' })
  ).toBeNull();
  expect(storage.selectedProvider).toBe('guerrilla');
  const outcomes = await Promise.all([
    claimAddressAutomationReview(current, review),
    claimAddressAutomationReview(current, review),
  ]);
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  expect(storedBatches.filter((patch) => 'selectedProvider' in patch)).toEqual([
    expect.objectContaining({
      selectedProvider: 'burner',
      addresses: [
        expect.objectContaining({
          id: inbox.id,
          provider: 'guerrilla',
          automationAddressReview: { ...review, handled: true },
        }),
        other,
      ],
    }),
  ]);
});

test('regex exclusions and None groups require a definite non-match', async () => {
  const { MAX_REGEX_INPUT, MAX_REGEX_VALUES } =
    await import('@/features/intelligence/rule-regex.js');
  const subject = { field: 'subject', text: 'Receipt', operator: 'regex' } as const;
  const exception = await upsertMailboxRule({
    contains: 'notice',
    field: 'subject',
    label: 'Notice',
    conditions: [{ ...subject, exclude: true }],
  });
  const nested = await upsertMailboxRule({
    contains: 'notice',
    field: 'subject',
    label: 'No receipt attachment',
    conditionTree: {
      join: 'all',
      children: [
        { ...subject, exclude: true },
        { join: 'none', children: [{ ...subject, field: 'attachmentName' }] },
      ],
    },
  });
  const mail = { ...message, subject: 'Notice', attachments: [] };
  expect(ruleMatchesMessage(exception, mail)).toBe(true);
  expect(ruleMatchesMessage(nested, mail)).toBe(true);
  expect(ruleMatchesMessage(exception, { ...mail, subject: 'Notice Receipt' })).toBe(false);
  const oversized = { ...mail, subject: `Notice ${'x'.repeat(MAX_REGEX_INPUT)}` };
  expect(ruleMatchesMessage(exception, oversized)).toBe(false);
  expect(ruleMatchesMessage(nested, oversized)).toBe(false);

  const attachment = { filename: 'summary.pdf', mimeType: 'application/pdf' };
  const withinBudget = Array.from({ length: MAX_REGEX_VALUES }, () => attachment);
  expect(ruleMatchesMessage(nested, { ...mail, attachments: withinBudget })).toBe(true);
  const receipt = { ...attachment, filename: 'Receipt.pdf' };
  expect(ruleMatchesMessage(nested, { ...mail, attachments: [receipt, ...withinBudget] })).toBe(
    false
  );
  expect(ruleMatchesMessage(nested, { ...mail, attachments: [...withinBudget, receipt] })).toBe(
    false
  );
});

for (const trigger of ['mail.received', 'mail.read'] as const) {
  test(`unavailable first-contact history leaves other ${trigger} rules running`, async () => {
    await upsertMailboxRule({
      trigger,
      contains: '',
      label: 'First sender',
      conditionTree: { join: 'all', children: [{ kind: 'fact', fact: 'firstContact' }] },
    });
    await upsertMailboxRule({
      trigger,
      contains: 'invoice',
      field: 'subject',
      label: 'Billing',
    });
    if (trigger === 'mail.read') await commitReadOperations([read]);
    rejectHistoryRead = true;
    if (trigger === 'mail.received') {
      const result = await applyMailboxRulesToNewMessages(inbox, [message]);
      expect(result.matchedCount).toBe(1);
    } else {
      await drainReadJournal();
      expect(storage[READ_JOURNAL_KEY]).toEqual([]);
    }
    expect(storage.emailLabels).toEqual({ [key]: ['Billing'] });
  });
}

test('a same-provider fallback leaves the review slot available to the next eligible rule', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const fallback = {
    tag: 'Fallback',
    color: '#123456',
    terms: 'example.test',
    operation: 'keep',
    trigger: 'provider.pollFailed',
    reviewAction: 'switchProvider',
    reviewProvider: 'burner',
  } as const;
  const sameProvider = { ...fallback, tag: 'Current provider', reviewProvider: inbox.provider };
  expect(applyAddressTagRules(inbox, [sameProvider], 'provider.pollFailed')).toBe(inbox);
  expect(
    applyAddressTagRules(inbox, [sameProvider, fallback], 'provider.pollFailed')
  ).toMatchObject({
    provider: inbox.provider,
    automationAddressReview: { action: 'switchProvider', providerId: 'burner' },
  });
});

test('stored preview explains an exclusive label replacement and rejects a stale diff', async () => {
  const { applyStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
  storage.emailLabelCatalog = [
    { name: 'Open', color: '#456789', group: 'Status', exclusive: true },
    { name: 'Done', color: '#987654', group: 'status', exclusive: true },
  ];
  storage.emailLabels = { [key]: ['Open', 'Keep'] };
  const rule = await upsertMailboxRule({ contains: 'invoice', field: 'subject', label: 'Done' });
  const preview = await previewStoredMailboxRule(rule.id);
  if (!preview) throw new Error('missing-preview');
  expect(preview.labelDiff.get(key)).toEqual({ before: ['Open', 'Keep'], after: ['Keep', 'Done'] });
  expect(storage.emailLabels).toEqual({ [key]: ['Open', 'Keep'] });
  await updateEmailLabelsMap((map) => ({ ...map, [key]: ['Open', 'Keep', 'Newer'] }));
  await expect(applyStoredMailboxRule(preview, { label: true, archive: false })).rejects.toThrow(
    'rule-preview-stale'
  );
  const refreshed = await previewStoredMailboxRule(rule.id);
  if (!refreshed) throw new Error('missing-preview');
  await applyStoredMailboxRule(refreshed, { label: true, archive: false });
  expect(storage.emailLabels).toEqual({ [key]: ['Keep', 'Newer', 'Done'], [otherKey]: ['Done'] });
  const { labelColorFor } = await import('@/utils/email/email-label-catalog.js');
  const catalog = storage.emailLabelCatalog as Parameters<typeof labelColorFor>[0];
  expect(labelColorFor(catalog, 'Open')).toBe(labelColorFor(catalog, 'Done'));
});

test('presence, list membership, and inclusive range conditions preserve missing-field behavior', async () => {
  const rule = await upsertMailboxRule({
    contains: '',
    label: 'Receipt',
    conditionTree: {
      join: 'all',
      children: [
        { field: 'body', text: '', operator: 'missing' },
        { field: 'senderDomain', text: 'example.com, example.org', operator: 'in' },
        { kind: 'attachmentCount', compare: 'between', count: 1, maxCount: 2 },
        { kind: 'receivedDate', compare: 'between', date: '2026-11-01', untilDate: '2026-11-03' },
      ],
    },
  });
  const attachment = { filename: 'receipt.pdf', mimeType: 'application/pdf' };
  const invoice = { ...message, attachments: [attachment], received_at: Date.UTC(2026, 10, 3, 23) };
  expect(ruleMatchesMessage(rule, invoice)).toBe(true);
  expect(ruleMatchesMessage(rule, { ...invoice, body: 'present' })).toBe(false);
  expect(ruleMatchesMessage(rule, { ...invoice, attachments: undefined })).toBe(false);
  expect(
    ruleMatchesMessage(rule, { ...invoice, attachments: [attachment, attachment, attachment] })
  ).toBe(false);
  expect(ruleMatchesMessage(rule, { ...invoice, received_at: Date.UTC(2026, 10, 4) })).toBe(false);
});

test('once per sender uses the same UTC day across different inboxes', async () => {
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 24, 23, 59);
  Date.now = () => now;
  try {
    await upsertMailboxRule({
      trigger: 'mail.read',
      contains: 'invoice',
      field: 'subject',
      label: 'Sender',
      oncePer: 'sender-day',
    });
    await commitReadOperations([read, { ...read, casings: [other.address] }]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Sender'] });
    expect(JSON.stringify(storage.automationOnceExecutions)).not.toContain('sender@example.com');
    now += 60_000;
    await commitReadOperations([{ ...read, casings: [other.address], read: false }]);
    await commitReadOperations([{ ...read, casings: [other.address] }]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Sender'], [otherKey]: ['Sender'] });
  } finally {
    Date.now = clock;
  }
});

test('queued rule chaining survives another drain and stops a cycle', async () => {
  const base = { trigger: 'rule.chained', contains: 'invoice', field: 'subject' } as const;
  const second = await upsertMailboxRule({ ...base, label: 'Second' });
  const first = await upsertMailboxRule({ ...base, label: 'First', nextRuleId: second.id });
  await upsertMailboxRule({ ...second, nextRuleId: first.id });
  await upsertMailboxRule({
    ...base,
    trigger: 'mail.read',
    nextRuleId: first.id,
    disableAfterRun: true,
  });
  await commitReadOperations([read, { ...read, casings: [other.address] }]);
  await drainReadJournal();
  expect(storage[READ_JOURNAL_KEY]).toHaveLength(1);
  expect(storage.emailLabels).toBeUndefined();
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['First'] });
  await drainReadJournal();
  expect(storage[READ_JOURNAL_KEY]).toEqual([]);
  expect(storage.emailLabels).toEqual({ [key]: ['First', 'Second'] });
});

test('snooze defers a second queued match and scheduled reports are recorded once per slot', async () => {
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 24, 8);
  Date.now = () => now;
  try {
    const snoozed = await upsertMailboxRule({
      trigger: 'mail.read',
      contains: 'invoice',
      field: 'subject',
      name: 'Read invoices',
      label: 'Snoozed',
      snoozeAfterMinutes: 15,
    });
    const report = await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:15' },
      name: 'Daily',
      contains: 'invoice',
      field: 'subject',
      scheduledReport: true,
      disableAfterRun: true,
    });
    storage.mailboxRuleMatchStats = {
      [report.id]: { failedActions: 2 },
      [snoozed.id]: { failedActions: 5 },
      deletedRule: { failedActions: 20 },
    };
    await commitReadOperations([read, { ...read, casings: [other.address] }]);
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Snoozed'] });
    expect(storage[READ_JOURNAL_KEY]).toMatchObject([
      { addressId: other.id, wakeAt: now + 900_000 },
    ]);
    now += 900_000;
    await drainReadJournal();
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Snoozed'], [otherKey]: ['Snoozed'] });
    expect(storage.automationRuleReports).toEqual([
      {
        ruleId: report.id,
        name: 'Daily',
        slot: now,
        count: 1,
        failedActionsToDate: 2,
        ruleFailures: [
          { ruleId: snoozed.id, name: 'Read invoices', failedActions: 5 },
          { ruleId: report.id, name: 'Daily', failedActions: 2 },
        ],
      },
    ]);
    now += 86_400_000;
    await drainReadJournal();
    expect(storage.automationRuleReports).toHaveLength(1);
  } finally {
    Date.now = clock;
  }
});

test('address conditions inspect provider instance and tag metadata', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const address = {
    ...inbox,
    instanceUrl: 'https://instance.example/v2',
    tags: [{ name: 'Work', color: '#111111' }],
  };
  const base = { tag: 'Matched', color: '#222222' };
  expect(
    applyAddressTagRules(address, [{ ...base, field: 'instance', terms: 'instance.example' }]).tags
  ).toHaveLength(2);
  expect(
    applyAddressTagRules(address, [{ ...base, field: 'tag', terms: 'work' }]).tags
  ).toHaveLength(2);
  expect(applyAddressTagRules(address, [{ ...base, field: 'tag', terms: 'wor' }])).toBe(address);
});

test('a rule that stops after preview cannot apply to stored mail', async () => {
  const { applyStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'One shot',
    disableAfterRun: true,
  });
  const preview = await previewStoredMailboxRule(rule.id);
  if (!preview) throw new Error('missing-preview');
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(await previewStoredMailboxRule(rule.id)).toBeNull();
  await expect(applyStoredMailboxRule(preview, { label: true, archive: false })).rejects.toThrow(
    'rule-preview-stale'
  );
  expect(storage.emailLabels).toEqual({ [key]: ['One shot'] });
});

test('scheduled previews read the same local unread flag as the journal', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  storage[storedEmailsByAddressKey(inbox.id)] = [{ ...message, unread: true }];
  storage.readEmails = { [key]: true };
  const rule = await upsertMailboxRule({
    trigger: 'schedule.cron',
    schedule: { addressId: inbox.id, utcTime: '12:00' },
    contains: 'invoice',
    field: 'subject',
    label: 'Unread',
    conditionTree: { join: 'all', children: [{ kind: 'fact', fact: 'unread' }] },
  });
  expect((await previewStoredMailboxRule(rule.id))?.matches.size).toBe(0);
  expect((await previewMailboxDraft(rule, [rule])).matches).toBe(0);
  storage.readEmails = {};
  expect((await previewStoredMailboxRule(rule.id))?.matches.size).toBe(1);
  expect((await previewMailboxDraft(rule, [rule])).samples).toMatchObject([
    { status: 'deferred', limits: ['schedule'] },
  ]);
});

test('undo of stored-mail apply restores the original expiry deadlines', async () => {
  const { applyStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
  storage.emailLabelCatalog = [{ name: 'Catalog', color: '#123456', expiresAfterDays: 5 }];
  await updateEmailLabelsMap(() => ({ [key]: ['Catalog'] }));
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'One day',
    labelExpiryDays: 1,
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  for (const label of ['Catalog', 'One day']) {
    const expiries = structuredClone(storage.automationLabelExpiries);
    const remove = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      label,
      labelOperation: 'remove',
    });
    const preview = await previewStoredMailboxRule(remove.id);
    if (!preview) throw new Error('missing-preview');
    let undo: (() => Promise<boolean>) | undefined;
    await applyStoredMailboxRule(preview, { label: true, archive: false }, (restore) => {
      undo = restore;
    });
    expect(storage.automationLabelExpiries).not.toEqual(expiries);
    expect(await undo?.()).toBe(true);
    expect(storage.emailLabels).toEqual({ [key]: ['Catalog', 'One day'] });
    expect(storage.automationLabelExpiries).toEqual(expiries);
  }
});

test('event-only previews evaluate searches and thresholds without recording any execution', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  storage.savedSearchFilters = [{ id: 'invoice-search', name: 'Invoice', searchQuery: 'invoice' }];
  const search = await upsertMailboxRule({
    trigger: 'savedSearch.matched',
    savedSearchId: 'invoice-search',
    contains: '',
    label: 'Found',
  });
  const threshold = await upsertMailboxRule({
    trigger: 'counter.threshold',
    threshold: 2,
    contains: 'invoice',
    field: 'subject',
    label: 'Two',
  });
  const deletion = await upsertMailboxRule({
    trigger: 'address.deleted',
    contains: '',
    workflowId: 'workflow',
  });
  const now = Date.now();
  storage.automationThresholdCounters = [
    [JSON.stringify([threshold.id, threshold.updatedAt, inbox.id]), [now - 1]],
  ];
  const snapshot = structuredClone(storage);
  const writes = storedBatches.length;
  expect(await previewMailboxDraft(search, [search], now)).toMatchObject({ matches: 2, ready: 2 });
  expect(await previewMailboxDraft(threshold, [threshold], now)).toMatchObject({
    matches: 2,
    ready: 1,
    samples: [{ status: 'ready', threshold: { count: 1, target: 2 } }, { status: 'threshold' }],
  });
  expect(await previewMailboxDraft(deletion, [deletion], now)).toMatchObject({
    aggregate: true,
    matches: 2,
    ready: 2,
    samples: [{ workflow: true }, { workflow: true }],
  });
  expect(storedBatches.length).toBe(writes);
  expect(storage).toEqual(snapshot);
});

test('draft previews report once-per, quota, snooze, active windows and quiet hours', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const { onceExecutionKey } = await import('@/features/automation/execution-policy.js');
  const now = Date.UTC(2026, 10, 24, 8, 30);
  const rule = await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    label: 'Limited',
    oncePer: 'message',
    maxPerHour: 1,
    cooldownMinutes: 30,
    readDelayMinutes: 10,
    activeWindow: { from: '10:00', until: '17:00' },
    snoozeAfterMinutes: 20,
  });
  const used = await onceExecutionKey(rule, inbox.id, message.id, null, now);
  storage.automationOnceExecutions = [[used, now - 1000]];
  storage.automationRuleQuota = [[rule.id, [now - 1000]]];
  storage.automationRuleControls = [[rule.id, { revision: rule.updatedAt, until: now + 1200_000 }]];
  storage.automationQuietHours = { from: '10:00', until: '11:00' };
  const snapshot = structuredClone(storage);
  expect(await previewMailboxDraft(rule, [rule], now)).toMatchObject({
    matches: 2,
    ready: 0,
    samples: [
      { status: 'once' },
      {
        status: 'deferred',
        eligibleAt: Date.UTC(2026, 10, 24, 11),
        limits: ['delay', 'quota', 'cooldown', 'snooze', 'window', 'quiet'],
      },
    ],
  });
  expect(storage).toEqual(snapshot);
});

test('address previews show eligible mutations and reviews without writing or revealing notes', async () => {
  const { previewAddressTagRule } = await import('@/features/address/address-automation.js');
  storage.addresses = [{ ...inbox, tags: [{ name: 'Work', color: '#123456' }] }, other];
  const snapshot = structuredClone(storage);
  const result = await previewAddressTagRule(
    {
      tag: 'Work',
      color: '#123456',
      field: 'tag',
      terms: 'work',
      operation: 'remove',
      nickname: 'Receipts',
      pinned: true,
      reviewAction: 'copy',
    },
    true,
    true
  );
  expect(result).toEqual({
    count: 1,
    samples: [
      {
        address: inbox.address,
        tags: [['Work'], []],
        actions: [
          { kind: 'nickname', outcome: 'ready' },
          { kind: 'pinned', outcome: 'ready' },
          { kind: 'noteCipher', outcome: 'ready' },
          { kind: 'reviewAction', outcome: 'review', availableAt: expect.any(Number) },
          { kind: 'tag', outcome: 'ready' },
        ],
        nickname: 'Receipts',
        autoRenew: undefined,
        pinned: true,
        note: true,
        pollSoonAt: undefined,
        pollBackoffUntil: undefined,
        review: 'copy',
      },
    ],
  });
  expect(storage).toEqual(snapshot);
});

test('gallery 41 opens only the configured HTTPS page for an unexpired OTP and matching pending signup', async () => {
  const now = Date.now();
  const url = 'https://shop.example.com/verify';
  const otp = { ...message, from: 'verify@shop.example.com', received_at: now, otp: '715292' };
  storage.verificationPreferences = { maxAgeMinutes: 5 };
  storage.signupAttempts_v1 = [
    {
      id: 'signup',
      credentialId: 'login',
      domain: 'shop.example.com',
      email: inbox.address,
      submitted: true,
      startedAt: now - 1000,
      updatedAt: now,
      expiresAt: now + 300_000,
      tabId: 1,
      frameId: 0,
    },
  ];
  const credential = {
    id: 'login',
    signupAttemptId: 'signup',
    domain: 'shop.example.com',
    email: inbox.address,
  };
  storage.loginInfo = [credential];
  await upsertMailboxRule({ contains: 'invoice', field: 'subject', openVerificationSite: url });
  await applyMailboxRulesToNewMessages(inbox, [
    { ...otp, id: 'wrong-site', from: 'code@impostor.example.net' },
    { ...otp, id: 'expired', received_at: now - 600_000 },
  ]);
  expect(openedSearches).toEqual([]);
  storage.loginInfo = [{ ...credential, emailVerificationStatus: 'confirmed' }];
  await applyMailboxRulesToNewMessages(inbox, [otp]);
  expect(openedSearches).toEqual([]);
  storage.loginInfo = [credential];
  await applyMailboxRulesToNewMessages(inbox, [otp]);
  await applyMailboxRulesToNewMessages(inbox, [{ ...otp, id: 'duplicate-receipt' }]);
  expect(openedSearches.map(({ url }) => url)).toEqual([url]);
  const copied: string[] = [];
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (value: string) => void copied.push(value) },
  });
  try {
    storage.clipboardPrivacy = { autoPurgeEnabled: false };
    const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
    const [rule] = await loadMailboxRules();
    await upsertMailboxRule({ ...rule, autoCopyOtp: true });
    await applyMailboxRulesToNewMessages(inbox, [
      { ...otp, id: 'trusted-code' },
      {
        ...otp,
        id: 'later-untrusted-code',
        received_at: now + 500,
        otp: '617492',
        from: 'verify@impostor.example.net',
      },
    ]);
    expect(copied).toEqual(['715292']);
    expect(openedSearches.map(({ url }) => url)).toEqual([url]);
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
  const { verificationSiteUrl } = await import('@/features/intelligence/rule-validation.js');
  for (const invalid of [
    'http://shop.example.com/verify',
    'https://shop.example.com/?otp=123456',
    'https://user@shop.example.com',
    'https://127.0.0.1/verify',
  ])
    expect(verificationSiteUrl(invalid)).toBeNull();
});

test('gallery 44 counts deliveries in the configured sender window', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const { archivedEmailsByAddressKey } = await import('@/utils/storage/storage-keys.js');
  const now = Date.now();
  const receipt = { ...message, received_at: now };
  const history = { ...receipt, id: 'earlier', received_at: now - 15 * 60_000 };
  storage[storedEmailsByAddressKey(inbox.id)] = [receipt];
  storage[storedEmailsByAddressKey(other.id)] = [];
  storage[archivedEmailsByAddressKey(other.id)] = [history];
  const draft = (windowMinutes: number) => ({
    contains: '',
    label: 'Repeat',
    conditionTree: {
      join: 'all' as const,
      children: [
        {
          kind: 'metric' as const,
          field: 'senderMessagesHour' as const,
          compare: 'atLeast' as const,
          count: 2,
          windowMinutes,
        },
      ],
    },
  });
  const short = await upsertMailboxRule(draft(10));
  expect((await previewMailboxDraft(short, [short])).matches).toBe(0);
  const longer = await upsertMailboxRule({ ...draft(20), id: short.id });
  expect((await previewMailboxDraft(longer, [longer])).matches).toBe(1);
  const filtered = await upsertMailboxRule({
    ...draft(20),
    id: short.id,
    contains: 'invoice',
    field: 'subject',
  });
  storage[archivedEmailsByAddressKey(other.id)] = [{ ...history, subject: 'Unrelated newsletter' }];
  expect((await previewMailboxDraft(filtered, [filtered])).matches).toBe(0);
  storage[archivedEmailsByAddressKey(other.id)] = [history];
  expect((await previewMailboxDraft(filtered, [filtered])).matches).toBe(1);
});

test('gallery 50 emits a failure-only report after a clean slot and lists only failing rules', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 27, 8);
  Date.now = () => now;
  try {
    const failing = await upsertMailboxRule({
      contains: 'invoice',
      label: 'Invoices',
      name: 'Failing',
    });
    const healthy = await upsertMailboxRule({ contains: 'receipt', label: 'Receipts' });
    storage.notificationSettings = { enabled: true };
    const report = await upsertMailboxRule({
      contains: '',
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:15', failuresOnly: true },
      scheduledReport: true,
      scheduledSummary: true,
    });
    now += 15 * 60_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect(storage.automationRuleReports).toBeUndefined();
    expect(summaryNotifications).toHaveLength(0);
    storage.mailboxRuleMatchStats = {
      [healthy.id]: { count: 3 },
      [failing.id]: { count: 2, failedActions: 2 },
    };
    now += 86_400_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(1);
    expect(summaryNotifications[0]?.message).toContain('Failing');
    expect(storage.automationRuleReports).toMatchObject([
      {
        ruleId: report.id,
        slot: now,
        ruleFailures: [{ ruleId: failing.id, name: 'Failing', failedActions: 2 }],
      },
    ]);
  } finally {
    Date.now = clock;
  }
});

test('gallery 51 retires a scheduled rule only once its age and prior match qualify', async () => {
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 27, 8);
  Date.now = () => now;
  try {
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      trigger: 'schedule.cron',
      field: 'subject',
      schedule: { addressId: inbox.id, utcTime: '08:15', retireAfterDays: 2 },
      label: 'Retirement',
    });
    const { readRuleControls } = await import('@/features/automation/rule-controls.js');
    now += 15 * 60_000;
    await drainReadJournal();
    expect((await readRuleControls()).has(rule.id)).toBe(false);
    delete storage.mailboxRuleMatchStats;
    storage[storedEmailsByAddressKey(inbox.id)] = [];
    now += 2 * 86_400_000;
    await drainReadJournal();
    expect((await readRuleControls()).has(rule.id)).toBe(false);
    storage.mailboxRuleMatchStats = { [rule.id]: { count: 1 } };
    now += 86_400_000;
    await drainReadJournal();
    expect((await readRuleControls()).get(rule.id)).toMatchObject({
      revision: rule.updatedAt,
      until: null,
    });
  } finally {
    Date.now = clock;
  }
});

test('gallery 52 persists backup progress with address writes and drains each threshold once', async () => {
  const { ADDRESS_BACKUPS_KEY, commitAddressRuleChanges, drainAddressBackups, saveAddressTagRule } =
    await import('@/features/address/address-automation.js');
  const rule = {
    tag: 'Maintenance',
    color: '#123456',
    terms: '',
    operation: 'keep' as const,
    backupEvery: 2,
  };
  await saveAddressTagRule(rule);
  const { loadAddressTagRules } = await import('@/features/address/address-automation.js');
  const rules = await loadAddressTagRules();
  const create = (address: Address, fail = false) =>
    commitAddressRuleChanges(
      (apply) => ({
        value: apply(address),
        write: (patch) =>
          fail
            ? Promise.reject(new Error('write rejected'))
            : local.set({ ...patch, addresses: [address] }),
      }),
      rules
    );
  await create(inbox);
  const { previewAddressTagRule } = await import('@/features/address/address-automation.js');
  expect((await previewAddressTagRule(rule, false, false)).backup).toEqual({ count: 1, target: 2 });
  await expect(create(other, true)).rejects.toThrow('write rejected');
  await drainAddressBackups();
  expect(automaticBackups).toBe(0);
  await create(other);
  expect(storedBatches[storedBatches.length - 1]).toHaveProperty(ADDRESS_BACKUPS_KEY);
  expect(storedBatches[storedBatches.length - 1]).toHaveProperty('addresses');
  await Promise.all([drainAddressBackups(), drainAddressBackups()]);
  expect(automaticBackups).toBe(1);
  await drainAddressBackups();
  expect(automaticBackups).toBe(1);
});

test('OTP-detected site action survives the journal handoff and rejects changed or expired evidence', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const now = Date.now();
  const url = 'https://shop.example.com/verify';
  const otp = {
    ...message,
    from: 'verify@shop.example.com',
    subject: 'Your verification code',
    received_at: now,
    otp: '715292',
  };
  storage.verificationPreferences = { maxAgeMinutes: 5 };
  storage.signupAttempts_v1 = [
    {
      id: 'signup',
      credentialId: 'login',
      domain: 'shop.example.com',
      email: inbox.address,
      submitted: true,
      startedAt: now - 1000,
      updatedAt: now,
      expiresAt: now + 300_000,
      tabId: 1,
      frameId: 0,
    },
  ];
  storage.loginInfo = [
    { id: 'login', signupAttemptId: 'signup', domain: 'shop.example.com', email: inbox.address },
  ];
  await upsertMailboxRule({
    trigger: 'otp.detected',
    contains: 'verification',
    field: 'subject',
    openVerificationSite: url,
  });
  await journalArrivals([
    otp,
    { ...otp, id: 'changed' },
    { ...otp, id: 'expired', received_at: now - 600_000 },
  ]);
  await drainReadJournal();
  expect(storage.automationRuleEffects).toHaveLength(3);
  expect(JSON.stringify(storage.automationRuleEffects)).not.toContain('715292');
  const bag = storedEmailsByAddressKey(inbox.id);
  storage[bag] = (storage[bag] as Email[]).map((email) =>
    email.id === 'changed' ? { ...email, local_automation_otp: 'replaced' } : email
  );
  await drainRuleEffects();
  await drainRuleEffects();
  expect(openedSearches.map(({ url }) => url)).toEqual([url]);
});

test('an OTP copy can schedule an archive for its own inbox', async () => {
  const { drainRuleEffects, queueOtpUse } =
    await import('@/features/automation/mail-state-journal.js');
  const { loadArchiveSchedule } = await import('@/features/intelligence/site-rules.js');
  const now = Date.now();
  const otp = { ...message, otp: '715292', received_at: now };
  storage[storedEmailsByAddressKey(inbox.id)] = [otp];
  await upsertMailboxRule({
    trigger: 'otp.copied',
    contains: 'invoice',
    field: 'subject',
    autoArchiveDays: 3,
  });
  await queueOtpUse(otp, inbox.address, 'otp.copied');
  await drainReadJournal();
  expect(storage.automationRuleEffects).toMatchObject([{ kind: 'archive', addressId: inbox.id }]);
  await drainRuleEffects();
  const schedule = await loadArchiveSchedule();
  expect(schedule[inbox.id]?.archiveAt).toBeGreaterThanOrEqual(now + 3 * 86_400_000);
  expect(schedule[other.id]).toBeUndefined();
});

test('one inactivity schedule covers all matching inboxes and rechecks tags before notifying', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const base = Date.UTC(2026, 10, 25, 7);
  const clock = Date.now;
  Date.now = () => base;
  const tags = [{ name: 'Critical', color: '#123456' }];
  const active = { ...inbox, createdAt: base - 4 * 86_400_000, tags };
  const second = { ...other, createdAt: active.createdAt, tags };
  storage.addresses = [active, second];
  storage[storedEmailsByAddressKey(inbox.id)] = [];
  storage[storedEmailsByAddressKey(other.id)] = [];
  storage.notificationSettings = { enabled: true };
  try {
    const rule = await upsertMailboxRule({
      trigger: 'schedule.cron',
      contains: '',
      schedule: {
        addressId: '',
        utcTime: '08:00',
        inactivity: { days: 3, tag: 'critical', allTagged: true },
      },
      scheduledSummary: true,
    });
    expect((await previewMailboxDraft(rule, [rule], base)).matches).toBe(2);
    Date.now = () => base + 3_600_000;
    await drainReadJournal();
    expect(storage.automationRuleEffects).toHaveLength(2);
    storage.addresses = [active, { ...second, tags: [] }];
    await drainRuleEffects();
    await drainReadJournal();
    await drainRuleEffects();
    expect(summaryNotifications).toHaveLength(1);
    expect(summaryNotifications[0]?.message).toContain(inbox.address);
  } finally {
    Date.now = clock;
  }
});

test('scheduled promo cleanup honors the global opt-in and exact sender protection', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 24, 8);
  Date.now = () => now;
  try {
    const promo = {
      ...message,
      id: 'promo',
      from: 'offers@example.com',
      subject: 'Huge discount',
      received_at: now - 5 * 86_400_000,
    };
    const protectedPromo = { ...promo, id: 'protected', from: 'deals@example.com' };
    const archive = {
      ...message,
      id: 'archived',
      local_archived: true,
      received_at: now - 35 * 86_400_000,
    };
    const fresh = { ...promo, id: 'fresh', received_at: now - 5000 };
    storage.automationNotSpamSenders_v1 = ['deals@example.com'];
    storage[storedEmailsByAddressKey(inbox.id)] = [promo, protectedPromo, archive, fresh];
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:01' },
      contains: 'invoice',
      field: 'subject',
      scheduledCleanup: 30,
      scheduledPromoCleanup: 3,
    });
    now += 60_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect((await getStoredEmailsForAddress(inbox.id)).map(({ id }) => id)).toEqual([
      'promo',
      'protected',
      'fresh',
    ]);
    storage.automationRules = { autoDeletePromo24h: true };
    storage[storedEmailsByAddressKey(inbox.id)] = [promo, protectedPromo, archive, fresh];
    now += 86_400_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect((await getStoredEmailsForAddress(inbox.id)).map(({ id }) => id)).toEqual([
      'protected',
      'fresh',
    ]);
  } finally {
    Date.now = clock;
  }
});

test('mailbox rules can match a learned sender without extending trust to its domain', async () => {
  storage.automationNotSpamSenders_v1 = ['sender@example.com'];
  await upsertMailboxRule({
    contains: '',
    label: 'Allowed',
    conditionTree: { join: 'all', children: [{ kind: 'fact', fact: 'notSpam' }] },
  });
  await applyMailboxRulesToNewMessages(inbox, [
    message,
    { ...message, id: 'different', from: 'other@example.com' },
  ]);
  expect(storage.emailLabels).toEqual({ [key]: ['Allowed'] });
});

test('gallery 44 records qualifying receipts atomically and survives loss of stored mail', async () => {
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  const { SENDER_MATCH_HISTORY_KEY } =
    await import('@/features/automation/sender-match-history.js');
  const time = Date.UTC(2026, 10, 28, 8);
  const clock = Date.now;
  let now = time;
  Date.now = () => now;
  try {
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      label: 'Repeat',
      conditionTree: {
        join: 'all',
        children: [
          {
            kind: 'metric',
            field: 'senderMessagesHour',
            compare: 'atLeast',
            count: 2,
            windowMinutes: 60,
            recordedMatches: true,
          },
        ],
      },
    });
    const bag = storedEmailsByAddressKey(inbox.id);
    const first = { ...message, id: 'first', received_at: now };
    await journalArrivals([first, { ...first, id: 'unrelated', subject: 'Newsletter' }], true);
    rejectCommit = true;
    await expect(
      runDurableIncomingMailboxRules(inbox.id, storage[bag] as Email[])
    ).rejects.toThrow();
    expect(storage[SENDER_MATCH_HISTORY_KEY]).toBeUndefined();
    rejectCommit = false;
    await runDurableIncomingMailboxRules(inbox.id, storage[bag] as Email[]);
    expect(storage[SENDER_MATCH_HISTORY_KEY]).toHaveLength(1);
    expect(JSON.stringify(storage[SENDER_MATCH_HISTORY_KEY])).not.toContain('sender@example.com');
    expect(storage.emailLabels).toBeUndefined();
    now += 60_000;
    const second = { ...first, id: 'second', received_at: now };
    await journalArrivals([second], true);
    await runDurableIncomingMailboxRules(inbox.id, storage[bag] as Email[]);
    expect(storage[SENDER_MATCH_HISTORY_KEY]).toHaveLength(2);
    expect(storage.emailLabels).toEqual({ [`${inbox.address}_second`]: ['Repeat'] });
    await applyMailboxRulesToNewMessages(inbox, [second]);
    expect(storage[SENDER_MATCH_HISTORY_KEY]).toHaveLength(2);
    now += 60_000;
    await upsertMailboxRule({ ...rule, name: 'Revised' });
    await applyMailboxRulesToNewMessages(inbox, [
      { ...first, id: 'new-revision', received_at: now },
    ]);
    expect(storage.emailLabels).toEqual({ [`${inbox.address}_second`]: ['Repeat'] });
  } finally {
    rejectCommit = false;
    Date.now = clock;
  }
});

test('address rule undo restores local changes once and refuses a newer user edit', async () => {
  const { commitAddressRuleChanges } = await import('@/features/address/address-automation.js');
  const { undoAutomationRun } = await import('@/features/automation/mail-state-journal.js');
  const rule = {
    tag: 'Work',
    terms: 'example.test',
    color: '#123456',
    nickname: 'Automated',
    pinned: true,
  };
  const run = async () => {
    await commitAddressRuleChanges(
      (apply) => {
        const updated = apply(inbox);
        return {
          value: undefined,
          write: (patch) => local.set({ ...patch, addresses: [updated, other] }),
        };
      },
      [rule]
    );
    return (storage.automationRuns as { id: string }[])[0].id;
  };
  const first = await run();
  expect(storage.addresses).toMatchObject([
    { nickname: 'Automated', pinned: true },
    { id: other.id },
  ]);
  expect(await undoAutomationRun(first)).toBe(true);
  expect((storage.addresses as Address[])[0].nickname).toBeUndefined();
  expect(await undoAutomationRun(first)).toBe(false);
  const second = await run();
  const [updated] = storage.addresses as Address[];
  storage.addresses = [{ ...updated, nickname: 'Manual edit' }, other];
  expect(await undoAutomationRun(second)).toBe(false);
  expect((storage.addresses as Address[])[0]).toMatchObject({
    nickname: 'Manual edit',
    pinned: true,
  });
});

test('a scheduled health report includes current address and site failures and ignores stale revisions', async () => {
  const { saveAddressTagRule, loadAddressTagRules, addressRuleIdentity } =
    await import('@/features/address/address-automation.js');
  const { upsertSiteRule } = await import('@/features/intelligence/site-rules.js');
  const { recordImmediateAutomationRun } = await import('@/features/automation/run-history.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 28, 8);
  Date.now = () => now;
  try {
    await saveAddressTagRule({
      tag: 'Maintenance',
      color: '#123456',
      terms: '',
      operation: 'keep',
      backupEvery: 2,
    });
    const [addressRule] = await loadAddressTagRules();
    const site = await upsertSiteRule({
      domainPattern: 'example.com',
      name: 'Site policy',
      providerId: 'guerrilla',
    });
    await recordImmediateAutomationRun({
      triggers: ['site.lookup', 'address.created'],
      plannedActions: 3,
      completedActions: 0,
      failedActions: 3,
      ruleResults: [
        { scope: 'site', id: site.id, revision: site.updatedAt, completed: 0, failed: 1 },
        { scope: 'site', id: site.id, revision: site.updatedAt - 1, completed: 0, failed: 50 },
        {
          scope: 'address',
          id: addressRuleIdentity(addressRule),
          revision: addressRule.updatedAt ?? 0,
          completed: 0,
          failed: 2,
        },
      ],
    });
    // Report history survives the Activity panel's bounded list and clear action.
    delete storage.automationRuns;
    const report = await upsertMailboxRule({
      trigger: 'schedule.cron',
      contains: '',
      scheduledReport: true,
      schedule: { addressId: inbox.id, utcTime: '08:15', failuresOnly: true },
    });
    now += 15 * 60_000;
    await drainReadJournal();
    expect(storage.automationRuleReports).toMatchObject([
      {
        ruleId: report.id,
        ruleFailures: [
          { name: 'Maintenance', failedActions: 2 },
          { name: 'Site policy', failedActions: 1 },
        ],
      },
    ]);
  } finally {
    Date.now = clock;
  }
});

test('gallery 15 preview uses ordered, eligible actions and does not run side effects', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const rule = await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    label: 'Documents',
    exportFolder: 'invoices',
    toastText: 'Receipt alert',
    effectOrder: ['export', 'toastText', 'label'],
    actionGuards: {
      toastText: { if: { join: 'all', children: [{ field: 'subject', text: 'late fee' }] } },
    },
  });
  const before = structuredClone(storage);
  const preview = await previewMailboxDraft(rule, [rule]);
  expect(preview.samples[0]?.actionKinds).toEqual(['exportFolder', 'label']);
  expect(preview.samples[0]?.actions).toMatchObject([
    { kind: 'exportFolder', outcome: 'ready', checks: [] },
    {
      kind: 'toastText',
      outcome: 'skipped',
      checks: [
        { labelKey: 'automation.actionOnlyIf', outcome: 'failed' },
        { labelKey: 'automation.groupAll', outcome: 'failed' },
        { labelKey: 'automation.ruleFieldSubject', outcome: 'failed', expected: 'late fee' },
      ],
    },
    { kind: 'label', outcome: 'ready', checks: [] },
  ]);
  expect(storage).toEqual(before);
  expect(downloads).toEqual([]);
});

test('a site blocklist rule can be undone without overwriting a later blocklist edit', async () => {
  const { applySiteVisitBlocklist, upsertSiteRule } =
    await import('@/features/intelligence/site-rules.js');
  const { undoAutomationRun } = await import('@/features/automation/mail-state-journal.js');
  await upsertSiteRule({ domainPattern: 'example.com', blocklist: 'add' });
  const latest = () => (storage.automationRuns as { id: string }[])[0].id;
  storage.autofillBlocklist = ['unrelated.org'];
  expect(await applySiteVisitBlocklist('example.com')).toBe(true);
  expect(await undoAutomationRun(latest())).toBe(true);
  expect(storage.autofillBlocklist).toEqual(['unrelated.org']);
  expect(await applySiteVisitBlocklist('example.com')).toBe(true);
  storage.autofillBlocklist = ['unrelated.org', 'example.com', 'manual.org'];
  expect(await undoAutomationRun(latest())).toBe(false);
  expect(storage.autofillBlocklist).toEqual(['unrelated.org', 'example.com', 'manual.org']);
});

test('queued read and star changes can be undone together once on the exact delivery', async () => {
  const { drainRuleEffects, undoAutomationRun } =
    await import('@/features/automation/mail-state-journal.js');
  const { isEmailStarred } = await import('@/utils/email/email-star-key.js');
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    starred: 'star',
    readState: 'unread',
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  await drainRuleEffects();
  const runs = storage.automationRuns as { id: string; undo?: { messageFlags?: unknown } }[];
  const receipt = runs.find(({ undo }) => undo?.messageFlags);
  expect(receipt).toBeDefined();
  expect(
    isEmailStarred(new Set(storage.starredEmails as string[]), message.id, inbox.address)
  ).toBe(true);
  expect(await undoAutomationRun(receipt?.id ?? '')).toBe(true);
  expect(storage.starredEmails).toEqual([]);
  expect(await undoAutomationRun(receipt?.id ?? '')).toBe(false);
});

test('immediate policies share quota math while keeping mailbox, address, and site counters separate', async () => {
  const { executeStoredSiteRule } = await import('@/features/intelligence/site-rules.js');
  const { commitAddressRuleChanges, previewAddressTagRule } =
    await import('@/features/address/address-automation.js');
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 28, 8);
  Date.now = () => now;
  try {
    const policy = { maxPerHour: 1, cooldownMinutes: 10 };
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      label: 'Limited',
      ...policy,
    });
    const site = {
      id: rule.id,
      domainPattern: 'example.com',
      name: 'Limited site',
      enabled: true,
      createdAt: now,
      updatedAt: now,
      identityId: 'identity',
      executionTiming: policy,
    };
    const addressRule = {
      tag: 'Limited address',
      terms: 'example.test',
      color: '#123456',
      executionTiming: policy,
    };
    const create = (address: Address, fail = false) =>
      commitAddressRuleChanges(
        (apply) => {
          const candidate = apply(address);
          return {
            value: candidate,
            write: (patch) =>
              fail ? Promise.reject(new Error('write rejected')) : local.set(patch),
          };
        },
        [addressRule],
        now
      );
    await expect(create(inbox, true)).rejects.toThrow('write rejected');
    expect((await create(inbox)).tags).toMatchObject([{ name: 'Limited address' }]);
    expect((await create(other)).tags).toBeUndefined();
    expect((await previewAddressTagRule(addressRule, false, false)).samples[0]?.eligibleAt).toBe(
      now + 3_600_000
    );
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeDefined();
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeUndefined();
    await applyMailboxRulesToNewMessages(inbox, [message, { ...message, id: 'blocked' }]);
    expect(storage.emailLabels).toEqual({ [key]: ['Limited'] });
    expect((await previewMailboxDraft(rule, [rule], now)).samples[0]).toMatchObject({
      status: 'timing',
      eligibleAt: now + 3_600_000,
    });
    now += 3_600_000;
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeDefined();
    expect((await create(other)).tags).toMatchObject([{ name: 'Limited address' }]);
    await applyMailboxRulesToNewMessages(inbox, [{ ...message, id: 'later' }]);
    expect((storage.emailLabels as Record<string, string[]>)[`${inbox.address}_later`]).toEqual([
      'Limited',
    ]);
  } finally {
    Date.now = clock;
  }
});

test('shared daily policy rolls over at UTC midnight and admits independent site effects', async () => {
  const { executeStoredSiteRule } = await import('@/features/intelligence/site-rules.js');
  const { runAddressAutomation } = await import('@/features/address/address-automation.js');
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 28, 23, 59);
  Date.now = () => now;
  try {
    const rule = await upsertMailboxRule({
      contains: 'invoice',
      field: 'subject',
      label: 'Once',
      oncePer: 'day',
    });
    const executionTiming = { oncePerDay: true as const };
    const site = {
      id: rule.id,
      domainPattern: 'example.com',
      name: 'Example',
      enabled: true,
      identityId: 'identity',
      providerId: 'burner',
      updatedAt: now,
      createdAt: now,
      executionTiming,
    };
    const addressRule = {
      tag: 'Daily',
      terms: 'example.test',
      color: '#123456',
      executionTiming,
    };
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeDefined();
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeUndefined();
    expect(await executeStoredSiteRule('example.com', [site], 'providerId')).toBeDefined();
    expect((await runAddressAutomation(inbox, [addressRule])).tags).toMatchObject([
      { name: 'Daily' },
    ]);
    expect(await runAddressAutomation(other, [addressRule])).toEqual(other);
    await applyMailboxRulesToNewMessages(inbox, [message, { ...message, id: 'same-day' }]);
    expect(storage.emailLabels).toEqual({ [key]: ['Once'] });
    expect((await previewMailboxDraft(rule, [rule], now)).samples[0]?.eligibleAt).toBe(
      now + 60_000
    );
    now += 60_000;
    expect(await executeStoredSiteRule('example.com', [site], 'identityId')).toBeDefined();
    expect((await runAddressAutomation(other, [addressRule])).tags).toMatchObject([
      { name: 'Daily' },
    ]);
    await applyMailboxRulesToNewMessages(inbox, [{ ...message, id: 'next-day' }]);
    expect(storage.emailLabels).toMatchObject({ [`${inbox.address}_next-day`]: ['Once'] });
  } finally {
    Date.now = clock;
  }
});

test('delayed address rules retain their deadline, resume from storage, and reject stale revisions', async () => {
  const {
    applyAddressAutomationEvent,
    DELAYED_ADDRESS_RULES_KEY,
    drainDelayedAddressRules,
    nextDelayedAddressRuleAt,
    saveAddressTagRule,
  } = await import('@/features/address/address-automation.js');
  const { getRawAddresses } = await import('@/utils/storage/storage-keys.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 29, 8);
  Date.now = () => now;
  try {
    const draft = {
      tag: 'Later',
      terms: 'example.test',
      color: '#123456',
      executionTiming: { delayMinutes: 5 },
    };
    await saveAddressTagRule(draft);
    const ids = new Set([inbox.id]);
    await applyAddressAutomationEvent('address.created', ids);
    now += 60_000;
    await applyAddressAutomationEvent('address.created', ids);
    expect(storage[DELAYED_ADDRESS_RULES_KEY]).toHaveLength(1);
    expect(await nextDelayedAddressRuleAt(now)).toBe(now + 4 * 60_000);
    await drainDelayedAddressRules();
    expect((await getRawAddresses()).find(({ id }) => id === inbox.id)?.tags).toBeUndefined();
    now += 4 * 60_000;
    rejectBudget = true;
    await expect(drainDelayedAddressRules()).rejects.toThrow();
    expect(storage[DELAYED_ADDRESS_RULES_KEY]).toHaveLength(1);
    expect((await getRawAddresses()).find(({ id }) => id === inbox.id)?.tags).toBeUndefined();
    rejectBudget = false;
    await drainDelayedAddressRules();
    expect((await getRawAddresses()).find(({ id }) => id === inbox.id)?.tags).toMatchObject([
      { name: 'Later' },
    ]);
    expect(storage[DELAYED_ADDRESS_RULES_KEY]).toEqual([]);
    await applyAddressAutomationEvent('address.created', new Set([other.id]));
    await saveAddressTagRule({ ...draft, terms: 'different' });
    now += 5 * 60_000;
    await drainDelayedAddressRules();
    expect((await getRawAddresses()).find(({ id }) => id === other.id)?.tags).toBeUndefined();
    expect(storage[DELAYED_ADDRESS_RULES_KEY]).toEqual([]);
  } finally {
    rejectBudget = false;
    Date.now = clock;
  }
});

test('gallery 34 queues the site playbook after its delay and still requires review', async () => {
  const { saveAccountWorkflow } = await import('@/features/accounts/account-workspace.js');
  const {
    queueSiteWorkflow,
    drainDelayedSiteWorkflows,
    nextDelayedSiteWorkflowAt,
    upsertSiteRule,
  } = await import('@/features/intelligence/site-rules.js');
  const { readWorkflowReviews } = await import('@/features/automation/workflow-reviews.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 29, 8);
  Date.now = () => now;
  try {
    const host = 'console.aws.amazon.com';
    const workflow = {
      domain: host,
      name: 'Production login',
      identityId: '',
      provider: '',
      steps: ['open_site' as const],
    };
    const workflowId = await saveAccountWorkflow(workflow);
    await upsertSiteRule({
      domainPattern: '*.aws.amazon.com',
      workflowId,
      executionTiming: { delayMinutes: 5 },
    });
    await queueSiteWorkflow('aws.amazon.com', 'site.visited');
    expect(await nextDelayedSiteWorkflowAt(now)).toBe(Infinity);
    await queueSiteWorkflow(host, 'site.visited');
    const deadline = now + 5 * 60_000;
    now += 60_000;
    await queueSiteWorkflow(host, 'site.visited');
    expect(await nextDelayedSiteWorkflowAt(now)).toBe(deadline);
    await drainDelayedSiteWorkflows();
    expect(await readWorkflowReviews()).toEqual([]);
    now = deadline;
    await drainDelayedSiteWorkflows();
    await drainDelayedSiteWorkflows();
    expect(await readWorkflowReviews()).toMatchObject([{ workflowId, site: { host } }]);
    expect((await readWorkflowReviews())[0]?.openedAt).toBeUndefined();
    expect(openedSearches).toEqual([]);
    const otherWorkflowId = await saveAccountWorkflow({
      ...workflow,
      domain: 'other.aws.amazon.com',
    });
    const otherRule = await upsertSiteRule({
      domainPattern: 'other.aws.amazon.com',
      workflowId: otherWorkflowId,
      executionTiming: { delayMinutes: 5 },
    });
    await queueSiteWorkflow('other.aws.amazon.com', 'site.visited');
    expect(await nextDelayedSiteWorkflowAt(now)).toBe(now + 5 * 60_000);
    await upsertSiteRule({ ...otherRule, enabled: false });
    now += 5 * 60_000;
    await drainDelayedSiteWorkflows();
    expect(await readWorkflowReviews()).toHaveLength(1);
    expect(await nextDelayedSiteWorkflowAt(now)).toBe(Infinity);
    // A due job outside its active window is retried, not thrown away.
    const windowWorkflowId = await saveAccountWorkflow({
      ...workflow,
      domain: 'window.aws.amazon.com',
    });
    const at = (hours: number) =>
      `${String((new Date(now).getHours() + hours) % 24).padStart(2, '0')}:00`;
    await upsertSiteRule({
      domainPattern: 'window.aws.amazon.com',
      workflowId: windowWorkflowId,
      executionTiming: { delayMinutes: 5, activeWindow: { from: at(2), until: at(3) } },
    });
    await queueSiteWorkflow('window.aws.amazon.com', 'site.visited');
    now += 5 * 60_000;
    await drainDelayedSiteWorkflows();
    expect(await readWorkflowReviews()).toHaveLength(1);
    expect(await nextDelayedSiteWorkflowAt(now)).toBe(now + 5 * 60_000);
    // A stale row for a deleted rule must not recreate it.
    await expect(upsertSiteRule({ id: 'deleted', domainPattern: 'gone.test' })).rejects.toThrow(
      'rule-not-found'
    );
  } finally {
    Date.now = clock;
  }
});

test('gallery 42 applies a sender-domain tag to the receiving inbox only', async () => {
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: '',
    field: 'subject',
    conditions: [{ field: 'senderDomain', text: 'stripe.com', operator: 'equals' }],
    addressTag: 'Finance',
  });
  await journalArrivals(
    [
      { ...message, from: 'receipt@stripe.com' },
      { ...message, id: 'unrelated', from: 'receipt@stripe.com.example.test' },
    ],
    true
  );
  const result = await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  expect(result?.matchedCount).toBe(1);
  expect(storage.addresses).toMatchObject([{ id: inbox.id, tags: [{ name: 'Finance' }] }, other]);
  expect((storage.addresses as Address[]).find(({ id }) => id === other.id)?.tags).toBeUndefined();
});

test('archive undo refuses a restored and re-archived delivery, including another inbox with the same ID', async () => {
  const { drainRuleEffects, undoAutomationRun } =
    await import('@/features/automation/mail-state-journal.js');
  const { updateEmailLocalState } = await import('@/features/address/email-local-action.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  await upsertMailboxRule({
    trigger: 'mail.read',
    contains: 'invoice',
    field: 'subject',
    messageState: 'archive',
  });
  await commitReadOperations([read]);
  await drainReadJournal();
  await drainRuleEffects();
  const receipt = (
    storage.automationRuns as { id: string; undo?: { messageFlags?: unknown } }[]
  ).find(({ undo }) => undo?.messageFlags);
  expect(receipt).toBeDefined();
  expect((await getStoredEmailsForAddress(inbox.id))[0]?.local_archived).toBe(true);
  expect(await undoAutomationRun(receipt?.id ?? '')).toBe(true);
  expect((await getStoredEmailsForAddress(inbox.id))[0]?.local_archived).toBeUndefined();
  expect((await getStoredEmailsForAddress(other.id))[0]?.local_archived).toBeUndefined();
  await commitReadOperations([{ ...read, read: false }]);
  await commitReadOperations([read]);
  await drainReadJournal();
  await drainRuleEffects();
  const second = (
    storage.automationRuns as { id: string; outcome: string; undo?: { messageFlags?: unknown } }[]
  ).find(({ outcome, undo }) => outcome === 'applied' && undo?.messageFlags);
  expect(second).toBeDefined();
  const target = { ...message, original_inbox: inbox.address };
  await updateEmailLocalState([target], 'restore', false, false);
  await updateEmailLocalState([target], 'archive', false, false);
  expect(await undoAutomationRun(second?.id ?? '')).toBe(false);
  expect((await getStoredEmailsForAddress(inbox.id))[0]?.local_archived).toBe(true);
});

test('gallery 20 removes the Promo label from old mail on the weekly slot once', async () => {
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 29, 8);
  Date.now = () => now;
  try {
    const fresh = { ...message, id: 'fresh', received_at: now - 60_000 };
    const old = { ...message, received_at: now - 15 * 86_400_000 };
    storage[storedEmailsByAddressKey(inbox.id)] = [old, fresh];
    await updateEmailLabelsMap(() => ({
      [key]: ['Promo', 'Receipt'],
      [`${inbox.address}_fresh`]: ['Promo'],
    }));
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '09:00', utcWeekday: 0 },
      contains: '',
      label: 'Promo',
      labelOperation: 'remove',
      conditionTree: {
        join: 'all',
        children: [
          { field: 'messageLabel', text: 'Promo', operator: 'equals' },
          { kind: 'age', compare: 'atLeast', minutes: 14 * 24 * 60 },
        ],
      },
    });
    now += 3_600_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({
      [key]: ['Receipt'],
      [`${inbox.address}_fresh`]: ['Promo'],
    });
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({
      [key]: ['Receipt'],
      [`${inbox.address}_fresh`]: ['Promo'],
    });
  } finally {
    Date.now = clock;
  }
});

test('gallery 21 tags a signup address without relying on the provider name', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const rule = { tag: 'Burner', terms: '+signup', color: '#94a3b8' };
  expect(
    applyAddressTagRules({ ...inbox, address: 'one+signup@example.test' }, [rule]).tags
  ).toEqual([{ name: 'Burner', color: '#94a3b8' }]);
  expect(applyAddressTagRules(other, [rule]).tags).toBeUndefined();
});

test('gallery 55 a dated campaign runs only inside its configured dates', async () => {
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 28, 8);
  Date.now = () => now;
  try {
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '09:00' },
      contains: 'invoice',
      field: 'subject',
      label: 'Campaign',
      activeWindow: { from: '09:00', until: '10:00', startsOn: '2026-11-29', endsOn: '2026-11-29' },
    });
    now += 3_600_000;
    await drainReadJournal();
    expect(storage.emailLabels).toBeUndefined();
    now += 86_400_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({ [key]: ['Campaign'] });
    await updateEmailLabelsMap(() => ({}));
    now += 86_400_000;
    await drainReadJournal();
    expect(storage.emailLabels).toEqual({});
  } finally {
    Date.now = clock;
  }
});

test('gallery 9 receipt labels and archives publish undo with the intake cursor', async () => {
  const { runDurableIncomingMailboxRules, undoAutomationRun } =
    await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const { saveAccountWorkflow } = await import('@/features/accounts/account-workspace.js');
  const { readWorkflowReviews } = await import('@/features/automation/workflow-reviews.js');
  const workflowId = await saveAccountWorkflow({
    domain: 'shop.example',
    name: 'Review receipt',
    identityId: '',
    provider: '',
    steps: ['open_site'],
  });
  await upsertMailboxRule({
    contains: 'receipt, invoice, order',
    matchAnyTerm: true,
    field: 'subject',
    label: 'Finance/Receipts',
    starred: 'star',
    messageState: 'archive',
    addressTag: 'Finance',
    workflowId,
  });
  await journalArrivals([message], true);
  await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  expect(
    storedBatches.some(
      (patch) =>
        patch[READ_JOURNAL_KEY] &&
        patch.emailLabels &&
        (patch.automationRuns as { undo?: { labels?: unknown[] } }[] | undefined)?.[0].undo?.labels
          ?.length
    )
  ).toBe(true);
  const entries = storage.automationRuns as {
    id: string;
    undo?: { messageFlags?: unknown; revision?: string };
  }[];
  const undoable = entries.filter((entry) => entry.undo);
  expect(undoable).toHaveLength(1);
  // Some Bun versions mutate the received value while matching asymmetric
  // matchers. Match a copy so storage remains valid structured-clone data.
  expect(structuredClone(undoable[0].undo)).toMatchObject({
    revision: expect.any(String),
    messageFlags: { archivedState: expect.any(String), starred: { before: false, after: true } },
    addresses: { tags: [{ id: inbox.id, after: [{ name: 'Finance' }] }] },
    reviews: [expect.any(String)],
  });
  const afterActions = structuredClone(storage);
  await updateEmailLabelsMap((labels) => ({ ...labels, [key]: ['Manual'] }));
  const edited = structuredClone(storage);
  expect(await undoAutomationRun(undoable[0].id)).toBe(false);
  expect(storage).toEqual(edited);
  await local.set(afterActions);
  expect(await undoAutomationRun(undoable[0].id)).toBe(true);
  expect((await getStoredEmailsForAddress(inbox.id))[0]?.local_archived).toBeUndefined();
  expect(storage.emailLabels).toEqual({});
  expect(storage.starredEmails).toEqual([]);
  expect(storage.addresses).toEqual([inbox, other]);
  expect(await readWorkflowReviews()).toEqual([]);
});

test('gallery 46 a daily export and summary handle the matching UTC date once', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 29, 8);
  Date.now = () => now;
  try {
    storage.notificationSettings = { enabled: true };
    storage[storedEmailsByAddressKey(inbox.id)] = [
      { ...message, id: 'today', received_at: now - 60_000 },
      { ...message, id: 'yesterday', received_at: now - 86_400_000 },
    ];
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '18:00' },
      contains: '',
      exportFolder: 'digests',
      scheduledSummary: true,
      conditionTree: {
        join: 'all',
        children: [{ kind: 'receivedDate', compare: 'today', date: '' }],
      },
    });
    now += 10 * 3_600_000;
    await drainReadJournal();
    await drainRuleEffects();
    await drainReadJournal();
    await drainRuleEffects();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.filename).toContain('/digests/');
    expect(summaryNotifications).toHaveLength(1);
    storage[storedEmailsByAddressKey(inbox.id)] = [
      ...(storage[storedEmailsByAddressKey(inbox.id)] as Email[]),
      { ...message, id: 'next-day', received_at: now + 8 * 3_600_000 },
    ];
    now += 86_400_000;
    await drainReadJournal();
    await drainRuleEffects();
    expect(downloads).toHaveLength(2);
  } finally {
    Date.now = clock;
  }
});

test('gallery 19 a VIP sender gets an explicit notification, label, and star on receipt', async () => {
  const { runDurableIncomingMailboxRules } =
    await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    contains: 'invoice',
    field: 'subject',
    senderAllowlist: ['sender@example.com'],
    label: 'VIP',
    starred: 'star',
    notificationMode: 'notify',
  });
  await journalArrivals([message, { ...message, id: 'impostor', from: 'other@example.com' }], true);
  const result = await runDurableIncomingMailboxRules(
    inbox.id,
    storage[storedEmailsByAddressKey(inbox.id)] as Email[]
  );
  expect(result?.notificationPreferences.get(message.id)?.mode).toBe('notify');
  expect(result?.notificationPreferences.has('impostor')).toBe(false);
  expect(storage.emailLabels).toEqual({ [key]: ['VIP'] });
  expect(storage.starredEmails).toEqual([key]);
});

test('gallery 25 permits auto-renew only for a tagged, renewable inbox', async () => {
  const { applyAddressTagRules } = await import('@/features/address/address-automation.js');
  const now = Date.now();
  const renewable = {
    ...inbox,
    expiresAt: now + 60_000,
    sidToken: 'test-session',
    tags: [{ name: 'Banking', color: '#123456' }],
  };
  const rule = {
    tag: 'Banking',
    terms: 'Banking',
    field: 'tag',
    trigger: 'address.expiring',
    color: '#123456',
    operation: 'keep',
    autoRenew: 'enable',
  } as const;
  expect(
    applyAddressTagRules(renewable, [rule], 'address.expiring', undefined, now).autoExtend
  ).toBe(true);
  expect(
    applyAddressTagRules({ ...renewable, tags: [] }, [rule], 'address.expiring', undefined, now)
      .autoExtend
  ).toBeUndefined();
  expect(
    applyAddressTagRules(
      { ...renewable, provider: 'burner' },
      [rule],
      'address.expiring',
      undefined,
      now
    ).autoExtend
  ).toBeUndefined();
});

test.each([
  {
    recipe: 29,
    domainPattern: '*.shop.example.com',
    host: 'checkout.shop.example.com',
    preference: 'providerId',
    value: 'guerrilla',
  },
  {
    recipe: 32,
    domainPattern: 'example.com',
    host: 'example.com',
    preference: 'addressReuse',
    value: 'replay',
  },
] as const)(
  'gallery $recipe selects its site identity and address preference in exact scope',
  async (fixture) => {
    const { executeStoredSiteRule } = await import('@/features/intelligence/site-rules.js');
    const now = Date.now();
    const rules = [
      {
        id: 'site-rule',
        name: 'Site',
        enabled: true,
        createdAt: now,
        updatedAt: now,
        domainPattern: fixture.domainPattern,
        includeSubdomains: fixture.recipe === 29,
        identityId: 'identity',
        [fixture.preference]: fixture.value,
      },
    ];
    expect((await executeStoredSiteRule(fixture.host, rules, 'identityId'))?.rule.identityId).toBe(
      'identity'
    );
    expect(
      (await executeStoredSiteRule(fixture.host, rules, fixture.preference))?.rule[
        fixture.preference
      ]
    ).toBe(fixture.value);
    expect(
      await executeStoredSiteRule(`${fixture.host}.other.org`, rules, 'identityId')
    ).toBeUndefined();
  }
);

test('gallery 6 marks a stored long verification code read without copying it', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  await upsertMailboxRule({
    trigger: 'otp.detected',
    contains: '',
    readState: 'read',
    conditionTree: {
      join: 'all',
      children: [{ kind: 'metric', field: 'otpLength', compare: 'greaterThan', count: 8 }],
    },
  });
  const now = Date.now();
  await journalArrivals([
    { ...message, id: 'long', received_at: now, otp: '827146359' },
    { ...message, id: 'short', received_at: now, otp: '827146' },
  ]);
  await drainReadJournal();
  expect(storage.automationRuleEffects).toMatchObject([
    { kind: 'message', emailId: 'long', readState: 'read' },
  ]);
  await drainRuleEffects();
  expect(Object.values(storage.readEmails as Record<string, boolean>)).toContain(true);
  expect(storage.automationRuleEffects).toEqual([]);
});

test('gallery 7 only the trusted fill context can start the inbox archive clock', async () => {
  const { drainRuleEffects, queueOtpUse } =
    await import('@/features/automation/mail-state-journal.js');
  const { loadArchiveSchedule } = await import('@/features/intelligence/site-rules.js');
  const now = Date.now();
  const otp = { ...message, otp: '715292', received_at: now };
  storage[storedEmailsByAddressKey(inbox.id)] = [otp];
  await upsertMailboxRule({
    trigger: 'otp.filled',
    contains: 'invoice',
    field: 'subject',
    autoArchiveDays: 1,
    conditionTree: {
      join: 'all',
      children: [{ field: 'verificationSite', text: '.gov', operator: 'endsWith' }],
    },
  });
  await queueOtpUse(otp, inbox.address, 'otp.filled', 'commerce.example.com');
  await drainReadJournal();
  await drainRuleEffects();
  expect((await loadArchiveSchedule())[inbox.id]).toBeUndefined();
  const trusted = { ...otp, id: 'trusted-fill', otp: '847295' };
  storage[storedEmailsByAddressKey(inbox.id)] = [otp, trusted];
  await queueOtpUse(trusted, inbox.address, 'otp.filled', 'service.example.gov');
  await drainReadJournal();
  await drainRuleEffects();
  expect((await loadArchiveSchedule())[inbox.id]?.archiveAt).toBeGreaterThanOrEqual(
    now + 86_400_000
  );
});

test('gallery 5 sweeps expired codes and records the effect while retaining fresh codes', async () => {
  const { drainRuleEffects } = await import('@/features/automation/mail-state-journal.js');
  const { getStoredEmailsForAddress } = await import('@/utils/storage/storage-keys.js');
  const clock = Date.now;
  const slot = Date.UTC(2026, 10, 29, 8);
  Date.now = () => slot - 10 * 60_000;
  try {
    storage.verificationPreferences = { maxAgeMinutes: 30 };
    storage[storedEmailsByAddressKey(inbox.id)] = [
      { ...message, otp: '715292', received_at: slot - 40 * 60_000 },
      { ...message, id: 'fresh', otp: '817321', received_at: slot - 5 * 60_000 },
      { ...message, id: 'plain', received_at: slot - 40 * 60_000 },
    ];
    await upsertMailboxRule({
      trigger: 'schedule.cron',
      schedule: { addressId: inbox.id, utcTime: '08:00' },
      contains: '',
      field: 'subject',
      messageState: 'delete',
      activityText: 'Expired code handled',
      conditionTree: { join: 'all', children: [{ kind: 'verificationStatus', status: 'expired' }] },
    });
    Date.now = () => slot;
    await drainReadJournal();
    await drainRuleEffects();
    expect(
      (await getStoredEmailsForAddress(inbox.id))
        .filter((mail) => mail.local_deleted)
        .map(({ id }) => id)
    ).toEqual([message.id]);
    expect(storage.activityEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          data: expect.objectContaining({ message: 'Expired code handled' }),
        }),
      ])
    );
  } finally {
    Date.now = clock;
  }
});

test('gallery 4 previews and schedules only a retained OTP from a tagged inbox', async () => {
  const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
  const { drainRuleEffects, queueOtpUse } =
    await import('@/features/automation/mail-state-journal.js');
  const { loadArchiveSchedule } = await import('@/features/intelligence/site-rules.js');
  const now = Date.now();
  const otp = { ...message, otp: '715292', received_at: now };
  storage.addresses = [
    { ...inbox, accountStatus: 'active', tags: [{ name: 'Burner', color: '#123456' }] },
    { ...other, accountStatus: 'active' },
  ];
  storage[storedEmailsByAddressKey(inbox.id)] = [otp];
  storage[storedEmailsByAddressKey(other.id)] = [{ ...otp, id: 'different-address' }];
  const rule = await upsertMailboxRule({
    trigger: 'otp.copied',
    contains: '',
    field: 'subject',
    autoArchiveDays: 3,
    conditionTree: {
      join: 'all',
      children: [{ field: 'messageLabel', operator: 'equals', text: '@Burner' }],
    },
  });
  expect((await previewMailboxDraft(rule, [rule])).samples.map(({ address }) => address)).toEqual([
    inbox.address,
  ]);
  await queueOtpUse(otp, inbox.address, 'otp.copied');
  await queueOtpUse({ ...otp, id: 'different-address' }, other.address, 'otp.copied');
  await drainReadJournal();
  await drainRuleEffects();
  const schedule = await loadArchiveSchedule();
  expect(schedule[inbox.id]?.archiveAt).toBeGreaterThanOrEqual(now + 3 * 86_400_000);
  expect(schedule[other.id]).toBeUndefined();
  expect(storage.emailLabels).toBeUndefined();
});

test('site preview follows per-site, daily and edited rule scopes without charging them', async () => {
  const { executeStoredSiteRule, previewSiteRule, upsertSiteRule } =
    await import('@/features/intelligence/site-rules.js');
  const clock = Date.now;
  let now = Date.UTC(2026, 10, 29, 23, 59);
  Date.now = () => now;
  try {
    const one = 'one.example.com';
    const two = 'two.example.com';
    const rule = await upsertSiteRule({
      domainPattern: '*.example.com',
      providerId: 'burner',
      blocklist: 'add',
      executionTiming: { onceScope: 'target-day' },
    });
    storage.autofillBlocklist = [one];
    expect(await executeStoredSiteRule(one, [rule], 'providerId')).toBeDefined();
    const before = structuredClone(storage);
    expect((await previewSiteRule(one, rule, [rule], now)).actions).toMatchObject([
      { kind: 'blocklist', outcome: 'skipped' },
      { kind: 'providerId', outcome: 'skipped', eligibleAt: now + 60_000 },
    ]);
    expect((await previewSiteRule(two, rule, [rule], now)).actions).toMatchObject([
      { kind: 'blocklist', outcome: 'ready' },
      { kind: 'providerId', outcome: 'ready' },
    ]);
    expect(storage).toEqual(before);
    now += 60_000;
    expect(await executeStoredSiteRule(one, [rule], 'providerId')).toBeDefined();
    const durable = await upsertSiteRule({ ...rule, executionTiming: { onceScope: 'target' } });
    expect(await executeStoredSiteRule(one, [durable], 'providerId')).toBeDefined();
    now += 86_400_000;
    expect(await executeStoredSiteRule(one, [durable], 'providerId')).toBeUndefined();
    expect(await executeStoredSiteRule(two, [durable], 'providerId')).toBeDefined();
    const edited = await upsertSiteRule({ ...durable, name: 'Edited' });
    expect(await executeStoredSiteRule(one, [edited], 'providerId')).toBeDefined();
  } finally {
    Date.now = clock;
  }
});

test('address preview gives each action an outcome and scopes completed claims to the target', async () => {
  const { previewAddressTagRule, runAddressAutomation, saveAddressTagRule, loadAddressTagRules } =
    await import('@/features/address/address-automation.js');
  await saveAddressTagRule({
    tag: 'Group',
    terms: 'example.test',
    color: '#123456',
    nickname: 'Named',
    pinned: true,
    reviewAction: 'copy',
    enabled: false,
    executionTiming: { onceScope: 'target' },
    actionGuards: { pinned: { if: 'nonexistent' } },
    actionOrder: ['tag', 'pinned', 'nickname', 'reviewAction'],
  });
  const [saved] = await loadAddressTagRules();
  const enabled = { ...saved, enabled: true };
  await runAddressAutomation(inbox, [enabled]);
  const before = structuredClone(storage);
  const preview = await previewAddressTagRule(enabled, false, false);
  expect(preview.samples[0]).toMatchObject({
    eligibleAt: Infinity,
    actions: [
      { kind: 'tag', outcome: 'skipped' },
      { kind: 'pinned', outcome: 'skipped' },
      { kind: 'nickname', outcome: 'skipped' },
      { kind: 'reviewAction', outcome: 'skipped' },
    ],
  });
  expect(preview.samples[1]?.actions).toEqual([
    { kind: 'tag', outcome: 'ready' },
    { kind: 'pinned', outcome: 'skipped' },
    { kind: 'nickname', outcome: 'ready' },
    { kind: 'reviewAction', outcome: 'review', availableAt: expect.any(Number) },
  ]);
  expect(storage).toEqual(before);
});

test('gallery 30 applies a bank root opt-out while the blocklist affects only visited hosts', async () => {
  const { applySiteVisitBlocklist, previewSiteRule, matchingSiteRules, upsertSiteRule } =
    await import('@/features/intelligence/site-rules.js');
  const rule = await upsertSiteRule({
    domainPattern: 'bank.com',
    matchRootDomain: true,
    autofill: 'off',
    blocklist: 'add',
    executionTiming: { onceScope: 'target' },
  });
  expect((await matchingSiteRules('cards.bank.com'))[0]?.rule.autofill).toBe('off');
  expect(await matchingSiteRules('bank.com.example.test')).toEqual([]);
  expect(await applySiteVisitBlocklist('cards.bank.com')).toBe(true);
  expect(await applySiteVisitBlocklist('cards.bank.com')).toBe(false);
  expect(storage.autofillBlocklist).toEqual(['cards.bank.com']);
  expect((await previewSiteRule('cards.bank.com', rule, [rule])).actions).toMatchObject([
    { kind: 'blocklist', outcome: 'skipped' },
    { kind: 'autofill', outcome: 'ready' },
  ]);
});

test('gallery 35 saves a domain-specific field override and previews its matching scope', async () => {
  const { executeStoredSiteRule, previewSiteRule, upsertSiteRule } =
    await import('@/features/intelligence/site-rules.js');
  const rule = await upsertSiteRule({
    domainPattern: 'linkedin.com',
    includeSubdomains: false,
    identityOverrides: { firstNames: 'Example' },
  });
  const before = structuredClone(storage);
  expect((await previewSiteRule('linkedin.com', rule, [rule])).actions).toMatchObject([
    { kind: 'identityOverrides', outcome: 'ready' },
  ]);
  expect((await previewSiteRule('other.linkedin.com', rule, [rule])).actions).toMatchObject([
    { kind: 'identityOverrides', outcome: 'skipped' },
  ]);
  expect(storage).toEqual(before);
  expect(
    (await executeStoredSiteRule('linkedin.com', [rule], 'identityOverrides'))?.rule
      .identityOverrides
  ).toEqual({ firstNames: 'Example' });
});

test('draining deferred events keeps stops that belong to rules outside the deferred set', async () => {
  await makeRule();
  const stopped = ['immediate-or-site-rule', { revision: 7, until: null, reason: 'budget' }];
  storage.automationRuleControls = [stopped];
  await commitReadOperations([read]);
  await drainReadJournal();
  expect(storage.emailLabels).toEqual({ [key]: ['Receipts'] });
  expect(storage.automationRuleControls).toEqual([stopped]);
});

test('a drain for a copy-only rule keeps effects that are already queued', async () => {
  const now = Date.now();
  const queued = {
    id: 'earlier-copy',
    kind: 'copy',
    ruleId: 'earlier',
    revision: 1,
    addressId: inbox.id,
    address: inbox.address,
    emailId: 'earlier-message',
    messageAt: 1000,
    time: now,
    attempts: 1,
    attemptState: 'retry',
    retryAt: now + 60_000,
  };
  storage.automationRuleEffects = [queued];
  await upsertMailboxRule({
    trigger: 'otp.detected',
    contains: 'invoice',
    field: 'subject',
    autoCopyOtp: true,
  });
  await journalArrivals([{ ...message, received_at: now, otp: '715292' }]);
  await drainReadJournal();
  expect(storage.automationRuleEffects).toHaveLength(2);
  expect((storage.automationRuleEffects as unknown[])[0]).toMatchObject(queued);
});
