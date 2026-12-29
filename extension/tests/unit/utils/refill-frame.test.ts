import { describe, expect, test } from 'bun:test';
import { pickRefillFrame } from '@/utils/browser/refill-frame.js';

describe('pickRefillFrame', () => {
  const top = { frameId: 0, host: 'shop.test', hasForm: false };
  const ad = { frameId: 3, host: 'ads.test', hasForm: true };
  const login = { frameId: 5, host: 'login.shop.test', hasForm: true };

  test('never picks a frame from another site', () => {
    expect(pickRefillFrame([ad], 'shop.test')).toBeNull();
    expect(pickRefillFrame([top, ad], 'shop.test')).toBe(0);
  });

  test('prefers the frame on the site that has the form', () => {
    expect(pickRefillFrame([top, ad, login], 'shop.test')).toBe(5);
    expect(pickRefillFrame([{ ...top, hasForm: true }, login], 'shop.test')).toBe(0);
  });
});
