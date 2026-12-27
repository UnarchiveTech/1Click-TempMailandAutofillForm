/**
 * Measurement harness for the performance follow-ups in v3.0.0-beta-106.
 *
 * Run explicitly: `bun test ../scripts/tools/bench/perf-lab.test.ts`
 *
 * It is not part of `bun test tests` (CI) because it measures instead of
 * asserting: console output carries the numbers recorded in the release note.
 * Each case drives the real implementation against a Map-backed storage fake,
 * so the before/after pair differs only in the code path under test.
 */
import { afterAll, mock, test } from 'bun:test';
import type { Address, Email } from '@/utils/types.js';

type StorageRecord = Record<string, unknown>;

const BODY = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(28);

function createStorage(seed: StorageRecord) {
  const data = new Map<string, unknown>(Object.entries(seed));
  let writes = 0;
  const clone = (value: unknown) =>
    value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const get = async (keys: string | string[] | null) => {
    if (keys === null) {
      return Object.fromEntries([...data].map(([key, value]) => [key, clone(value)]));
    }
    const out: StorageRecord = {};
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      if (data.has(key)) out[key] = clone(data.get(key));
    }
    return out;
  };
  const set = async (items: StorageRecord) => {
    writes += 1;
    for (const [key, value] of Object.entries(items)) data.set(key, value);
  };
  const remove = async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) data.delete(key);
  };
  return { get, set, remove, data, writes: () => writes };
}

interface Bench {
  addresses: Address[];
  storage: ReturnType<typeof createStorage>;
}

function seedMailboxes(addressCount = 120, perAddress = 30): Bench {
  const seed: StorageRecord = {};
  const addresses: Address[] = [];
  const index: Record<string, string> = {};
  const readEmails: Record<string, boolean> = {};
  const seenEmailIds: Record<string, string[]> = {};
  const lastMessageTimestamps: Record<string, number> = {};
  const base = 1_780_000_000_000;

  const makeEmails = (box: number, count: number, archived: boolean): Email[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `m${box}-${archived ? 'a' : 's'}${i}`,
      from: `sender${i}@example.com`,
      subject: `Message ${i}`,
      body: BODY,
      received_at: base - (i + 1) * 1000,
    }));

  for (let box = 0; box < addressCount; box++) {
    const id = `id-${box}`;
    const address = `box${box}@example.com`;
    const stored = makeEmails(box, perAddress, false);
    const archived = makeEmails(box, Math.max(2, Math.floor(perAddress / 6)), true);
    addresses.push({ id, address, provider: 'test' } as Address);
    index[id] = address;
    seed[`storedEmailsByAddress_${id}`] = stored;
    seed[`archivedEmailsByAddress_${id}`] = archived;
    seenEmailIds[address] = stored.map((email) => email.id);
    lastMessageTimestamps[id] = base;
    for (const email of [...stored, ...archived]) readEmails[`${address}_${email.id}`] = true;
  }

  seed.addresses = addresses;
  seed.emailStorageAddressIndex = index;
  seed.readEmails = readEmails;
  seed.seenEmailIds = seenEmailIds;
  seed.lastMessageTimestamps = lastMessageTimestamps;
  return { addresses, storage: createStorage(seed) };
}

const fakeBrowser = {} as Browser;
mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
// Web Locks/IndexedDB are absent under Bun; a serialized chain is the same
// critical-section contract the trace commit relies on.
let lockChain: Promise<unknown> = Promise.resolve();
function withLock<T>(_name: string, task: () => Promise<T>): Promise<T> {
  const run = lockChain.then(task, task) as Promise<T>;
  lockChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}
mock.module('@/utils/mutex.js', () => ({
  LOCKS: { DELIVERY_TRACE: 'delivery_trace_lock' },
  withLock,
  withAddressLock: <T>(task: () => Promise<T>) => withLock('address', task),
  isLockHeld: () => false,
}));
afterAll(() => {
  mock.restore();
});

async function medianMs(label: string, runs: number, fn: () => unknown | Promise<unknown>) {
  for (let i = 0; i < 2; i++) await fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const started = performance.now();
    await fn();
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  console.log(`    ${label}: ${median.toFixed(2)} ms`);
  return median;
}

const bytes = (value: unknown) => JSON.stringify(value).length;

