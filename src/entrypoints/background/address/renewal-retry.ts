import type { Address } from '@/utils/types.js';

/** Consecutive renewal failures count only while they are reasonably recent. */
export const RENEWAL_FAIL_STREAK_MS = 10 * 60 * 1000;
export const RENEWAL_BACKOFF_BASE_MS = 60 * 1000;
export const RENEWAL_BACKOFF_MAX_MS = 30 * 60 * 1000;

export type RenewalFailureState = Pick<Address, 'renewalFailCount' | 'lastFailureAt'>;

/**
 * Inboxes whose manual renewal is running in THIS worker. Their persisted
 * in-progress marker is live, not the remains of an interrupted attempt.
 */
export const liveManualRenewals = new Set<string>();

const renewalTurns = new Map<string, Promise<void>>();

/**
 * One manual renewal per inbox at a time, so a second click cannot replace the
 * first one's marker. Resolves to the function that ends the turn.
 */
export async function takeRenewalTurn(addressId: string): Promise<() => void> {
  const previous = renewalTurns.get(addressId) ?? Promise.resolve();
  let release = () => {};
  const mine = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => mine);
  renewalTurns.set(addressId, tail);
  await previous;
  return () => {
    release();
    // Nobody queued behind this turn: drop the entry.
    if (renewalTurns.get(addressId) === tail) renewalTurns.delete(addressId);
  };
}

/** Shared manual/automatic renewal retry bookkeeping. */
export function getRenewalFailureUpdates(
  previous: RenewalFailureState,
  failureNow = Date.now()
): Pick<Address, 'renewalFailCount' | 'lastFailureAt' | 'nextRetryAt'> {
  const priorCount = previous.renewalFailCount ?? 0;
  const consecutiveCount =
    previous.lastFailureAt && failureNow - previous.lastFailureAt <= RENEWAL_FAIL_STREAK_MS
      ? priorCount
      : 0;
  const renewalFailCount = consecutiveCount + 1;
  const backoffMs = Math.min(
    RENEWAL_BACKOFF_BASE_MS * 2 ** (renewalFailCount - 1),
    RENEWAL_BACKOFF_MAX_MS
  );

  return {
    renewalFailCount,
    lastFailureAt: failureNow,
    nextRetryAt: failureNow + backoffMs,
  };
}
/** The provider may have acted before a transport or server failure arrived. */
export function isAmbiguousRenewalFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  if (['AbortError', 'TimeoutError', 'TypeError'].includes(error.name)) return true;
  const status = (error as Error & { context?: { status?: number } }).context?.status;
  return status === 408 || (typeof status === 'number' && status >= 500);
}
