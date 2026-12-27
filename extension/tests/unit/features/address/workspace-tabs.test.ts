import { expect, test } from 'bun:test';
import {
  addUtilityTab,
  isUtilityView,
  settingsPageFor,
  UTILITY_TABS,
  utilityRoute,
  utilityTabKey,
} from '@/features/address/workspace-tabs.js';

test('utility tabs have stable identities and never duplicate a page', () => {
  const tabs = addUtilityTab(addUtilityTab([], 'settings'), 'analytics');
  expect(addUtilityTab(tabs, 'settings')).toBe(tabs);
  expect(tabs.map((tab) => tab.key)).toEqual(['view:settings', 'view:analytics']);
  expect(utilityTabKey('about')).toBe('view:about');
  expect(isUtilityView('mailbox')).toBe(false);
});

test('settings children retain a separate parent and stable closable identities', () => {
  const tabs = addUtilityTab([], 'settings:navbarOrder');
  expect(tabs.map((tab) => tab.view)).toEqual(['settings', 'settings:navbarOrder']);
  expect(addUtilityTab(tabs, 'settings:navbarOrder')).toBe(tabs);
  const extended = addUtilityTab(tabs, 'keybindings');
  expect(extended.map((tab) => tab.view)).toEqual([
    'settings',
    'settings:navbarOrder',
    'keybindings',
  ]);
  expect(settingsPageFor('settings:navbarOrder')).toBe('navbarOrder');
  expect(utilityRoute('settings:navbarOrder')).toBe('settings');
  expect(utilityRoute('keybindings')).toBe('keybindings');
  expect(settingsPageFor('settings')).toBeNull();
  for (const view of [
    'mailProvider',
    'diagnostics',
    'addressAccentColors',
    'storagePerformance',
    'constantsSettings',
    'keybindings',
  ] as const) {
    expect(isUtilityView(view)).toBe(true);
    expect(UTILITY_TABS[view].labelKey).toBeTruthy();
  }
});
