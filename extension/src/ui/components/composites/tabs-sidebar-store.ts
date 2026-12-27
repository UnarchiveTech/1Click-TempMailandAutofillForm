/**
 * Active Page Tabs Store.
 *
 * Allows any page rendering `<Tabs showInSidebar />` to automatically and
 * dynamically publish its tabs, active state, badges, and click handlers to the
 * sidebar navigation without any hardcoding in SidebarNav.
 */
import { writable } from 'svelte/store';
import type { View } from '@/features/types/view-types.js';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';

export interface TabItem {
  id: string;
  label: string;
  description?: string;
  icon?: KnownIconName;
  subheading?: string;
  badge?: number | string | null;
}

export interface SidebarActiveTabsState {
  view?: View;
  tabs: TabItem[];
  activeTab: string;
  onchange: (id: string) => void;
}

export const sidebarActiveTabsStore = writable<SidebarActiveTabsState | null>(null);
/** True only while the mounted, expanded sidebar exposes the current page's submenu. */
export const sidebarTabsVisible = writable(false);

let currentState: SidebarActiveTabsState | null = null;
// Publishers can overlap during view crossfades; each effect removes only its
// own descriptor, restoring the remaining mounted page instead of clearing it.
const mountedTabs = new Map<SidebarActiveTabsState, true>();

function areTabsEqual(a: TabItem[], b: TabItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ta = a[i];
    const tb = b[i];
    if (
      ta?.id !== tb?.id ||
      ta?.label !== tb?.label ||
      ta?.description !== tb?.description ||
      ta?.badge !== tb?.badge ||
      ta?.icon !== tb?.icon ||
      ta?.subheading !== tb?.subheading
    ) {
      return false;
    }
  }
  return true;
}

export function setSidebarActiveTabs(state: SidebarActiveTabsState | null) {
  if (state === null) mountedTabs.clear();
  else {
    mountedTabs.delete(state);
    mountedTabs.set(state, true);
  }
  if (state === null && currentState === null) return;
  if (state === null) {
    currentState = null;
    sidebarActiveTabsStore.set(null);
    return;
  }
  if (
    currentState !== null &&
    currentState.view === state.view &&
    currentState.activeTab === state.activeTab &&
    areTabsEqual(currentState.tabs, state.tabs)
  ) {
    const sameHandler = currentState.onchange === state.onchange;
    // Always transfer cleanup ownership, even when the visible payload is equal.
    currentState = state;
    if (sameHandler) return;
    sidebarActiveTabsStore.set(currentState);
    return;
  }
  currentState = state;
  sidebarActiveTabsStore.set(state);
}

/** An outgoing page must not clear the replacement page's published tabs. */
export function clearSidebarActiveTabs(owner: SidebarActiveTabsState) {
  mountedTabs.delete(owner);
  if (currentState === owner) {
    const remaining = Array.from(mountedTabs.keys());
    currentState = remaining[remaining.length - 1] ?? null;
    sidebarActiveTabsStore.set(currentState);
  }
}
