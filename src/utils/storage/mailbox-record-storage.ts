import { StorageReadError } from '@/utils/errors.js';
import { logWarn } from '@/utils/logger.js';
import type { Email } from '@/utils/types.js';
import { isQuotaStorageError, removeWithRetry, writeWithRetry } from './storage-write.js';

export const STORED_EMAILS_BY_ADDRESS_PREFIX = 'storedEmailsByAddress_';
export const ARCHIVED_EMAILS_BY_ADDRESS_PREFIX = 'archivedEmailsByAddress_';
export const EMAIL_RECORD_PREFIX = 'emailRecord_v2_';
const FORMAT = 'email-records-v2';

export interface MailboxStorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set?: (items: Record<string, unknown>) => Promise<void>;
  remove?: (keys: string | string[]) => Promise<void>;
  getKeys?: () => Promise<string[]>;
}

export function isMailboxBagStorageKey(key: string): boolean {
  return (
    key.startsWith(STORED_EMAILS_BY_ADDRESS_PREFIX) ||
    key.startsWith(ARCHIVED_EMAILS_BY_ADDRESS_PREFIX)
  );
}
export function isMailboxRecordKey(key: string): boolean {
  return key.startsWith(EMAIL_RECORD_PREFIX);
}
export function mailboxRecordPrefix(bagKey: string): string {
  return `${EMAIL_RECORD_PREFIX}${encodeURIComponent(bagKey)}_`;
}

/** References cannot escape their owning mailbox or name settings/secrets. */
export function mailboxRecordKeys(bagKey: string, wire: unknown): string[] {
  if (wire == null || Array.isArray(wire)) return [];
  const value = wire as { format?: unknown; keys?: unknown };
  const prefix = mailboxRecordPrefix(bagKey);
  if (
    typeof wire !== 'object' ||
    value.format !== FORMAT ||
    !Array.isArray(value.keys) ||
    !Array.from(value.keys).every(
      (key) =>
        typeof key === 'string' &&
        key.startsWith(prefix) &&
        /^[a-f0-9]{64}$/.test(key.slice(prefix.length))
    )
  )
    throw new StorageReadError(bagKey, { reason: 'invalid-mailbox-manifest' });
  return value.keys as string[];
}

function isEmail(value: unknown): value is Email {
  return !!value && typeof value === 'object' && (value as { id?: unknown }).id !== undefined;
}

// Weak ownership follows the hydrated message. Copy only structural wrappers:
// immutable body strings are referenced, not serialized/copied into the proof.
const recordProofs = new WeakMap<Email, { key: string; snapshot: unknown }>();
function copyEvidence(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 64 || seen.has(value)) throw new TypeError('mailbox-record-shape');
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => copyEvidence(item, seen, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
    throw new TypeError('mailbox-record-shape');
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, copyEvidence(item, seen, depth + 1)])
  );
}
function sameEvidence(value: unknown, snapshot: unknown, depth = 0): boolean {
  if (Object.is(value, snapshot)) return true;
  if (
    !value ||
    !snapshot ||
    typeof value !== 'object' ||
    typeof snapshot !== 'object' ||
    depth > 64
  )
    return false;
  if (Array.isArray(value) !== Array.isArray(snapshot)) return false;
  if (Array.isArray(value) && Array.isArray(snapshot) && value.length !== snapshot.length)
    return false;
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return false;
  const keys = Object.keys(value);
  const oldKeys = Object.keys(snapshot);
  return (
    keys.length === oldKeys.length &&
    keys.every(
      (key, i) =>
        key === oldKeys[i] &&
        sameEvidence(
          (value as Record<string, unknown>)[key],
          (snapshot as Record<string, unknown>)[key],
          depth + 1
        )
    )
  );
}

