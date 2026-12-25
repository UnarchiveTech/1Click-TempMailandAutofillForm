import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { localMessageText } from '@/utils/email/local-message-text.js';

afterAll(() => mock.restore());
let saved: Record<string, unknown> = {};
mock.module('wxt/browser', () => ({
  browser: {
    runtime: { id: 'facts-test' },
    storage: {
      local: {
        get: async () => structuredClone(saved),
        set: async (value: Record<string, unknown>) => {
          saved = structuredClone(value);
        },
      },
    },
  },
}));
const {
  extractMessageFacts,
  messageFactsIdentity,
  normalizeMessageFactCorrections,
  saveMessageFacts,
  MESSAGE_FACTS_KEY,
} = await import('@/features/accounts/message-facts.js');
beforeEach(() => {
  saved = {};
});
test('HTML analysis preserves label boundaries and excludes remote resource markup', () => {
  const text = localMessageText({
    body_html:
      '<p>Grand total: $42.50</p><p>Order #: AB-123</p><img src="https://tracker.example/pixel"><style>p{background:url(https://tracker.example/css)}</style>',
  });
  expect(text).not.toContain('tracker.example');
  expect(extractMessageFacts(text).map((fact) => fact.value)).toEqual(['$42.50', 'AB-123']);
});
test('Arabic digits are retained and ordinary three-letter prose is not treated as currency', () => {
  expect(extractMessageFacts('الإجمالي: ٢٣٠٠٫٥٠')[0].value).toBe('٢٣٠٠٫٥٠');
  expect(extractMessageFacts('Total: 20 off')[0].value).toBe('20');
});
test('a stale correction editor cannot replace a newer edit or reset it', async () => {
  await saveMessageFacts('one', { total: '$1' }, 'null');
  await expect(saveMessageFacts('one', { total: '$2' }, 'null')).rejects.toThrow(
    'account-fact-conflict'
  );
  await expect(saveMessageFacts('one', null, 'null')).rejects.toThrow('account-fact-conflict');
});
test('extracts evidence-backed totals, orders and dates without interpreting sender timezones', () => {
  const text =
    'Grand total: $42.50\nOrder #: AB-123\nDelivery date: next Tuesday\nEvent date: 12 November, 5 pm\nNext billing date: 2026-12-01';
  expect(extractMessageFacts(text)).toEqual([
    { field: 'total', value: '$42.50', evidence: 'Grand total: $42.50', corrected: false },
    { field: 'order', value: 'AB-123', evidence: 'Order #: AB-123', corrected: false },
    {
      field: 'delivery',
      value: 'next Tuesday',
      evidence: 'Delivery date: next Tuesday',
      corrected: false,
    },
    {
      field: 'event',
      value: '12 November, 5 pm',
      evidence: 'Event date: 12 November, 5 pm',
      corrected: false,
    },
    {
      field: 'renewal',
      value: '2026-12-01',
      evidence: 'Next billing date: 2026-12-01',
      corrected: false,
    },
  ]);
});
test('recognizes explicit labels across supported languages', () => {
  for (const text of [
    'Total: €23,00',
    'Gesamtbetrag: 23,00 EUR',
    'Montant total: 23,00 €',
    '合計: ¥2300',
    '总计: 2300',
    'ยอดรวม: ฿2300',
    'الإجمالي: 2300',
  ])
    expect(extractMessageFacts(text).some((fact) => fact.field === 'total')).toBe(true);
});
test('unlabelled numbers, unrelated prose and empty text do not create facts', () => {
  for (const text of [
    '',
    'Hi there!',
    'Call 555-123-4567',
    'Code 123456',
    'Please order more products',
    'November 20, 2026',
  ])
    expect(extractMessageFacts(text)).toEqual([]);
});
test('manual corrections override a value, retain evidence and permit hiding an incorrect field', () => {
  expect(
    extractMessageFacts('Total: $42', {
      updatedAt: 1,
      values: { total: '$24', delivery: 'Friday' },
    })
  ).toEqual([
    { field: 'total', value: '$24', evidence: 'Total: $42', corrected: true },
    { field: 'delivery', value: 'Friday', evidence: '', corrected: true },
  ]);
  expect(extractMessageFacts('Total: $42', { updatedAt: 1, values: { total: '' } })).toEqual([]);
});
test('mailbox and message ID together scope corrections', () => {
  expect(messageFactsIdentity({ id: 'same' }, 'A@inbox.example')).toBe(
    '["a@inbox.example","same"]'
  );
  expect(
    messageFactsIdentity({ id: 'same', original_inbox: 'a@inbox.example' }, 'b@inbox.example')
  ).not.toBe(messageFactsIdentity({ id: 'same' }, 'b@inbox.example'));
});
test('correction normalization rejects corrupt shapes and retains the newest bounded records', () => {
  const input = Object.fromEntries(
    Array.from({ length: 210 }, (_, index) => [
      String(index),
      { values: { total: '$1' }, updatedAt: index },
    ])
  );
  expect(Object.keys(normalizeMessageFactCorrections(input))).toHaveLength(200);
  expect(normalizeMessageFactCorrections(input)['0']).toBeUndefined();
  expect(
    normalizeMessageFactCorrections({
      invalid: { values: null },
      valid: { updatedAt: 1, values: { total: 12, evil: 'ignored' } },
    })
  ).toEqual({ valid: { updatedAt: 1, values: {} } });
});
test('saving distinct messages serializes updates and reset removes only its own record', async () => {
  await Promise.all([
    saveMessageFacts('one', { total: '$1' }),
    saveMessageFacts('two', { order: 'AB' }),
  ]);
  expect(Object.keys(saved[MESSAGE_FACTS_KEY] as object).sort()).toEqual(['one', 'two']);
  await saveMessageFacts('one', null);
  expect(Object.keys(saved[MESSAGE_FACTS_KEY] as object)).toEqual(['two']);
  await expect(saveMessageFacts('x', { total: 'x'.repeat(201) })).rejects.toThrow(
    'account-invalid-fact'
  );
});
