import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import * as compression from 'fflate';
import * as body from '@/utils/email/body-preview.js';
import { emailDisplayEvidence, withEmailDisplayEvidence } from '@/utils/email/display-evidence.js';
import { createAsyncEmailDisplayMapper, mapEmailsForDisplay } from '@/utils/email/email-mapper.js';
import type { Email } from '@/utils/types.js';

afterAll(() => mock.restore());
const labels = { unknownSender: 'Unknown', noSubject: 'Empty', invalidMessage: 'Invalid' };
const message = (): Email => ({
  id: 'display',
  from: 'verify@example.com',
  from_name: 'Example',
  subject: 'Verify &amp; continue',
  received_at: 1_700_000_000,
  body_html:
    '<p>Your verification code is 482913, expires in 15 minutes.</p><a href="https://example.com/verify?token=abc123">Confirm Email</a>',
  otp: '482913',
  magicLinks: [{ url: 'https://example.com/verify?token=abc123' } as never],
});

test('stored display evidence matches the complete legacy mapping and avoids body normalization after reload', () => {
  const original = message();
  const expected = mapEmailsForDisplay([original], {}, 'inbox@example.com', { labels });
  const stored = withEmailDisplayEvidence(original);
  const preview = spyOn(body, 'emailBodyPreview');
  try {
    const result = mapEmailsForDisplay([structuredClone(stored)], {}, 'inbox@example.com', {
      labels,
    });
    expect(result).toEqual(expected);
    expect(preview).not.toHaveBeenCalled();
    expect(result[0].magicLinks?.[0].label).toBe('Confirm Email');
    expect(stored.raw_source).toBe(original.raw_source);
    result[0].magicLinks?.splice(0);
    expect(stored.displayEvidence?.magicLinks).toHaveLength(1);
  } finally {
    preview.mockRestore();
  }
});

test('every display source invalidates a persisted derivation, including result tampering', () => {
  const stored = withEmailDisplayEvidence(message());
  const changes: Partial<Email>[] = [
    { body_html: '<p>Changed</p>' },
    { subject: 'Changed' },
    { body_plain: 'Changed' },
    { body: 'Changed' },
    { from: 'other@example.com' },
    { from_name: 'Other' },
    { received_at: 1_800_000_000 },
    { otp: '731482' },
    { otpExpiresAt: 1_900_000_000_000 },
    { magicLinks: [] },
    { hasMagicLink: false },
    { decodedTextFields: ['subject'] },
    {
      raw_source:
        'Subject: MIME subject\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nNew body',
    },
  ];
  for (const change of changes) {
    const edited = { ...structuredClone(stored), ...change };
    const fresh = { ...edited };
    delete fresh.displayEvidence;
    expect(emailDisplayEvidence(edited)).toEqual(emailDisplayEvidence(fresh));
  }
  const poisoned = structuredClone(stored);
  if (poisoned.displayEvidence) poisoned.displayEvidence.body = 'Poison';
  expect(emailDisplayEvidence(poisoned).body).not.toBe('Poison');
  const obsolete = structuredClone(stored);
  if (obsolete.displayEvidence) obsolete.displayEvidence.version = 0;
  expect(emailDisplayEvidence(obsolete).version).toBe(emailDisplayEvidence(stored).version);
});

test('complete search text, decoded emoji and negative links survive without invented expiry', () => {
  const original: Email = {
    id: 'whole-text',
    received_at: 0,
    subject: '你好 🌍',
    hasMagicLink: false,
    body_html: `<p>${'Beginning '.repeat(1000)}needle-at-end 😀</p>`,
  };
  const stored = withEmailDisplayEvidence(original);
  expect(stored.body_html).toBe(original.body_html);
  expect(stored.displayEvidence?.bodyEncoding).toBe('deflate-base64');
  expect(stored.displayEvidence?.body.length).toBeLessThan(500);
  const preview = spyOn(body, 'emailBodyPreview');
  let result: ReturnType<typeof emailDisplayEvidence>;
  try {
    result = emailDisplayEvidence(JSON.parse(JSON.stringify(stored)));
    expect(preview).not.toHaveBeenCalled();
  } finally {
    preview.mockRestore();
  }
  expect(result.body).toContain('needle-at-end 😀');
  expect(result.subject).toBe('你好 🌍');
  expect(result.magicLinks).toEqual([]);
  expect(result.otpExpiresAt).toBeUndefined();
  expect(withEmailDisplayEvidence(stored).displayEvidence?.fingerprint).toBe(
    stored.displayEvidence?.fingerprint
  );
});

test('cooperative hydration yields without dropping records or changing display results', async () => {
  const messages = Array.from({ length: 24 }, (_, i) => ({ ...message(), id: String(i) }));
  const clock = spyOn(performance, 'now');
  let now = 0;
  clock.mockImplementation(() => (now += 10));
  let yields = 0;
  try {
    const map = createAsyncEmailDisplayMapper(async () => {
      yields++;
    });
    const expected = mapEmailsForDisplay(messages, {}, 'inbox@example.com', { labels });
    expect(await map(messages, {}, 'inbox@example.com', { labels })).toEqual(expected);
    expect(yields).toBe(2);
    const again = await map(structuredClone(messages), {}, 'inbox@example.com', { labels });
    expect(again).toEqual(expected);
    expect(await map([], {}, '', { labels })).toEqual([]);
  } finally {
    clock.mockRestore();
  }
});

test('optional compression failure does not reject original mail ingestion', () => {
  const source: Email = {
    id: 'compression-failure',
    received_at: 0,
    subject: 'Original',
    hasMagicLink: false,
    body_plain: 'Exact original text '.repeat(200),
  };
  const compress = spyOn(compression, 'deflateSync').mockImplementationOnce(() => {
    throw new Error('compression unavailable');
  });
  try {
    expect(withEmailDisplayEvidence(source)).toBe(source);
    expect(source.displayEvidence).toBeUndefined();
    expect(source.body_plain).toBe('Exact original text '.repeat(200));
  } finally {
    compress.mockRestore();
  }
});
