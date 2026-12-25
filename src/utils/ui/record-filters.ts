import type { Address, Email, Identity } from '@/utils/types.js';

export interface AddressRefinements {
  expiry: 'any' | 'soon' | 'expired' | 'never';
  problem: 'any' | 'fetch' | 'renewal' | 'retry';
  mail: 'any' | 'unread' | 'empty';
}
export function addressMatchesRefinements(
  address: Address,
  emails: readonly Email[],
  filters: AddressRefinements,
  now: number
): boolean {
  if (
    filters.expiry === 'soon' &&
    !(address.expiresAt > now && address.expiresAt <= now + 30 * 60_000)
  )
    return false;
  if (filters.expiry === 'expired' && !(address.expiresAt > 0 && address.expiresAt <= now))
    return false;
  if (filters.expiry === 'never' && address.expiresAt !== 0) return false;
  if (filters.problem === 'fetch' && !address.mailboxRefreshFailure) return false;
  if (filters.problem === 'renewal' && !(Number(address.renewalFailCount) > 0)) return false;
  if (filters.problem === 'retry' && !(Number(address.nextRetryAt) > now)) return false;
  if (filters.mail === 'unread' && !emails.some((email) => email.unread)) return false;
  if (filters.mail === 'empty' && emails.length > 0) return false;
  return true;
}
export interface IdentityRefinements {
  usage: 'any' | 'used' | 'unused';
  default: 'any' | 'default' | 'other';
  email: 'any' | 'pinned' | 'unpinned';
}
export function identityMatchesRefinements(
  identity: Identity,
  used: boolean,
  filters: IdentityRefinements
): boolean {
  if ((filters.usage === 'used' && !used) || (filters.usage === 'unused' && used)) return false;
  if (
    (filters.default === 'default' && !identity.isDefault) ||
    (filters.default === 'other' && identity.isDefault)
  )
    return false;
  // Current/random-mailbox sentinel values are preferences, not pinned emails.
  const pinned = !!identity.preferredEmail?.includes('@');
  return !((filters.email === 'pinned' && !pinned) || (filters.email === 'unpinned' && pinned));
}
