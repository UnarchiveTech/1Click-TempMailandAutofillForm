import { expect, test } from 'bun:test';
import { extractMagicLinks } from '@/entrypoints/background/parsing/magic-link.js';
import { extractOTP } from '@/entrypoints/background/parsing/otp.js';
import { collectVerificationItems } from '@/features/address/verification-items.js';
import { magicLinkActionLabel, restoreMagicLinkLabels } from '@/utils/email/magic-link-label.js';
import {
  cleanupEmail,
  mergeProviderMessage,
  parseMailCleanupSettings,
} from '@/utils/email/mail-cleanup.js';
import { assessOtpEvidence, extractCouponCodes } from '@/utils/otp/email-code-evidence.js';
import type { Email } from '@/utils/types.js';

for (const text of [
  '€20 saving',
  '£20 savings',
  '₹20 saving',
  '¥20 savings',
  '₩20 savings',
  '20 €',
  'Oct 18',
  '18 October',
  '18 octobre',
  '18 de octubre',
]) {
  test(`ordinary currency/calendar copy is not a code: ${text}`, () => {
    expect(extractOTP('Account verification information', `<div>${text}</div>`)).toBeNull();
    const code = text.replace(/[^a-z0-9]/gi, '');
    expect(assessOtpEvidence('Verification', text, code)).toBe('rejected');
    expect(extractOTP('', `<p>${text}</p><p>Your verification code: 482901</p>`)).toBe('482901');
  });
}

test('a price does not veto an independent occurrence of the same numeric code', () => {
  expect(assessOtpEvidence('', 'Price: €123456. Your verification code: 123456', '123456')).toBe(
    'supported'
  );
  expect(extractOTP('', 'October 123456. Your verification code: 482901')).toBe('482901');
});

test('every explicitly labelled coupon is retained, including plural lists', () => {
  expect(extractCouponCodes('', 'Coupon codes: HELLO, SAVE, and EXTRA20.')).toEqual([
    'HELLO',
    'SAVE',
    'EXTRA20',
  ]);
  expect(extractCouponCodes('', 'Coupon codes: HELLO, AND')).toEqual(['HELLO']);
  expect(
    extractCouponCodes('', 'Coupon codes: HELLO, SAVE and EXTRA20. Coupon code: HELLO')
  ).toEqual(['HELLO', 'SAVE', 'EXTRA20']);
  expect(
    extractCouponCodes('', 'Coupon: FIRST10. Voucher: SECOND20. Promo code: THIRD30.')
  ).toEqual(['FIRST10', 'SECOND20', 'THIRD30']);
});

test('magic link actions retain the original inert button label throughout history', () => {
  const cached = [
    { url: 'https://example.com/verify?token=fixture', label: 'AI-generated label', score: 10 },
  ];
  expect(
    restoreMagicLinkLabels(
      {
        id: 'cached',
        received_at: Date.now(),
        body_html: '<a href="https://example.com/verify?token=fixture">Verify</a>',
      },
      cached
    )[0].label
  ).toBe('Verify');
  const magicLinks = extractMagicLinks(
    'Confirm your email',
    '<a href="https://example.com/verify?token=long-secret-token">Verify <b>&amp;</b> Continue</a>'
  );
  expect(magicLinks).toHaveLength(1);
  expect(magicLinkActionLabel(magicLinks[0], 'Open link')).toBe('Verify & Continue');
  const items = collectVerificationItems(
    [{ address: 'me@test.com', emails: [{ id: '1', received_at: Date.now(), magicLinks }] }],
    30,
    Date.now()
  );
  expect(items[0].label).toBe(magicLinks[0].label);
  expect(
    magicLinkActionLabel({ url: 'https://example.com/verify', label: 'example.com' }, 'Open link')
  ).toBe('Open link');
});

const now = Date.UTC(2026, 9, 24);
const day = 86400000;
const old: Email = { id: 'old', received_at: (now - 50 * day) / 1000 };

test('provider refresh preserves local cleanup state and excludes already retired messages', () => {
  const local = {
    ...old,
    local_deleted: true,
    local_deleted_at: now,
    local_archived: true,
    local_archived_at: now,
  };
  expect(
    mergeProviderMessage({ ...old, subject: 'Fresh provider body' }, local, true)
  ).toMatchObject({
    subject: 'Fresh provider body',
    local_deleted: true,
    local_deleted_at: now,
    local_archived: true,
  });
  expect(mergeProviderMessage(old, undefined, true)).toBeNull();
  expect(mergeProviderMessage(old, undefined, false)).toBe(old);
});

test('cleanup defaults to recoverable Bin and grants a fresh Bin clock', () => {
  const settings = parseMailCleanupSettings(undefined);
  expect(settings).toEqual({ action: 'bin', binDays: 30 });
  expect(cleanupEmail({ ...old, stored_at: now }, now - 10 * day, settings, now)).toMatchObject({
    local_deleted: true,
  });
  const moved = cleanupEmail(old, now - 10 * day, settings, now);
  expect(moved).toMatchObject({ local_deleted: true, local_deleted_at: now });
  if (!moved) throw new Error('Expected a recoverable Bin record');
  expect(cleanupEmail(moved, now - day, settings, now + 29 * day)).toBe(moved);
  expect(cleanupEmail(moved, null, settings, now + 30 * day)).toBeNull();
});

test('legacy Bin mail gets a grace period and disabled Bin retention keeps it', () => {
  const settings = parseMailCleanupSettings({ binDays: 30 });
  const repaired = cleanupEmail({ ...old, local_deleted: true }, null, settings, now);
  expect(repaired?.local_deleted_at).toBeUndefined();
  expect(repaired).toMatchObject({ local_bin_retention_started_at: now });
  if (!repaired) throw new Error('Expected a Bin retention grace period');
  expect(cleanupEmail(repaired, null, settings, now + 29 * day)).toBe(repaired);
  expect(cleanupEmail(repaired, null, settings, now + 30 * day)).toBeNull();
  const bin = { ...old, local_deleted: true, local_deleted_at: now - 40 * day };
  expect(cleanupEmail(bin, now, parseMailCleanupSettings({ binDays: 0 }), now)).toBe(bin);
});

test('archiving is idempotent and permanent deletion requires an explicit action', () => {
  const archive = parseMailCleanupSettings({ action: 'archive' });
  const archived = cleanupEmail(old, now, archive, now);
  if (!archived) throw new Error('Expected an archived record');
  expect(archived.local_archived).toBe(true);
  expect(cleanupEmail(archived, now, archive, now + day)).toBe(archived);
  expect(cleanupEmail(old, now, parseMailCleanupSettings({ action: 'delete' }), now)).toBeNull();
  expect(cleanupEmail(old, Number.NaN, parseMailCleanupSettings({ action: 'delete' }), now)).toBe(
    old
  );
});
