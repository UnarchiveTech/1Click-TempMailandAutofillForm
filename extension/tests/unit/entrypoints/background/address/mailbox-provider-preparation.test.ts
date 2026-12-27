import { afterAll, expect, mock, test } from 'bun:test';
import type { Address } from '@/utils/types.js';

afterAll(() => mock.restore());

type TestPort = {
  name: string;
  sender: { id: string; url: string };
  onDisconnect: { addListener: (disconnect: () => void) => void };
  postMessage: (message: { sessionId: string }) => void;
};

let connect: (port: TestPort) => void;
const saved = [{ id: 'existing', address: 'existing@example.test' }];
let sessionStorage: Record<string, unknown> = {};
const pending = new Map<string, (address: Address) => void>();
const createAddress = mock(
  (provider: string, instance?: string) =>
    new Promise<Address>((resolve) => pending.set(instance ?? provider, resolve))
);
const adoptPreparedAddress = mock(async (record: Address) => {
  saved.push(record);
});

mock.module('wxt/browser', () => ({
  browser: {
    runtime: {
      id: 'extension-id',
      onConnect: {
        addListener: (listener: typeof connect) => {
          connect = listener;
        },
      },
    },
    storage: { local: { get: async () => ({}) }, session: { get: async () => sessionStorage } },
    alarms: { create: async () => {}, clear: async () => {}, onAlarm: { addListener: () => {} } },
  },
}));
mock.module('@/utils/email/email-service.js', () => ({
  EmailService: mock(),
  getAllProviderConfigs: () => [
    { id: 'single' },
    { id: 'multi', multiInstance: { enabled: true } },
  ],
  loadProviderOverridesFromStorage: async () => {},
  loadProviderConfig: () => ({}),
}));
mock.module('@/utils/provider/instance-manager.js', () => ({
  getEnabledInstances: async () => [{ id: 'first' }, { id: 'second' }],
}));
mock.module('@/utils/storage/storage-keys.js', () => ({ getAddresses: async () => saved }));
mock.module('@/utils/storage/storage-write.js', () => ({
  writeWithRetry: async (value: Record<string, unknown>) => {
    sessionStorage = { ...sessionStorage, ...value };
  },
}));
mock.module('@/entrypoints/background/address/address-manager.js', () => ({
  adoptPreparedAddress,
  createAddress,
}));

const { setupOnboardingPreparation, adoptOnboardingAddress } = await import(
  '@/entrypoints/background/address/onboarding-preparation.js'
);

test('the mailbox picker prepares all enabled instances and adopts only the one selected', async () => {
  setupOnboardingPreparation();
  let disconnect = () => {};
  const { sessionId } = await new Promise<{ sessionId: string }>((postMessage) => {
    connect({
      name: 'mailbox-address-preparation',
      sender: { id: 'extension-id', url: 'chrome-extension://extension-id/popup.html' },
      onDisconnect: {
        addListener: (listener) => {
          disconnect = listener;
        },
      },
      postMessage,
    });
  });
  expect([...pending.keys()]).toEqual(['single', 'first', 'second']);
  expect(adoptPreparedAddress).not.toHaveBeenCalled();
  const pick = adoptOnboardingAddress(sessionId, 'multi', 'second');
  const record = { id: 'second', address: 'selected@example.test', provider: 'multi' } as Address;
  pending.get('second')?.(record);
  expect(await pick).toEqual(record);
  expect(await adoptOnboardingAddress(sessionId, 'multi', 'second')).toBeNull();
  expect(adoptPreparedAddress).toHaveBeenCalledTimes(1);
  expect(saved).toEqual([{ id: 'existing', address: 'existing@example.test' }, record]);
  disconnect();
  pending.get('single')?.({
    id: 'single',
    provider: 'single',
    address: 'first@example.test',
  } as Address);
  pending.get('first')?.({
    id: 'first',
    provider: 'multi',
    address: 'other@example.test',
  } as Address);
  await new Promise((resolve) => setTimeout(resolve, 0));
  // Results that arrive after the picker closed are never adopted.
  expect(await adoptOnboardingAddress(sessionId, 'single', 'single')).toBeNull();
  expect(adoptPreparedAddress).toHaveBeenCalledTimes(1);
  expect(saved).toEqual([{ id: 'existing', address: 'existing@example.test' }, record]);
});
