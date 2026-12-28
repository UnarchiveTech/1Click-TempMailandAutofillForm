import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import type { Address } from '@/utils/types.js';

afterAll(() => mock.restore());
const stored: Record<string, unknown> = {};
let networkCalls = 0;
const area = {
  get: async (keys?: string[] | string | null) => {
    const names = typeof keys === 'string' ? [keys] : keys || Object.keys(stored);
    return Object.fromEntries(
      names.filter((key) => key in stored).map((key) => [key, structuredClone(stored[key])])
    );
  },
  set: async (values: Record<string, unknown>) => {
    Object.assign(stored, structuredClone(values));
  },
  remove: async (keys: string | string[]) => {
    for (const key of typeof keys === 'string' ? [keys] : keys) delete stored[key];
  },
};
const fakeBrowser = {
  runtime: { id: 'test', sendMessage: async () => ({}) },
  storage: { local: area, session: area, onChanged: { addListener: () => {} } },
  alarms: { create: async () => {}, clear: async () => true },
};
mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
Object.assign(globalThis, { browser: fakeBrowser });
mock.module('@/utils/email/provider-client.js', () => ({
  DEFAULT_PROVIDER: 'guerrilla',
  providerConfigsReady: Promise.resolve(),
  loadProviderConfig: () => ({
    id: 'guerrilla',
    auth: { type: 'token' },
    expiry: { renewable: true, renewalMethod: 'renew', duration: 3600000 },
  }),
  EmailService: class {
    async executeOperation() {
      networkCalls++;
      return {};
    }
  },
}));
const { renewAddresses } = await import('@/entrypoints/background/address/address-manager.js');
const { clearCachedMasterKey, encryptSecret } = await import('@/utils/security/crypto.js');
let storedToken: string;

beforeEach(async () => {
  for (const key of Object.keys(stored)) delete stored[key];
  clearCachedMasterKey();
  storedToken = await encryptSecret('fixture');
  networkCalls = 0;
});

function seed(overrides: Partial<Address>) {
  stored.addresses = [
    {
      id: 'one',
      address: 'a@example.test',
      provider: 'guerrilla',
      createdAt: Date.now() - 5000,
      expiresAt: Date.now() + 60000,
      token: storedToken,
      autoExtend: false,
      accountStatus: 'active',
      ...overrides,
    },
  ];
  stored.emailStorageAddressIndex = { one: 'a@example.test' };
}

test('one-shot notification renewal keeps manual archives and leaves automation disabled', async () => {
  seed({ accountStatus: 'archived', archiveReason: 'manual', archivedAt: 123 });
  const result = await renewAddresses(['one'], {
    preserveManualArchive: true,
    onlyWhenAutoOff: true,
  });
  expect(result.results[0]?.success).toBe(true);
  expect(networkCalls).toBe(1);
  expect((stored.addresses as Address[])[0]).toMatchObject({
    accountStatus: 'archived',
    archiveReason: 'manual',
    archivedAt: 123,
    autoExtend: false,
  });
});

test('the locked renewal reread refuses a stale notification once automation is enabled', async () => {
  seed({ autoExtend: true });
  const result = await renewAddresses(['one'], { onlyWhenAutoOff: true });
  expect(result.results[0]?.success).toBe(false);
  expect(networkCalls).toBe(0);
});

test('successful recovery of an automatic archive returns it to active', async () => {
  seed({ accountStatus: 'archived', archiveReason: 'expired', archivedAt: 123 });
  const result = await renewAddresses(['one'], {
    preserveManualArchive: true,
    onlyWhenAutoOff: true,
  });
  expect(result.results[0]?.success).toBe(true);
  expect((stored.addresses as Address[])[0].accountStatus).toBe('active');
  expect((stored.addresses as Address[])[0].archiveReason).toBeUndefined();
});
