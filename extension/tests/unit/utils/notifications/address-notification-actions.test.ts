import { expect, test } from 'bun:test';
import type { ProviderConfig } from '@/utils/email/provider-client.js';
import {
  addressNotificationActions,
  canRenewFromNotification,
  parseAddressNotification,
} from '@/utils/notifications/address-notification-actions.js';
import type { Address } from '@/utils/types.js';

const record = {
  id: 'one:two/three',
  provider: 'fixture',
  address: 'a@example.test',
  autoExtend: false,
  accountStatus: 'active',
} as Address;
const expiry = {
  duration: 3600000,
  renewable: true,
  renewalMethod: 'renew',
  renewalLabel: 'autoRenew' as const,
};
const config = { expiry } as ProviderConfig;

test('manual renewal has two actions, encoded ownership and a restart-safe layout', () => {
  const result = addressNotificationActions(record, config, false, true);
  expect(result.buttons?.map((button) => button.title)).toEqual(['Renew now', 'Open inbox']);
  expect(parseAddressNotification(result.id)).toEqual({ addressId: record.id, renewal: true });
  expect(
    addressNotificationActions(
      record,
      { ...config, expiry: { ...expiry, renewalLabel: 'autoExtend' } },
      false,
      true
    ).buttons?.[0].title
  ).toBe('Extend now');
});
test('unsupported buttons and enabled automation have an open-only fallback', () => {
  expect(addressNotificationActions(record, config, false, false).buttons).toBeUndefined();
  expect(
    addressNotificationActions({ ...record, autoExtend: true }, config, false, true).buttons?.length
  ).toBe(1);
  expect(addressNotificationActions(record, config, true, true).buttons?.length).toBe(1);
  expect(parseAddressNotification('email:abc')).toBeNull();
  expect(parseAddressNotification('address-expiry:renew:%bad%')).toBeNull();
});
test('deleted, unsupported and expired-outside-recovery records cannot renew', () => {
  expect(canRenewFromNotification({ ...record, accountStatus: 'deleted' }, config)).toBe(false);
  expect(canRenewFromNotification(record, { expiry: { renewable: false } } as ProviderConfig)).toBe(
    false
  );
  expect(
    canRenewFromNotification(
      { ...record, expiresAt: 100 },
      { ...config, expiry: { ...expiry, renewal: { afterExpiry: 'unsupported' } } },
      101
    )
  ).toBe(false);
  expect(
    canRenewFromNotification(
      { ...record, expiresAt: 100 },
      { ...config, expiry: { ...expiry, renewal: { recoveryWindowMs: 50 } } },
      151
    )
  ).toBe(false);
});
