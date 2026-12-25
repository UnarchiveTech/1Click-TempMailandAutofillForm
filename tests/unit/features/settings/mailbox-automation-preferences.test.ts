import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

const storage: Record<string, unknown> = {};
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async () => structuredClone(storage),
        set: async (values: Record<string, unknown>) => {
          Object.assign(storage, structuredClone(values));
        },
      },
    },
  },
}));
afterAll(() => mock.restore());

const {
  answerOtpArchiveOffer,
  decideAfterOtpCopy,
  loadMailboxAutomationPreferences,
  saveMailboxAutomationPreference,
} = await import('@/features/settings/mailbox-automation-preferences.js');

beforeEach(() => {
  delete storage.automationRules;
});

test('fresh profiles start off and concurrent copies can claim only one offer', async () => {
  expect((await loadMailboxAutomationPreferences()).autoArchiveOnCopyOtp).toBe(false);
  const results = await Promise.all([decideAfterOtpCopy(), decideAfterOtpCopy()]);
  expect(results.sort()).toEqual(['keep', 'offer']);
  expect((await loadMailboxAutomationPreferences()).autoArchiveOnCopyOtp).toBe(false);
  expect(await decideAfterOtpCopy()).toBe('keep');
});

test('the former persisted default needs consent and enabling applies to later copies', async () => {
  storage.automationRules = { autoArchiveOnCopyOtp: true, autoArchiveOnRead: true };
  expect((await loadMailboxAutomationPreferences()).autoArchiveOnCopyOtp).toBe(false);
  expect(await decideAfterOtpCopy()).toBe('offer');
  await answerOtpArchiveOffer(true);
  expect(await decideAfterOtpCopy()).toBe('archive');
  expect((await loadMailboxAutomationPreferences()).autoArchiveOnRead).toBe(true);
});

test('declining stays off, and a stale offer cannot overwrite a Settings choice', async () => {
  expect(await decideAfterOtpCopy()).toBe('offer');
  await answerOtpArchiveOffer(false);
  expect(await decideAfterOtpCopy()).toBe('keep');

  delete storage.automationRules;
  expect(await decideAfterOtpCopy()).toBe('offer');
  await saveMailboxAutomationPreference('autoArchiveOnCopyOtp', false);
  await answerOtpArchiveOffer(true);
  expect(await decideAfterOtpCopy()).toBe('keep');
  await saveMailboxAutomationPreference('autoArchiveOnCopyOtp', true);
  expect(await decideAfterOtpCopy()).toBe('archive');
});
