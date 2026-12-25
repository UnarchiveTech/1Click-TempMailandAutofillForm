import { expect, test } from 'bun:test';
import type { Address, Email, Identity } from '@/utils/types.js';
import {
  addressMatchesRefinements,
  identityMatchesRefinements,
} from '@/utils/ui/record-filters.js';

const address = { id: 'a', address: 'a@example.test', expiresAt: 0 } as Address;
const anyAddress = { expiry: 'any', problem: 'any', mail: 'any' } as const;
const now = 1_000_000;
test('expiry filters distinguish infinite lifetime and exact expired/soon boundaries', () => {
  expect(addressMatchesRefinements(address, [], { ...anyAddress, expiry: 'never' }, now)).toBe(
    true
  );
  expect(
    addressMatchesRefinements(
      { ...address, expiresAt: now },
      [],
      { ...anyAddress, expiry: 'expired' },
      now
    )
  ).toBe(true);
  expect(
    addressMatchesRefinements(
      { ...address, expiresAt: now },
      [],
      { ...anyAddress, expiry: 'soon' },
      now
    )
  ).toBe(false);
  expect(
    addressMatchesRefinements(
      { ...address, expiresAt: now + 1_800_000 },
      [],
      { ...anyAddress, expiry: 'soon' },
      now
    )
  ).toBe(true);
  expect(
    addressMatchesRefinements(
      { ...address, expiresAt: now + 1_800_001 },
      [],
      { ...anyAddress, expiry: 'soon' },
      now
    )
  ).toBe(false);
});
test('problem and local mail criteria combine rather than replace each other', () => {
  const failed = { ...address, renewalFailCount: 1, nextRetryAt: now + 1 };
  const unread = [{ id: 'mail', unread: true }] as Email[];
  expect(
    addressMatchesRefinements(
      failed,
      unread,
      { ...anyAddress, problem: 'retry', mail: 'unread' },
      now
    )
  ).toBe(true);
  expect(
    addressMatchesRefinements(failed, [], { ...anyAddress, problem: 'retry', mail: 'unread' }, now)
  ).toBe(false);
  expect(addressMatchesRefinements(failed, unread, { ...anyAddress, mail: 'empty' }, now)).toBe(
    false
  );
  expect(
    addressMatchesRefinements(
      { ...failed, nextRetryAt: now },
      [],
      { ...anyAddress, problem: 'retry' },
      now
    )
  ).toBe(false);
});
test('identity usage/default filters combine and mailbox sentinels are not pinned emails', () => {
  const identity = { id: 'i', isDefault: true, preferredEmail: '__random_active__' } as Identity;
  const filters = { usage: 'used', default: 'default', email: 'unpinned' } as const;
  expect(identityMatchesRefinements(identity, true, filters)).toBe(true);
  expect(identityMatchesRefinements(identity, false, filters)).toBe(false);
  expect(
    identityMatchesRefinements({ ...identity, preferredEmail: 'a@example.test' }, true, filters)
  ).toBe(false);
  expect(identityMatchesRefinements({ ...identity, isDefault: false }, true, filters)).toBe(false);
});
