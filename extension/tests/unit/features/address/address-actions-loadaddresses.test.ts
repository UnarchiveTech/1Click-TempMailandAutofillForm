import { afterAll, describe, expect, mock, spyOn, test } from 'bun:test';
import * as classification from '@/utils/otp/email-code-evidence.js';
import type { Address, Email } from '@/utils/types.js';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
const store: Record<string, unknown> = {};
const sessionStore: Record<string, unknown> = {};
const storageGets: string[][] = [];
const providerRequests: unknown[] = [];
let providerMessages: Email[] = [];

const fakeBrowser = {
  runtime: {
    sendMessage: async (message: unknown) => {
      providerRequests.push(message);
      return { success: true, messages: providerMessages };
    },
  },
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...store };
        const arr = Array.isArray(keys) ? keys : [keys];
        storageGets.push([...arr]);
        const out: Record<string, unknown> = {};
        for (const k of arr) if (k in store) out[k] = store[k];
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(store, items);
      },
      remove: async () => {},
    },
    session: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...sessionStore };
        const list = Array.isArray(keys) ? keys : [keys];
        const result: Record<string, unknown> = {};
        for (const key of list) if (key in sessionStore) result[key] = sessionStore[key];
        return result;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(sessionStore, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete sessionStore[key];
      },
    },
  },
};

// NOTE: only `wxt/browser` is mocked here. `getStoredEmailsMap` and
// `saveLastGoodSnapshot` run against the fake storage below, so the real
// modules stay intact - bun's `mock.module` is process-global and stubbing
// them would poison sibling suites (email-storage) that import them unmocked.
mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
Object.assign(globalThis, { browser: fakeBrowser });

const { checkMessages, loadAddresses, selectAddress } = await import(
  '@/features/address/address-actions.js'
);

test('address selection paints immediately then refreshes without reclassifying unchanged records', async () => {
  const record = {
    id: 'reuse-switch',
    address: 'reuse@example.test',
    provider: 'demo',
    expiresAt: Date.now() + 60_000,
    accountStatus: 'active',
  };
  store.addresses = [record];
  store.demoMode = true;
  store.readEmails = {};
  store.emailStorageAddressIndex = { [record.id]: record.address };
  store[`storedEmailsByAddress_${record.id}`] = [
    {
      id: 'switch-mail',
      subject: 'Switch fixture',
      received_at: 1_700_000_000,
      body_html: '<p>Ordinary update</p>',
    },
  ];
  const painted: Email[][] = [];
  const classify = spyOn(classification, 'classifyEmailCodes');
  try {
    await selectAddress(
      fakeBrowser as never,
      record.address,
      { accounts: [record], allAddresses: [record] } as never,
      {
        setSelectedEmail: () => {},
        setEmails: (rows: Email[]) => painted.push(rows),
        setLoadingEmails: () => {},
        setLatestOtp: () => {},
        setLatestOtpSender: () => {},
        setLatestOtpSenderName: () => {},
        setOtpContext: () => {},
      } as never
    );
    expect(painted).toHaveLength(2);
    expect(painted[0][0].id).toBe('switch-mail');
    expect(painted[1]).toEqual(painted[0]);
    expect(classify).toHaveBeenCalledTimes(1);
  } finally {
    classify.mockRestore();
    delete store.demoMode;
  }
});

test('a newer refresh wins when the previous final active-address read completes late', async () => {
  const record = { id: 'late-active-read', address: 'late@example.test', provider: 'demo' };
  store.addresses = [record];
  store.activeAddressId = record.id;
  store.demoMode = true;
  store.emailStorageAddressIndex = { [record.id]: record.address };
  store[`storedEmailsByAddress_${record.id}`] = [{ id: 'source', received_at: 1 }];
  const painted: string[] = [];
  const setters = {
    setEmails: (rows: Email[]) => painted.push(rows[0].id),
    setLoadingEmails: () => {},
    setLatestOtp: () => {},
    setLatestOtpSender: () => {},
    setLatestOtpSenderName: () => {},
    setOtpContext: () => {},
  };
  let release = () => {};
  let reached = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    reached = resolve;
  });
  let reads = 0;
  const original = fakeBrowser.storage.local.get;
  const get = spyOn(fakeBrowser.storage.local, 'get').mockImplementation(async (keys) => {
    const value = await original(keys);
    if (Array.isArray(keys) && keys.includes('activeAddressId') && ++reads === 3) {
      reached();
      await blocked;
    }
    return value;
  });
  try {
    const older = checkMessages(
      fakeBrowser as never,
      record.id,
      '',
      false,
      setters as never,
      () => [{ id: 'old-result', received_at: 1 }]
    );
    await ready;
    await checkMessages(fakeBrowser as never, record.id, '', false, setters as never, () => [
      { id: 'new-result', received_at: 1 },
    ]);
    release();
    await older;
    expect(painted).toEqual(['new-result']);
  } finally {
    release();
    get.mockRestore();
    delete store.demoMode;
  }
});

