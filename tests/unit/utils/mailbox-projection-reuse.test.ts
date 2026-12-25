import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import * as magic from '@/entrypoints/background/parsing/magic-link.js';
import {
  createEmailDisplayMapper,
  mapEmailsForDisplay,
  mapEmailsForDisplayAsync,
} from '@/utils/email/email-mapper.js';
import * as html from '@/utils/email/html-scan.js';
import { restoreMagicLinkLabels } from '@/utils/email/magic-link-label.js';
import * as messageEvidence from '@/utils/email/message-evidence.js';
import * as evidence from '@/utils/otp/email-code-evidence.js';
import { setEmailReadState } from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';

afterAll(() => mock.restore());
const labels = { unknownSender: 'Unknown', noSubject: 'Empty', invalidMessage: 'Invalid' };
const message = (id: string): Email => ({
  id,
  subject: `Verification ${id}`,
  body_html: '<p>Your verification code is 482913</p>',
  from: 'verify@example.com',
  received_at: 1_700_000_000,
  original_inbox: 'a@example.com',
  otp: '482913',
});

test('optimistic and refreshed clones reuse expensive projection; edits and locale labels invalidate', () => {
  const classify = spyOn(evidence, 'classifyEmailCodes');
  try {
    const map = createEmailDisplayMapper();
    const input = message('projection-reuse');
    const first = map([input], {}, 'a@example.com', { labels });
    expect(classify).toHaveBeenCalledTimes(1);
    first[0].couponCodes?.push('POISON');
    const reads = {};
    setEmailReadState(reads, input.id, ['a@example.com'], true);
    const second = map([structuredClone(input)], reads, 'a@example.com', { labels });
    expect(classify).toHaveBeenCalledTimes(1);
    expect(second[0].couponCodes).not.toContain('POISON');
    expect(second[0].unread).toBe(false);
    const changed = {
      ...input,
      body_html: '<p>Your verification code is 913482</p>',
      otp: '913482',
    };
    expect(map([changed], {}, 'a@example.com', { labels })[0].otp).toBe('913482');
    expect(classify).toHaveBeenCalledTimes(2);
    map([changed], {}, 'a@example.com', { labels: { ...labels, noSubject: 'Leer' } });
    expect(classify).toHaveBeenCalledTimes(3);
  } finally {
    classify.mockRestore();
  }
});

test('scoped reuse refreshes relative ages and includes provider retention and offline state', () => {
  const clock = spyOn(Date, 'now');
  try {
    const input = message('time-projection');
    clock.mockReturnValue(input.received_at * 1000 + 60_000);
    const map = createEmailDisplayMapper();
    const first = map([input], {}, 'a@example.com', { labels });
    clock.mockReturnValue(input.received_at * 1000 + 3_600_000);
    const second = map([structuredClone(input)], {}, 'a@example.com', { labels });
    expect(first[0].time).not.toBe(second[0].time);
    const edited = { ...input, local_only: true, server_deleted_at: 1_700_001_000 };
    const third = map([edited], {}, 'a@example.com', { labels, messageRetentionMs: 600_000 });
    expect(third[0].local_only).toBe(true);
    expect(third[0].server_deleted_at).toBe(1_700_001_000);
    expect(third[0].messageExpiresAt).toBe(input.received_at * 1000 + 600_000);
  } finally {
    clock.mockRestore();
  }
});

test('legacy negative magic-link evidence is scanned once across storage clones; each input matters', () => {
  const extract = spyOn(magic, 'extractMagicLinks');
  try {
    const input = {
      ...message('magic-cache'),
      subject: 'Ordinary update magic-cache',
      body_html: '<p>No action needed.</p>',
    };
    const map = (row: Email) => mapEmailsForDisplay([row], {}, 'a@example.com', { labels });
    expect(map(input)[0].hasMagicLink).toBe(false);
    map(structuredClone(input));
    expect(extract).toHaveBeenCalledTimes(1);
    for (const change of [
      { subject: 'Other title' },
      { body_html: '<p>Other text.</p>' },
      { body_plain: 'Different plain body' },
      { from: 'other@example.com' },
      { received_at: input.received_at + 1 },
    ])
      map({ ...input, ...change });
    expect(extract).toHaveBeenCalledTimes(6);
    map({ ...input, hasMagicLink: false });
    expect(extract).toHaveBeenCalledTimes(6);
  } finally {
    extract.mockRestore();
  }
});

test('magic link labels parse once across clones and invalidate on same-length body edits', () => {
  const parse = spyOn(html, 'parseAnchors');
  const url = 'https://example.com/verify?token=label-cache-123';
  const input = { ...message('label-cache'), body_html: `<a href="${url}">Verify</a>` };
  const links = [{ url, score: 1 }];
  try {
    const first = restoreMagicLinkLabels(input, links);
    expect(first[0].label).toBe('Verify');
    first[0].label = 'POISON';
    expect(restoreMagicLinkLabels(structuredClone(input), structuredClone(links))[0].label).toBe(
      'Verify'
    );
    expect(parse).toHaveBeenCalledTimes(1);
    expect(
      restoreMagicLinkLabels(
        { ...input, body_html: input.body_html.replace('Verify', 'Log in') },
        links
      )[0].label
    ).toBe('Log in');
    expect(parse).toHaveBeenCalledTimes(2);
  } finally {
    parse.mockRestore();
  }
});

test('one-shot async hydration returns the full result without retaining projection snapshots', async () => {
  const messages = Array.from({ length: 17 }, (_, index) => message(`hydrate-${index}`));
  const expected = mapEmailsForDisplay(messages, {}, 'a@example.com', { labels });
  const copy = spyOn(messageEvidence, 'copyMessageEvidence');
  try {
    const result = await mapEmailsForDisplayAsync(messages, {}, 'a@example.com', { labels });
    expect(result).toEqual(expected);
    expect(copy).not.toHaveBeenCalled();
  } finally {
    copy.mockRestore();
  }
});
