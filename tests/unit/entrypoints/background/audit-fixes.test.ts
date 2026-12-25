import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

afterAll(() => {
  mock.restore();
});

const session: Record<string, unknown> = {};
const sent: number[] = [];
let tabs: Array<{ id: number; url?: string }> = [];

mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      session: {
        get: async (key: string) => ({ [key]: structuredClone(session[key]) }),
        set: async (items: Record<string, unknown>) => void Object.assign(session, items),
        remove: async (key: string) => void delete session[key],
      },
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
    },
    tabs: {
      query: async () => tabs,
      sendMessage: async (id: number) => void sent.push(id),
    },
    runtime: { sendMessage: async () => {} },
  },
}));

const { isSenderMagicLink } = await import('@/entrypoints/background/parsing/magic-link.js');
const { broadcastOtpToTabs } = await import('@/entrypoints/background/address/otp-broadcast.js');
const credentials = await import('@/entrypoints/background/credentials/session-credentials.js');

describe('one-click magic links', () => {
  test("accepts only https links on the sender's own site", () => {
    const from = 'Example <no-reply@mail.example.com>';
    expect(isSenderMagicLink('https://app.example.com/v?t=1', from)).toBe(true);
    expect(isSenderMagicLink('https://example.com.evil.test/v', from)).toBe(false);
    expect(isSenderMagicLink('http://example.com/v', from)).toBe(false);
    expect(isSenderMagicLink('https://example.com/v', '')).toBe(false);
    expect(isSenderMagicLink(undefined, from)).toBe(false);
  });
});

describe('OTP broadcast', () => {
  beforeEach(() => {
    sent.length = 0;
  });

  test('skips tabs on sites unrelated to the sender', async () => {
    tabs = [
      { id: 1, url: 'https://accounts.example.com/verify' },
      { id: 2, url: 'https://unrelated.test/' },
      { id: 3 },
    ];
    await broadcastOtpToTabs({ otp: '123456', sender: 'no-reply@example.com' });
    expect(sent.sort()).toEqual([1, 3]);
  });
});

describe('clearSessionCredentialsForTab', () => {
  const store = () => {
    session.sessionCredentials = { tabId: 7, website: 'example.com', password: 'x' };
  };

  test('keeps them for the same site and drops them on leaving or closing', async () => {
    store();
    await credentials.clearSessionCredentialsForTab(7, 'https://www.example.com/next');
    expect(session.sessionCredentials).toBeDefined();
    await credentials.clearSessionCredentialsForTab(8);
    expect(session.sessionCredentials).toBeDefined();
    await credentials.clearSessionCredentialsForTab(7, 'https://other.test/');
    expect(session.sessionCredentials).toBeUndefined();
    store();
    await credentials.clearSessionCredentialsForTab(7);
    expect(session.sessionCredentials).toBeUndefined();
  });
});
