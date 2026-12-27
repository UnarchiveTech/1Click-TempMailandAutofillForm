/**
 * Demo mode must put `received_at` on the `latestOtp` record it writes.
 *
 * The copy-latest-OTP shortcut refuses a cache it cannot prove fresh
 * (`resolveLatestOtpForCopy`'s age guard), and it CLEARS the key while refusing
 * - so a record with no timestamp is not merely unreadable, it wipes the OTP
 * the playground is showing. Every background writer (email-storage's M5 step
 * and its rescan, address-manager's post-deletion recompute) sets the field;
 * demo mode writes the key twice - once at entry, once per simulated delivery -
 * and set neither.
 *
 * The two modules are driven TOGETHER here on purpose: the bug lived in the
 * seam (two writers agreeing on one storage shape), so pinning the shape on
 * either side alone would have kept passing. Both demo writes are covered - a
 * simulated delivery is exercised directly rather than by waiting on the 2s
 * timer `enterDemoMode` arms, which the helper below keeps from ever firing so
 * the test cannot leak a callback into a later test file.
 *
 * Freshness is asserted through `isOtpCacheFresh` - the SHARED predicate three
 * consumers now read the cache with (the copy-latest-OTP shortcut and the two
 * WebMCP OTP tools), not a restatement of its rule - and then end-to-end through
 * the shortcut's real resolver, so the demo record is proven acceptable to every
 * reader of the key.
 */

import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});

// ── In-memory browser mock (the shape demo-mode + storage-keys need) ─────────
const store: Record<string, unknown> = {};
let afterStorageRead: ((keys: string[]) => Promise<void>) | null = null;
let beforeStorageWrite: ((items: Record<string, unknown>) => void) | null = null;
let beforeStorageRemove: ((keys: string | string[]) => void) | null = null;

const fakeBrowser = {
  runtime: { id: 'test-extension', sendMessage: async (_message: unknown) => ({}) },
  // No `tabs.create`: the demo signup showcase is non-fatal and returns early
  // without it, so entering demo never opens real pages under test.
  tabs: {},
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...store };
        const list = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of list) if (k in store) out[k] = store[k];
        if (afterStorageRead) await afterStorageRead(list);
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        beforeStorageWrite?.(items);
        return Object.assign(store, items);
      },
      remove: async (keys: string | string[]) => {
        beforeStorageRemove?.(keys);
        for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
      },
    },
  },
};

mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
Object.assign(globalThis, { browser: fakeBrowser });

mock.module('@/utils/clipboard/clipboard.js', () => ({
  copyToClipboardFromBackground: async () => true,
  copyToClipboardAndSchedulePurge: async () => true,
  processClipboardPurgeQueue: async () => {},
}));
mock.module('@/utils/notifications/notification-permission.js', () => ({
  createBrowserNotification: async () => undefined,
  getNotificationPermissionStatus: async () => 'granted',
  openNotificationSettingsPage: async () => true,
}));
mock.module('@/utils/notifications/notification-sound.js', () => ({
  playNotificationSoundIfEnabled: async () => {},
  playNotificationSound: async () => {},
}));

const { enterDemoMode, exitDemoMode, createDemoAddress, simulateDemoReceive } = await import(
  '@/features/demo/demo-mode.js'
);
const { withLock } = await import('@/utils/mutex.js');
const { reorderAddressesById } = await import('@/features/address/address-bulk-ui.js');
const {
  captureStorageSnapshot,
  restoreImportUndo,
  restoreImportUndoSnapshot,
  restoreStorageSnapshot,
} = await import('@/utils/storage/storage-snapshot.js');
const { markAddressMutation } = await import('@/utils/storage/undo-generation.js');
const { resolveLatestOtpForCopy } = await import(
  '@/entrypoints/background/address/latest-otp-shortcut.js'
);
const { isOtpCacheFresh } = await import('@/utils/otp/otp-cache.js');

/** 10 minutes - the shortcut's own freshness window, restated as a bound. */
const FRESH_WINDOW_MS = 10 * 60 * 1000;

/**
 * Enter demo mode while intercepting the 2s simulated-delivery timer
 * `enterDemoMode` arms. The callback is captured and never invoked, so the
 * test asserts the SEEDED record (the delivery is exercised explicitly below).
 */
