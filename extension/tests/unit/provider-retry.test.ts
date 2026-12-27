import { describe, expect, test } from 'bun:test';
import { retryForNow } from '@/entrypoints/background/address/periodic-checks.js';

const failedAt = 1_000_000;
/** Sixth failure in a row: 30 s doubled five times is 16 min, capped at 15. */
const long = { count: 6, nextRetryAt: failedAt + 15 * 60_000 };

describe('retry of a failing provider', () => {
  test('waits at most two minutes while mail is expected', () => {
    expect(retryForNow(long, true)?.nextRetryAt).toBe(failedAt + 2 * 60_000);
  });

  test('keeps a short backoff as it is', () => {
    const first = { count: 1, nextRetryAt: failedAt + 30_000 };
    expect(retryForNow(first, true)?.nextRetryAt).toBe(first.nextRetryAt);
  });

  test('keeps the full backoff when nothing is expected', () => {
    expect(retryForNow(long, false)).toBe(long);
  });

  test('never shortens a rate limit', () => {
    const limited = { ...long, limited: true };
    expect(retryForNow(limited, true)).toBe(limited);
  });
});