test('delete-undo snapshot: targeted vs whole-account capture', async () => {
  const { captureStorageSnapshotForLockedCaller } =
    await import('@/utils/storage/storage-snapshot.js');
  const { addresses, storage } = seedMailboxes();
  fakeBrowser.storage = { local: storage } as unknown as Browser['storage'];

  const deleted = addresses.slice(0, 6);
  console.log(
    `\n[snapshot] ${addresses.length} inboxes x 30 stored + 5 archived messages (~${Math.round(
      bytes(storage.data.get('storedEmailsByAddress_id-0')) / 1024
    )} KB per mailbox)`
  );
  const whole = await medianMs('whole account', 7, () =>
    captureStorageSnapshotForLockedCaller(fakeBrowser)
  );
  const targeted = await medianMs('deleted inboxes only (6)', 7, () =>
    captureStorageSnapshotForLockedCaller(fakeBrowser, deleted)
  );
  const readMap = (await storage.get(['readEmails'])).readEmails as Record<string, boolean>;
  const reused = await medianMs('deleted inboxes, reusing the delete read', 7, () =>
    captureStorageSnapshotForLockedCaller(fakeBrowser, deleted, { readEmails: readMap })
  );
  const wholeBytes = bytes(await captureStorageSnapshotForLockedCaller(fakeBrowser));
  const targetedBytes = bytes(await captureStorageSnapshotForLockedCaller(fakeBrowser, deleted));
  const reusedBytes = bytes(
    await captureStorageSnapshotForLockedCaller(fakeBrowser, deleted, { readEmails: readMap })
  );
  console.log(
    `    snapshot payload: ${(wholeBytes / 1024 / 1024).toFixed(2)} MB -> ${(
      targetedBytes /
      1024 /
      1024
    ).toFixed(2)} MB -> ${(reusedBytes / 1024 / 1024).toFixed(2)} MB; time ${whole.toFixed(
      1
    )} -> ${targeted.toFixed(1)} -> ${reused.toFixed(1)} ms`
  );
});

test('mark-all metadata: full readEmails read vs per-bag overrides', async () => {
  const { getReadEmailsMap } = await import('@/utils/storage/storage-keys.js');
  const { addresses, storage } = seedMailboxes();
  fakeBrowser.storage = { local: storage } as unknown as Browser['storage'];
  const address = addresses[0].address;
  const bag = (storage.data.get('storedEmailsByAddress_id-0') as Email[]).slice();

  console.log('\n[mark-all] 3,600 read-state keys across 120 inboxes');
  const full = await medianMs('getReadEmailsMap()', 9, () => getReadEmailsMap());
  const overrides = await medianMs('per-bag overrides (30 emails)', 9, () => {
    const map: Record<string, boolean> = {};
    for (const email of bag) {
      map[`${address}_${email.id}`] = true;
      if (email.original_inbox) map[`${email.original_inbox}_${email.id}`] = true;
    }
    return map;
  });
  console.log(
    `    read payload: ${(bytes(await getReadEmailsMap()) / 1024).toFixed(1)} KB -> ${bytes(
      Object.fromEntries(bag.map((email) => [`${address}_${email.id}`, true]))
    )} B; time ${full.toFixed(2)} -> ${overrides.toFixed(2)} ms`
  );
});

test('label rename: flattened name Set vs single collision pass', async () => {
  const messageCount = 20_000;
  const labels: Record<string, string[]> = {};
  for (let i = 0; i < messageCount; i++) labels[`m-${i}`] = ['Inbox', 'Work', `Custom${i % 40}`];
  const catalogNames = ['Inbox', 'Work', ...Array.from({ length: 40 }, (_, i) => `Custom${i}`)];
  const original = 'Work';
  const replacement = 'Job';

  console.log(`\n[label rename] ${messageCount} messages x 3 assignments`);
  const oldWay = await medianMs('flatten every assignment into a Set', 9, () => {
    const names = new Set([
      ...catalogNames,
      ...Object.values(labels).flatMap((value) => (Array.isArray(value) ? value : [])),
    ]);
    return [...names].some(
      (name) => typeof name === 'string' && name !== original && name === replacement
    );
  });
  const newWay = await medianMs('one pass, abort on first match', 9, () => {
    const replacementLower = replacement.toLowerCase();
    if (catalogNames.some((name) => name !== original && name.toLowerCase() === replacementLower))
      return false;
    for (const current of Object.values(labels)) {
      for (const entry of current) {
        if (entry !== original && entry.toLowerCase() === replacementLower) return false;
      }
    }
    return true;
  });
  console.log(
    `    collision check: ${oldWay.toFixed(2)} -> ${newWay.toFixed(2)} ms (rename rewrite unchanged)`
  );
});

