/**
 * A fake extension API for unit tests. New tests use this instead of writing
 * their own; add a missing method here rather than in one test file.
 *
 *   const fake = createFakeBrowser();
 *   mock.module('wxt/browser', () => ({ browser: fake.browser }));
 *   const { thing } = await import('@/utils/thing.js'); // after the mock
 *   beforeEach(() => fake.reset());
 *
 * It only records calls and keeps storage in memory. It does not prove how any
 * real browser behaves.
 */
type Items = Record<string, unknown>;
type Keys = string | string[] | Items | null | undefined;
type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type ChangeListener = (changes: Changes, area: string) => void;

export function createFakeBrowser() {
  const listeners = new Set<ChangeListener>();
  const sentMessages: unknown[] = [];
  const tabMessages: { tabId: number; message: unknown }[] = [];
  const tabs: { id: number; url?: string; active?: boolean }[] = [];

  // Real storage copies values in and out, so a test cannot change what is
  // stored by holding on to an object.
  const copy = <T>(value: T): T => (value === undefined ? value : structuredClone(value));

  function area(name: string) {
    const data: Items = {};
    const emit = (changes: Changes) => {
      if (Object.keys(changes).length === 0) return;
      for (const listener of listeners) listener(changes, name);
    };
    const remove = async (keys: string | string[]) => {
      const changes: Changes = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        if (!(key in data)) continue;
        changes[key] = { oldValue: copy(data[key]) };
        delete data[key];
      }
      emit(changes);
    };
    return {
      /** The stored values, for seeding and asserting. Writes here emit nothing. */
      data,
      async get(keys?: Keys): Promise<Items> {
        if (keys === null || keys === undefined) return copy(data);
        const defaults =
          typeof keys === 'string' || Array.isArray(keys) ? undefined : (keys as Items);
        const names = typeof keys === 'string' ? [keys] : defaults ? Object.keys(defaults) : keys;
        const result: Items = {};
        for (const key of names as string[]) {
          if (key in data) result[key] = copy(data[key]);
          else if (defaults) result[key] = copy(defaults[key]);
        }
        return result;
      },
      async set(items: Items) {
        const changes: Changes = {};
        for (const [key, value] of Object.entries(items)) {
          changes[key] = { oldValue: copy(data[key]), newValue: copy(value) };
          data[key] = copy(value);
        }
        emit(changes);
      },
      remove,
      async clear() {
        await remove(Object.keys(data));
      },
    };
  }

  const local = area('local');
  const session = area('session');

  const browser = {
    runtime: {
      id: 'test-extension',
      async sendMessage(message: unknown): Promise<unknown> {
        sentMessages.push(message);
        return undefined;
      },
      getURL: (path: string) => `test-extension://id/${path.replace(/^\//, '')}`,
    },
    storage: {
      local,
      session,
      onChanged: {
        addListener: (listener: ChangeListener) => listeners.add(listener),
        removeListener: (listener: ChangeListener) => listeners.delete(listener),
      },
    },
    tabs: {
      async query(): Promise<typeof tabs> {
        return copy(tabs);
      },
      async sendMessage(tabId: number, message: unknown): Promise<unknown> {
        tabMessages.push({ tabId, message });
        return undefined;
      },
    },
  };

  return {
    browser,
    local: local.data,
    session: session.data,
    tabs,
    sentMessages,
    tabMessages,
    /** Empties values and records. Listeners stay, since modules register them once. */
    reset() {
      for (const store of [local.data, session.data]) {
        for (const key of Object.keys(store)) delete store[key];
      }
      sentMessages.length = 0;
      tabMessages.length = 0;
      tabs.length = 0;
    },
  };
}