/** Synchronous projection for an already complete snapshot (including web demo). */
export function mailboxFromSnapshot(
  bagKey: string,
  wire: unknown,
  records: Record<string, unknown>
): Email[] {
  if (wire == null) return [];
  if (Array.isArray(wire)) return wire.filter(isEmail);
  const seen = new Set<string>();
  return mailboxRecordKeys(bagKey, wire).map((key) => {
    const record = records[key];
    if (!isEmail(record)) throw new StorageReadError(bagKey, { reason: 'missing-mailbox-record' });
    const result = seen.has(key) ? structuredClone(record) : record;
    seen.add(key);
    try {
      recordProofs.set(result, { key, snapshot: copyEvidence(result) });
    } catch {
      /* Unusual native object graphs stay readable without proof reuse. */
    }
    return result;
  });
}

/** One manifest read + one batched record read, never one IPC per message.
 * Retry a missing record against current manifests when a concurrent delete
 * retired the version we first read. Never return a partial mailbox.
 */
export async function readMailboxBags(
  area: Pick<MailboxStorageArea, 'get'>,
  keys: string[],
  initial?: Record<string, unknown>
): Promise<Record<string, Email[]>> {
  let wires = initial ?? (await area.get(keys));
  for (let attempt = 0; attempt < 3; attempt++) {
    const refs = [...new Set(keys.flatMap((key) => mailboxRecordKeys(key, wires[key])))];
    const records = refs.length ? await area.get(refs) : {};
    try {
      return Object.fromEntries(
        keys
          .filter((key) => wires[key] !== undefined)
          .map((key) => [key, mailboxFromSnapshot(key, wires[key], records)])
      );
    } catch (error) {
      if (attempt === 2) throw error;
      wires = await area.get(keys);
    }
  }
  throw new StorageReadError('mailboxes');
}

/** Tagged JSON distinguishes undefined, absent fields, -0 and array holes.
 * Unusual non-JSON object graphs use the compatible array path instead of
 * being normalized or discarded during migration.
 */
