import { afterEach, expect, test } from 'bun:test';
import { get } from 'svelte/store';
import {
  clearSidebarActiveTabs,
  setSidebarActiveTabs,
  sidebarActiveTabsStore,
} from '@/ui/components/composites/tabs-sidebar-store.js';

afterEach(() => setSidebarActiveTabs(null));
test('a late outgoing crossfade instance restores the surviving page tabs', () => {
  const incoming = {
    view: 'automation' as const,
    tabs: [{ id: 'sites', label: 'Site rules' }],
    activeTab: 'sites',
    onchange: () => {},
  };
  const transient = { ...incoming };
  setSidebarActiveTabs(incoming);
  setSidebarActiveTabs(transient);
  clearSidebarActiveTabs(transient);
  expect(get(sidebarActiveTabsStore)).toBe(incoming);
  clearSidebarActiveTabs(incoming);
  expect(get(sidebarActiveTabsStore)).toBeNull();
});
test('outgoing tabs cannot clear the incoming page, including identical descriptors', () => {
  const outgoing = {
    view: 'automation' as const,
    tabs: [{ id: 'mailbox', label: 'Mailbox rules' }],
    activeTab: 'mailbox',
    onchange: () => {},
  };
  const incoming = { ...outgoing };
  setSidebarActiveTabs(outgoing);
  setSidebarActiveTabs(incoming);
  clearSidebarActiveTabs(outgoing);
  expect(get(sidebarActiveTabsStore)).toEqual(incoming);
  clearSidebarActiveTabs(incoming);
  expect(get(sidebarActiveTabsStore)).toBeNull();
});
