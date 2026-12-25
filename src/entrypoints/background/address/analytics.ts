/**
 * Analytics management for the extension
 *
 * Every counter update used to read the whole record and write it back, so a
 * single popup boot performed 12-22 reads and 4 writes of the same key (measured
 * in the real service worker) for what is one record. Mutations queued in the
 * same turn are now applied to ONE read and persisted with ONE write; a caller
 * still awaits its own edit being written, and a batch that ends up changing
 * nothing (a throttled sample) writes nothing.
 */

import type { ActivityViewId } from '@/features/types/view-types.js';
import { log, logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import {
  DEFAULT_ANALYTICS,
  getAnalyticsRecord,
  setAnalyticsRecord,
} from '@/utils/storage/storage-keys.js';
import type { Analytics, PerformanceSummary } from '@/utils/types.js';

/** Mutate the record in place; return `false` when it produced no change. */
type AnalyticsMutation = (analytics: Analytics) => boolean | undefined;

interface PendingAnalyticsEdit {
  mutate: AnalyticsMutation;
  resolve: () => void;
}

const pending: PendingAnalyticsEdit[] = [];
let draining = false;

/**
 * Read-through cache for the record itself.
 *
 * Lifetime: at most ANALYTICS_CACHE_TTL_MS (5 s) after a read, or refreshed by
 * every write this module performs; a worker restart drops it with the rest of
 * the module state. One popup boot read this key 12 times for the same record
 * (the UI asks, then several counters update one after another), so the cache
 * removes the repeat reads while analytics stays display-only data where a 5 s
 * window cannot affect behaviour.
 */
const ANALYTICS_CACHE_TTL_MS = 5_000;
let analyticsCache: { record: Analytics; readAt: number } | null = null;
let analyticsRead: Promise<Analytics> | null = null;

/** Drop the cached record (e.g. after a writer outside this module updated it). */
export function invalidateAnalyticsCache(): void {
  analyticsCache = null;
}

async function readAnalyticsRecord(): Promise<Analytics> {
  const now = Date.now();
  if (analyticsCache && now - analyticsCache.readAt < ANALYTICS_CACHE_TTL_MS) {
    return structuredClone(analyticsCache.record);
  }
  // Single-flight: concurrent first reads share one storage read.
  analyticsRead ??= getAnalyticsRecord().finally(() => {
    analyticsRead = null;
  });
  const record = await analyticsRead;
  analyticsCache = { record: structuredClone(record), readAt: Date.now() };
  return record;
}

async function persistAnalyticsRecord(record: Analytics): Promise<void> {
  await setAnalyticsRecord(record);
  analyticsCache = { record: structuredClone(record), readAt: Date.now() };
}

/**
 * Apply one analytics edit, coalesced with any other edit queued in the same
 * turn. Resolves once this edit has been persisted (or logged as failed, which
 * matches the previous swallow-and-log behaviour).
 */
export function updateAnalytics(mutate: AnalyticsMutation): Promise<void> {
  return new Promise((resolve) => {
    pending.push({ mutate, resolve });
    if (draining) return;
    draining = true;
    void (async () => {
      // Let the rest of this turn enqueue, so a boot burst is one read+write.
      await Promise.resolve();
      while (pending.length > 0) {
        const batch = pending.splice(0, pending.length);
        try {
          await withLock('analytics_lock', async () => {
            const analytics = await readAnalyticsRecord();
            let dirty = false;
            for (const edit of batch) {
              if (edit.mutate(analytics) !== false) dirty = true;
            }
            if (dirty) await persistAnalyticsRecord(analytics);
          });
        } catch (error: unknown) {
          logError('Error updating analytics:', error);
        }
        for (const edit of batch) edit.resolve();
      }
      draining = false;
    })();
  });
}

export async function initializeAnalytics(): Promise<void> {
  try {
    await withLock('analytics_lock', async () => {
      const analytics = await readAnalyticsRecord();
      if (!analytics.createdAt) {
        analytics.createdAt = Date.now();
        analytics.accountsCreated = 0;
        analytics.emailsReceived = 0;
        analytics.otpsDetected = 0;
        analytics.notificationsSent = 0;
        analytics.performance = {
          emailFetchTimes: [],
          providerLatency: {},
          uiRenderTimes: [],
        };
        await persistAnalyticsRecord(analytics);
        log('Analytics initialized:', analytics);
      }
    });
  } catch (error: unknown) {
    logError('Error initializing analytics:', error);
  }
}

export async function incrementAnalytic(key: keyof Analytics): Promise<void> {
  await updateAnalytics((analytics) => {
    (analytics[key] as number) = ((analytics[key] as number) || 0) + 1;
  });
}

/** Count a UI surface open (popup / sidepanel / app). */
export async function recordExtensionOpen(): Promise<void> {
  await updateAnalytics((analytics) => {
    analytics.extensionOpens = (analytics.extensionOpens || 0) + 1;
  });
}

/** Count a visit to a named view/page. */
export async function recordPageVisit(viewId: ActivityViewId): Promise<void> {
  if (!viewId) return;
  await updateAnalytics((analytics) => {
    if (!analytics.pageVisits) analytics.pageVisits = {};
    analytics.pageVisits[viewId] = (analytics.pageVisits[viewId] || 0) + 1;
  });
}

/** Count an email marked read / opened. */
export async function recordEmailRead(): Promise<void> {
  await updateAnalytics((analytics) => {
    analytics.emailsRead = (analytics.emailsRead || 0) + 1;
  });
}

export async function getAnalytics(): Promise<Analytics> {
  return readAnalyticsRecord();
}

/**
 * Records an email fetch time in milliseconds
 * @param fetchTime - Time taken to fetch emails in milliseconds
 */
export async function recordEmailFetchTime(fetchTime: number): Promise<void> {
  await updateAnalytics((analytics) => {
    if (!analytics.performance) {
      analytics.performance = createDefaultPerformance();
    }

    // Keep only last 100 fetch times to avoid storage bloat
    analytics.performance.emailFetchTimes.push(fetchTime);
    if (analytics.performance.emailFetchTimes.length > 100) {
      analytics.performance.emailFetchTimes.shift();
    }
  });
}

/**
 * Records provider latency in milliseconds
 * @param provider - The provider ID
 * @param latency - Latency time in milliseconds
 */
export async function recordProviderLatency(provider: string, latency: number): Promise<void> {
  await updateAnalytics((analytics) => {
    if (!analytics.performance) {
      analytics.performance = createDefaultPerformance();
    }

    if (!analytics.performance.providerLatency[provider]) {
      analytics.performance.providerLatency[provider] = [];
    }

    // Keep only last 50 latency measurements per provider
    analytics.performance.providerLatency[provider].push(latency);
    if (analytics.performance.providerLatency[provider].length > 50) {
      analytics.performance.providerLatency[provider].shift();
    }
  });
}

/**
 * Records UI render time in milliseconds
 * @param renderTime - Time taken to render UI in milliseconds
 */
export async function recordUIRenderTime(renderTime: number): Promise<void> {
  await updateAnalytics((analytics) => {
    if (!analytics.performance) {
      analytics.performance = createDefaultPerformance();
    }

    // Keep only last 50 render times to avoid storage bloat
    analytics.performance.uiRenderTimes.push(renderTime);
    if (analytics.performance.uiRenderTimes.length > 50) {
      analytics.performance.uiRenderTimes.shift();
    }
  });
}

/**
 * Samples the storage footprint for the Activity trend sparkline.
 * Throttled to one point per hour and capped at 60 points (~2.5 days of
 * hourly samples) to avoid storage bloat.
 */
export async function recordStorageTrend(bytes: number, emails: number): Promise<void> {
  if (!Number.isFinite(bytes) || !Number.isFinite(emails)) return;
  await updateAnalytics((analytics) => {
    const trend = Array.isArray(analytics.storageTrend) ? analytics.storageTrend : [];
    const now = Date.now();
    const last = trend[trend.length - 1];
    // Still within the hour: no sample, and no write for this edit.
    if (last && now - last.t < 3_600_000) return false;
    trend.push({
      t: now,
      bytes: Math.max(0, Math.round(bytes)),
      emails: Math.max(0, Math.round(emails)),
    });
    while (trend.length > 60) trend.shift();
    analytics.storageTrend = trend;
  });
}

/**
 * Calculates average from an array of numbers
 * @param values - The values to average
 * @returns Average of the values, or 0 if the array is empty
 */
function calculateAverage(values: number[]): number {
  if (!values || values.length === 0) return 0;
  return values.reduce((sum, val) => sum + val, 0) / values.length;
}

function createDefaultPerformance() {
  const perf = DEFAULT_ANALYTICS.performance;
  if (!perf) {
    return { emailFetchTimes: [], providerLatency: {}, uiRenderTimes: [] };
  }
  return {
    emailFetchTimes: [...perf.emailFetchTimes],
    providerLatency: { ...perf.providerLatency },
    uiRenderTimes: [...perf.uiRenderTimes],
  };
}

// Deep-copied version of DEFAULT_ANALYTICS to prevent mutation of the constant
function freshDefaultAnalytics(): Analytics {
  return {
    ...DEFAULT_ANALYTICS,
    storageTrend: [...(DEFAULT_ANALYTICS.storageTrend ?? [])],
    performance: {
      emailFetchTimes: [...(DEFAULT_ANALYTICS.performance?.emailFetchTimes ?? [])],
      providerLatency: { ...(DEFAULT_ANALYTICS.performance?.providerLatency ?? {}) },
      uiRenderTimes: [...(DEFAULT_ANALYTICS.performance?.uiRenderTimes ?? [])],
    },
  };
}

/**
 * Gets performance metrics summary
 * @returns Object with average times for each metric
 */
export async function getPerformanceSummary(): Promise<PerformanceSummary> {
  const analytics = await getAnalytics();
  const performance = analytics.performance || createDefaultPerformance();

  const avgProviderLatency: Record<string, number> = {};
  for (const [provider, latencies] of Object.entries(performance.providerLatency)) {
    avgProviderLatency[provider] = calculateAverage(latencies);
  }

  return {
    avgEmailFetchTime: calculateAverage(performance.emailFetchTimes),
    avgProviderLatency,
    avgUIRenderTime: calculateAverage(performance.uiRenderTimes),
  };
}

export async function resetAnalyticsData(): Promise<void> {
  try {
    await withLock('analytics_lock', async () => {
      const resetData: Analytics = {
        ...freshDefaultAnalytics(),
        createdAt: Date.now(),
        performance: {
          emailFetchTimes: [],
          providerLatency: {},
          uiRenderTimes: [],
        },
      };
      await persistAnalyticsRecord(resetData);
    });
  } catch (error: unknown) {
    logError('Error resetting analytics:', error);
    throw error;
  }
}
