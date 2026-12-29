import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

const local: Record<string, unknown> = {};
const session: Record<string, unknown> = {};

const area = (store: Record<string, unknown>) => ({
  get: async (keys?: string | string[] | null) => {
    if (keys === null || keys === undefined) return { ...store };
    const out: Record<string, unknown> = {};
    for (const key of Array.isArray(keys) ? keys : [keys]) if (key in store) out[key] = store[key];
    return out;
  },
  set: async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  },
  remove: async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
  },
});

const browser = {
  runtime: {
    id: 'ext-id',
    getURL: (path = '') => `chrome-extension://abc/${path}`,
    onMessage: { addListener: () => {} },
  },
  storage: {
    local: area(local),
    session: area(session),
    onChanged: { addListener: () => {} },
  },
  tabs: { query: async () => [], sendMessage: async () => undefined },
};
mock.module('wxt/browser', () => ({ browser }));
Object.assign(globalThis, { browser });
afterAll(() => {
  mock.restore();
});

const { handlers } = await import('@/entrypoints/background/runtime/message-handler.js');

const page = {
  id: 'ext-id',
  url: 'https://example.com/signup',
  tab: { id: 1, url: 'https://example.com/signup' },
};
const thirdPartyFrame = { ...page, url: 'https://ads.other.test/frame' };

function call(
  key: keyof typeof handlers,
  message: Record<string, unknown>,
  sender: Record<string, unknown>
): Promise<{ success?: boolean }> {
  return new Promise((resolve) => {
    const handler = handlers[key] as unknown as (
      msg: Record<string, unknown>,
      snd: Record<string, unknown>,
      respond: (r: { success?: boolean }) => void
    ) => Promise<void>;
    void handler(message, sender, resolve);
  });
}

beforeEach(() => {
  for (const store of [local, session]) for (const key of Object.keys(store)) delete store[key];
});

describe('what a content sender may change', () => {
  test('a third-party frame cannot toggle the page site settings', async () => {
    const res = await call(
      'setSitePrivacySetting',
      { feature: 'otpDetection', enabled: false },
      thirdPartyFrame
    );
    expect(res.success).toBe(false);
    expect(Object.keys(local)).toHaveLength(0);
  });

  test('a page cannot get the password of an identity that is not current', async () => {
    local.identities = [
      { id: 'mine', name: 'Mine', customPassword: 'x' },
      { id: 'other', name: 'Other', customPassword: 'y' },
    ];
    local.selectedIdentityId = 'mine';
    const res = (await call(
      'decryptStoredCustomPassword',
      { source: 'identity', identityId: 'other', domain: 'example.com' },
      page
    )) as { success?: boolean; decrypted?: string };
    expect(res.success).toBe(false);
    expect(res.decrypted).toBeUndefined();
    await call('setStorageViaBg', { items: { selectedIdentityId: 'other' } }, page);
    expect(local.selectedIdentityId).toBe('mine');
  });

  test('a wizard session cannot be written for another domain', async () => {
    const res = await call(
      'upsertWizardSession',
      { partial: { domain: 'bank.test', step: 'otp' } },
      page
    );
    expect(res.success).toBe(false);
  });

  test("a page cannot clear another tab's session credentials", async () => {
    session.sessionCredentials = { tabId: 2, email: 'a@example.com' };
    await call('clearSessionCredentials', {}, page);
    expect(session.sessionCredentials).toBeDefined();
    session.sessionCredentials = { tabId: 1, email: 'a@example.com' };
    await call('clearSessionCredentials', {}, page);
    expect(session.sessionCredentials).toBeUndefined();
  });
});
