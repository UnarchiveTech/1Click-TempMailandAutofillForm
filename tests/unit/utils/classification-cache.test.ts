import { describe, expect, test } from 'bun:test';
import { mapEmailsForDisplay } from '@/utils/email/email-mapper.js';
import { createTextEvidenceCache } from '@/utils/email/text-evidence-cache.js';
import {
  classifyEmailCodes,
  codeClassificationStamp,
  EMAIL_CODE_CLASSIFIER_VERSION,
  storedCodeClassification,
} from '@/utils/otp/email-code-evidence.js';

describe('classification reuse', () => {
  test('tuple arity, empty strings and delimiter characters remain distinct through eviction', () => {
    const cached = createTextEvidenceCache<number>((n) => n, { maxEntries: 5 });
    const keys = [[], [''], ['', ''], ['a\u0000b', 'c'], ['a', 'b\u0000c']];
    keys.forEach((key, i) => {
      expect(cached(key, () => i)).toBe(i);
    });
    keys.forEach((key, i) => {
      expect(cached([...key], () => -1)).toBe(i);
    });
    cached(['new'], () => 9);
    expect(cached(['', ''], () => -1)).toBe(2);
    expect(cached([], () => 8)).toBe(8);
  });
  test('evicting a prefix preserves its children, and evicting a child preserves siblings', () => {
    const cached = createTextEvidenceCache<number>((n) => n, { maxEntries: 3 });
    cached(['a'], () => 1);
    cached(['a', 'b'], () => 2);
    cached(['a', 'c'], () => 3);
    cached(['d'], () => 4);
    expect(cached(['a', 'b'], () => 99)).toBe(2);
    cached(['e'], () => 5);
    expect(cached(['a', 'c'], () => 99)).toBe(3);
    expect(cached(['a', 'b'], () => 6)).toBe(6);
  });
  test('entries expire even when repeatedly read', () => {
    let now = 0;
    const cached = createTextEvidenceCache<number>((n) => n, { clock: () => now });
    expect(cached(['message'], () => 1)).toBe(1);
    now = 5 * 60 * 1000 - 1;
    expect(cached(['message'], () => 2)).toBe(1);
    now++;
    expect(cached(['message'], () => 2)).toBe(2);
  });
  test('exact evidence matches reuse work; every evidence change recomputes', () => {
    let calls = 0;
    const cached = createTextEvidenceCache<number>((n) => n);
    const inputs = ['subject', 'body', '482901', 'mime', 'verify@example.com'];
    expect(cached(inputs, () => ++calls)).toBe(1);
    expect(cached([...inputs], () => ++calls)).toBe(1);
    for (let i = 0; i < inputs.length; i++) {
      const changed = [...inputs];
      changed[i] += '!';
      cached(changed, () => ++calls);
    }
    expect(calls).toBe(6);
  });
  test('results cannot be poisoned by modifying a caller-owned array', () => {
    const first = classifyEmailCodes('Coupon', 'Coupon code: SAVE20', null);
    first.couponCodes.push('POISON');
    expect(classifyEmailCodes('Coupon', 'Coupon code: SAVE20', null).couponCodes).not.toContain(
      'POISON'
    );
    expect(classifyEmailCodes('Your verification code', 'Your code is 482901', '482901').otp).toBe(
      '482901'
    );
    expect(
      classifyEmailCodes('Your verification code', 'Phone: +44 4829011234', '482901').otp
    ).toBeNull();
  });
  test('a whole mailbox is retained instead of being evicted by total size', () => {
    // Regression: a byte-only budget (256 entries / 8 MiB) evicted the ENTIRE
    // cache once a mailbox carried both a body and raw_source - ~88 KB accounted
    // per message - so every rebuild past ~95 messages re-classified the inbox.
    const cached = createTextEvidenceCache<number>((n) => n);
    const mailbox = Array.from({ length: 500 }, (_, i) => [
      `Subject ${i}`,
      'b'.repeat(20 * 1024),
      '482913',
      'r'.repeat(23 * 1024),
      'verify@example.com',
    ]);
    let calls = 0;
    for (const inputs of mailbox) cached(inputs, () => ++calls);
    expect(calls).toBe(500);
    for (const inputs of mailbox) cached([...inputs], () => ++calls);
    expect(calls).toBe(500);
  });
  test('bounded caches evict the oldest entries and skip oversized messages', () => {
    const bounded = createTextEvidenceCache<number>((n) => n, { maxEntries: 256 });
    expect(bounded(['first'], () => 1)).toBe(1);
    for (let i = 0; i < 256; i++) bounded([String(i)], () => i);
    expect(bounded(['first'], () => 2)).toBe(2);

    // An oversized message is computed but never retained...
    const cached = createTextEvidenceCache<number>((n) => n);
    const huge = ['x'.repeat(4 * 1024 * 1024 + 1)];
    expect(cached(huge, () => 3)).toBe(3);
    expect(cached(huge, () => 4)).toBe(4);

    // ...and it must not flush the entries it would have evicted.
    expect(cached(['kept'], () => 5)).toBe(5);
    cached(huge, () => 6);
    expect(cached(['kept'], () => 7)).toBe(5);
  });
  test('the byte ceiling still caps total retention', () => {
    const cached = createTextEvidenceCache<number>((n) => n, { maxBytes: 4096 });
    const a = ['a'.repeat(1000)];
    const b = ['b'.repeat(2000)];
    expect(cached(a, () => 1)).toBe(1);
    expect(cached(b, () => 2)).toBe(2);
    expect(cached(a, () => 3)).toBe(3);
  });
  test('one entry larger than the total budget is skipped without evicting useful entries', () => {
    const cached = createTextEvidenceCache<number>((n) => n, { maxBytes: 16 });
    cached(['small'], () => 1);
    cached(['x'.repeat(20)], () => 2);
    expect(cached(['small'], () => 3)).toBe(1);
    expect(cached(['x'.repeat(20)], () => 4)).toBe(4);
  });
});

