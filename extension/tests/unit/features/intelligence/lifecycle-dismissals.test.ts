import { describe, expect, test } from 'bun:test';
import {
  isLifecycleHintDismissed,
  LIFECYCLE_DISMISSAL_MS,
  lifecycleHintKey,
} from '@/features/intelligence/lifecycle-dismissals.js';
import type { Address } from '@/utils/types.js';

describe('lifecycle suggestion dismissals', () => {
  const hint = { kind: 'renew_high_value', addressId: 'one' };
  const address = {
    id: 'one',
    createdAt: 10,
    expiresAt: 20,
    renewalFailCount: 1,
    lastFailureAt: 30,
  } as Address;

  test('dismisses only the same condition until the expiry', () => {
    const key = lifecycleHintKey(hint, address);
    const dismissed = { [key]: 100 + LIFECYCLE_DISMISSAL_MS };
    expect(isLifecycleHintDismissed(dismissed, key, 101)).toBe(true);
    expect(isLifecycleHintDismissed(dismissed, key, 100 + LIFECYCLE_DISMISSAL_MS)).toBe(false);
    expect(
      isLifecycleHintDismissed(
        dismissed,
        lifecycleHintKey({ ...hint, addressId: 'two' }, address),
        101
      )
    ).toBe(false);
    expect(
      isLifecycleHintDismissed(
        dismissed,
        lifecycleHintKey(hint, { ...address, lastFailureAt: 31 }),
        101
      )
    ).toBe(false);
    expect(
      isLifecycleHintDismissed(
        dismissed,
        lifecycleHintKey(hint, { ...address, expiresAt: 40 }),
        101
      )
    ).toBe(false);
  });
});
