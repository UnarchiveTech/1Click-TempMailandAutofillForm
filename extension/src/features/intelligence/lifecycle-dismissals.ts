import type { Address } from '@/utils/types.js';

export const LIFECYCLE_DISMISSAL_MS = 24 * 60 * 60 * 1000;
export type LifecycleHintIdentity = { kind: string; addressId: string };
export type LifecycleDismissals = Record<string, number>;

/** Include lifecycle state so a new failure or expiry makes the hint relevant again. */
export function lifecycleHintKey(hint: LifecycleHintIdentity, address?: Address): string {
  return JSON.stringify([
    hint.kind,
    hint.addressId,
    address?.createdAt ?? 0,
    address?.expiresAt ?? 0,
    address?.accountStatus ?? '',
    address?.lastFailureAt ?? 0,
    address?.renewalFailCount ?? 0,
  ]);
}

export function isLifecycleHintDismissed(
  dismissals: LifecycleDismissals,
  key: string,
  now: number
): boolean {
  const until = dismissals[key];
  return typeof until === 'number' && Number.isFinite(until) && until > now;
}
