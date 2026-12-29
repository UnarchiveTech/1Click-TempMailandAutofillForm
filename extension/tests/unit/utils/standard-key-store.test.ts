import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});

const KEY = '1click_master_encryption_key';
const CONFIG = 'vault_security_config';
let local: Record<string, unknown> = {};
const session: Record<string, unknown> = {};

const area = (data: () => Record<string, unknown>) => ({
  get: async (keys: string | string[]) =>
    Object.fromEntries(
      (Array.isArray(keys) ? keys : [keys]).filter((k) => k in data()).map((k) => [k, data()[k]])
    ),
  set: async (items: Record<string, unknown>) => {
    Object.assign(data(), items);
  },
  remove: async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete data()[key];
  },
});

mock.module('wxt/browser', () => ({
  browser: {
    storage: { local: area(() => local), session: area(() => session) },
    runtime: { id: 'test-extension' },
  },
}));

/** Just enough IndexedDB for one object store of strings. */
let database = new Map<string, unknown>();
let databaseBroken = false;
const later = (action: () => void) => setTimeout(action, 0);
const fakeIndexedDb = {
  open: () => {
    const opening: Record<string, unknown> = { error: new Error('unavailable') };
    later(() => {
      if (databaseBroken) return (opening.onerror as () => void)();
      opening.result = {
        close: () => {},
        transaction: () => {
          const transaction: Record<string, unknown> = {};
          const done = (result?: unknown) => {
            later(() => (transaction.oncomplete as () => void)());
            return { result };
          };
          transaction.objectStore = () => ({
            get: (key: string) => done(database.get(key)),
            put: (value: unknown, key: string) => done(void database.set(key, value)),
            delete: (key: string) => done(void database.delete(key)),
          });
          return transaction;
        },
      };
      return (opening.onsuccess as () => void)();
    });
    return opening;
  },
};

const originalIndexedDb = globalThis.indexedDB;
const originalLocation = globalThis.location;
function runOn(protocol: string) {
  Object.defineProperty(globalThis, 'location', { value: { protocol }, configurable: true });
}
globalThis.indexedDB = fakeIndexedDb as unknown as IDBFactory;
afterAll(() => {
  globalThis.indexedDB = originalIndexedDb;
  Object.defineProperty(globalThis, 'location', { value: originalLocation, configurable: true });
});

const { dropStandardKey, readStandardKey, STANDARD_KEY_MOVED, syncStandardKey } =
  await import('@/utils/security/standard-key-store.js');
const { clearCachedMasterKey, decrypt, encrypt } = await import('@/utils/security/crypto.js');

beforeEach(() => {
  local = {};
  database = new Map();
  databaseBroken = false;
  clearCachedMasterKey();
  runOn('moz-extension:');
});

describe('standard key on Firefox', () => {
  test('leaves storage.local and still decrypts what it encrypted', async () => {
    const secret = await encrypt('secret');
    expect(local[KEY]).toBeString();

    await syncStandardKey(KEY, CONFIG);
    clearCachedMasterKey();

    expect(local).not.toHaveProperty(KEY);
    expect(local[STANDARD_KEY_MOVED]).toBe(true);
    expect(await decrypt(secret)).toBe('secret');
    // Reading it back must not put it where content scripts can see it again.
    expect(local).not.toHaveProperty(KEY);
  });

  test('a newly committed key replaces the moved one', async () => {
    local[KEY] = 'old';
    await syncStandardKey(KEY, CONFIG);
    local[KEY] = 'new';
    expect(await readStandardKey(KEY)).toBe('new');
    await syncStandardKey(KEY, CONFIG);
    expect(await readStandardKey(KEY)).toBe('new');
  });

  test('a lost database is an error, never a replacement key', async () => {
    await encrypt('secret');
    await syncStandardKey(KEY, CONFIG);
    database.clear();
    clearCachedMasterKey();

    await expect(encrypt('another')).rejects.toThrow();
    expect(local).not.toHaveProperty(KEY);
  });

  test('a web page context cannot mint a key over a moved one', async () => {
    local[KEY] = 'raw';
    await syncStandardKey(KEY, CONFIG);
    runOn('https:');

    await expect(readStandardKey(KEY)).rejects.toThrow();
  });

  test('keeps the key where it is when the database cannot be used', async () => {
    databaseBroken = true;
    local[KEY] = 'kept';
    await expect(syncStandardKey(KEY, CONFIG)).rejects.toThrow();
    expect(await readStandardKey(KEY)).toBe('kept');
  });

  test('a protected vault leaves no raw key behind', async () => {
    local[KEY] = 'raw';
    await syncStandardKey(KEY, CONFIG);
    local[CONFIG] = { mode: 'password' };
    await syncStandardKey(KEY, CONFIG);
    expect(database.size).toBe(0);
    expect(local).not.toHaveProperty(STANDARD_KEY_MOVED);
  });

  test('a reset forgets the key', async () => {
    local[KEY] = 'raw';
    await syncStandardKey(KEY, CONFIG);
    await dropStandardKey();
    expect(await readStandardKey(KEY)).toBe('');
  });
});

describe('standard key elsewhere', () => {
  for (const protocol of ['chrome-extension:', 'safari-web-extension:']) {
    test(`stays in storage.local (${protocol})`, async () => {
      runOn(protocol);
      local[KEY] = 'raw';
      await syncStandardKey(KEY, CONFIG);
      expect(local[KEY]).toBe('raw');
      expect(database.size).toBe(0);
    });
  }
});
