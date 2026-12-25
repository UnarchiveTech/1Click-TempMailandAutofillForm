import type { AutofillTab, OrganizeTab, View } from '@/features/types/view-types.js';
import { PRODUCT_TOUR_STEPS } from './tour-steps.js';
import type { ProductTourStep } from './tour-types.js';

export const PAGE_TOUR_VERSION = 1;
export const PAGE_TOUR_HISTORY_KEY = 'pageTourHistory';

function existing(...ids: string[]): ProductTourStep[] {
  return PRODUCT_TOUR_STEPS.filter((step) => ids.includes(step.id)).map(
    ({ view: _view, ...step }) => step
  );
}
function intro(titleKey: string, bodyKey: string): ProductTourStep[] {
  return [{ id: titleKey, titleKey, bodyKey, placement: 'center' }];
}

/** Actual routing identifiers, including settings and record-detail pages.
 * Guides stay on the visited page; they never navigate to another destination. */
const PAGE_TOURS: Record<View, ProductTourStep[]> = {
  mailbox: existing(
    'tempEmail',
    'doubleTapCopy',
    'createAddress',
    'searchFilter',
    'searchPills',
    'excludeSyntax',
    'emailList',
    'holdSelect',
    'attachmentBadge'
  ),
  addresses: [
    ...existing('manageAddresses'),
    ...intro('address.sortBy', 'savedLoginInfo.dragHint'),
    ...intro('selection.select', 'address.holdToSelectHint'),
  ],
  autofill: existing('autofillHub', 'autofillProfiles', 'autofillCredentials'),
  identities: existing('autofillProfiles'),
  loginInfo: existing('autofillCredentials'),
  settings: existing('settings'),
  about: existing('about'),
  analytics: intro('nav.activity', 'activity.subtitle'),
  automation: [
    ...intro('automation.mailboxRulesTitle', 'automation.mailboxRulesHint'),
    ...intro('intelligence.rulesTitle', 'automation.rulePriorityHint'),
  ],
  organize: intro('nav.organize', 'preferences.tagManagementDescription'),
  tagManagement: intro('nav.tagManagement', 'preferences.tagManagementDescription'),
  labelManagement: intro('nav.labelManagement', 'preferences.emailLabelManagementDescription'),
  filtersManagement: intro('nav.savedSearches', 'preferences.filtersManagementDescription'),
  addressView: intro('nav.addresses', 'address.splitEmptyHint'),
  mailView: existing('attachmentBadge'),
  keybindings: intro('nav.keyboardShortcuts', 'shortcutDiscovery.holdHint'),
  mailProvider: intro('preferences.mailProviderSettings', 'preferences.mailProviderDescription'),
  storagePerformance: intro(
    'preferences.storageAndPerformance',
    'preferences.storageAndPerformanceDescription'
  ),
  addressAccentColors: intro(
    'preferences.perAddressAccent',
    'preferences.perAddressAccentDescription'
  ),
  constantsSettings: intro(
    'settings.developerConstants',
    'preferences.showDeveloperOptionsDescription'
  ),
  diagnostics: intro('preferences.sectionDiagnostics', 'diagnostics.menuDescription'),
  playground: intro('playground.title', 'playground.subtitle'),
};

export function pageTour(
  view: View,
  section?: AutofillTab | OrganizeTab
): { id: string; steps: ProductTourStep[] } {
  const id = section && (view === 'autofill' || view === 'organize') ? `${view}:${section}` : view;
  let steps = PAGE_TOURS[view];
  if (view === 'autofill' && section === 'profiles') steps = existing('autofillProfiles');
  if (view === 'autofill' && section === 'credentials') steps = existing('autofillCredentials');
  if (view === 'autofill' && section === 'sites')
    steps = intro('nav.sites', 'savedLoginInfo.sitesEmptyDescription');
  if (view === 'organize' && section === 'labels') steps = PAGE_TOURS.labelManagement;
  if (view === 'organize' && section === 'filters') steps = PAGE_TOURS.filtersManagement;
  return { id, steps };
}

/** A short cross-page overview; first-visit guides cover each page in depth. */
export const PRODUCT_OVERVIEW_STEPS = PRODUCT_TOUR_STEPS.filter((step) =>
  ['welcome', 'footerNav', 'manageAddresses', 'autofillHub', 'settings', 'about', 'done'].includes(
    step.id
  )
);
