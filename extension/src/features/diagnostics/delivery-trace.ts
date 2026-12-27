/**
 * Per-inbox delivery trace: a bounded, storage-backed record of the last few
 * checks for one address, so "why didn't the mail arrive?" can be answered from
 * what actually happened instead of from a global latency panel.
 *
 * Deliberately NOT an in-memory cache. The service worker, the popup and the
 * content script each come and go, so the record lives in `storage.local` and
 * every reader loads it fresh. Each write prunes - per-inbox events, inbox
 * count, and age - which is the only lifetime this data needs: a trace older
 * than a day describes a state nobody is debugging any more.
 */
import { logError } from '@/utils/logger.js';
import { LOCKS, withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const DELIVERY_TRACE_KEY = 'deliveryTrace';
/** One inbox keeps the newest N checks; older ones fall off the front. */
export const DELIVERY_TRACE_MAX_EVENTS = 12;
/** Trace records for at most this many inboxes; the stalest are dropped. */
export const DELIVERY_TRACE_MAX_ADDRESSES = 50;
/** A trace entry older than this is discarded on the next write. */
export const DELIVERY_TRACE_RETENTION_MS = 24 * 60 * 60 * 1000;
/** Provider reasons are stored truncated so one verbose error cannot bloat the key. */
const MAX_REASON_LENGTH = 200;

export type DeliveryEvent =
  | {
      kind: 'fetch';
      /** When the check started; this is what "last checked" means. */
      startedAt: number;
      /** When the check finished. */
      at: number;
      ok: boolean;
      /** Provider/error code (key-shaped when it came from the error map). */
      reason?: string;
      newMessages?: number;
    }
  | { kind: 'otp-wait'; at: number; active: boolean };

/** Keyed by normalized address, newest event last. */
export type DeliveryTrace = Record<string, DeliveryEvent[]>;

export interface DeliveryTraceSummary {
  lastCheckAt: number | null;
  lastSuccessAt: number | null;
  lastErrorAt: number | null;
  lastErrorReason: string | null;
  otpWaitActive: boolean;
  otpWaitStartedAt: number | null;
}

export function normalizeAddress(address: string | null | undefined): string {
  return (address || '').trim().toLowerCase();
}

function isFiniteTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function normalizeEvent(value: unknown): DeliveryEvent | null {
  if (!value || typeof value !== 'object') return null;
  const event = value as Record<string, unknown>;
  if (event.kind === 'otp-wait') {
    if (!isFiniteTimestamp(event.at)) return null;
    return { kind: 'otp-wait', at: event.at, active: event.active === true };
  }
  if (event.kind === 'fetch') {
    if (!isFiniteTimestamp(event.at)) return null;
    const reason = typeof event.reason === 'string' ? event.reason.slice(0, MAX_REASON_LENGTH) : '';
    const newMessages =
      typeof event.newMessages === 'number' && Number.isFinite(event.newMessages)
        ? Math.max(0, Math.trunc(event.newMessages))
        : undefined;
    return {
      kind: 'fetch',
      startedAt: isFiniteTimestamp(event.startedAt) ? event.startedAt : event.at,
      at: event.at,
      ok: event.ok === true,
      ...(reason ? { reason } : {}),
      ...(newMessages === undefined ? {} : { newMessages }),
    };
  }
  return null;
}

/** Validate whatever came out of storage; a corrupt record reads as empty. */
export function normalizeDeliveryTrace(value: unknown): DeliveryTrace {
  if (!value || typeof value !== 'object') return {};
  const trace: DeliveryTrace = {};
  for (const [address, events] of Object.entries(value as Record<string, unknown>)) {
    const key = normalizeAddress(address);
    if (!key) continue;
    const list = Array.isArray(events)
      ? events
          .map(normalizeEvent)
          .filter((event): event is DeliveryEvent => event !== null)
          .slice(-DELIVERY_TRACE_MAX_EVENTS)
      : [];
    if (list.length > 0) trace[key] = list;
  }
  return trace;
}

/**
 * Drop what the bounds say to drop: whole inboxes older than the retention
 * window, then the least-recently-active inboxes beyond the address cap.
 */
function pruneDeliveryTrace(trace: DeliveryTrace, now: number): DeliveryTrace {
  const fresh: Array<{ address: string; events: DeliveryEvent[]; newest: number }> = [];
  for (const [address, events] of Object.entries(trace)) {
    const newest = events.reduce((max, event) => Math.max(max, event.at), 0);
    if (!newest || now - newest > DELIVERY_TRACE_RETENTION_MS) continue;
    fresh.push({ address, events, newest });
  }
  fresh.sort((a, b) => b.newest - a.newest);
  const kept: DeliveryTrace = {};
  for (const entry of fresh.slice(0, DELIVERY_TRACE_MAX_ADDRESSES)) {
    kept[entry.address] = entry.events.slice(-DELIVERY_TRACE_MAX_EVENTS);
  }
  return kept;
}

export async function loadDeliveryTrace(ext: Browser): Promise<DeliveryTrace> {
  try {
    // A batch still sitting in this context's queue is newer than storage, so
    // a reader (Address Detail refresh) must not answer from the old record.
    await flushDeliveryTrace(ext);
    const stored = (await ext.storage.local.get(DELIVERY_TRACE_KEY)) as Record<string, unknown>;
    return normalizeDeliveryTrace(stored[DELIVERY_TRACE_KEY]);
  } catch (error) {
    logError('Failed to read delivery trace', error);
    return {};
  }
}

interface QueuedDeliveryEvent {
  address: string;
  event: DeliveryEvent;
}

/**
 * Events queued in THIS context, drained by `flushDeliveryTrace`. The queue's
 * lifetime is one batch: the array is replaced with an empty one on every
 * drain, and a caller that never flushes loses only its own uncommitted
 * events (they were never written).
 */
let pendingDeliveryEvents: QueuedDeliveryEvent[] = [];

/**
 * Queue one event without touching storage. A batch owner (a bulk check sweep)
 * queues every inbox's event and commits them together, so the whole record is
 * read once and written once instead of once per inbox.
 */
export function queueDeliveryEvent(address: string, event: DeliveryEvent): void {
  const key = normalizeAddress(address);
  if (key) pendingDeliveryEvents.push({ address: key, event });
}

async function commitDeliveryEvents(
  ext: Browser,
  batch: readonly QueuedDeliveryEvent[]
): Promise<void> {
  const stored = (await ext.storage.local.get(DELIVERY_TRACE_KEY)) as Record<string, unknown>;
  const trace = normalizeDeliveryTrace(stored[DELIVERY_TRACE_KEY]);
  let newest = 0;
  for (const { address, event } of batch) {
    trace[address] = [...(trace[address] ?? []), event];
    newest = Math.max(newest, event.at);
  }
  await writeWithRetry(
    { [DELIVERY_TRACE_KEY]: pruneDeliveryTrace(trace, newest || Date.now()) },
    { area: ext.storage.local }
  );
}

/**
 * Commit every queued event in ONE read-modify-write under the trace lock.
 *
 * The lock is what keeps a concurrent writer (the content-script OTP panel, or
 * another batch finishing at the same moment) from reading the record between
 * our read and our write and having its event overwritten. Without it, two
 * writers touching different inboxes could still drop one of the two events,
 * because the whole record is one key.
 */
export async function flushDeliveryTrace(ext: Browser): Promise<void> {
  do {
    const batch = pendingDeliveryEvents;
    pendingDeliveryEvents = [];
    if (batch.length === 0) return;
    try {
      await withLock(LOCKS.DELIVERY_TRACE, () => commitDeliveryEvents(ext, batch));
    } catch (error) {
      logError('Failed to record delivery events', error);
    }
  } while (pendingDeliveryEvents.length > 0);
}

/**
 * Append one event and prune in the same write. Failures are logged, never
 * thrown: a diagnostic record must not break the fetch path it observes.
 */
export async function recordDeliveryEvent(
  ext: Browser,
  address: string,
  event: DeliveryEvent
): Promise<void> {
  queueDeliveryEvent(address, event);
  await flushDeliveryTrace(ext);
}

/** Read the trace and summarize one inbox in a single pass. */
export async function loadDeliveryTraceSummary(
  ext: Browser,
  address: string
): Promise<DeliveryTraceSummary> {
  const trace = await loadDeliveryTrace(ext);
  return summarizeDeliveryTrace(trace[normalizeAddress(address)]);
}

export function summarizeDeliveryTrace(
  events: readonly DeliveryEvent[] | undefined
): DeliveryTraceSummary {
  let lastCheckAt: number | null = null;
  let lastSuccessAt: number | null = null;
  let lastErrorAt: number | null = null;
  let lastErrorReason: string | null = null;
  let otpWaitActive = false;
  let otpWaitStartedAt: number | null = null;

  for (const event of events ?? []) {
    if (event.kind === 'fetch') {
      if (lastCheckAt === null || event.startedAt > lastCheckAt) lastCheckAt = event.startedAt;
      if (event.ok) {
        if (lastSuccessAt === null || event.at > lastSuccessAt) lastSuccessAt = event.at;
        // A newer success means the earlier failure is no longer "last error".
        if (lastErrorAt !== null && event.at > lastErrorAt) {
          lastErrorAt = null;
          lastErrorReason = null;
        }
      } else if (lastErrorAt === null || event.at >= lastErrorAt) {
        lastErrorAt = event.at;
        lastErrorReason = event.reason ?? null;
      }
    } else {
      otpWaitActive = event.active;
      otpWaitStartedAt = event.active ? event.at : null;
    }
  }

  return {
    lastCheckAt,
    lastSuccessAt,
    lastErrorAt,
    lastErrorReason,
    otpWaitActive,
    otpWaitStartedAt,
  };
}
