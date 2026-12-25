import { afterAll, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());
mock.module('wxt/browser', () => ({ browser: { storage: { local: { get: async () => ({}) } } } }));
const { messagesForUnsubscribeReview, parseUnsubscribeReviews, senderDomain } = await import(
  '@/features/address/post-unsubscribe.js'
);

test('domain matching handles From display names, trims whitespace and never matches neighbour domains', () => {
  expect(senderDomain(' Sales <offers@shop.example> ')).toBe('shop.example');
  expect(senderDomain('  offers@shop.example  ')).toBe('shop.example');
  const messages = messagesForUnsubscribeReview(
    [
      {
        'a@inbox.test': [
          { id: 'same', from: 'Sales <offers@shop.example>', received_at: 1 },
          { id: 'no', from: 'offers@other.shop.example', received_at: 1 },
          { id: 'deleted', from: 'offers@shop.example', local_deleted: true, received_at: 1 },
        ],
        'b@inbox.test': [{ id: 'same', from: 'offers@shop.example', received_at: 1 }],
      },
    ],
    'shop.example'
  );
  expect(messages.map((message) => message.original_inbox)).toEqual([
    'a@inbox.test',
    'b@inbox.test',
  ]);
});
test('pending reviews reject malformed records and deduplicate domains', () => {
  expect(
    parseUnsubscribeReviews([
      { id: 'a', domain: 'shop.example', createdAt: 1 },
      { id: 'b', domain: 'shop.example', createdAt: 2 },
      { id: 'bad', domain: '<script>', createdAt: 3 },
    ])
  ).toEqual([{ id: 'a', domain: 'shop.example', createdAt: 1 }]);
});
