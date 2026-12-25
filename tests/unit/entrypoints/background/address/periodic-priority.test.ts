import { describe, expect, test } from 'bun:test';
import {
  pollingRetryDeadline,
  pollingWakeDeadline,
  prioritizeAddresses,
} from '@/entrypoints/background/address/periodic-checks.js';

test('automatic polling waits for both the configured rule pause and provider retry', () => {
  expect(pollingRetryDeadline(5000, { count: 1, nextRetryAt: 3000 })).toBe(5000);
  expect(pollingRetryDeadline(1000, { count: 2, nextRetryAt: 3000 })).toBe(3000);
  expect(pollingRetryDeadline(undefined)).toBe(0);
});

test('a one-shot poll keeps provider retry priority and respects paused automation', () => {
  expect(pollingWakeDeadline({ providerPollSoonAt: 2000 })).toBe(2000);
  expect(pollingWakeDeadline({ providerPollSoonAt: 2000, providerPollBackoffUntil: 4000 })).toBe(
    4000
  );
  expect(pollingWakeDeadline({ providerPollSoonAt: 2000 }, { count: 1, nextRetryAt: 5000 })).toBe(
    5000
  );
  expect(pollingWakeDeadline({ providerPollSoonAt: 2000 }, undefined, false)).toBe(0);
});

import type { Address } from '@/utils/types.js';

function address(id: string): Address {
  return { id, address: `${id}@example.test` } as Address;
}

describe('prioritizeAddresses', () => {
  test('starts with the active address and walks toward nearby neighbors', () => {
    const addresses = 'abcdefghijkl'.split('').map(address);

    expect(prioritizeAddresses(addresses, 'i').map((item) => item.id)).toEqual([
      'i',
      'h',
      'j',
      'g',
      'k',
      'f',
      'l',
      'e',
      'd',
      'c',
      'b',
      'a',
    ]);
  });

  test('preserves the original order when no active address is available', () => {
    const addresses = ['a', 'b', 'c'].map(address);

    expect(prioritizeAddresses(addresses).map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(prioritizeAddresses(addresses, 'missing').map((item) => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
