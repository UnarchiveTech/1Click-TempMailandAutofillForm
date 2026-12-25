import { expect, test } from 'bun:test';
import { selectedMailboxBagChanged } from '@/utils/email/mailbox-change.js';
import {
  archivedEmailsByAddressKey,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import type { Address } from '@/utils/types.js';

test('inactive inbox changes do not rebuild the selected list; its legacy and archived bags do', () => {
  const addresses = [
    { id: 'a1', address: 'one@example.com' },
    { id: 'a2', address: 'two@example.com' },
  ] as Address[];
  for (const key of [
    storedEmailsByAddressKey('a1'),
    archivedEmailsByAddressKey('a1'),
    storedEmailsByAddressKey('one@example.com'),
  ])
    expect(selectedMailboxBagChanged(key, addresses, 'one@example.com')).toBe(true);
  expect(
    selectedMailboxBagChanged(storedEmailsByAddressKey('a2'), addresses, 'one@example.com')
  ).toBe(false);
  expect(selectedMailboxBagChanged(storedEmailsByAddressKey('a1'), addresses, '')).toBe(false);
  expect(
    selectedMailboxBagChanged(storedEmailsByAddressKey('a1'), addresses, 'ONE@example.com')
  ).toBe(true);
});
