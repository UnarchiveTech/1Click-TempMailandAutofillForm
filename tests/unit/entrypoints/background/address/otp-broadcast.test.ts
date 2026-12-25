import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
const queryTabs = mock(async () => [{ id: 11 }, { id: undefined }, { id: 22 }]);
const sendTabMessage = mock(async (_tabId?: number) => undefined);

mock.module('wxt/browser', () => ({
  browser: {
    tabs: {
      query: queryTabs,
      sendMessage: sendTabMessage,
    },
  },
}));

const { broadcastOtpToTabs, claimOtpOffer } = await import(
  '@/entrypoints/background/address/otp-broadcast.js'
);

describe('broadcastOtpToTabs', () => {
  beforeEach(() => {
    queryTabs.mockReset();
    queryTabs.mockImplementation(async () => [{ id: 11 }, { id: undefined }, { id: 22 }]);
    sendTabMessage.mockReset();
    sendTabMessage.mockImplementation(async () => undefined);
  });

  test('sends fillOTP to every tab with a numeric id', async () => {
    await broadcastOtpToTabs({
      otp: '482901',
      sender: 'security@example.com',
      senderName: 'Security',
      subject: 'Verification code',
      recipient: 'user@example.com',
    });

    // Unfiltered on purpose: a `{ url: [...] }` filter only matches tabs the
    // extension has host permission for, which is none for arbitrary sites, so
    // it returned zero targets in the default install (measured in Chromium).
    expect(queryTabs).toHaveBeenCalledWith({});
    expect(sendTabMessage).toHaveBeenCalledTimes(2);
    // Every frame hears the offer, so it must not carry the code or its mail.
    const offer = (sendTabMessage.mock.calls[0] as unknown[])[1] as { offerId: string };
    expect(offer).toEqual({
      type: 'fillOTP',
      offerId: expect.any(String),
      sender: 'security@example.com',
    } as never);
    expect((sendTabMessage.mock.calls[1] as unknown[])[1]).toEqual(offer);

    expect(claimOtpOffer(offer.offerId, 'https://app.example.com/verify')?.otp).toBe('482901');
    expect(claimOtpOffer(offer.offerId, 'https://ads.unrelated.test/frame')).toBeNull();
    expect(claimOtpOffer(offer.offerId, '')).toBeNull();
    expect(claimOtpOffer('unknown', 'https://app.example.com/')).toBeNull();
  });

  test('does not reject when a tab has no content-script listener', async () => {
    sendTabMessage.mockImplementation(async (tabId?: number) => {
      if (tabId === 11) throw new Error('Receiving end does not exist');
    });

    await expect(broadcastOtpToTabs({ otp: '123456' })).resolves.toBeUndefined();
    expect(sendTabMessage).toHaveBeenCalledTimes(2);
  });

  test('does not reject when tab enumeration is unavailable', async () => {
    queryTabs.mockImplementation(async () => {
      throw new Error('tabs permission unavailable');
    });

    await expect(broadcastOtpToTabs({ otp: '123456' })).resolves.toBeUndefined();
    expect(sendTabMessage).not.toHaveBeenCalled();
  });
});
