import { writeAutomationStorage } from '@/features/automation/rule-storage.js';
import { withAddressLock, withLock } from '@/utils/mutex.js';
import {
  commitMailboxPatch,
  readMailboxBags,
  removeMailboxBags,
} from '@/utils/storage/mailbox-record-storage.js';
import type { EmailStorageMetadata } from '@/utils/storage/storage-keys.js';
import {
  archivedEmailsByAddressKey,
  asEmailBag,
  EMAIL_STORAGE_SCHEMA_VERSION,
  getEmailMaps,
  getEmailStorageMetadata,
  isBooleanRecord,
  recomputeEmailStorageMetadata,
  resolveBagKey,
  setLogicalEmailMapsUnlockedForLockedCaller,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import { removeAreaOf, removeWithRetry, writeWithRetry } from '@/utils/storage/storage-write.js';
import { isUndoCurrent, markAddressMutation } from '@/utils/storage/undo-generation.js';
import type { Address, Email } from '@/utils/types.js';

export interface StorageSnapshot {
  demoModeSession_v1?: string;
  addresses?: Address[];
  storedEmails?: Record<string, Email[]>;
  archivedEmails?: Record<string, Email[]>;
  readEmails?: Record<string, boolean>;
  starredEmails?: string[];
  seenEmailIds?: Record<string, string[]>;
  lastMessageTimestamps?: Record<string, number>;
}

export const SNAPSHOT_KEYS = [
  'demoModeSession_v1',
  'addresses',
  'readEmails',
  'starredEmails',
  'seenEmailIds',
  'lastMessageTimestamps',
] as const;

// ──────────────────────────────────────────────────────────────────────────────
// Replace-mode import undo
// ─────────────────────────────────────────────────────────────────────────────
// A REPLACE import rebuilds `emailStorageAddressIndex` from ONLY the imported
// addresses and permanently drops (a) the index entries and (b) the ID-keyed
// stored/archived bags of every mailbox that left the index - including
// evicted archived-address-overflow mailboxes, whose Offline Saved mail
// becomes unreachable afterwards when `persistImportedEmailBags` prunes their
// orphan bag keys. This captures the exact pre-import surface so the UI can
// offer a true one-shot undo (the delete-undo in this file cannot help: it
// restores live-list addresses + logical maps only, and the import even owed
// those bags gone at the physical-key level).

export interface ImportUndoSnapshot {
  capturedAt: number;
  addresses?: Address[];
  activeAddressId?: string;
  emailStorageAddressIndex?: Record<string, string>;
  archivedAddressOverflow?: Address[];
  /** Self-contained ID-keyed mail; legacy arrays retain their raw values. */
  storedEmailsById?: Record<string, unknown>;
  /** Archived mail is self-contained too, independent of record-key cleanup. */
  archivedEmailsById?: Record<string, unknown>;
  /** Raw per-address metadata map, pre-import (badge fast-path counts). */
  emailStorageMetadata?: Record<string, EmailStorageMetadata>;
  /**
   * Pre-import values of the other storage keys the import wrote (identities,
   * logins, rules, settings). `null` marks a key that did not exist.
   */
  storageBefore?: Record<string, unknown>;
  /** The import wrote no inboxes, so the mail surface must not be touched. */
  mailUntouched?: boolean;
  /** Identity of each record row the import wrote, to tell newer rows apart. */
  importedKeys?: Record<string, string[]>;
}

/** Stores that signups and edits append to while an Undo is still on offer. */
export const APPENDABLE_STORES = ['identities', 'loginInfo', 'emailHistory'] as const;

export function importRecordKey(store: string, row: unknown): string {
  const record = (row ?? {}) as Record<string, unknown>;
  const part = (value: unknown) =>
    String(value ?? '')
      .trim()
      .toLowerCase();
  if (store === 'identities') return String(record.id ?? '');
  if (store === 'emailHistory') return part(record.email);
  return `${part(record.domain)}|${part(record.email ?? record.username)}`;
}

/** The pre-import rows plus any row added after the import wrote its own. */
function withLaterRows(store: string, before: unknown, current: unknown, imported: string[]) {
  const previous = Array.isArray(before) ? before : [];
  const known = new Set([...imported, ...previous.map((row) => importRecordKey(store, row))]);
  const later = Array.isArray(current)
    ? current.filter((row) => !known.has(importRecordKey(store, row)))
    : [];
  return later.length ? [...previous, ...later] : before;
}

/** Storage key holding the most recent replace-import undo snapshot. */
export const IMPORT_UNDO_KEY = 'pendingImportUndo';

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAddressArray(value: unknown): value is Address[] {
  return Array.isArray(value);
}

/**
 * Capture the pre-import state a replace-mode address import can destroy.
 * Legacy bag arrays are copied raw; record manifests expand into complete
 * arrays so later body-record cleanup cannot invalidate undo. The IDs cover BOTH
 * live mailboxes and evicted archived-overflow mailboxes (overflow ids keep
 * their index entries), so overflow mail is captured too.
 */
export async function captureImportUndoSnapshot(ext: Browser): Promise<ImportUndoSnapshot> {
  return withLock('emails_storage_lock', () => captureImportUndoSnapshotUnlocked(ext));
}

async function captureImportUndoSnapshotUnlocked(ext: Browser): Promise<ImportUndoSnapshot> {
  const result = (await ext.storage.local.get([
    'addresses',
    'activeAddressId',
    'emailStorageAddressIndex',
    'archivedAddressOverflow',
    'emailStorageMetadata',
  ])) as Record<string, unknown>;

  let storedEmailsById: Record<string, unknown> | undefined;
  let archivedEmailsById: Record<string, unknown> | undefined;
  const index = isStringRecord(result.emailStorageAddressIndex)
    ? result.emailStorageAddressIndex
    : undefined;
  if (index) {
    const ids = Object.keys(index);
    if (ids.length > 0) {
      const bagKeys = ids.flatMap((id) => [
        storedEmailsByAddressKey(id),
        archivedEmailsByAddressKey(id),
      ]);
      const bags = (await ext.storage.local.get(bagKeys)) as Record<string, unknown>;
      const expanded = await readMailboxBags(ext.storage.local, bagKeys, bags);
      storedEmailsById = {};
      archivedEmailsById = {};
      for (const id of ids) {
        const storedKey = storedEmailsByAddressKey(id);
        const archivedKey = archivedEmailsByAddressKey(id);
        if (storedKey in bags)
          storedEmailsById[id] = Array.isArray(bags[storedKey])
            ? bags[storedKey]
            : expanded[storedKey];
        if (archivedKey in bags)
          archivedEmailsById[id] = Array.isArray(bags[archivedKey])
            ? bags[archivedKey]
            : expanded[archivedKey];
      }
    }
  }

  return {
    capturedAt: Date.now(),
    addresses: isAddressArray(result.addresses) ? result.addresses : undefined,
    activeAddressId:
      typeof result.activeAddressId === 'string' ? result.activeAddressId : undefined,
    emailStorageAddressIndex: index,
    archivedAddressOverflow: isAddressArray(result.archivedAddressOverflow)
      ? result.archivedAddressOverflow
      : undefined,
    storedEmailsById,
    archivedEmailsById,
    emailStorageMetadata:
      result.emailStorageMetadata && typeof result.emailStorageMetadata === 'object'
        ? { ...(result.emailStorageMetadata as Record<string, EmailStorageMetadata>) }
        : undefined,
  };
}

/**
 * Restore a replace-import undo snapshot: addresses, active selection, the
 * full address index (re-linking live AND overflow bags), the overflow list,
 * and every captured ID-keyed bag. Also does the reverse of the import's
 * orphan sweep - bag keys for ids that the import ADDED (not in the snapshot
 * index) are removed so the undo is exact, not just additive.
 */
export async function restoreImportUndoSnapshot(
  ext: Browser,
  snapshot: ImportUndoSnapshot
): Promise<void> {
  await withAddressLock(() =>
    withLock('login_info_lock', () =>
      withLock('identities_lock', () => restoreImportUndoSnapshotLocked(ext, snapshot))
    )
  );
}

async function restoreImportUndoSnapshotLocked(
  ext: Browser,
  snapshot: ImportUndoSnapshot
): Promise<void> {
  if (snapshot.storageBefore) {
    const patch: Record<string, unknown> = {};
    const absent: string[] = [];
    const current = await ext.storage.local.get([...APPENDABLE_STORES]);
    for (const [key, before] of Object.entries(snapshot.storageBefore)) {
      const imported = snapshot.importedKeys?.[key];
      const value = imported ? withLaterRows(key, before, current[key], imported) : before;
      if (value !== null) patch[key] = value;
      // Rule lists share one record, so an empty list is how they are removed.
      else if (['mailboxRules', 'siteRules', 'addressTagRules'].includes(key)) patch[key] = [];
      else absent.push(key);
    }
    if (Object.keys(patch).length) await writeAutomationStorage(patch, ext.storage.local);
    if (absent.length) await removeWithRetry(absent, removeAreaOf(ext));
  }
  if (snapshot.mailUntouched) return;
  await withLock('emails_storage_lock', async () => {
    const rawIndex = (await ext.storage.local.get(['emailStorageAddressIndex']))
      .emailStorageAddressIndex;
    const snapshotIndex = isStringRecord(snapshot.emailStorageAddressIndex)
      ? snapshot.emailStorageAddressIndex
      : {};
    const snapshotIds = new Set(Object.keys(snapshotIndex));
    if (isStringRecord(rawIndex)) {
      const extraIds = Object.keys(rawIndex).filter((id) => !snapshotIds.has(id));
      if (extraIds.length > 0) {
        const extraKeys = extraIds.flatMap((id) => [
          storedEmailsByAddressKey(id),
          archivedEmailsByAddressKey(id),
        ]);
        // Retried like every other write in this restore. This is the one
        // sweep the import relies on to drop the bag bytes it ADDED, and the
        // undo is single-shot (the snapshot is consumed), so nothing revisits
        // these keys later - a transient failure here would leave them behind
        // permanently.
        await removeMailboxBags(ext.storage.local, extraKeys);
      }
    }

    const patch: Record<string, unknown> = {};
    if (snapshot.addresses !== undefined) patch.addresses = snapshot.addresses;
    if (snapshot.activeAddressId !== undefined) patch.activeAddressId = snapshot.activeAddressId;
    if (snapshot.emailStorageAddressIndex !== undefined)
      patch.emailStorageAddressIndex = snapshot.emailStorageAddressIndex;
    if (snapshot.archivedAddressOverflow !== undefined)
      patch.archivedAddressOverflow = snapshot.archivedAddressOverflow;

    const bagPatch: Record<string, unknown> = {};
    for (const [id, bag] of Object.entries(snapshot.storedEmailsById || {})) {
      bagPatch[storedEmailsByAddressKey(id)] = bag;
    }
    for (const [id, bag] of Object.entries(snapshot.archivedEmailsById || {})) {
      bagPatch[archivedEmailsByAddressKey(id)] = bag;
    }
    // A captured absent side means empty, not "keep mail added by import".
    // Older snapshots without a side-map retain their former compatibility.
    for (const id of snapshotIds) {
      const stored = storedEmailsByAddressKey(id);
      const archived = archivedEmailsByAddressKey(id);
      if (snapshot.storedEmailsById !== undefined && !(stored in bagPatch)) bagPatch[stored] = [];
      if (snapshot.archivedEmailsById !== undefined && !(archived in bagPatch))
        bagPatch[archived] = [];
    }
    if (Object.keys(bagPatch).length)
      patch.emailStorageSchemaVersion = EMAIL_STORAGE_SCHEMA_VERSION;
    if (snapshot.emailStorageMetadata !== undefined) {
      // Byte-faithful metadata restore: the captured map IS the pre-import
      // state, so the badge fast path returns to exactly what it was before
      // the import - no recomputation. Only prune defensive stragglers for
      // ids this undo removed (the captured map is pre-import, so there
      // should be none).
      const metadata = { ...snapshot.emailStorageMetadata };
      for (const id of Object.keys(metadata)) {
        if (!snapshotIds.has(id)) delete metadata[id];
      }
      patch.emailStorageMetadata = metadata;
    }
    if (Object.keys(patch).length > 0 || Object.keys(bagPatch).length > 0)
      await commitMailboxPatch(ext.storage.local, { ...patch, ...bagPatch });

    if (snapshot.emailStorageMetadata === undefined) {
      // Older snapshots (captured before the metadata field existed) fall
      // back to recomputing from the RESTORED physical surface so the badge
      // fast path still converges instead of keeping post-import counts or
      // phantom entries for ids the import added.
      const snapshotBagKeys = [...snapshotIds].flatMap((id) => [
        storedEmailsByAddressKey(id),
        archivedEmailsByAddressKey(id),
      ]);
      const [metadata, bags, readResult] = await Promise.all([
        getEmailStorageMetadata(),
        snapshotBagKeys.length > 0
          ? readMailboxBags(ext.storage.local, snapshotBagKeys)
          : Promise.resolve({}),
        ext.storage.local.get(['readEmails']),
      ]);
      const readEmails = isBooleanRecord(readResult.readEmails) ? readResult.readEmails : {};
      for (const [id, address] of Object.entries(snapshotIndex)) {
        const storedBag = asEmailBag(bags[storedEmailsByAddressKey(id)]);
        const archivedBag = asEmailBag(bags[archivedEmailsByAddressKey(id)]);
        if (storedBag.length === 0 && archivedBag.length === 0) {
          // Both bags are gone - the entry is dead weight for the badge fast
          // path, so prune it (absent entry = zero unread contribution).
          delete metadata[id];
          continue;
        }
        metadata[id] = recomputeEmailStorageMetadata(
          metadata[id],
          storedBag,
          archivedBag,
          readEmails,
          address
        );
      }
      // Metadata for ids the import added and this undo removed is
      // unreachable dead weight - prune it (mirrors the extra-key sweep).
      for (const id of Object.keys(metadata)) {
        if (!snapshotIds.has(id)) delete metadata[id];
      }
      await writeWithRetry({ emailStorageMetadata: metadata }, { area: ext.storage.local });
    }
  });
}

/**
 * Restore the most recent replace-import undo snapshot (single-shot: the
 * stored snapshot is consumed). Returns true when an undo was available.
 */
export async function restoreImportUndo(ext: Browser, expectedRevision?: string): Promise<boolean> {
  return withAddressLock(async () => {
    if (
      expectedRevision !== undefined &&
      !(await isUndoCurrent(expectedRevision, ext.storage.local))
    )
      return false;
    const res = (await ext.storage.local.get([IMPORT_UNDO_KEY])) as {
      [IMPORT_UNDO_KEY]?: ImportUndoSnapshot;
    };
    const snapshot = res[IMPORT_UNDO_KEY];
    if (!snapshot || typeof snapshot !== 'object' || snapshot.capturedAt === undefined)
      return false;
    await restoreImportUndoSnapshotLocked(ext, snapshot);
    await removeWithRetry(IMPORT_UNDO_KEY, removeAreaOf(ext));
    // The restore LANDED - it rebuilt the whole address/mail surface. Mark it so
    // any undo (a delete-undo, another import's) offered before this restore ran
    // cannot clobber the just-restored state with its own older snapshot.
    await markAddressMutation(ext.storage.local);
    return true;
  });
}

export interface SnapshotCaptureOptions {
  /**
   * Pre-read `readEmails` map to filter when `addresses` narrows the capture.
   * Pass the map the delete already read instead of making snapshot capture
   * read the whole account's read state again. `null` means this delete path
   * leaves read-state keys untouched, so the snapshot carries none.
   */
  readEmails?: Record<string, boolean> | null;
}

export async function captureStorageSnapshot(
  ext: Browser,
  addresses?: readonly Address[],
  options?: SnapshotCaptureOptions
): Promise<StorageSnapshot> {
  return withAddressLock(() => captureStorageSnapshotForLockedCaller(ext, addresses, options));
}

/**
 * Caller owns the address lock; mailbox writers should also be excluded.
 *
 * Pass `addresses` to capture ONLY those inboxes' bags (the delete-undo path).
 * Reading the whole logical mail surface to discard all but a few mailboxes is
 * the dominant cost of a large-account delete, and its byte volume grows with
 * the account rather than with the delete. Omitting the argument keeps the
 * original live-list behavior.
 */
export async function captureStorageSnapshotForLockedCaller(
  ext: Browser,
  addresses?: readonly Address[],
  options?: SnapshotCaptureOptions
): Promise<StorageSnapshot> {
  // A targeted capture does not read the whole-account read-state map up
  // front: it filters the map the caller already has, or skips it entirely.
  const keys = addresses ? SNAPSHOT_KEYS.filter((key) => key !== 'readEmails') : SNAPSHOT_KEYS;
  const result = (await ext.storage.local.get([...keys])) as Record<string, unknown>;
  // Only snapshot email bags for addresses in the selected list. Deleted
  // addresses (captured before the delete) are included because they're still
  // in `addresses` at capture time; non-live archived-overflow bags are omitted
  // to keep snapshots bounded.
  const selected = addresses ?? ((result.addresses as Address[] | undefined) || []);
  const liveAddrs = new Set(selected.map((r) => (r.address || '').toLowerCase()).filter(Boolean));
  const storedEmailsFiltered: Record<string, Email[]> = {};
  const archivedEmailsFiltered: Record<string, Email[]> = {};
  let readEmailsFiltered: Record<string, boolean> | undefined;
  if (addresses) {
    const keys = addresses.flatMap((record) => [
      storedEmailsByAddressKey(record.id),
      archivedEmailsByAddressKey(record.id),
    ]);
    const raw = keys.length ? ((await ext.storage.local.get(keys)) as Record<string, unknown>) : {};
    // Record manifests hydrate through ONE batched record read; legacy arrays
    // are already complete, exactly as getEmailMaps would return them.
    const bags = keys.length ? await readMailboxBags(ext.storage.local, keys, raw) : {};
    for (const record of addresses) {
      if (!record.address) continue;
      const storedKey = storedEmailsByAddressKey(record.id);
      const archivedKey = archivedEmailsByAddressKey(record.id);
      storedEmailsFiltered[record.address] = Array.isArray(raw[storedKey])
        ? (raw[storedKey] as Email[])
        : (bags[storedKey] ?? []);
      archivedEmailsFiltered[record.address] = Array.isArray(raw[archivedKey])
        ? (raw[archivedKey] as Email[])
        : (bags[archivedKey] ?? []);
    }
    if (options?.readEmails !== null) {
      let readEmails = options?.readEmails;
      if (!readEmails) {
        const readResult = (await ext.storage.local.get(['readEmails'])) as {
          readEmails?: unknown;
        };
        readEmails = isBooleanRecord(readResult.readEmails) ? readResult.readEmails : {};
      }
      const prefixes = addresses
        .map((record) => `${(record.address || '').toLowerCase()}_`)
        .filter((prefix) => prefix.length > 1);
      readEmailsFiltered = {};
      for (const [key, value] of Object.entries(readEmails)) {
        const lower = key.toLowerCase();
        if (prefixes.some((prefix) => lower.startsWith(prefix))) {
          readEmailsFiltered[key] = value;
        }
      }
    }
  } else {
    const logical = await getEmailMaps();
    for (const [addr, msgs] of Object.entries(logical.storedEmails)) {
      if (liveAddrs.has(addr.toLowerCase())) storedEmailsFiltered[addr] = msgs;
    }
    for (const [addr, msgs] of Object.entries(logical.archivedEmails)) {
      if (liveAddrs.has(addr.toLowerCase())) archivedEmailsFiltered[addr] = msgs;
    }
  }
  return {
    ...(result as unknown as StorageSnapshot),
    ...(readEmailsFiltered ? { readEmails: readEmailsFiltered } : {}),
    storedEmails: storedEmailsFiltered,
    archivedEmails: archivedEmailsFiltered,
  };
}

export async function restoreStorageSnapshot(
  ext: Browser,
  snapshot: StorageSnapshot,
  deletedAddresses: Address[],
  expectedRevision?: string
): Promise<boolean> {
  return withAddressLock(async () => {
    if (
      expectedRevision !== undefined &&
      !(await isUndoCurrent(expectedRevision, ext.storage.local))
    )
      return false;
    if (expectedRevision !== undefined) {
      const session = await ext.storage.local.get(['demoModeSession_v1']);
      if ((session.demoModeSession_v1 ?? null) !== (snapshot.demoModeSession_v1 ?? null))
        return false;
    }
    await restoreStorageSnapshotLocked(ext, snapshot, deletedAddresses);
    await markAddressMutation(ext.storage.local);
    return true;
  });
}

async function restoreStorageSnapshotLocked(
  ext: Browser,
  snapshot: StorageSnapshot,
  deletedAddresses: Address[]
): Promise<void> {
  await withLock('emails_storage_lock', async () => {
    const current = (await ext.storage.local.get([
      'addresses',
      'readEmails',
      'starredEmails',
      'seenEmailIds',
      'lastMessageTimestamps',
    ])) as {
      addresses?: Address[];
      storedEmails?: Record<string, Email[]>;
      archivedEmails?: Record<string, Email[]>;
      readEmails?: Record<string, boolean>;
      starredEmails?: string[];
      seenEmailIds?: Record<string, string[]>;
      lastMessageTimestamps?: Record<string, number>;
    };

    // A record that already owns this mailbox's ADDRESS is newer than the
    // delete being undone: reconnecting, re-creating or backup-restoring that
    // address puts a live record - and a live bag - at the same bag key. The
    // snapshot's bags for that address are the pre-delete mail, so writing them
    // back would replace the new mailbox's messages with the old ones. Such a
    // record is left exactly as the newer operation left it.
    const ownedAddresses = new Set(
      (current.addresses || [])
        .map((existing) => (existing.address || '').toLowerCase())
        .filter(Boolean)
    );
    const restorable = deletedAddresses.filter(
      (record) => !ownedAddresses.has((record.address || '').toLowerCase())
    );
    if (restorable.length === 0) return;

    const restoredAddresses = [...(current.addresses || [])];
    for (const record of restorable) {
      if (!restoredAddresses.some((existing) => existing.id === record.id)) {
        restoredAddresses.push(record);
      }
    }

    const logicalCurrent = await getEmailMaps();
    const storedEmails = logicalCurrent.storedEmails || {};
    const archivedEmails = logicalCurrent.archivedEmails || {};
    const seenEmailIds = current.seenEmailIds || {};
    // Timestamp restores are merged under their own lock at commit time. The
    // email lock protects the mailbox snapshot, but polling side effects update
    // this independent whole-map key under last_message_timestamps_lock.
    const restoredTimestamps: Record<string, number> = {};

    for (const record of restorable) {
      // Case-insensitive key resolution on BOTH sides: find the snapshot bag
      // under its stored casing and write it into the canonical existing key,
      // so a re-cased address never re-creates a duplicate bag on restore.
      const snapStoredKey = resolveBagKey(snapshot.storedEmails || {}, record.address);
      const snapArchivedKey = resolveBagKey(snapshot.archivedEmails || {}, record.address);
      const snapSeenKey = resolveBagKey(snapshot.seenEmailIds || {}, record.address);
      if (snapshot.storedEmails?.[snapStoredKey]) {
        storedEmails[resolveBagKey(storedEmails, record.address)] =
          snapshot.storedEmails[snapStoredKey];
      }
      if (snapshot.archivedEmails?.[snapArchivedKey]) {
        archivedEmails[resolveBagKey(archivedEmails, record.address)] =
          snapshot.archivedEmails[snapArchivedKey];
      }
      if (snapshot.seenEmailIds?.[snapSeenKey]) {
        seenEmailIds[resolveBagKey(seenEmailIds, record.address)] =
          snapshot.seenEmailIds[snapSeenKey];
      }
      if (snapshot.lastMessageTimestamps?.[record.id] !== undefined) {
        restoredTimestamps[record.id] = snapshot.lastMessageTimestamps[record.id];
      }
    }

    // Merge mailbox-scoped state: restore the deleted addresses' snapshot
    // entries WITHOUT clobbering read/star changes that happened in other
    // (non-deleted) addresses between the delete and the undo.
    const readEmails = { ...(current.readEmails || {}) };
    if (snapshot.readEmails) {
      const deletedReadKeys = new Set<string>();
      for (const record of restorable) {
        const prefix = `${record.address}_`.toLowerCase();
        for (const key of Object.keys(snapshot.readEmails)) {
          // Compound read-state keys are address + '_' + email id. Address
          // casing may drift between deletion and undo, so compare the prefix
          // case-insensitively while preserving the original key for restore.
          if (key.toLowerCase().startsWith(prefix)) deletedReadKeys.add(key);
        }
      }
      for (const [k, v] of Object.entries(snapshot.readEmails)) {
        if (deletedReadKeys.has(k)) readEmails[k] = v;
      }
    }
    // Restore stars only for the deleted addresses' emails - never resurrect
    // stars that were intentionally removed on other mailboxes between the
    // delete and the undo. Star keys are compound (`{address}_{emailId}`),
    // so we must match against both the bare id (legacy) and the compound form
    // for the deleted address.
    const deletedEmailIds = new Set<string>();
    for (const record of restorable) {
      const addrLower = (record.address || '').toLowerCase();
      const snapStoredKey2 = resolveBagKey(snapshot.storedEmails || {}, record.address);
      const snapArchivedKey2 = resolveBagKey(snapshot.archivedEmails || {}, record.address);
      for (const email of snapshot.storedEmails?.[snapStoredKey2] || []) {
        if (email?.id) {
          deletedEmailIds.add(email.id);
          if (addrLower) deletedEmailIds.add(`${addrLower}_${email.id}`);
        }
      }
      for (const email of snapshot.archivedEmails?.[snapArchivedKey2] || []) {
        if (email?.id) {
          deletedEmailIds.add(email.id);
          if (addrLower) deletedEmailIds.add(`${addrLower}_${email.id}`);
        }
      }
    }
    const snapshotStarsForDeleted = (snapshot.starredEmails || []).filter((id) =>
      deletedEmailIds.has(id)
    );
    const starredEmails = Array.from(
      new Set([...(current.starredEmails || []), ...snapshotStarsForDeleted])
    );

    await writeWithRetry(
      {
        addresses: restoredAddresses,
        readEmails,
        starredEmails,
        seenEmailIds,
      },
      { area: ext.storage.local }
    );
    await withLock('last_message_timestamps_lock', async () => {
      const latest = (await ext.storage.local.get(['lastMessageTimestamps'])) as {
        lastMessageTimestamps?: Record<string, number>;
      };
      const lastMessageTimestamps = latest.lastMessageTimestamps || {};
      Object.assign(lastMessageTimestamps, restoredTimestamps);
      await writeWithRetry({ lastMessageTimestamps }, { area: ext.storage.local });
    });
    await setLogicalEmailMapsUnlockedForLockedCaller(storedEmails, archivedEmails);
  });
}
