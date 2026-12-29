import { afterAll, describe, expect, mock, test } from 'bun:test';

import type { RuntimeMessageSender } from '@/utils/types';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});

const storage: Record<string, unknown> = {};

const get = async (key?: string | string[]) => {
  const keys = key === undefined ? Object.keys(storage) : typeof key === 'string' ? [key] : key;
  return Object.fromEntries(keys.map((k) => [k, storage[k]]));
};
const set = async (items: Record<string, unknown>) => {
  Object.assign(storage, items);
};

mock.module('wxt/browser', () => ({
  browser: {
    storage: { local: { get, set }, session: { get: async () => ({}), set: async () => {} } },
    runtime: { id: 'test-extension' },
    commands: {},
    tabs: {},
  },
}));

const savedLogins = await import('@/features/login-info/saved-login-credentials.js');
mock.module('@/features/login-info/saved-login-credentials.js', () => ({
  ...savedLogins,
  findSiteReplayForDomain: async () => ({
    credential: { email: 'a@example.com', password: 'secret' },
  }),
}));

const addressManager = await import('@/entrypoints/background/address/address-manager.js');
mock.module('@/entrypoints/background/address/address-manager.js', () => ({
  ...addressManager,
  createAddress: async () => ({
    id: 'a1',
    address: 'a@example.com',
    provider: 'guerrilla',
    expiresAt: 0,
    token: 'bearer',
    sidToken: 'session',
    automationNote: 'private',
  }),
}));

const gestures = await import('@/utils/ui/gesture-token.js');
mock.module('@/utils/ui/gesture-token.js', () => ({
  ...gestures,
  validateAndConsumeGestureToken: async () => true,
}));

const { handlers } = await import('@/entrypoints/background/runtime/message-handler.js');

function page(active: boolean): RuntimeMessageSender {
  const url = 'https://example.com/login';
  return { id: 'test-extension', url, tab: { id: 1, url, active } as RuntimeMessageSender['tab'] };
}
const extensionPage: RuntimeMessageSender = {
  id: 'test-extension',
  url: 'moz-extension://abc/popup.html',
  tab: { id: 2, url: 'moz-extension://abc/popup.html' },
};

function call(
  key: 'findSiteReplay' | 'createAddressWithGesture',
  message: Record<string, unknown>,
  sender: RuntimeMessageSender
): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const handler = handlers[key] as unknown as (
      msg: Record<string, unknown>,
      s: RuntimeMessageSender,
      respond: (r: Record<string, unknown>) => void
    ) => Promise<void>;
    void handler(message, sender, resolve);
  });
}

describe('saved password reveal', () => {
  const password = async (message: Record<string, unknown>, sender: RuntimeMessageSender) => {
    const response = await call('findSiteReplay', { domain: 'example.com', ...message }, sender);
    return (response.credential as { password: string }).password;
  };

  test('needs both the reveal request and the tab in front', async () => {
    expect(await password({ reveal: true }, page(true))).toBe('secret');
    expect(await password({ reveal: true }, page(false))).toBe('');
    expect(await password({}, page(true))).toBe('');
  });
});

describe('address creation from a page', () => {
  const message = { gestureToken: 't', provider: 'guerrilla', skipHealthPick: true };

  test('answers a page without provider tokens or private fields', async () => {
    const response = await call('createAddressWithGesture', { ...message }, page(true));
    expect(response.inbox).toEqual({ id: 'a1', address: 'a@example.com', expiresAt: 0 });
  });

  test('leaves the extension page its whole record', async () => {
    const response = await call('createAddressWithGesture', { ...message }, extensionPage);
    expect(response.inbox).toMatchObject({ token: 'bearer' });
  });
});
