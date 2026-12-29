import { describe, expect, jest, test } from 'bun:test';
import { get } from 'svelte/store';
import { useCurrentTime } from '@/utils/time/time-store';

describe('time-store', () => {
  test('returns current time dynamically', () => {
    const timeRef = useCurrentTime();
    expect(typeof get(timeRef)).toBe('number');
    expect(get(timeRef)).toBeLessThanOrEqual(Date.now());
  });

  test('subscribes and updates, and handles double unsubscribe cleanly', () => {
    jest.useFakeTimers();
    const timeRef = useCurrentTime();
    const seen: number[] = [];
    const unsub = timeRef.subscribe((now) => {
      seen.push(now);
    });
    const initial = seen.length;
    expect(initial).toBeGreaterThanOrEqual(1);
    jest.advanceTimersByTime(1100);
    expect(seen.length).toBeGreaterThan(initial);
    expect(seen[seen.length - 1]).toBeGreaterThan(seen[0]);

    // Unsubscribe first time
    unsub();

    // Unsubscribe second time (should be a no-op, shouldn't crash or cause issues)
    expect(() => unsub()).not.toThrow();
    jest.useRealTimers();
  });
});
