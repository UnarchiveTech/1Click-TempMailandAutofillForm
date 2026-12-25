/**
 * Last-good view state so ErrorBoundary can "revert last action".
 *
 * Only view preferences and the current selection are kept. User data
 * (addresses, mail, identities, logins) is deliberately NOT snapshotted:
 * restoring it would destroy anything newer and keep deleted mail and
 * credentials in storage.
 */
import { writeWithRetry } from '@/utils/storage/storage-write.js';

const SNAPSHOT_KEY = 'lastGoodUiSnapshot_v1';
const HISTORY_KEY = 'actionHistory_v1';
/** The current state and the one before it, which revert restores. */
const MAX_HISTORY = 2;

const SNAPSHOT_KEYS = [
  'activeAddressId',
  'selectedEmail',
  'selectedProvider',
  'autoRenew',
  'autoCopy',
  'themeMode',
] as const;

export type UiSnapshot = Record<string, unknown> & { _savedAt?: number; _label?: string };

/** Drop everything but view state, including data stored by older builds. */
function viewState(source: Record<string, unknown>): UiSnapshot {
  const out: UiSnapshot = {};
  for (const key of [...SNAPSHOT_KEYS, '_savedAt', '_label']) {
    if (key in source) out[key] = source[key];
  }
  return out;
}

export async function saveLastGoodSnapshot(ext: Browser, label = 'auto'): Promise<void> {
  try {
    const bag = (await ext.storage.local.get([...SNAPSHOT_KEYS])) as Record<string, unknown>;
    const snap: UiSnapshot = { ...viewState(bag), _savedAt: Date.now(), _label: label };
    const { [HISTORY_KEY]: hist = [] } = (await ext.storage.local.get([HISTORY_KEY])) as {
      [HISTORY_KEY]?: UiSnapshot[];
    };
    const previous = Array.isArray(hist) ? hist.map(viewState) : [];
    await writeWithRetry({
      [SNAPSHOT_KEY]: snap,
      [HISTORY_KEY]: [snap, ...previous].slice(0, MAX_HISTORY),
    });
  } catch {
    /* ignore snapshot failures */
  }
}

export async function revertLastAction(ext: Browser): Promise<boolean> {
  try {
    const {
      [HISTORY_KEY]: hist = [],
      [SNAPSHOT_KEY]: single,
      addresses,
    } = (await ext.storage.local.get([HISTORY_KEY, SNAPSHOT_KEY, 'addresses'])) as {
      [HISTORY_KEY]?: UiSnapshot[];
      [SNAPSHOT_KEY]?: UiSnapshot;
      addresses?: Array<{ id?: string; address?: string }>;
    };
    // Prefer previous history entry (index 1) so we undo the last mutation after a good state
    const list = Array.isArray(hist) ? hist : [];
    const target = list[1] || list[0] || single;
    if (!target || typeof target !== 'object') return false;

    const restore: Record<string, unknown> = viewState(target);
    delete restore._savedAt;
    delete restore._label;
    // Never select an inbox that has since been removed.
    const live = Array.isArray(addresses) ? addresses : [];
    if (!live.some((a) => a.id === restore.activeAddressId)) delete restore.activeAddressId;
    if (!live.some((a) => a.address === restore.selectedEmail)) delete restore.selectedEmail;
    if (Object.keys(restore).length === 0) return false;
    await writeWithRetry(restore);
    return true;
  } catch {
    /* ignore */
    return false;
  }
}

export async function hardResetFromBoundary(ext: Browser): Promise<void> {
  let resetMarker: { lastHardReset?: number; forceNewSessions?: boolean } | null = null;
  try {
    const response = (await ext.runtime.sendMessage({ type: 'hardReset' })) as {
      success?: boolean;
      lastHardReset?: number;
      forceNewSessions?: boolean;
    } | null;
    if (response?.success && response.forceNewSessions) {
      resetMarker = {
        lastHardReset: response.lastHardReset,
        forceNewSessions: true,
      };
    }
  } catch {
    /* ignore */
  }
  try {
    await ext.storage.local.clear();
  } catch {
    /* ignore */
  }
  try {
    if ('sync' in ext.storage && ext.storage.sync) {
      await ext.storage.sync.clear();
    }
  } catch {
    /* ignore */
  }
  if (resetMarker) {
    try {
      await writeWithRetry({
        lastHardReset: resetMarker.lastHardReset ?? Date.now(),
        forceNewSessions: true,
      });
    } catch {
      /* ignore */
    }
  }
}
