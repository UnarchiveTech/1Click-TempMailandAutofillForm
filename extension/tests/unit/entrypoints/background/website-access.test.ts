import { afterAll, expect, mock, test } from 'bun:test';

const stored: Record<string, unknown> = {};
const registered = new Map<string, { id: string; matches: string[] }>();
type StorageListener = (
  changes: Record<string, { oldValue: unknown; newValue: unknown }>,
  area: string
) => void;
const storageListeners = new Set<StorageListener>();
let granted = false;
type MessageListener = (message: unknown, sender: { id: string }) => undefined;
const messageListeners = new Set<MessageListener>();
const browser = {
  runtime: {
    id: 'own',
    onMessage: {
      addListener: (listener: MessageListener) => messageListeners.add(listener),
      removeListener: (listener: MessageListener) => messageListeners.delete(listener),
    },
  },
  tabs: {
    query: async () => [{ id: 1 }],
    sendMessage: async (_tabId: number, message: unknown) => {
      for (const listener of [...messageListeners]) listener(message, { id: 'own' });
    },
  },
  storage: {
    local: {
      get: async () => ({ ...stored }),
      set: async (changes: Record<string, unknown>) => {
        const events = Object.fromEntries(
          Object.entries(changes).map(([key, newValue]) => [
            key,
            { oldValue: stored[key], newValue },
          ])
        );
        Object.assign(stored, changes);
        for (const listener of storageListeners) listener(events, 'local');
      },
    },
    onChanged: {
      addListener: (listener: StorageListener) => storageListeners.add(listener),
      removeListener: (listener: StorageListener) => storageListeners.delete(listener),
    },
  },
  permissions: { contains: async () => granted },
  scripting: {
    getRegisteredContentScripts: async () => [...registered.values()],
    registerContentScripts: async (scripts: { id: string; matches: string[] }[]) => {
      for (const script of scripts) registered.set(script.id, script);
    },
    unregisterContentScripts: async ({ ids }: { ids: string[] }) => {
      for (const id of ids) registered.delete(id);
    },
  },
};
mock.module('wxt/browser', () => ({ browser }));
afterAll(() => mock.restore());
const { syncWebsiteContentScripts } = await import('@/entrypoints/background/website-access.js');
const { watchWebsiteAutofillShutdown } =
  await import('@/entrypoints/content/shared/website-autofill-lifecycle.js');
const { saveFeatureMode } = await import('@/features/settings/feature-mode.js');

test('website scripts require both Extended Autofill and a browser grant', async () => {
  stored.featureMode = { mode: 'extended' };
  await syncWebsiteContentScripts();
  expect(registered.size).toBe(0);

  granted = true;
  await syncWebsiteContentScripts();
  expect(registered.size).toBe(3);
  expect(registered.get('website-autofill')?.matches).toEqual(['<all_urls>']);

  stored.featureMode = { mode: 'minimal' };
  await syncWebsiteContentScripts();
  expect(registered.size).toBe(0);
  expect(granted).toBe(true);

  stored.featureMode = { mode: 'extended', features: { autofill: false } };
  await syncWebsiteContentScripts();
  expect(registered.size).toBe(0);
});

test('revocation stops both existing frame listeners without treating initial lack of access as revocation', async () => {
  stored.featureMode = { mode: 'extended' };
  granted = false;
  delete stored.websiteAccessGranted;
  const stopGate = mock(() => {});
  const stopRuntime = mock(() => {});
  const unwatchGate = watchWebsiteAutofillShutdown(stopGate);
  const unwatchRuntime = watchWebsiteAutofillShutdown(stopRuntime);
  try {
    await syncWebsiteContentScripts();
    expect(stopGate).not.toHaveBeenCalled();
    expect(stopRuntime).not.toHaveBeenCalled();

    granted = true;
    await syncWebsiteContentScripts();
    expect(registered.size).toBe(3);
    expect(stopRuntime).not.toHaveBeenCalled();

    granted = false;
    await syncWebsiteContentScripts();
    expect(stopGate).toHaveBeenCalledTimes(1);
    expect(stopRuntime).toHaveBeenCalledTimes(1);
    expect(registered.size).toBe(0);
    expect(messageListeners.size).toBe(0);
  } finally {
    unwatchGate();
    unwatchRuntime();
  }
});

test('concurrent Settings patches preserve separate edits and an independent mode change', async () => {
  stored.featureMode = { mode: 'extended', features: { autofill: false } };
  await Promise.all([
    saveFeatureMode({ features: { activity: false } }),
    saveFeatureMode({ mode: 'minimal' }),
    saveFeatureMode({ features: { automation: false } }),
  ]);
  expect(stored.featureMode).toEqual({
    mode: 'minimal',
    features: {
      autofill: false,
      organize: true,
      activity: false,
      automation: false,
      advanced: true,
    },
  });
});
