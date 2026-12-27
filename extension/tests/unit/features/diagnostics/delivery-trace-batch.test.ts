import { afterAll, beforeEach, expect, mock, test } from 'bun:test';

const store: Record<string, unknown> = {};
let writes = 0;

const fakeBrowser = {
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...store };
        const out: Record<string, unknown> = {};
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          if (key in store) out[key] = store[key];
        }
        return out;
      },
      set: async (items: Record<string, unknown>) => {
        writes += 1;
        Object.assign(store, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
      },
    },
  },
};

// The real mutex needs Web Locks or IndexedDB. This stand-in is a serialized
// critical section, which is the contract the merge behavior depends on.
let lockChain: Promise<unknown> = Promise.resolve();
function withLock<T>(_name: string, task: () => Promise<T>): Promise<T> {
  const run = lockChain.then(task, task) as Promise<T>;
  lockChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
mock.module('@/utils/mutex.js', () => ({
  LOCKS: { DELIVERY_TRACE: 'delivery_trace_lock' },
  withLock,
  withAddressLock: <T>(task: () => Promise<T>) => withLock('address', task),
  isLockHeld: () => false,
}));
afterAll(() => {
  mock.restore();
});

const { flushDeliveryTrace, loadDeliveryTraceSummary, queueDeliveryEvent, recordDeliveryEvent } =
  await import('@/features/diagnostics/delivery-trace.js');

const event = (at: number) => ({ kind: 'fetch' as const, startedAt: at, at, ok: true });
const browser = fakeBrowser as unknown as Browser;

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  writes = 0;
});

test('a queued sweep commits every inbox in one storage write', async () => {
  queueDeliveryEvent('A@Example.com', event(3));
  queueDeliveryEvent('b@example.com', event(1));
  queueDeliveryEvent('a@example.com', event(2));
  await flushDeliveryTrace(browser);

  expect(writes).toBe(1);
  const trace = store.deliveryTrace as Record<string, Array<{ at: number }>>;
  expect(Object.keys(trace).sort()).toEqual(['a@example.com', 'b@example.com']);
  expect(trace['a@example.com'].map((item) => item.at)).toEqual([3, 2]);
});

test('concurrent recorders merge instead of overwriting each other', async () => {
  await Promise.all([
    recordDeliveryEvent(browser, 'one@example.com', event(10)),
    recordDeliveryEvent(browser, 'two@example.com', event(11)),
  ]);

  const trace = store.deliveryTrace as Record<string, unknown[]>;
  expect(Object.keys(trace).sort()).toEqual(['one@example.com', 'two@example.com']);
  expect(trace['one@example.com']).toHaveLength(1);
  expect(trace['two@example.com']).toHaveLength(1);
});

test('a summary flushes queued events before reading', async () => {
  queueDeliveryEvent('fresh@example.com', event(Date.now()));
  const summary = await loadDeliveryTraceSummary(browser, 'fresh@example.com');
  expect(summary.lastCheckAt).not.toBeNull();
  expect(store.deliveryTrace).toBeDefined();
});
