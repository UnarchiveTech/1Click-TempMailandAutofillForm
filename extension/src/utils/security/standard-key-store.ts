/**
 * Where the standard-mode master key rests.
 *
 * Content scripts can read `storage.local` on a browser without
 * `setAccessLevel`, but never the extension's own IndexedDB. On Firefox the key
 * therefore moves there. `storage.local` stays the place every writer commits to,
 * because it saves a new key together with the data encrypted under it; the
 * background moves it out afterwards.
 *
 * Not used on Safari, which is reported to give an extension a new origin on
 * reinstall: its database, and the key in it, would be lost.
 */
import { browser } from 'wxt/browser';
import { logError } from '../logger.js';
import { withLock } from '../mutex.js';
import { removeWithRetry, writeWithRetry } from '../storage/storage-write.js';

const DATABASE = '1click-vault';
const STORE = 'keys';
const RECORD = 'standard';
/** Says the key has left `storage.local`, so a missing one is never replaced. */
export const STANDARD_KEY_MOVED = 'standard_key_moved';
/** Held by every writer that puts a DIFFERENT key in `storage.local`. */
export const STANDARD_KEY_LOCK = 'standard_key_lock';

const usesPrivateStore = () =>
  globalThis.location?.protocol === 'moz-extension:' && typeof indexedDB !== 'undefined';

function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

const readPrivate = async () => {
  const value: unknown = await run('readonly', (store) => store.get(RECORD));
  return typeof value === 'string' ? value : '';
};

/**
 * The stored standard-mode key, or '' when none was ever made. Throws when a
 * moved key cannot be read back, so no caller mints a second one over it.
 */
export async function readStandardKey(keyId: string): Promise<string> {
  const stored = await browser.storage.local.get([keyId, STANDARD_KEY_MOVED]);
  if (typeof stored[keyId] === 'string' && stored[keyId]) return stored[keyId] as string;
  // A content script cannot open the store; "no key" would let it make a new one.
  const key = usesPrivateStore() ? await readPrivate() : '';
  if (!key && stored[STANDARD_KEY_MOVED]) throw new Error('Stored master key is missing');
  return key;
}

/**
 * Put the key where the current protection mode wants it: a standard key into
 * the private store, and no key at all there once the vault is protected.
 */
export async function syncStandardKey(keyId: string, configKey: string): Promise<void> {
  if (!usesPrivateStore()) return;
  await withLock(STANDARD_KEY_LOCK, async () => {
    const stored = await browser.storage.local.get([keyId, configKey]);
    const mode = (stored[configKey] as { mode?: string } | undefined)?.mode;
    if (mode === 'password' || mode === 'biometrics') {
      await forget();
      return;
    }
    const key = stored[keyId];
    if (typeof key !== 'string' || !key) return;
    await run('readwrite', (store) => store.put(key, RECORD));
    if ((await readPrivate()) !== key) throw new Error('Master key was not saved');
    await writeWithRetry({ [STANDARD_KEY_MOVED]: true });
    await removeWithRetry(keyId);
  });
}

async function forget(): Promise<void> {
  await run('readwrite', (store) => store.delete(RECORD));
  await removeWithRetry(STANDARD_KEY_MOVED);
}

/** For a reset: no key may outlive the data it was made for. */
export async function dropStandardKey(): Promise<void> {
  if (!usesPrivateStore()) return;
  await withLock(STANDARD_KEY_LOCK, forget).catch((error) =>
    logError('Could not delete the stored key', error)
  );
}