describe('classification persisted at ingest', () => {
  const labels = {
    unknownSender: 'Unknown sender',
    noSubject: 'No subject',
    invalidMessage: 'Invalid message',
  };
  // A genuine result produced at ingest must survive both reuse and fallback.
  // Validate eligibility directly as well, rather than inventing a stamped OTP
  // that the actual classifier would reject.
  const record = (extra: Record<string, unknown>) => ({
    id: 'stored-1',
    received_at: 1_700_000_000,
    subject: 'Your verification code',
    body_html: '<p>Your verification code is 482913.</p>',
    from: 'shop@example.com',
    hasMagicLink: false,
    otp: '482913',
    otpCandidate: null,
    couponCode: null,
    couponCodes: [],
    isReminder: false,
    isDeal: false,
    dealSummary: null,
    isNewsletter: false,
    ...extra,
  });
  const map = (extra: Record<string, unknown>) =>
    mapEmailsForDisplay([record(extra) as never], {}, 'a@b.test', { labels })[0];

  test('a record stamped by ingest is trusted instead of re-classified', () => {
    const mapped = map(codeClassificationStamp(record({})));
    expect(mapped.otp).toBe('482913');
    expect(mapped.isOtp).toBe(true);
  });

  test('a missing or older stamp is re-classified', () => {
    for (const version of [undefined, EMAIL_CODE_CLASSIFIER_VERSION - 1]) {
      const mapped = map({ classificationVersion: version });
      expect(storedCodeClassification(record({ classificationVersion: version }))).toBeNull();
      expect(mapped.otp).toBe('482913');
      expect(mapped.isOtp).toBe(true);
    }
  });

  test('a partially written record is re-classified rather than trusted', () => {
    const mapped = map({
      classificationVersion: EMAIL_CODE_CLASSIFIER_VERSION,
      couponCodes: undefined,
    });
    expect(
      storedCodeClassification(
        record({ classificationVersion: EMAIL_CODE_CLASSIFIER_VERSION, couponCodes: undefined })
      )
    ).toBeNull();
    expect(mapped.otp).toBe('482913');
  });

  test('the stored verdict is copied, so a caller cannot poison the record', () => {
    const stored = record(codeClassificationStamp(record({})));
    storedCodeClassification(stored)?.couponCodes.push('POISON');
    expect(storedCodeClassification(stored)?.couponCodes).toEqual([]);
    const mapped = map(codeClassificationStamp(record({})));
    mapped.couponCodes?.push('POISON');
    expect(map(codeClassificationStamp(record({}))).couponCodes).toEqual([]);
  });
  test('changed evidence or partial results invalidate a stamped verdict', () => {
    const stamp = codeClassificationStamp(record({}));
    for (const change of [
      { subject: 'Changed' },
      { body_html: '<p>New body</p>' },
      { raw_source: 'Subject: Different' },
      { from: 'other@example.com' },
      { otp: '999999' },
      { couponCodes: ['ALTERED'] },
      { dealSummary: undefined },
    ]) {
      expect(storedCodeClassification(record({ ...stamp, ...change }))).toBeNull();
    }
    expect(
      storedCodeClassification(record({ classificationVersion: EMAIL_CODE_CLASSIFIER_VERSION }))
    ).toBeNull();
  });
});
