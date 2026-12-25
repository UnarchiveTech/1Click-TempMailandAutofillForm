import { expect, test } from 'bun:test';
import {
  emailPollDelta,
  emailPollRevisions,
  shouldUseEmailPollDelta,
} from '@/utils/email/email-poll-delta.js';
import type { Email } from '@/utils/types.js';

const mail = (id: string): Email => ({
  id,
  received_at: 1_700_000_000,
  subject: 'Message',
  body_html: '<p>Hello</p>',
});

test('UI keeps small replies on full transport and opts in only for larger text', () => {
  expect(shouldUseEmailPollDelta([mail('small')])).toBe(false);
  expect(shouldUseEmailPollDelta([{ ...mail('large'), raw_source: 'x'.repeat(1024 * 1024) }])).toBe(
    true
  );
  expect(shouldUseEmailPollDelta([])).toBe(false);
});

test('unchanged cloned messages are omitted; new and modified records retain full content', async () => {
  const initial = [mail('a'), mail('b')];
  const known = await emailPollRevisions(initial);
  expect(await emailPollDelta(structuredClone(initial), known)).toEqual([]);
  const changed = [
    initial[0],
    { ...initial[1], body_html: '<p>World</p>', local_only: true },
    mail('c'),
  ];
  expect(await emailPollDelta(changed, known)).toEqual(changed.slice(1));
  expect(await emailPollDelta(initial, undefined)).toEqual(initial);
  expect(await emailPollDelta(initial, { a: 'invalid' })).toEqual(initial);
});

test('same-length edits, in-place changes and colliding IDs cannot hide changes', async () => {
  const input = mail('same');
  const known = await emailPollRevisions([input]);
  input.body_html = '<p>World</p>';
  expect(await emailPollDelta([input], known)).toEqual([input]);
  const duplicate = [mail('same'), input];
  expect(await emailPollRevisions(duplicate)).toEqual({});
  expect(await emailPollDelta(duplicate, known)).toEqual(duplicate);
  const special = mail('__proto__');
  expect(await emailPollDelta([special], await emailPollRevisions([special]))).toEqual([]);
});

test('native storage property reordering cannot turn unchanged mail into a full reply', async () => {
  const initial = { ...mail('ordered'), magicLinks: [{ url: 'https://example.test', score: 3 }] };
  const reordered = {
    magicLinks: [{ score: 3, url: 'https://example.test' }],
    body_html: initial.body_html,
    subject: initial.subject,
    received_at: initial.received_at,
    id: initial.id,
  };
  expect(await emailPollDelta([reordered], await emailPollRevisions([initial]))).toEqual([]);
});
