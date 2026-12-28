/**
 * Activity event tracking for timeline
 */

import { browser } from 'wxt/browser';
import {
  FEATURE_MODE_KEY,
  hasFeature,
  parseFeatureMode,
} from '@/features/settings/feature-mode.js';
import { withLock } from '@/utils/mutex.js';
import { randomToken } from '@/utils/security/secure-random.js';
import type { StorageAreaLike } from '@/utils/storage/storage-repository.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { ActivityEvent, ActivityEventType } from '@/utils/types.js';
import {
  ACTIVITY_DETAIL_LIMIT,
  appendActivityHistory,
  parseActivityEvents,
  parseActivityHistory,
  pruneActivityHistory,
  seedActivityHistory,
} from './activity-history.js';

/**
 * Resolve the activity-events storage area at call time, not module scope.
 * A top-level `browser.storage.local` read crashes any bun-test process that
 * transitively imports this module without a wxt/browser mock (e.g. pure
 * crypto suites) - mirrors the lazy getBrowser() idiom in mutex.ts. The live
 * global is preferred so tests that assign `globalThis.browser` after import
 * still resolve their fake; resolve per call so a cached area cannot go stale.
 */
function getActivityArea() {
  const live = (globalThis as unknown as { browser?: { storage?: { local?: StorageAreaLike } } })
    .browser?.storage?.local;
  return live ?? browser.storage.local;
}

export async function getActivitySnapshot() {
  return withLock('activity_events_lock', async () => {
    const area = getActivityArea();
    const stored = await area.get(['activityEvents', 'activityDailyHistory']);
    const events = parseActivityEvents(stored.activityEvents);
    const existing = parseActivityHistory(stored.activityDailyHistory);
    const history = existing ? pruneActivityHistory(existing) : seedActivityHistory(events);
    if (JSON.stringify(existing) !== JSON.stringify(history))
      await writeWithRetry({ activityDailyHistory: history }, { area });
    return { events, history };
  });
}

export interface ActivityEventInput {
  type: ActivityEventType;
  data: ActivityEvent['data'];
}

/**
 * Record several events in ONE read-modify-write.
 *
 * Ingest produces several events per delivered message (received, OTP detected,
 * notification sent), and each individual `addActivityEvent` call rewrote the
 * whole growing timeline - 21 storage writes for a 10-message batch, the
 * slowest op in the delivery cycle. Batching keeps the exact same result:
 * events are unshifted in the same order, trimmed to the same limit, and each
 * one is appended to the daily history.
 */
export async function addActivityEvents(entries: readonly ActivityEventInput[]): Promise<void> {
  if (entries.length === 0) return;
  const run = (
    reviewPatch?: (before: ActivityEvent[], current: ActivityEvent[]) => Record<string, unknown>
  ) =>
    withLock('activity_events_lock', async () => {
      const area = getActivityArea();
      const stored = await area.get(['activityEvents', 'activityDailyHistory', FEATURE_MODE_KEY]);
      if (!hasFeature(parseFeatureMode(stored[FEATURE_MODE_KEY]), 'activity')) return;
      const events = parseActivityEvents(stored.activityEvents);
      let history =
        parseActivityHistory(stored.activityDailyHistory) ?? seedActivityHistory(events);
      const before = reviewPatch ? [...events] : [];
      const added: ActivityEvent[] = [];
      for (const entry of entries) {
        const newEvent: ActivityEvent = {
          id: `${entry.type}_${Date.now()}_${randomToken(9)}`,
          type: entry.type,
          timestamp: Date.now(),
          data: entry.data,
        };
        // Add new event at the beginning, as the per-event path did.
        events.unshift(newEvent);
        if (reviewPatch) added.push(newEvent);
        // Keep only the most recent events.
        if (events.length > ACTIVITY_DETAIL_LIMIT) {
          events.splice(ACTIVITY_DETAIL_LIMIT);
        }
        history = appendActivityHistory(history, newEvent);
      }
      await writeWithRetry(
        { activityEvents: events, activityDailyHistory: history, ...reviewPatch?.(before, added) },
        { area }
      );
    });
  const types = entries.map(({ type }) => type);
  if (
    types.some(
      (type) =>
        type === 'email_received' ||
        type === 'otp_detected' ||
        type === 'address_created' ||
        type === 'auto_extend'
    )
  ) {
    const { withActivityThresholdReviews } =
      await import('@/features/automation/mail-state-journal.js');
    await withActivityThresholdReviews(types, run);
  } else await run();
}

export async function addActivityEvent(
  type: ActivityEventType,
  data: ActivityEvent['data']
): Promise<void> {
  await addActivityEvents([{ type, data }]);
}

export async function clearActivityEvents(): Promise<void> {
  await withLock('activity_events_lock', async () => {
    await getActivityArea().remove(['activityEvents', 'activityDailyHistory']);
  });
}

export async function addToastNotification(
  message: string,
  toastType: 'success' | 'error' | 'warning' | 'info'
): Promise<void> {
  await addActivityEvent('toast_notification', {
    message,
    toastType,
  });
}

export async function addAutoExtendEvent(address: string, provider?: string): Promise<void> {
  await addActivityEvent('auto_extend', {
    address,
    ...(provider && { provider }),
  });
}

export async function addHardResetEvent(): Promise<void> {
  await addActivityEvent('hard_reset', {});
}
