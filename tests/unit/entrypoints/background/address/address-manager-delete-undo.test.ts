import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

import type { Address, Email } from '@/utils/types.js';
import { readTestMailbox } from '../../../harness/mailbox-store.js';

// One Bun process: restore the module mocks so later files see the real modules.
afterAll(() => {
  mock.restore();
});

// ── In-memory browser storage, registered before the dynamic imports ────────
const store: Record<string, unknown> = {};
const sessionStore: Record<string, unknown> = {};
// Real storage clones on read and write. Without the clone the flow's local
// maps alias the stored objects, so a delete mutating its own map would also
// rewrite the snapshot it just captured.
const clone = (value: unknown) =>
  value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as unknown);

const fakeBrowser = {
  runtime: { id: 'test-extension' },
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...store };
        const out: Record<string, unknown> = {};
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          if (key in store) out[key] = clone(store[key]);
        }
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(store, clone(items));
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
      },
    },
    session: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...sessionStore };
        const out: Record<string, unknown> = {};
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          if (key in sessionStore) out[key] = sessionStore[key];
        }
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(sessionStore, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete sessionStore[key];
      },
    },
  },
};
mock.module('wxt/browser', () => ({ browser: fakeBrowser }));

const { deleteAddresses } = await import('@/entrypoints/background/address/address-manager.js');
const { archivedEmailsByAddressKey, storedEmailsByAddressKey } = await import(
  '@/utils/storage/storage-keys.js'
);
const { __clearMutexRegistryForTests } = await import('@/utils/mutex.js');
const { restoreStorageSnapshot } = await import('@/utils/storage/storage-snapshot.js');

function liveAddress(id: string, address: string): Address {
  return {
    id,
    address,
    // 'burner' is a bundled provider without a forgetMe operation, so the
    // delete path never constructs an EmailService or reaches the network.
    provider: 'burner',
    accountStatus: 'active',
    expiresAt: Date.now() + 60_000,
    createdAt: Date.now(),
    autoExtend: false,
  } as Address;
}

function seedAddress(record: Address, messageIds: string[]): void {
  store.addresses = [...((store.addresses as Address[]) || []), record];
  const index = (store.emailStorageAddressIndex as Record<string, string>) || {};
  index[record.id] = record.address;
  store.emailStorageAddressIndex = index;
  store[storedEmailsByAddressKey(record.id)] = messageIds.map((id, i) => ({
    id,
    received_at: Date.now() - i,
    subject: `msg-${id}`,
  })) satisfies Email[];
  store[archivedEmailsByAddressKey(record.id)] = [
    { id: `arch-${record.id}`, received_at: Date.now() - 1000, subject: 'old' },
  ] satisfies Email[];
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  for (const key of Object.keys(sessionStore)) delete sessionStore[key];
  __clearMutexRegistryForTests();
});

test('a permanent delete can be undone with its mail and read state intact', async () => {
  const deleted = liveAddress('a1', 'a@test.com');
  const kept = liveAddress('a2', 'b@test.com');
  seedAddress(deleted, ['e1', 'e2']);
  seedAddress(kept, ['e3']);
  store.readEmails = {
    'a@test.com_e1': true,
    'a@test.com_e2': false,
    'b@test.com_e3': true,
  };
  store.seenEmailIds = { 'a@test.com': ['e1', 'e2'], 'b@test.com': ['e3'] };
  store.lastMessageTimestamps = { a1: 100, a2: 200 };
  store.starredEmails = ['a@test.com_e1', 'b@test.com_e3'];

  const result = await deleteAddresses(['a1'], false, true);

  expect(result.results).toEqual([{ addressId: 'a1', success: true }]);
  if (!result.undoSnapshot || !result.undoRevision) throw new Error('missing undo payload');
  expect(result.undoSnapshot.seenEmailIds).toMatchObject({ 'a@test.com': ['e1', 'e2'] });
  // The permanent delete removed the mail, read state, seen ids and timestamp.
  expect(store[storedEmailsByAddressKey('a1')]).toBeUndefined();
  expect(store[archivedEmailsByAddressKey('a1')]).toBeUndefined();
  expect(store.readEmails).toEqual({ 'b@test.com_e3': true });

  const restored = await restoreStorageSnapshot(
    fakeBrowser as never,
    result.undoSnapshot,
    [deleted],
    result.undoRevision
  );

  expect(restored).toBe(true);
  expect((store.addresses as Address[]).map((record) => record.id).sort()).toEqual(['a1', 'a2']);
  const stored = await readTestMailbox(store, storedEmailsByAddressKey('a1'));
  expect(stored.map((email) => email.id).sort()).toEqual(['e1', 'e2']);
  const archived = await readTestMailbox(store, archivedEmailsByAddressKey('a1'));
  expect(archived.map((email) => email.id)).toEqual(['arch-a1']);
  expect(store.readEmails).toEqual({
    'a@test.com_e1': true,
    'a@test.com_e2': false,
    'b@test.com_e3': true,
  });
  expect(store.seenEmailIds).toMatchObject({ 'a@test.com': ['e1', 'e2'] });
  expect(store.lastMessageTimestamps).toMatchObject({ a1: 100, a2: 200 });
  // The scoped star the delete pruned is back, and the survivor was kept.
  expect(store.starredEmails).toEqual(expect.arrayContaining(['b@test.com_e3', 'a@test.com_e1']));
});