let scheduledDemoReceive: (() => void) | null = null;
async function enterDemoWithoutTimer(): Promise<void> {
  const realSetTimeout = globalThis.setTimeout;
  let captured: (() => void) | null = null;
  globalThis.setTimeout = ((handler: () => void, timeout?: number, ...args: unknown[]) => {
    if (timeout === 2000) {
      captured = () => handler(...(args as []));
      // A real, immediately-cancellable id - never a fired callback.
      return realSetTimeout(() => {}, 0);
    }
    return realSetTimeout(handler, timeout);
  }) as unknown as typeof globalThis.setTimeout;
  try {
    await enterDemoMode(fakeBrowser as unknown as Browser);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  scheduledDemoReceive = captured;
}

type LatestOtpRecord = { otp?: string; sender?: string; received_at?: number; recipient?: string };
const recordedOtp = (): LatestOtpRecord | undefined =>
  store.latestOtp as LatestOtpRecord | undefined;

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  scheduledDemoReceive = null;
  afterStorageRead = null;
  beforeStorageWrite = null;
  beforeStorageRemove = null;
});

describe('demo mode writes a latestOtp the shortcut can prove fresh', () => {
  test('entering demo seeds received_at from the demo message, and the shortcut copies it', async () => {
    await enterDemoWithoutTimer();

    for (const address of store.addresses as Array<Record<string, unknown>>) {
      expect(address.token).toBeUndefined();
      expect(address.sidToken).toBeUndefined();
    }

    const seeded = recordedOtp();
    const seededOtp = seeded?.otp ?? '';
    expect(seededOtp).not.toBe('');
    expect(typeof seeded?.received_at).toBe('number');
    // The demo message's OWN age (~2 min), not `Date.now()` - a timestamp that
    // merely looked fresh would satisfy the guard without describing the mail.
    const age = Date.now() - (seeded?.received_at ?? 0);
    expect(age).toBeGreaterThan(60_000);
    expect(age).toBeLessThan(FRESH_WINDOW_MS);
    // The shared predicate every cache consumer reads it with.
    expect(isOtpCacheFresh(seeded)).toBe(true);
    expect(store.selectedEmail).toBe(seeded?.recipient);

    // The real integration: the guard accepts the record and copies the code.
    await expect(resolveLatestOtpForCopy()).resolves.toBe(seededOtp);
    // …and the refusal path (which removes the key) did NOT run.
    expect(recordedOtp()?.otp ?? '').toBe(seededOtp);

    // The simulated delivery is still armed by entry - the seed is not the only
    // chance the playground gets at a fresh code.
    expect(scheduledDemoReceive).not.toBeNull();
  });

  test('a simulated delivery stamps the record with the delivered message time', async () => {
    await enterDemoWithoutTimer();
    const seededOtp = recordedOtp()?.otp;
    // Walk to a sender whose code differs from the seeded one, so a record left
    // behind by entry cannot satisfy the assertions below.
    store.demoReceiveIndex = 5;

    const result = await simulateDemoReceive(fakeBrowser as unknown as Browser);
    const deliveredOtp = result?.mail.otp ?? '';
    expect(deliveredOtp).not.toBe('');
    expect(deliveredOtp).not.toBe(seededOtp);

    const delivered = recordedOtp();
    expect(delivered?.otp ?? '').toBe(deliveredOtp);
    expect(delivered?.received_at ?? 0).toBe(result?.mail.received_at ?? 0);
    // Fresh by construction: this mail was just created.
    expect(Date.now() - (delivered?.received_at ?? 0)).toBeLessThan(5_000);
    expect(isOtpCacheFresh(delivered)).toBe(true);
    expect(store.selectedEmail).toBe(delivered?.recipient);

    await expect(resolveLatestOtpForCopy()).resolves.toBe(deliveredOtp);
  });

  test('a fresh demo code cannot be copied for a different active inbox', async () => {
    await enterDemoWithoutTimer();
    const seeded = recordedOtp();
    const addresses = store.addresses as Array<{ id: string; address: string }>;
    const other = addresses.find((address) => address.address !== seeded?.recipient);
    expect(other).toBeDefined();
    store.activeAddressId = other?.id;

    await expect(resolveLatestOtpForCopy()).resolves.toBe('');
    expect(recordedOtp()).toEqual(seeded);
  });

  test('the guard still refuses a demo record that has no timestamp (the pre-fix shape)', async () => {
    await enterDemoWithoutTimer();
    // Restore the exact shape demo mode used to write.
    const preFixShape = { otp: '482901', sender: 'security@github.com', context: 'seed' };
    store.latestOtp = preFixShape;

    expect(isOtpCacheFresh(preFixShape)).toBe(false);
    await expect(resolveLatestOtpForCopy()).resolves.toBe('');
    expect(recordedOtp()).toBeUndefined();
  });
});