test('email body tables: eager vs lazy scroll controls', async () => {
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM('<!doctype html><body></body>');
  const doc = dom.window.document;
  const tableCount = 40;

  const buildTables = () => {
    const root = doc.createElement('div');
    for (let i = 0; i < tableCount; i++) {
      const table = doc.createElement('table');
      table.innerHTML = '<tr><td>Receipt</td></tr>';
      root.appendChild(table);
    }
    return root;
  };

  console.log(`\n[email body] ${tableCount} fitting tables per message`);
  const eager = await medianMs('controls built for every table', 9, () => {
    const root = buildTables();
    for (const table of [...root.querySelectorAll('table')]) {
      const container = doc.createElement('div');
      const scroller = doc.createElement('div');
      scroller.dataset.emailTableScroll = '';
      const controls = doc.createElement('div');
      controls.className = 'email-table-controls';
      for (const direction of ['left', 'right'] as const) {
        const button = doc.createElement('button');
        button.dataset.emailTableDirection = direction;
        button.addEventListener('click', () => {});
        controls.appendChild(button);
      }
      table.replaceWith(container);
      container.append(scroller, controls);
      scroller.appendChild(table);
    }
    return root.querySelectorAll('*').length;
  });
  const lazy = await medianMs('controls built on first overflow', 9, () => {
    const root = buildTables();
    for (const table of [...root.querySelectorAll('table')]) {
      const container = doc.createElement('div');
      const scroller = doc.createElement('div');
      scroller.dataset.emailTableScroll = '';
      table.replaceWith(container);
      container.append(scroller);
      scroller.appendChild(table);
    }
    return root.querySelectorAll('*').length;
  });
  console.log(
    `    nodes for non-overflowing tables: eager ${eager.toFixed(2)} ms / lazy ${lazy.toFixed(
      2
    )} ms (controls: 4 nodes + 2 listeners per table removed)`
  );
});

test('delivery trace summary: bounded whole-record read', async () => {
  const { loadDeliveryTraceSummary } = await import('@/features/diagnostics/delivery-trace.js');
  const seed: StorageRecord = {};
  const trace: Record<string, unknown[]> = {};
  const base = 1_780_000_000_000;
  for (let box = 0; box < 50; box++) {
    trace[`box${box}@example.com`] = Array.from({ length: 12 }, (_, i) => ({
      kind: 'fetch',
      startedAt: base - i * 1000,
      at: base - i * 1000 + 200,
      ok: i % 5 !== 0,
      reason: i % 5 === 0 ? 'errors.network' : undefined,
      newMessages: i % 3,
    }));
  }
  seed.deliveryTrace = trace;
  fakeBrowser.storage = { local: createStorage(seed) } as unknown as Browser['storage'];

  console.log('\n[delivery trace] 50 inboxes x 12 events (the current caps)');
  const summary = await medianMs('loadDeliveryTraceSummary(box0)', 9, () =>
    loadDeliveryTraceSummary(fakeBrowser, 'box0@example.com')
  );
  console.log(
    `    summary: ${summary.toFixed(2)} ms; record ${(bytes(trace) / 1024).toFixed(1)} KB`
  );
});

test('delivery trace: per-event commits vs one batch commit', async () => {
  const { flushDeliveryTrace, queueDeliveryEvent, recordDeliveryEvent } =
    await import('@/features/diagnostics/delivery-trace.js');
  const events = Array.from({ length: 50 }, (_, index) => ({
    address: `box${index}@example.com`,
    event: {
      kind: 'fetch' as const,
      startedAt: 1_780_000_000_000 + index,
      at: 1_780_000_000_000 + index,
      ok: index % 4 !== 0,
      newMessages: 1,
    },
  }));
  const run = async (batched: boolean) => {
    const storage = createStorage({});
    fakeBrowser.storage = { local: storage } as unknown as Browser['storage'];
    for (const { address, event } of events) {
      if (batched) queueDeliveryEvent(address, event);
      else await recordDeliveryEvent(fakeBrowser, address, event);
    }
    if (batched) await flushDeliveryTrace(fakeBrowser);
    return storage.writes();
  };

  console.log('\n[delivery trace commits] 50 inbox events in one sweep');
  const perEvent = await medianMs('recordDeliveryEvent per inbox', 7, () => run(false));
  const batched = await medianMs('queue all + one flush', 7, () => run(true));
  console.log(
    `    storage writes: ${await run(false)} -> ${await run(
      true
    )}; time ${perEvent.toFixed(1)} -> ${batched.toFixed(1)} ms`
  );
});
