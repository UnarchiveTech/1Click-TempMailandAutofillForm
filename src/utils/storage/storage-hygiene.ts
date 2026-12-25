/**
 * Storage hygiene for orphaned mailbox records, favicon caches, and identity avatars.
 * Runs best-effort on periodic cleanup; safe to call from background or UI.
 */

import { browser } from 'wxt/browser';
import { MAX_PROFILE_PICTURE_DATA_URL_CHARS } from '@/utils/identity/profile-picture.js';
import { logDebug } from '@/utils/logger.js';
import { removeOrphanedEmailStorageBags } from '@/utils/storage/storage-keys.js';
import { withAddressLock, withLock } from '../mutex.js';
import { IMPORT_UNDO_KEY } from './storage-snapshot.js';
import { removeWithRetry, writeWithRetry } from './storage-write.js';

/** How long a replace-import undo snapshot is kept. */
export const IMPORT_UNDO_TTL_MS = 24 * 60 * 60 * 1000;

export const STORAGE_CAPS = {
  /** Max favicon cache entries */
  maxFavicons: 120,
  /** Encoded counterpart of the identity editor's 500 KiB upload allowance. */
  maxProfilePictureChars: MAX_PROFILE_PICTURE_DATA_URL_CHARS,
} as const;

export function clampProfilePictureDataUrl(dataUrl: string | null | undefined): string | null {
  if (!dataUrl) return null;
  if (dataUrl.length <= STORAGE_CAPS.maxProfilePictureChars) return dataUrl;
  return null; // reject oversized - caller should show error
}

export function isProfilePictureTooLarge(dataUrl: string | null | undefined): boolean {
  return !!dataUrl && dataUrl.length > STORAGE_CAPS.maxProfilePictureChars;
}

/**
 * Cap a favicon cache object (success or error cache), keeping the NEWEST
 * entries by timestamp. Both caches carry `{ timestamp }` entries; eviction
 * mirrors the favicon module's own LRU (oldest timestamp dropped first) so
 * hygiene and live writes agree on who survives. Keys without a usable
 * timestamp sort last.
 */
export function pruneFaviconCache(
  cache: Record<string, unknown>,
  max: number = STORAGE_CAPS.maxFavicons
): Record<string, unknown> {
  const entries = Object.entries(cache || {});
  if (entries.length <= max) return cache || {};
  const timestampOf = (entry: unknown): number => {
    const ts = (entry as { timestamp?: unknown } | null)?.timestamp;
    return typeof ts === 'number' ? ts : 0;
  };
  const sorted = entries.sort((a, b) => timestampOf(b[1]) - timestampOf(a[1]));
  const next: Record<string, unknown> = {};
  for (const [k, v] of sorted.slice(0, max)) {
    next[k] = v;
  }
  return next;
}

/**
 * The replace-import undo holds a full copy of the replaced mail and addresses,
 * so it must not outlive the point where anyone would still undo.
 */
async function dropExpiredImportUndo(): Promise<void> {
  const snapshot = (await browser.storage.local.get([IMPORT_UNDO_KEY]))[IMPORT_UNDO_KEY] as
    | { capturedAt?: number }
    | undefined;
  if (snapshot && !(Date.now() - (snapshot.capturedAt ?? 0) < IMPORT_UNDO_TTL_MS)) {
    await removeWithRetry(IMPORT_UNDO_KEY);
  }
}

/**
 * Run full hygiene pass on browser.storage.local.
 */
export async function runStorageHygiene(): Promise<{
  emailsPruned: boolean;
  faviconsPruned: boolean;
  avatarsStripped: number;
}> {
  let emailsPruned = false;
  let faviconsPruned = false;
  let avatarsStripped = 0;
  let orphanedBagsRemoved = 0;

  try {
    // The favicon module stores its caches under `favicon_success_cache` /
    // `favicon_error_cache` (FAVICON_CACHE_KEY / FAVICON_ERROR_CACHE_KEY);
    // a historical pass pruned a `faviconCache` key nothing writes, so the
    // cap never fired. Both real caches are capped here as a storage-level
    // backstop behind the module's own LRU/expiry.
    const base = (await browser.storage.local.get([
      'favicon_success_cache',
      'favicon_error_cache',
    ])) as {
      favicon_success_cache?: Record<string, unknown>;
      favicon_error_cache?: Record<string, unknown>;
    };
    try {
      orphanedBagsRemoved = await removeOrphanedEmailStorageBags();
      if (orphanedBagsRemoved > 0) emailsPruned = true;
    } catch (error) {
      logDebug(`storage hygiene orphan-bag sweep failed: ${String(error)}`);
    }

    const patch: Record<string, unknown> = {};
    if (
      base.favicon_success_cache &&
      Object.keys(base.favicon_success_cache).length > STORAGE_CAPS.maxFavicons
    ) {
      patch.favicon_success_cache = pruneFaviconCache(base.favicon_success_cache);
      faviconsPruned = true;
    }
    // The error cache has NO module-side LRU (only 24h expiry on read), so a
    // write-only-then-abandoned domain persisted forever - this cap is its
    // only size bound.
    if (
      base.favicon_error_cache &&
      Object.keys(base.favicon_error_cache).length > STORAGE_CAPS.maxFavicons
    ) {
      patch.favicon_error_cache = pruneFaviconCache(base.favicon_error_cache);
      faviconsPruned = true;
    }

    // Read and write under the identity lock: an edit made during the sweep
    // above must not be overwritten.
    await withLock('identities_lock', async () => {
      const { identities } = await browser.storage.local.get(['identities']);
      if (!Array.isArray(identities)) return;
      const next = identities.map((id: Record<string, unknown>) => {
        const pic = id.profilePicture;
        if (typeof pic === 'string' && pic.length > STORAGE_CAPS.maxProfilePictureChars) {
          avatarsStripped += 1;
          return { ...id, profilePicture: null };
        }
        return id;
      });
      if (avatarsStripped > 0) await writeWithRetry({ identities: next });
    });

    await withAddressLock(dropExpiredImportUndo);

    if (
      Object.keys(patch).length > 0 ||
      avatarsStripped > 0 ||
      orphanedBagsRemoved > 0 ||
      emailsPruned
    ) {
      if (Object.keys(patch).length > 0) await writeWithRetry(patch);
      logDebug(
        `storage hygiene: emails=${emailsPruned} orphanBags=${orphanedBagsRemoved} favicons=${faviconsPruned} avatars=${avatarsStripped}`
      );
    }
  } catch (e) {
    logDebug(`storage hygiene failed: ${String(e)}`);
  }

  return { emailsPruned, faviconsPruned, avatarsStripped };
}
