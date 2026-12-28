import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { ProviderConfig } from '@/utils/email/provider-client.js';
import type { Address, Email } from '@/utils/types.js';

afterAll(() => {
  mock.restore();
});

const stored: Email[] = [];
let addresses: Array<Record<string, unknown>> = [];
mock.module('@/entrypoints/background/address/analytics.js', () => ({
  recordEmailFetchTime: async () => {},
  recordProviderLatency: async () => {},
}));
mock.module('@/entrypoints/background/address/email-storage.js', () => ({
  filterMessages: (messages: Email[]) => messages,
  storeNewMessages: async (_address: string, messages: Email[]) => {
    stored.push(...messages);
  },
}));
mock.module('@/entrypoints/background/parsing/ai-detection.js', () => ({
  detectOtpAndMagicLinksBatch: async (messages: unknown[]) => messages.map(() => ({})),
}));
mock.module('@/utils/storage/storage-keys.js', () => ({
  getAddresses: async () => addresses,
  setAddresses: async (next: Array<Record<string, unknown>>) => {
    addresses = next;
  },
  getSeenEmailIds: async () => ({}),
  getStoredEmailsForAddress: async () => [...stored],
  resolveBagKey: (_bags: unknown, address: string) => address,
}));
mock.module('@/utils/mutex.js', () => ({
  withAddressLock: <T>(task: () => Promise<T>) => task(),
}));

const { fetchEmails, parseDateString, parseTimestamp } =
  await import('@/utils/email/provider-fetch.js');
const { withSessionGate } = await import('@/utils/email/session-gate.js');
const { extractEmailLinks } = await import('@/utils/email/email-links.js');
const { extractDealSummary } = await import('@/utils/email/deal-summary.js');
const { senderDisplayName } = await import('@/utils/email/sender-address.js');
const { exportLoginsToBitwardenCSV } = await import('@/utils/email/csv-export.js');
const { ProviderUnreachableError } = await import('@/utils/errors.js');

const config = {
  id: 'multi',
  emailFetching: {
    type: 'multi_step',
    listOperation: 'list',
    listPath: 'list',
    listItemIdField: 'mail_id',
    detailOperation: 'detail',
    detailItemIdParam: 'email_id',
    detailResponseMapping: { id: 'mail_id', subject: 'subject' },
    sequenceTracking: {
      enabled: true,
      sequenceField: 'lastSequence',
      listSequenceField: 'mail_id',
      sequenceOperation: 'max',
    },
  },
} as unknown as ProviderConfig;
const record = { id: 'a1', address: 'me@example.test', token: 't' } as unknown as Address;

describe('multi-step fetch', () => {
  beforeEach(() => {
    stored.length = 0;
    addresses = [{ ...record }];
  });

  test('stores the successes and does not advance past a failed message', async () => {
    await fetchEmails(config, record, async (operation, context) => {
      if (operation === 'list') return { list: [{ mail_id: 5 }, { mail_id: 6 }, { mail_id: 7 }] };
      const id = context.variables?.email_id;
      if (id === '6') throw new Error('broken message');
      return { mail_id: id, subject: 's' };
    });
    expect(stored.map((m) => m.id)).toEqual(['5', '7']);
    expect(addresses[0].lastSequence).toBe(5);
  });

  test('reports an unreachable provider', async () => {
    await expect(
      fetchEmails(config, record, async (operation) => {
        if (operation === 'list') return { list: [{ mail_id: 1 }] };
        throw new ProviderUnreachableError({});
      })
    ).rejects.toBeInstanceOf(ProviderUnreachableError);
  });

  test('refuses a list that belongs to another mailbox', async () => {
    await expect(
      fetchEmails(config, record, async () => ({ email: 'someone@example.test', list: [] }))
    ).rejects.toThrow();
  });
});

test('session gate shares one key and serializes different keys', async () => {
  const events: string[] = [];
  const run = (key: string, name: string) =>
    withSessionGate('jar', key, async () => {
      events.push(`start ${name}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      events.push(`end ${name}`);
    });
  await Promise.all([run('a', 'a1'), run('a', 'a2'), run('b', 'b1'), run('a', 'a3')]);
  expect(events).toEqual([
    'start a1',
    'start a2',
    'end a1',
    'end a2',
    'start b1',
    'end b1',
    'start a3',
    'end a3',
  ]);
});

test('dates: ISO with T parses and a time-only date yields to the epoch timestamp', () => {
  expect(parseDateString('2024-03-01T10:00:00Z')?.toISOString()).toBe('2024-03-01T10:00:00.000Z');
  expect(parseTimestamp(1_700_000_000, '10:00:00', undefined, {})).toBe(1_700_000_000);
  expect(parseDateString('23:59:59')?.getTime()).toBeLessThan(Date.now() + 5 * 60 * 1000);
});

test('authored hrefs keep trailing characters; prose punctuation is trimmed', () => {
  const links = extractEmailLinks({
    bodyHtml: '<a href="https://w.example/Foo_(bar).">x</a>',
    bodyPlain: 'see (https://w.example/wiki/A_(b)).',
  });
  expect(links.map((link) => link.url)).toEqual([
    'https://w.example/Foo_(bar).',
    'https://w.example/wiki/A_(b)',
  ]);
});

test('password-manager export keeps credentials verbatim', () => {
  const csv = exportLoginsToBitwardenCSV([
    { name: '=x', email: '+u', password: '-p"w', totpSecret: '@t' } as never,
  ]);
  expect(csv).toContain('"+u","-p""w","@t"');
  expect(csv).toContain('"\'=x"');
});

test('display name is read without backtracking', () => {
  expect(senderDisplayName('Jane Doe <jane@example.test>')).toBe('Jane Doe');
  expect(senderDisplayName('jane@example.test')).toBe('');
  const started = performance.now();
  senderDisplayName(`a${' '.repeat(200_000)}<`.repeat(2));
  expect(performance.now() - started).toBeLessThan(1000);
});

test('hostile digit and punctuation runs stay linear', () => {
  const started = performance.now();
  extractDealSummary('', '1'.repeat(200_000));
  extractEmailLinks({ bodyPlain: `https://x.example/${'.'.repeat(200_000)}a` });
  expect(performance.now() - started).toBeLessThan(5000);
});
