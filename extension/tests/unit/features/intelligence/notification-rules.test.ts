import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import {
  notificationBatches,
  notificationPreference,
} from '@/features/intelligence/notification-rule.js';
import {
  hasMailboxRuleAction,
  validateMailboxRuleInput,
} from '@/features/intelligence/rule-validation.js';
import { DEFAULT_NOTIFICATION_INTELLIGENCE } from '@/features/intelligence/types.js';
import type { Email } from '@/utils/types.js';

afterAll(() => {
  mock.restore();
});
let settings = { ...DEFAULT_NOTIFICATION_INTELLIGENCE };
mock.module('wxt/browser', () => ({
  browser: { storage: { local: { get: async () => ({}) } } },
}));
mock.module('@/features/intelligence/storage.js', () => ({
  loadNotificationIntelligence: async () => settings,
  normalizeDomain: (value: string) => value.trim().toLowerCase(),
}));
const { filterEmailsForNotification } = await import(
  '@/features/intelligence/notification-policy.js'
);
const message = (id: string, from = 'sender@example.test'): Email => ({
  id,
  from,
  subject: 'Ordinary message',
  received_at: Date.now(),
});
beforeEach(() => {
  settings = { ...DEFAULT_NOTIFICATION_INTELLIGENCE, mutedSenderDomains: [] };
});

describe('notification rule boundaries', () => {
  test('explicit Notify bypasses verification-only filtering only for its matching IDs', async () => {
    settings.otpAndMagicOnly = true;
    const result = await filterEmailsForNotification([message('chosen'), message('other')], {
      notifyIds: new Set(['chosen']),
    });
    expect(result.emails.map((email) => email.id)).toEqual(['chosen']);
    expect((await filterEmailsForNotification([message('other')])).allow).toBe(false);
  });
  test('Notify cannot bypass muted senders or quiet hours', async () => {
    settings.mutedSenderDomains = ['example.test'];
    expect(
      (await filterEmailsForNotification([message('chosen')], { notifyIds: new Set(['chosen']) }))
        .reason
    ).toBe('muted');
    settings.mutedSenderDomains = [];
    settings.quietHoursEnabled = true;
    settings.quietHoursStart = new Date().getHours();
    // Two hours wide, so the clock rolling over mid-test cannot leave the window.
    settings.quietHoursEnd = (settings.quietHoursStart + 2) % 24;
    expect(
      (await filterEmailsForNotification([message('chosen')], { notifyIds: new Set(['chosen']) }))
        .reason
    ).toBe('quiet');
  });
  test('the shared UTC quiet window suppresses even forced receipt alerts', async () => {
    settings.groupDigest = true;
    expect(
      await filterEmailsForNotification([message('a'), message('b')], {
        forceAllow: true,
        automationQuiet: true,
      })
    ).toEqual({ allow: false, reason: 'quiet', emails: [], digest: false });
    expect(
      (
        await filterEmailsForNotification([message('a'), message('b')], {
          automationQuiet: false,
        })
      ).digest
    ).toBe(true);
  });
  test('legacy silence stays effective, explicit inheritance overrides the legacy field', () => {
    expect(notificationPreference({ silenceNotifications: true }).mode).toBe('silence');
    expect(
      notificationPreference({ silenceNotifications: true, notificationMode: 'inherit' }).mode
    ).toBe('inherit');
    expect(hasMailboxRuleAction({ notificationMode: 'notify' })).toBe(true);
    expect(hasMailboxRuleAction({ notificationSound: 'silent' })).toBe(true);
    expect(hasMailboxRuleAction({ notificationGrouping: 'separate' })).toBe(true);
    expect(hasMailboxRuleAction({ notificationMode: 'inherit' })).toBe(false);
    expect(validateMailboxRuleInput({ contains: 'test', notificationMode: 'notify' })).toBeNull();
  });
  test('silent and separate messages never leak into a sounding digest; global mute wins', () => {
    const messages = ['a', 'b', 'silent', 'separate', 'suppressed'].map((id) => message(id));
    const preferences = new Map([
      ['silent', notificationPreference({ notificationSound: 'silent' })],
      ['separate', notificationPreference({ notificationGrouping: 'separate' })],
      ['suppressed', notificationPreference({ notificationMode: 'silence' })],
    ]);
    const batches = notificationBatches(messages, preferences, true, true);
    expect(
      batches.map((batch) => ({
        ids: batch.emails.map((email) => email.id),
        digest: batch.digest,
        sound: batch.sound,
      }))
    ).toEqual([
      { ids: ['a', 'b'], digest: true, sound: true },
      { ids: ['silent'], digest: false, sound: false },
      { ids: ['separate'], digest: false, sound: true },
    ]);
    expect(
      notificationBatches(messages, preferences, true, false).every((batch) => !batch.sound)
    ).toBe(true);
    expect(
      notificationBatches(messages, preferences, false, true).every((batch) => !batch.digest)
    ).toBe(true);
  });
});