function contentIdentity(value: unknown, seen = new WeakSet<object>(), depth = 0): string {
  if (depth > 64) throw new TypeError('mailbox-record-depth');
  if (value === null) return 'null';
  if (typeof value === 'undefined') return 'undefined';
  if (typeof value === 'string') return `s${JSON.stringify(value)}`;
  if (typeof value === 'boolean') return `b${value}`;
  if (typeof value === 'number') return `n${Object.is(value, -0) ? '-0' : String(value)}`;
  if (typeof value !== 'object' || seen.has(value)) throw new TypeError('mailbox-record-shape');
  seen.add(value);
  if (Array.isArray(value)) {
    if (
      Object.keys(value).some((key) => !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)
    )
      throw new TypeError('mailbox-record-shape');
    const items = Array.from({ length: value.length }, (_, i) =>
      i in value ? contentIdentity(value[i], seen, depth + 1) : 'hole'
    );
    return `a[${items.join(',')}]`;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
    throw new TypeError('mailbox-record-shape');
  return `o{${Object.entries(value)
    .map(([key, item]) => `${JSON.stringify(key)}:${contentIdentity(item, seen, depth + 1)}`)
    .join(',')}}`;
}

async function recordKey(bagKey: string, value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(contentIdentity(value));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return (
    mailboxRecordPrefix(bagKey) +
    Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  );
}

/** Caller holds the existing emails-storage lock, including staging/cleanup.
 * Staging can leave collectible orphans after interruption, never a manifest
 * that was deliberately published before its records existed. Membership,
 * metadata and coupled markers retain one logical commit point.
 */
export async function commitMailboxPatch(
  area: MailboxStorageArea,
  patch: Record<string, unknown>
): Promise<void> {
  const set = area.set;
  if (!set) throw new TypeError('mailbox-storage-not-writable');
  const writeArea = { set: (items: Record<string, unknown>) => set.call(area, items) };
  const bagKeys = Object.keys(patch).filter(isMailboxBagStorageKey);
  if (!bagKeys.length) return writeWithRetry(patch, { area: writeArea });
  const old = await area.get(bagKeys);
  const oldRefs = [...new Set(bagKeys.flatMap((key) => mailboxRecordKeys(key, old[key])))];
  const needsRecords = bagKeys.some(
    (key) => Array.isArray(patch[key]) && (patch[key] as unknown[]).length > 0
  );
  const oldReferenceSet = new Set(oldRefs);
  const available =
    oldRefs.length && needsRecords
      ? new Set(
          typeof area.getKeys === 'function'
            ? (await area.getKeys()).filter((key) => oldReferenceSet.has(key))
            : Object.keys(await area.get(oldRefs))
        )
      : new Set<string>();
  const commit = { ...patch };
  const retained = new Set<string>();
  try {
    for (const bagKey of bagKeys) {
      const input = patch[bagKey];
      if (!Array.isArray(input) || input.length === 0) {
        const refs = mailboxRecordKeys(bagKey, input);
        if (refs.length) mailboxFromSnapshot(bagKey, input, await area.get(refs));
        for (const ref of refs) retained.add(ref);
        continue;
      }
      const records: Record<string, unknown> = {};
      const refs: string[] = [];
      try {
        // Bound digest/clone work; no unbounded Promise.all over a large archive.
        for (let offset = 0; offset < input.length; offset += 8) {
          const batch = await Promise.all(
            input.slice(offset, offset + 8).map(async (message) => {
              if (!isEmail(message)) throw new TypeError('mailbox-record-shape');
              const proof = recordProofs.get(message);
              if (
                proof?.key.startsWith(mailboxRecordPrefix(bagKey)) &&
                available.has(proof.key) &&
                sameEvidence(message, proof.snapshot)
              )
                return { key: proof.key, snapshot: undefined };
              const snapshot = structuredClone(message);
              return { key: await recordKey(bagKey, snapshot), snapshot };
            })
          );
          for (const { key, snapshot } of batch) {
            refs.push(key);
            if (!available.has(key)) records[key] = snapshot;
          }
        }
      } catch (error) {
        // Preserve native-supported legacy values rather than coercing them.
        logWarn('Mailbox uses compatible array storage', {
          reason: error instanceof Error ? error.message : 'unsupported-value',
        });
        continue;
      }
      const recordKeys = Object.keys(records);
      if (recordKeys.length) {
        try {
          await writeWithRetry(records, { area: writeArea });
        } catch (error) {
          if (!isQuotaStorageError(error)) throw error;
          // Initial migration needs staging headroom. Reclaim only new keys,
          // then keep the original array representation if that cannot fit.
          if (area.remove) await area.remove(recordKeys);
          logWarn('Mailbox record migration deferred because staging exceeded quota');
          continue;
        }
      }
      for (const key of refs) retained.add(key);
      const previous = mailboxRecordKeys(bagKey, old[bagKey]);
      if (
        old[bagKey] &&
        !Array.isArray(old[bagKey]) &&
        previous.length === refs.length &&
        previous.every((key, i) => key === refs[i])
      )
        delete commit[bagKey];
      else commit[bagKey] = { format: FORMAT, keys: refs };
    }
    await writeWithRetry(commit, { area: writeArea });
  } catch (error) {
    // Retain staging on uncertain commit failure: the browser may have
    // persisted a manifest before reporting interruption. Locked GC later
    // decides reachability from the authoritative manifests.
    logWarn('Mailbox commit interrupted; staged records retained for recovery');
    throw error;
  }
  const obsolete = oldRefs.filter((key) => !retained.has(key));
  if (obsolete.length && area.remove) {
    try {
      await area.remove(obsolete);
    } catch (error) {
      logWarn('Mailbox record cleanup deferred after successful commit', error);
    }
  }
}

/** Caller owns the mail lock; tombstones publish removal before body cleanup. */
export async function removeMailboxBags(area: MailboxStorageArea, keys: string[]): Promise<void> {
  if (!keys.length) return;
  await commitMailboxPatch(area, Object.fromEntries(keys.map((key) => [key, []])));
  const remove = area.remove;
  if (remove)
    await removeWithRetry(keys, { area: { remove: (items) => remove.call(area, items) } });
}
