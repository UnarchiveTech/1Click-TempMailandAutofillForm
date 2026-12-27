import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import {
  isProfilePictureTooLarge,
  MAX_PROFILE_PICTURE_FILE_BYTES,
} from '@/utils/identity/profile-picture.js';
import {
  clampProfilePictureDataUrl,
  pruneFaviconCache,
  runStorageHygiene,
  STORAGE_CAPS,
} from '@/utils/storage/storage-hygiene.js';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});

const store: Record<string, unknown> = {};
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (keys?: string | string[] | null) => {
          if (keys === null || keys === undefined) return { ...store };
          const arr = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          for (const k of arr) if (k in store) out[k] = store[k];
          return out;
        },
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        },
        remove: async (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
        },
      },
    },
  },
}));

// storage-hygiene imports storage-keys.ts helpers that read the bare global.
Object.assign(globalThis, { browser: (await import('wxt/browser')).browser });

describe('storage-hygiene', () => {
  test('profile picture size cap', () => {
    const ok = `data:image/png;base64,${'a'.repeat(100)}`;
    const big = `data:image/png;base64,${'a'.repeat(STORAGE_CAPS.maxProfilePictureChars + 10)}`;
    expect(clampProfilePictureDataUrl(ok)).toBe(ok);
    expect(clampProfilePictureDataUrl(big)).toBeNull();
  });

  test('cleanup preserves a picture at the editor upload limit', async () => {
    const picture = `data:image/png;base64,${'a'.repeat(4 * Math.ceil(MAX_PROFILE_PICTURE_FILE_BYTES / 3))}`;
    expect(isProfilePictureTooLarge(picture)).toBe(false);
    expect(clampProfilePictureDataUrl(picture)).toBe(picture);
    store.identities = [{ id: 'profile', profilePicture: picture }];
    await runStorageHygiene();
    expect((store.identities as Array<{ profilePicture: string }>)[0]?.profilePicture).toBe(
      picture
    );
  });
});

describe('pruneFaviconCache', () => {
  test('keeps the NEWEST entries by timestamp (mirrors the module LRU)', () => {
    const cache: Record<string, unknown> = {};
    for (let i = 0; i < 10; i++) {
      cache[`d${i}.example`] = { timestamp: i + 1 };
    }
    const pruned = pruneFaviconCache(cache, 5);
    expect(Object.keys(pruned).sort()).toEqual([
      'd5.example',
      'd6.example',
      'd7.example',
      'd8.example',
      'd9.example',
    ]);
  });

  test('entries without a usable timestamp sort last (evicted first)', () => {
    const cache = {
      'fresh.example': { timestamp: Date.now() },
      'old.example': {},
      'bad.example': { timestamp: 'nope' },
    };
    const pruned = pruneFaviconCache(cache, 1);
    expect(Object.keys(pruned)).toEqual(['fresh.example']);
  });

  test('under the cap the object is returned unchanged', () => {
    const cache = { 'a.example': { timestamp: 1 } };
    expect(pruneFaviconCache(cache, 5)).toBe(cache);
  });
});

describe('runStorageHygiene - favicon cache caps', () => {
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
  });

  test('regression: the REAL favicon caches are capped (the old pass pruned a key nothing writes)', () => {
    const successCache: Record<string, unknown> = {};
    const errorCache: Record<string, unknown> = {};
    for (let i = 0; i < STORAGE_CAPS.maxFavicons + 10; i++) {
      successCache[`s${i}.example`] = { timestamp: Date.now() + i };
      errorCache[`e${i}.example`] = { timestamp: Date.now() + i };
    }
    store.favicon_success_cache = successCache;
    store.favicon_error_cache = errorCache;

    const result = runStorageHygiene();

    return result.then(({ faviconsPruned }) => {
      expect(faviconsPruned).toBe(true);
      const nextSuccess = store.favicon_success_cache as Record<string, unknown>;
      const nextError = store.favicon_error_cache as Record<string, unknown>;
      expect(Object.keys(nextSuccess)).toHaveLength(STORAGE_CAPS.maxFavicons);
      expect(Object.keys(nextError)).toHaveLength(STORAGE_CAPS.maxFavicons);
      // Newest kept, oldest evicted.
      expect(nextSuccess[`s${STORAGE_CAPS.maxFavicons + 9}.example`]).toBeDefined();
      expect(nextSuccess['s0.example']).toBeUndefined();
    });
  });

  test('under the cap nothing is written', async () => {
    store.favicon_success_cache = { 'a.example': { timestamp: 1 } };
    store.favicon_error_cache = { 'b.example': { timestamp: 1 } };

    const { faviconsPruned } = await runStorageHygiene();
    expect(faviconsPruned).toBe(false);
    expect(Object.keys(store.favicon_success_cache as object)).toEqual(['a.example']);
  });
});

test('periodic hygiene keeps retained mail above the former count and size limits', async () => {
  for (const key of Object.keys(store)) delete store[key];
  const now = Date.now();
  const messages = Array.from({ length: 101 }, (_, index) => ({
    id: String(index),
    received_at: now - index * 30 * 60 * 1000,
    body_plain: 'Retained message '.repeat(3000),
  }));
  const keys = Array.from({ length: 81 }, (_, index) => `inbox-${index}`);
  store.emailStorageAddressIndex = Object.fromEntries(keys.map((id) => [id, `${id}@example.com`]));
  for (const id of keys) store[`storedEmailsByAddress_${id}`] = [messages[0]];
  store['storedEmailsByAddress_inbox-0'] = messages;
  const backup = messages.map((message) => ({ ...message, archived_at: now }));
  store['archivedEmailsByAddress_inbox-0'] = backup;
  expect((await runStorageHygiene()).emailsPruned).toBe(false);
  expect(store['storedEmailsByAddress_inbox-0']).toEqual(messages);
  expect(store['storedEmailsByAddress_inbox-80']).toEqual([messages[0]]);
  expect(store['archivedEmailsByAddress_inbox-0']).toEqual(backup);
});

test('the replace-import undo snapshot expires', async () => {
  store.pendingImportUndo = { capturedAt: Date.now() };
  await runStorageHygiene();
  expect(store.pendingImportUndo).toBeDefined();
  store.pendingImportUndo = { capturedAt: Date.now() - 25 * 60 * 60 * 1000 };
  await runStorageHygiene();
  expect(store.pendingImportUndo).toBeUndefined();
});