test('UI merges a delta into its stored baseline and sends content revisions', async () => {
  const record = {
    id: 'delta-switch',
    address: 'delta-ui@example.test',
    provider: 'guerrilla',
    accountStatus: 'active',
  };
  const unchanged: Email = {
    id: 'old',
    received_at: 1_700_000_000,
    subject: 'Stored unchanged',
    body_html: 'x'.repeat(1024 * 1024),
  };
  store.addresses = [record];
  store.activeAddressId = record.id;
  store.demoMode = false;
  store.emailStorageAddressIndex = { [record.id]: record.address };
  store[`storedEmailsByAddress_${record.id}`] = [unchanged];
  providerRequests.length = 0;
  providerMessages = [{ id: 'new', received_at: 1_700_000_001, subject: 'New arrival' }];
  const painted: Email[][] = [];
  await checkMessages(fakeBrowser as never, record.id, '', false, {
    setEmails: (rows: Email[]) => painted.push(rows),
    setLoadingEmails: () => {},
    setLatestOtp: () => {},
    setLatestOtpSender: () => {},
    setLatestOtpSenderName: () => {},
    setOtpContext: () => {},
  } as never);
  expect(painted[0].map((message) => message.id)).toEqual(['new', 'old']);
  expect(providerRequests[0]).toMatchObject({
    type: 'checkEmails',
    addressId: record.id,
    knownMessages: { old: expect.stringMatching(/^[a-f0-9]{64}$/) },
  });
  delete store.demoMode;
  providerMessages = [];
});

describe('loadAddresses account mapping', () => {
  test('keeps instanceUrl, tags, and renewal-failure fields on every account', async () => {
    const now = Date.now();
    const record: Address = {
      id: 'b-alpha',
      address: 'alpha.demo@burner.kiwi',
      provider: 'burner',
      instanceUrl: 'https://alphac.qzz.io/api/v2',
      token: 'tok',
      sidToken: 'tok',
      createdAt: now - 3600_000,
      expiresAt: now + 3600_000,
      autoExtend: false,
      tags: [{ name: 'work', color: '#ff0000' }],
      renewalCount: 3,
      renewalFailCount: 2,
      lastFailureAt: now - 1000,
      accountStatus: 'active',
      emailUser: 'alpha.demo',
    };
    store.addresses = [record];
    store.activeAddressId = 'b-alpha';
    store.storedEmails = {};

    const allAddresses: Address[] = [];
    const selected: string[] = [];
    await loadAddresses(
      fakeBrowser as never,
      {
        setLoadingAddresses: () => {},
        setAllAddresses: (list: Address[]) => allAddresses.push(...list),
        setAddresses: () => {},
        setSelectedEmail: (e: string) => selected.push(e),
      } as never,
      false
    );

    expect(allAddresses).toHaveLength(1);
    const mapped = allAddresses[0];
    expect(mapped.instanceUrl).toBe('https://alphac.qzz.io/api/v2');
    expect(mapped.tags).toEqual([{ name: 'work', color: '#ff0000' }]);
    expect(mapped.renewalFailCount).toBe(2);
    expect(mapped.lastFailureAt).toBe(now - 1000);
    expect(mapped.renewalCount).toBe(3);
    expect(mapped.token).toBe('tok');
    expect(mapped.sidToken).toBe('tok');
    expect(mapped.status).toBe('active');
    expect(selected).toEqual(['alpha.demo@burner.kiwi']);
  });

  test('deferred bootstrap skips the broad email-map read and starts with zero counts', async () => {
    storageGets.length = 0;
    const record: Address = {
      id: 'active',
      address: 'active@example.test',
      provider: 'demo',
      token: 'tok',
      createdAt: Date.now(),
      expiresAt: Date.now() + 3600_000,
      autoExtend: false,
      accountStatus: 'active',
      emailUser: 'active',
    };
    store.addresses = [record];
    store.activeAddressId = record.id;
    store.storedEmails = {
      [record.address]: [{ id: 'active-message', received_at: Date.now() }],
      'inactive@example.test': Array.from({ length: 100 }, (_, i) => ({
        id: `inactive-${i}`,
        received_at: Date.now(),
      })),
    };

    const allAddresses: Address[] = [];
    await loadAddresses(
      fakeBrowser as never,
      {
        setLoadingAddresses: () => {},
        setAllAddresses: (list: Address[]) => allAddresses.push(...list),
        setAddresses: () => {},
        setSelectedEmail: () => {},
      } as never,
      false,
      { deferEmailCounts: true }
    );

    expect(allAddresses[0]?.received).toBe(0);
    expect(storageGets.some((keys) => keys.includes('storedEmails'))).toBe(false);
  });
});
