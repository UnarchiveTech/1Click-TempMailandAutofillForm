import type { DeferredRuleActions } from '@/features/intelligence/rule-validation.js';
import { sameAddressLabel } from '@/utils/address/address-label.js';
import type { Address } from '@/utils/types.js';

/** Plan a local profile update for the inbox that owns the matching message. */
export function inboxProfileChange(address: Address, profile: DeferredRuleActions['inboxProfile']) {
  if (!profile || address.accountStatus === 'deleted') return undefined;
  const nickname = profile.nickname?.trim();
  const before: Pick<Address, 'nickname' | 'pinned' | 'addressLabel'> = {};
  const after: typeof before = {};
  const fields: ('nickname' | 'pinned' | 'addressLabel')[] = [];
  if (nickname && nickname !== address.nickname) {
    fields.push('nickname');
    before.nickname = address.nickname;
    after.nickname = nickname;
  }
  if (profile.pinned !== undefined && profile.pinned !== Boolean(address.pinned)) {
    fields.push('pinned');
    before.pinned = address.pinned;
    after.pinned = profile.pinned;
  }
  if (profile.addressLabel && !sameAddressLabel(profile.addressLabel, address.addressLabel)) {
    fields.push('addressLabel');
    before.addressLabel = address.addressLabel;
    after.addressLabel = profile.addressLabel;
  }
  if (!fields.length) return undefined;
  return {
    id: address.id,
    address: address.address,
    createdAt: address.createdAt,
    fields,
    before,
    after,
  };
}
