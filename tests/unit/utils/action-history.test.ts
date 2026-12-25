import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

const originalBrowser = (globalThis as unknown as { browser?: unknown }).browser;

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
  (globalThis as unknown as { browser?: unknown }).browser = originalBrowser;
});

const localStore: Record<string, unknown> = {};

function pick(keys?: string | string[] | null): Record<string, unknown> {
  if (keys === null || keys === undefined) return { ...localStore };
  const result: Record<string, unknown> = {};
  for (const k of Array.isArray(keys) ? keys : [keys])
    if (k in localStore) result[k] = localStore[k];
  return result;
}

const mockBrowser = {
  runtime: { id: 'test-action-history' },
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => pick(keys),
      set: async (items: Record<string, unknown>) => Object.assign(localStore, items),
      remove: async (keys: string | string[]) => {
        for (const k of Array.isArray(keys) ? keys : [keys]) delete localStore[k];
      },
    },
  },
};

(globalThis as unknown as { browser?: unknown }).browser = mockBrowser;
mock.module('wxt/browser', () => ({ browser: mockBrowser }));

const { revertLastAction, saveLastGoodSnapshot } = await import(
  '@/utils/activity/action-history.js'
);

const address = (id: string, value: string) => ({ id, address: value });

describe('action history', () => {
  beforeEach(() => {
    for (const key of Object.keys(localStore)) delete localStore[key];
  });

  test('revert restores view state and never rewrites newer user data', async () => {
    // A snapshot written by an older build still carries whole data bags.
    localStore.actionHistory_v1 = [
      { themeMode: 'light' },
      {
        themeMode: 'dark',
        activeAddressId: 'gone',
        addresses: [],
        loginInfo: [],
        storedEmails: {},
      },
    ];
    const addresses = [address('a2', 'two@example.test')];
    localStore.addresses = addresses;
    localStore.activeAddressId = 'a2';
    localStore.loginInfo = [{ id: 'l1' }];

    expect(await revertLastAction(mockBrowser as never)).toBe(true);

    expect(localStore.themeMode).toBe('dark');
    expect(localStore.activeAddressId).toBe('a2');
    expect(localStore.addresses).toEqual(addresses);
    expect(localStore.loginInfo).toEqual([{ id: 'l1' }]);
  });

  test('snapshots hold no mail or credentials and purge old ones', async () => {
    localStore.actionHistory_v1 = [{ themeMode: 'dark', loginInfo: [{ password: 'x' }] }];
    localStore.loginInfo = [{ password: 'y' }];
    localStore.themeMode = 'light';

    await saveLastGoodSnapshot(mockBrowser as never);

    const stored = JSON.stringify([localStore.actionHistory_v1, localStore.lastGoodUiSnapshot_v1]);
    expect(stored).not.toContain('password');
    expect(localStore.actionHistory_v1).toHaveLength(2);
  });
});
