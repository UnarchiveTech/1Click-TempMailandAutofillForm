import type { View } from '@/features/types/view-types.js';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import type { OpenedMessageTab } from './message-tabs.js';

export type InlineSettingsPage = 'toolbarButtons' | 'htmlRendering' | 'navbarOrder' | 'pageZoom';
export type SettingsTab = `settings:${InlineSettingsPage}`;
export type UtilityView =
  | Extract<
      View,
      | 'settings'
      | 'about'
      | 'analytics'
      | 'mailProvider'
      | 'keybindings'
      | 'constantsSettings'
      | 'diagnostics'
      | 'storagePerformance'
      | 'addressAccentColors'
    >
  | SettingsTab;
export interface OpenedUtilityTab {
  key: string;
  view: UtilityView;
}
export type WorkspaceTab = OpenedMessageTab | OpenedUtilityTab;
export const UTILITY_TABS: Record<UtilityView, { labelKey: string; icon: KnownIconName }> = {
  settings: { labelKey: 'common.settings', icon: 'settings' },
  about: { labelKey: 'nav.about', icon: 'info' },
  analytics: { labelKey: 'nav.activity', icon: 'analytics' },
  mailProvider: { labelKey: 'mailProvider.title', icon: 'mail' },
  keybindings: { labelKey: 'keyboardShortcuts.title', icon: 'key' },
  constantsSettings: { labelKey: 'settings.developerConstants', icon: 'settings' },
  diagnostics: { labelKey: 'diagnostics.title', icon: 'settings' },
  storagePerformance: { labelKey: 'storagePerformance.title', icon: 'database' },
  addressAccentColors: { labelKey: 'preferences.perAddressAccent', icon: 'lightMode' },
  'settings:toolbarButtons': { labelKey: 'settings.toolbarButtonsTitle', icon: 'settings' },
  'settings:htmlRendering': { labelKey: 'settings.htmlRenderingTitle', icon: 'code' },
  'settings:navbarOrder': { labelKey: 'settings.navbarOrderTitle', icon: 'settings' },
  'settings:pageZoom': { labelKey: 'preferences.pageZoomTitle', icon: 'expand' },
};
export function isUtilityView(view: View | SettingsTab): view is UtilityView {
  return Object.keys(UTILITY_TABS).includes(view);
}
export function settingsPageFor(view: UtilityView): InlineSettingsPage | null {
  return view.startsWith('settings:')
    ? (view.slice('settings:'.length) as InlineSettingsPage)
    : null;
}
export function utilityRoute(view: UtilityView): View {
  return settingsPageFor(view) ? 'settings' : (view as View);
}
export function isSettingsTab(view: UtilityView): boolean {
  return view !== 'settings' && view !== 'about' && view !== 'analytics';
}
export const utilityTabKey = (view: UtilityView) => `view:${view}`;
export function addUtilityTab(tabs: OpenedUtilityTab[], view: UtilityView): OpenedUtilityTab[] {
  if (isSettingsTab(view) && !tabs.some((tab) => tab.view === 'settings'))
    tabs = [...tabs, { key: utilityTabKey('settings'), view: 'settings' }];
  return tabs.some((tab) => tab.view === view)
    ? tabs
    : [...tabs, { key: utilityTabKey(view), view }];
}
