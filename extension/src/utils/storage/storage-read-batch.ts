import { browser } from 'wxt/browser';

interface ReadArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
}

/** Combine only requests waiting in the same microtask. There is no retained
 * snapshot or result cache: a read after a write always starts a new request.
 * Each caller receives its own value graph, as with separate browser reads.
 */
export function createStorageReadBatcher(area: ReadArea) {
  let pending: {
    keys: string[];
    resolve: (value: Record<string, unknown>) => void;
    reject: (reason: unknown) => void;
  }[] = [];
  return (keys: string | string[]): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      pending.push({ keys: typeof keys === 'string' ? [keys] : [...keys], resolve, reject });
      if (pending.length !== 1) return;
      queueMicrotask(() => {
        const batch = pending;
        pending = [];
        const union = [...new Set(batch.flatMap((request) => request.keys))];
        void Promise.resolve()
          .then(() => area.get(union))
          .then((snapshot) => {
            for (const request of batch) {
              const result = Object.fromEntries(
                request.keys
                  .filter((key) => Object.getOwnPropertyDescriptor(snapshot, key))
                  .map((key) => [key, snapshot[key]])
              );
              request.resolve(structuredClone(result));
            }
          })
          .catch((error) => {
            for (const request of batch) request.reject(error);
          });
      });
    });
}

// Weak ownership lets test/extension contexts retire their storage area and queue.
const readers = new WeakMap<ReadArea, ReturnType<typeof createStorageReadBatcher>>();
export function readLocalStorage(keys: string | string[]): Promise<Record<string, unknown>> {
  const area = browser.storage.local;
  let read = readers.get(area);
  if (!read) {
    read = createStorageReadBatcher(area);
    readers.set(area, read);
  }
  return read(keys);
}