function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function holdLock(name: string, work: () => void = () => {}) {
  const entered = barrier();
  const resume = barrier();
  const task = withLock(name, async () => {
    entered.release();
    await resume.promise;
    work();
  });
  await entered.promise;
  return { release: resume.release, task };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
const ext = fakeBrowser as unknown as Browser;

describe('demo mode transition concurrency', () => {
  test('cancelling a failed entry keeps real changes made after the failure', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    store.identities = [{ id: 'original' }];
    beforeStorageWrite = (items) => {
      if (items.demoMode === true) throw new Error('Extension context invalidated');
    };
    await expect(enterDemoWithoutTimer()).rejects.toThrow();
    beforeStorageWrite = null;
    store.identities = [{ id: 'updated' }];
    store.latestOtp = { otp: 'new-real-code' };
    await exitDemoMode(ext);
    expect(store.identities).toEqual([{ id: 'updated' }]);
    expect(store.latestOtp).toEqual({ otp: 'new-real-code' });
    expect(store.demoModeEntryPending_v1).toBeUndefined();
  });

  test('a duplicate entry queued after a demo writer preserves its new address', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    const read = barrier();
    const resume = barrier();
    afterStorageRead = async (keys) => {
      if (!keys.includes('addresses')) return;
      afterStorageRead = null;
      read.release();
      await resume.promise;
    };
    const first = enterDemoWithoutTimer();
    await read.promise;
    const writer = createDemoAddress(ext, 'preserved');
    const duplicate = enterDemoMode(ext);
    resume.release();
    await first;
    expect(await writer).toBe('preserved@example.com');
    await duplicate;
    expect(
      (store.addresses as Array<{ address: string }>).map((address) => address.address)
    ).toContain('preserved@example.com');
  });

  test('a duplicate exit does not clear newly restored real-mode data', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    await enterDemoWithoutTimer();
    await exitDemoMode(ext);
    store.latestOtp = { otp: 'new-real-code' };
    await exitDemoMode(ext);
    expect(store.latestOtp).toEqual({ otp: 'new-real-code' });
  });

  test('a queued exit cannot replay a snapshot when post-commit cleanup fails', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    await enterDemoWithoutTimer();
    beforeStorageRemove = (keys) => {
      if ((Array.isArray(keys) ? keys : [keys]).includes('realModeSnapshot_v1')) {
        throw new Error('cleanup unavailable');
      }
    };
    await exitDemoMode(ext);
    expect(store.demoMode).toBe(false);
    store.addresses = [{ id: 'new-real', address: 'new@example.net', provider: 'test' }];
    await exitDemoMode(ext);
    expect(store.addresses).toEqual([
      { id: 'new-real', address: 'new@example.net', provider: 'test' },
    ]);
  });
  test('undo revisions cannot cross either demo transition', async () => {
    const real = {
      id: 'real',
      address: 'real@example.net',
      provider: 'test',
      createdAt: 1,
      expiresAt: 2,
    };
    store.addresses = [real];
    const realSnapshot = await captureStorageSnapshot(ext);
    const realRevision = await markAddressMutation(ext.storage.local);
    await enterDemoWithoutTimer();
    const demoAddresses = store.addresses;
    expect(await restoreStorageSnapshot(ext, { addresses: [real] }, [real], realRevision)).toBe(
      false
    );
    expect(store.addresses).toEqual(demoAddresses);
    const lateRevision = await markAddressMutation(ext.storage.local);
    expect(await restoreStorageSnapshot(ext, realSnapshot, [real], lateRevision)).toBe(false);
    const demoRevision = await markAddressMutation(ext.storage.local);
    await exitDemoMode(ext);
    expect(await restoreStorageSnapshot(ext, { addresses: [real] }, [real], demoRevision)).toBe(
      false
    );
    expect(store.addresses).toEqual([real]);
  });

  test('a newer import keeps its data and undo snapshot when an old undo waits', async () => {
    const oldRevision = await markAddressMutation(ext.storage.local);
    store.pendingImportUndo = { capturedAt: 1, addresses: [{ id: 'old' }] };
    const lock = await holdLock('address_storage_lock');
    const undo = restoreImportUndo(ext, oldRevision);
    await tick();
    const newerSnapshot = { capturedAt: 2, addresses: [{ id: 'before-new-import' }] };
    store.pendingImportUndo = newerSnapshot;
    store.addresses = [{ id: 'new-import' }];
    await markAddressMutation(ext.storage.local);
    lock.release();
    await lock.task;
    expect(await undo).toBe(false);
    expect(store.addresses).toEqual([{ id: 'new-import' }]);
    expect(store.pendingImportUndo).toEqual(newerSnapshot);
  });

  test.each(['import', 'delete'] as const)(
    '%s undo waits for the address writer before restoring',
    async (kind) => {
      const real = {
        id: 'restored',
        address: 'restored@example.net',
        provider: 'test',
        createdAt: 1,
        expiresAt: 2,
      };
      const lock = await holdLock('address_storage_lock');
      let finished = false;
      const restore = (
        kind === 'import'
          ? restoreImportUndoSnapshot(ext, { capturedAt: 1, addresses: [real] })
          : restoreStorageSnapshot(ext, { addresses: [real] }, [real])
      ).then(() => {
        finished = true;
      });
      await tick();
      expect(finished).toBe(false);
      expect(store.addresses).toBeUndefined();
      lock.release();
      await lock.task;
      await restore;
      expect((store.addresses as Array<{ id: string }>).map((address) => address.id)).toContain(
        'restored'
      );
    }
  );

  test('a real reorder completes before entry snapshots the address list', async () => {
    store.addresses = [
      { id: 'first', address: 'first@example.net', provider: 'test', createdAt: 1, expiresAt: 2 },
      { id: 'second', address: 'second@example.net', provider: 'test', createdAt: 1, expiresAt: 2 },
    ];
    const read = barrier();
    const resume = barrier();
    afterStorageRead = async (keys) => {
      if (!keys.includes('addresses')) return;
      afterStorageRead = null;
      read.release();
      await resume.promise;
    };
    const reorder = reorderAddressesById({ reloadAddresses: async () => {} }, 'second', 'first');
    await read.promise;
    const entry = enterDemoWithoutTimer();
    await tick();
    resume.release();
    await reorder;
    await entry;
    await exitDemoMode(ext);
    expect((store.addresses as Array<{ id: string }>).map((address) => address.id)).toEqual([
      'second',
      'first',
    ]);
  });

  test('a queued demo creation cannot overwrite addresses restored by exit', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    await enterDemoWithoutTimer();
    const lock = await holdLock('vault_rekey_lock');
    const exit = exitDemoMode(ext);
    await tick();
    const creation = createDemoAddress(ext);
    lock.release();
    await lock.task;
    await exit;
    expect(await creation).toBeNull();
    expect(store.addresses).toEqual([
      { id: 'real', address: 'real@example.net', provider: 'test' },
    ]);
  });

  test('entry snapshots the completed address writer', async () => {
    const real = { id: 'real', address: 'real@example.net', provider: 'test' };
    const lock = await holdLock('address_storage_lock', () => {
      store.addresses = [real];
    });
    const entry = enterDemoWithoutTimer();
    await tick();
    lock.release();
    await lock.task;
    await entry;
    await exitDemoMode(ext);
    expect(store.addresses).toEqual([real]);
  });

  test('delivery queued behind exit does not write a demo OTP or mailbox', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    store.latestOtp = { otp: 'real-code' };
    await enterDemoWithoutTimer();
    const lock = await holdLock('vault_rekey_lock');
    const exit = exitDemoMode(ext);
    await tick();
    const delivery = simulateDemoReceive(ext);
    lock.release();
    await lock.task;
    await exit;
    expect(await delivery).toBeNull();
    expect(store.latestOtp).toEqual({ otp: 'real-code' });
  });

  test('creation waits for a writer in another address-lock holder', async () => {
    await enterDemoWithoutTimer();
    const other = { id: 'demo-inbox-4', address: 'other@example.com', provider: 'demo' };
    const lock = await holdLock('address_storage_lock', () => {
      store.addresses = [...(store.addresses as unknown[]), other];
    });
    const creation = createDemoAddress(ext, 'new');
    await tick();
    lock.release();
    await lock.task;
    expect(await creation).toBe('new@example.com');
    const addresses = store.addresses as Array<{ id: string }>;
    expect(addresses.map((a) => a.id)).toContain(other.id);
    expect(new Set(addresses.map((a) => a.id)).size).toBe(addresses.length);
  });
});

describe('leaving demo mode', () => {
  test('keeps logins and identities saved while demo was on, without demo-tied ones', async () => {
    store.addresses = [{ id: 'real', address: 'real@example.net', provider: 'test' }];
    store.identities = [{ id: 'original' }];
    store.loginInfo = [{ id: 'old-login', email: 'real@example.net' }];
    await enterDemoWithoutTimer();
    store.identities = [{ id: 'original' }, { id: 'created-during-demo' }];
    store.loginInfo = [
      { id: 'saved-during-demo', email: 'real@example.net' },
      { id: 'playground', email: 'demo.user@example.com' },
    ];
    await exitDemoMode(ext);
    expect(store.identities).toEqual([{ id: 'original' }, { id: 'created-during-demo' }]);
    expect(store.loginInfo).toEqual([
      { id: 'old-login', email: 'real@example.net' },
      { id: 'saved-during-demo', email: 'real@example.net' },
    ]);
  });
});
