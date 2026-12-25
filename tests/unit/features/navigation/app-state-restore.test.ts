import { afterAll, expect, mock, test } from 'bun:test';
import type { AppStateRestoreDeps } from '@/features/navigation/app-state-restore.js';
import type { AutofillTab, View } from '@/features/types/view-types.js';
import type { Email } from '@/utils/types.js';

afterAll(() => mock.restore());
mock.module('@/utils/storage/vault-lock.js', () => ({ isVaultLocked: async () => false }));
const { createAppStateRestoreController } = await import(
  '@/features/navigation/app-state-restore.js'
);

function harness(state: Record<string, unknown>, selectedEmail = '') {
  const local: Record<string, unknown> = { expandedAppState: state };
  let view: View = 'mailbox';
  let thread: Email[] = [];
  let tab: AutofillTab = 'profiles';
  let organize = 'tags';
  const noop = () => {};
  const deps: AppStateRestoreDeps = {
    ext: {
      storage: {
        local: {
          get: async () => ({ ...local }),
          remove: async (keys: string[]) => {
            for (const key of keys) delete local[key];
          },
        },
      },
    } as unknown as Browser,
    context: 'app',
    getLayoutSplit: () => true,
    getLayoutVerticalSplit: () => false,
    getAllAddresses: () =>
      typeof state.selectedEmail === 'string'
        ? [
            {
              id: 'fixture',
              address: state.selectedEmail,
              provider: 'guerrilla',
              createdAt: 0,
              expiresAt: 0,
            },
          ]
        : [],
    getEmails: () => [],
    getCurrentView: () => view,
    getSelectedEmail: () => selectedEmail,
    getSelectedThread: () => thread,
    setCurrentView: (value) => {
      view = value;
    },
    setAutofillTab: (value) => {
      tab = value;
    },
    setOrganizeTab: (value) => {
      organize = value;
    },
    setSettingsSubpage: noop,
    setPreviousViewBeforeSubpage: noop,
    setMgmtTab: noop,
    setMgmtSearch: noop,
    setArchivedSearch: noop,
    setSelectedThread: (value) => {
      thread = value;
    },
    setCurrentEmailDetail: noop,
    setSplitSecondaryView: noop,
    setMailProviderSplitOpen: noop,
    setSplitPaneCollapsed: noop,
    setLoading: noop,
    selectAddress: async (address) => {
      selectedEmail = address;
    },
    checkMessages: async () => {},
    openMessageDetail: noop,
    evaluateProviderFailoverAfterRefresh: async () => {},
    tick: async () => {},
  };
  return {
    controller: createAppStateRestoreController(deps),
    current: () => ({ view, tab, organize }),
    deps,
    local,
  };
}

test('expanded app restores each valid Autofill tab and consumes the handoff once', async () => {
  for (const tab of ['profiles', 'credentials', 'sites'] as const) {
    const { controller, current, local } = harness({
      currentView: 'autofill',
      autofillTab: tab,
      organizeTab: 'filters',
    });
    await controller.restore(Promise.resolve());
    expect(current()).toEqual({ view: 'autofill', tab, organize: 'filters' });
    expect(local.expandedAppState).toBeUndefined();
    controller.stop();
  }
});

test('expanded app restores the selected tab without rechecking an already active inbox', async () => {
  const address = 'demo.user@example.com';
  const { controller, current, deps } = harness(
    {
      currentView: 'autofill',
      autofillTab: 'credentials',
      selectedEmail: address,
    },
    address
  );
  const reselect = mock(async () => {});
  deps.selectAddress = reselect;
  await controller.restore(Promise.resolve());
  expect(reselect).not.toHaveBeenCalled();
  expect(current()).toMatchObject({ view: 'autofill', tab: 'credentials' });
  controller.stop();
});
test('unrecognized stored subtabs do not become navigation state', async () => {
  const { controller, current } = harness({
    currentView: 'autofill',
    autofillTab: 'broken',
    organizeTab: 'broken',
  });
  await controller.restore(Promise.resolve());
  expect(current()).toEqual({ view: 'autofill', tab: 'profiles', organize: 'tags' });
  controller.stop();
});

test('late restoration cannot reopen an old message after the user changes selection', async () => {
  const restored = { id: 'original', subject: 'Restored message' } as Email;
  const chosen = { id: 'chosen', subject: 'New selection' } as Email;
  const { controller, deps, local } = harness({
    currentView: 'mailView',
    selectedThread: [restored],
  });
  const hydrationTick = Promise.withResolvers<void>();
  const refresh = Promise.withResolvers<void>();
  local.activeAddressId = 'fixture';
  deps.tick = () => hydrationTick.promise;
  deps.checkMessages = () => refresh.promise;
  deps.getEmails = () => [{ ...restored, subject: 'Refreshed original' }];
  try {
    await controller.restore(Promise.resolve());
    expect(deps.getSelectedThread()).toEqual([restored]);
    deps.setSelectedThread([chosen]);
    hydrationTick.resolve();
    refresh.resolve();
    await refresh.promise;
    expect(deps.getSelectedThread()).toEqual([chosen]);
    deps.setSelectedThread([]);
    await new Promise((resolve) => setTimeout(resolve, 650));
    expect(deps.getSelectedThread()).toEqual([]);
  } finally {
    controller.stop();
  }
});
