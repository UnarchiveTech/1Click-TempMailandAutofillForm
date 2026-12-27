/**
 * FIFO gate for provider sessions carried by a shared cookie jar.
 *
 * Cookie authentication has ONE value per origin, so two inboxes polled at the
 * same time could send each other's session cookie. Tasks with the same `key`
 * run together; a task with a different key waits until they finish. Passing a
 * fresh `Symbol()` makes a task exclusive.
 *
 * In-memory on purpose: provider requests are issued by the background worker.
 * No acquire timeout - every holder is bounded by the provider request timeout.
 */
interface Gate {
  key: unknown;
  active: number;
  waiting: Array<{ key: unknown; start: () => void }>;
}

// Entries are deleted as soon as a scope is idle.
const gates = new Map<string, Gate>();

export async function withSessionGate<T>(
  scope: string,
  key: unknown,
  task: () => Promise<T>
): Promise<T> {
  let gate = gates.get(scope);
  if (!gate) {
    gate = { key, active: 0, waiting: [] };
    gates.set(scope, gate);
  }
  const current = gate;
  if (current.active === 0 || (current.key === key && current.waiting.length === 0)) {
    current.key = key;
    current.active++;
  } else {
    await new Promise<void>((start) => current.waiting.push({ key, start }));
  }
  try {
    return await task();
  } finally {
    current.active--;
    if (current.active === 0) {
      const next = current.waiting[0];
      if (!next) {
        gates.delete(scope);
      } else {
        current.key = next.key;
        while (current.waiting[0]?.key === current.key) {
          current.active++;
          current.waiting.shift()?.start();
        }
      }
    }
  }
}
