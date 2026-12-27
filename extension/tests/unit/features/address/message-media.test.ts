import { expect, test } from 'bun:test';
import { allowedMessageMedia, messageMediaDomain } from '@/features/address/message-media.js';

test('message media requires explicit permission and uses exact sender domains', () => {
  expect(allowedMessageMedia(false, undefined, false)).toBe(false);
  expect(allowedMessageMedia(false, 'ask', false)).toBe(false);
  expect(allowedMessageMedia(false, 'ask', true)).toBe(true);
  expect(allowedMessageMedia(false, 'always', false)).toBe(true);
  expect(allowedMessageMedia(true, undefined, false)).toBe(true);
  expect(messageMediaDomain('Sender <news@Updates.Example.com>')).toBe('updates.example.com');
  expect(messageMediaDomain('a@163.com')).toBe('163.com');
  expect(messageMediaDomain('a@mail2.shop.com')).toBe('mail2.shop.com');
  expect(messageMediaDomain('Sender')).toBeNull();
});
