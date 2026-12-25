import {
  archivedEmailsByAddressKey,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import type { Address } from '@/utils/types.js';

/** Broad count projections still consume every bag; only the visible list is scoped. */
export function selectedMailboxBagChanged(
  key: string,
  addresses: Address[],
  selected: string
): boolean {
  if (!selected) return false;
  const owners = addresses
    .filter((address) => address.address.toLowerCase() === selected.toLowerCase())
    .flatMap((address) => [address.id, address.address]);
  owners.push(selected); // Legacy address-keyed bags remain readable during migration.
  return owners.some(
    (id) => key === storedEmailsByAddressKey(id) || key === archivedEmailsByAddressKey(id)
  );
}
