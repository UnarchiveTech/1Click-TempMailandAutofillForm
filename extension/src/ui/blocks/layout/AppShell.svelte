<script lang="ts">
import { onMount, tick } from 'svelte';
import { cubicOut } from 'svelte/easing';
import { fly } from 'svelte/transition';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { workflowLaunchRequest } from '@/features/accounts/workflow-launch.js';
import {
  flushQueuedEmailReadState,
  queueEmailReadStates,
} from '@/features/address/address-actions.js';
import {
  type MarkReadUnreadDeps,
  markAddressesReadUnread,
} from '@/features/address/mailbox-read-state.js';
import type { OpenedMessageTab } from '@/features/address/message-tabs.js';
import type { FailoverState } from '@/features/address/provider-failover.js';
import { parseSavedSearchFilters } from '@/features/address/use-email-filters.js';
import type { SaveFilterInput } from '@/features/address/use-saved-search-filters.js';
import {
  type InlineSettingsPage,
  isUtilityView,
  type OpenedUtilityTab,
  settingsPageFor,
  type UtilityView,
  utilityRoute,
  utilityTabKey,
} from '@/features/address/workspace-tabs.js';
import { AUTOMATION_SEARCH_PARAM } from '@/features/automation/saved-search.js';
import { checkLinkDestination } from '@/features/intelligence/link-destination-check.js';
import { filterForShortcut } from '@/features/keyboard-shortcuts/filter-shortcuts.js';
import { liveKeybindings } from '@/features/keyboard-shortcuts/live-bindings.js';
import { PRODUCT_OVERVIEW_STEPS } from '@/features/product-tour/page-tours.js';
import {
  allowsView,
  DEFAULT_FEATURES,
  hasFeature,
  PREVIEW_FEATURES,
  type PreviewFeature,
  saveFeatureMode,
} from '@/features/settings/feature-mode.js';
import { featureMode } from '@/features/settings/feature-mode-store.js';
import type { PageZoomDirection, PageZoomSettings } from '@/features/settings/page-zoom.js';
import type { SettingsSetters, SettingsState } from '@/features/settings/settings-state.svelte.js';
import type { ContrastLevel, ThemeMode } from '@/features/theme/theme-actions.js';
import { isView, type View } from '@/features/types/view-types.js';
// --- Overlays / dialogs / feedback ---
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import LabelEditDialog from '@/ui/blocks/dialogs/LabelEditDialog.svelte';
import PostUnsubscribeDialog from '@/ui/blocks/dialogs/PostUnsubscribeDialog.svelte';
import WebmcpCreateConfirm from '@/ui/blocks/dialogs/WebmcpCreateConfirm.svelte';
import ClipboardCountdown from '@/ui/blocks/feedback/ClipboardCountdown.svelte';
import OfflineBanner from '@/ui/blocks/feedback/OfflineBanner.svelte';
import ToastContainer from '@/ui/blocks/feedback/ToastContainer.svelte';
import type { ToastType } from '@/ui/blocks/feedback/toast-types.js';
// --- Shell child components (view router) ---
import AddressDetailPane from '@/ui/blocks/layout/AddressDetailPane.svelte';
import FloatingFooter from '@/ui/blocks/layout/FloatingFooter.svelte';
import Header from '@/ui/blocks/layout/Header.svelte';
import LazyOverlayFallback from '@/ui/blocks/layout/LazyOverlayFallback.svelte';
import { loadLazyComponent } from '@/ui/blocks/layout/lazy-view.svelte.js';
import MailboxSplitView from '@/ui/blocks/layout/MailboxSplitView.svelte';
import SidebarNav from '@/ui/blocks/layout/SidebarNav.svelte';
import type {
  OverlaySetters,
  OverlayState,
} from '@/ui/blocks/layout/use-layout-overlays.svelte.js';
import { useSelectionKeyboard } from '@/ui/blocks/layout/use-selection-keyboard.svelte.js';
import { type ToastFn } from '@/ui/blocks/layout/use-toast.js';
import ViewFallback from '@/ui/blocks/layout/ViewFallback.svelte';
import WorkspaceHeader from '@/ui/blocks/layout/WorkspaceHeader.svelte';
import type { SaveFilterFn } from '@/ui/blocks/mail/filter-list-props.js';
import ListSelectionBar from '@/ui/blocks/mail/ListSelectionBar.svelte';
import ItemDragFeedback from '@/ui/blocks/overlays/ItemDragFeedback.svelte';
import PageTour from '@/ui/blocks/overlays/PageTour.svelte';
import type { PaletteCommand } from '@/ui/blocks/overlays/palette-command-types.js';
import AppLoadingSkeleton from '@/ui/components/composites/AppLoadingSkeleton.svelte';
import EmptyState from '@/ui/components/composites/EmptyState.svelte';
import ManagementDialog from '@/ui/components/composites/ManagementDialog.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Icon from '@/ui/components/icons/Icon.svelte';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { addressTagsList } from '@/utils/address/address-tags.js';
import { findRefillFrame } from '@/utils/browser/refill-frame.js';
// --- Utilities used by inline handlers in the shell template ---
import { copyToClipboardAndSchedulePurge } from '@/utils/clipboard/clipboard.js';
import { CONSTANTS } from '@/utils/constants.js';
import { AddressCreationError } from '@/utils/errors.js';
import { isRTL } from '@/utils/i18n/i18n.js';
import { createTranslator } from '@/utils/i18n/i18n-utils.js';
import { logError } from '@/utils/logger.js';
import {
  getAddresses,
  getArchivedEmailsForAddress,
  getStoredEmailsForAddress,
  type SidebarPosition,
  type UiDensity,
} from '@/utils/storage/storage-keys.js';
import { restoreImportUndo } from '@/utils/storage/storage-snapshot.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { formatBytes, getStorageUsage } from '@/utils/storage/storageMonitor.js';
import { isUndoCurrent } from '@/utils/storage/undo-generation.js';
import { localDateStamp } from '@/utils/time/time-format.js';
import type {
  ActivityEvent,
  Address,
  CredentialsHistoryItem,
  Email,
  Identity,
  SavedSearchFilter,
} from '@/utils/types.js';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { draggedItems } from '@/utils/ui/item-drag.js';
import { PORTAL_Z_CLASS, portalDialogAction } from '@/utils/ui/portal-layers.js';
import { useReducedMotion } from '@/utils/ui/reduced-motion.svelte.js';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';
import { activeSelectionStore, selectionFor } from '@/utils/ui/selection-registry.js';
import type { ConfirmDialogState } from '@/utils/ui/toast-and-confirm-types.js';
import { hostMatchesDomainScope, normalizeDomain } from '@/utils/validation.js';

// --- Child prop types (single source of truth per component) ---
const workspaceFilters = loadLazyComponent(() => import('@/ui/blocks/mail/FilterList.svelte'));
const addressesRoute = loadLazyComponent(() => import('./AddressesSplitView.svelte'));
const autofillRoute = loadLazyComponent(() => import('./AutofillSplitView.svelte'));
const settingsRoute = loadLazyComponent(() => import('./SettingsViewShell.svelte'));
const secondaryRoute = loadLazyComponent(() => import('./SecondaryViews.svelte'));
const motionPreference = useReducedMotion();
const onboarding = loadLazyComponent(() => import('@/ui/blocks/overlays/Onboarding.svelte'));
const createAddressDialog = loadLazyComponent(
  () => import('@/ui/blocks/dialogs/CreateAddressDialog.svelte')
);
const tagDialog = loadLazyComponent(() => import('@/ui/blocks/dialogs/TagDialog.svelte'));
const commandPalette = loadLazyComponent(
  () => import('@/ui/blocks/overlays/CommandPalette.svelte')
);
const cheatSheet = loadLazyComponent(
  () => import('@/ui/blocks/overlays/KeyboardShortcutsCheatSheet.svelte')
);
const productTour = loadLazyComponent(() => import('@/ui/blocks/overlays/ProductTour.svelte'));
type SettingsActions = {
  updateAutoRefreshInterval: (intervalMs: number) => Promise<void>;

  save: () => Promise<void>;
  toggleDeveloperSettings: () => Promise<void>;
  toggleEnableLogging: () => Promise<void>;
  handleProviderChange: (provider: string) => Promise<void>;
  saveAutoCopy: () => Promise<void>;
  saveAutoRenew: () => Promise<void>;
  saveAutoRenewScope: () => Promise<void>;
  saveAutoRenewWindowMinutes: () => Promise<void>;
  handleColorChange: (color: string) => Promise<void>;
  loadProviderInstances: () => Promise<void>;
  addCustomInstance: (
    name: string,
    url: string,
    edit?: { provider: string; instanceId: string }
  ) => undefined | Promise<boolean | undefined>;
  hardReset: () => Promise<void>;
};

type OverlayActions = {
  openQrDialog: (email?: string) => void;
  closeQrDialog: () => void;
  downloadQrCode: () => void;
  copyQrImage: () => Promise<void>;
  showConfirm: AppShellProps['showConfirm'];
  closeConfirm: () => void;
  startProductTour: () => void | Promise<void>;
  finishProductTour: () => void | Promise<void>;
  skipProductTour: () => void | Promise<void>;
};

const MIN_VIEWPORT_SIZE = 360;

/** The selection strip's measured height, used to reserve space above it. */
let selectionBarHeightPx = $state(0);

// The strip's keys live here with the strip: one window listener, routed through
// the registry to whichever list is on screen (`use-selection-keyboard`).
useSelectionKeyboard(() => settingsState.keybindings);

type AnalyticsState = {
  createdAt: string | number | undefined;
  accountsCreated: number;
  emailsReceived: number;
  otpsDetected: number;
  notificationsSent: number;
  extensionOpens?: number;
  emailsRead?: number;
  pageVisits?: Record<string, number>;
};

type AppShellProps = {
  // --- Shell chrome (read-only) ---
  context: 'popup' | 'sidepanel' | 'app';
  contentReloadRequiredTabId?: number | null;
  onReloadRequiredTab?: () => void | Promise<void>;
  layoutWide: boolean;
  isOffline: boolean;
  offlineDismissed: boolean;
  isOnboardingShell: boolean;
  onboardingSkipped: boolean;
  onSkipOnboarding: () => void;
  contentBottomSafeAreaPx: number;
  themeMode: ThemeMode;
  contrastLevel: ContrastLevel;
  totalUnreadCount: number;
  showHeaderBack: boolean;
  isMoreOnlyPage: boolean;
  headerPageTitle: string;
  headerPageIcon?: KnownIconName;
  uiDensity: UiDensity;
  hideFloatingFooterForDetail: boolean;
  addressBootstrapReady: boolean;
  loading: boolean;
  loadingEmails: boolean;
  version: string;
  activeViewForExpand: View;
  layoutRootEl?: HTMLElement | null;

  // --- View routing state (bindable - mutated by shell closures) ---
  currentView?: View;
  accountSelectorDropdownOpen?: boolean;
  organizeTabValue?: 'tags' | 'labels' | 'filters';
  organizeTabSignal?: number;
  autofillTabValue?: 'profiles' | 'credentials' | 'sites';
  autofillTabSignal?: number;
  paletteWebsiteFilter?: string;
  paletteWebsiteFilterSignal?: number;
  tagCreateSignal?: number;
  labelCreateSignal?: number;
  identityCreateSignal?: number;
  vaultLockSignal?: number;
  savedLoginsFocusSignal?: number;
  settingsSubpage?: string | null;
  previousViewBeforeSubpage?: View | null;
  selectedThread?: Email[];
  openMessageTabs: OpenedMessageTab[];
  utilityTabs: OpenedUtilityTab[];
  openUtilityTab: (view: UtilityView) => void;
  expandUtilityPage: (view: UtilityView) => void;
  activeUtilityView: UtilityView | null;
  activeMessageTabKey: string;
  selectMessageTab: (key: string) => void;
  closeMessageTab: (key: string) => void;
  onMessageScroll: (key: string, scrollTop: number) => void;
  splitSecondaryView?: View | null;
  splitListWidthPx?: number;
  mailProviderSplitOpen?: boolean;
  currentEmailDetail?: Address | null;
  selectedAddresses?: Set<string>;
  mgmtTab?: string;
  mgmtSearch?: string;
  automationInitialSender?: string;
  displayedEmail?: string;
  mailboxListTab?: 'inbox' | 'archived' | 'deleted' | 'storedLocally' | 'all';
  activeMailboxLabel?: string | null;

  // --- Mailbox filter state (bindable - mutated by search callbacks) ---
  sortBy?: string;
  otpOnly?: boolean;
  unreadOnly?: boolean;
  hasAttachment?: boolean;
  senderDomain?: string;
  senderEmail?: string;
  recipient?: string;
  subject?: string;
  notSenderDomain?: string;
  notSenderEmail?: string;
  notRecipient?: string;
  notSubject?: string;
  selectedSenders?: string[];
  dateFrom?: string;
  dateTo?: string;
  loginInfoEmailFilter?: string;
  identitiesEmailFilter?: string;

  // --- Grouped settings and overlays ---
  settingsState: SettingsState;
  settingsSetters: SettingsSetters;
  settingsActions: SettingsActions;
  pageZoomSettings: PageZoomSettings;
  globalZoomScale: number;
  onTogglePageZoom: (view: View, enabled: boolean) => void;
  onChangePageZoom: (view: View, direction: PageZoomDirection) => void;
  onApplyAutoRenewToAll: (value: boolean) => Promise<number>;
  overlayState: OverlayState;
  overlaySetters: OverlaySetters;
  overlayActions: OverlayActions;

  // --- Remaining bind targets ---
  bottomFloatingLayerEl?: HTMLElement | null;
  qrCanvas?: HTMLCanvasElement | null;
  qrDialogEmail?: string | null;
  tooltipRef?: HTMLElement | null;
  splitHostRef?: HTMLElement | null;

  // --- Read-only data ---
  accounts: Address[];
  allAddresses: Address[];
  unreadByAddress: Record<string, number>;
  selectedProvider: string;
  selectedEmail: string;
  emails: Email[];
  savedLogins: CredentialsHistoryItem[];
  allStoredEmails: Record<string, Email[]>;
  exportWizardAddress: Address | null;
  exportWizardMessages: Email[];
  sidebarMailboxLabels: string[];
  mailboxLabelCounts: Record<string, number>;
  mailboxFolderCounts: Record<string, number>;
  sidebarLiveCount: number;
  sidebarInactiveCount: number;
  sidebarTagCount: number;
  sidebarLabelCount: number;
  sidebarFilterCount: number;
  sidebarProfileCount: number;
  sidebarCredentialCount: number;
  mgmtAddresses: Address[];
  allSelected: boolean;
  loadingAddresses: boolean;
  addressViewTagDialogOpen: boolean;
  addressViewTagTarget: Address | null;
  addressViewTagTargets: Address[];
  allExistingTags: string[];
  allTagColors: Record<string, string>;
  allTagAddresses: Record<string, string[]>;
  highlightAddress: string | null;
  layoutSplit: boolean;
  layoutVerticalSplit: boolean;
  splitModeFlash: boolean;
  showSplitPane: boolean;
  splitPaneCollapsed: boolean;
  /** Icon-only sidebar rail (persisted in AppLayout). */
  sidebarCollapsed: boolean;
  sidebarPosition: SidebarPosition;
  /** Expand/collapse the sidebar rail (AppLayout owns + persists the state). */
  onToggleSidebarCollapse: () => void;
  /** Density switch requested by the sidebar rail (AppLayout owns + persists). */
  onDensityChange?: (value: UiDensity) => void;
  hasPrevMessage: boolean;
  hasNextMessage: boolean;
  prevMessage?: Email;
  nextMessage?: Email;
  analytics: AnalyticsState;
  analyticsLoading: boolean;
  savedSearchFilters: SavedSearchFilter[];
  identities: Identity[];
  selectedIdentityId: string | null;
  identityEditIdSignal: string;
  autofillBlocklist: string[];
  scrollChromeHidden: boolean;
  searchQuery: string;
  filteredEmails: Email[];
  latestOtp: string;
  latestOtpSender: string;
  latestOtpSenderName: string;
  otpContext: string;
  formDetected: boolean;
  humanVerificationRequired: boolean;
  archivedSectionOpen: 'active' | 'archived' | 'expired' | null;
  providerFailoverHint: FailoverState | null;
  archivedSearch: string;
  confirmDialog: ConfirmDialogState | null;
  paletteCommands: PaletteCommand[];
  retentionCleanupDismissed: boolean;
  oldEmailCount: number;
  showQuotaBanner: boolean;

  // --- Callbacks (delegated to AppLayout) ---
  setThemeMode: (mode: ThemeMode) => void;
  setContrastLevel: (level: ContrastLevel) => void;
  handleHeaderBack: () => void;
  handleSettingsSubpageBack: () => void;
  handleScrollDirection: (direction: 'up' | 'down', atTop?: boolean) => void;
  handleLongPressNavbar: () => void;
  expandCurrentView: () => void | Promise<void>;
  toggleSplitPane: () => void;
  expandSplitPane: () => void;
  openCreateAddressDialog: (provider?: string, instanceId?: string) => void;
  handleCreateAddressWithProvider: (provider?: string, instanceId?: string) => Promise<void>;
  handleCreateAddress: (
    type: 'random' | 'custom',
    username?: string,
    domain?: string
  ) => Promise<unknown>;
  createAddress: (provider?: string, instanceId?: string) => Promise<unknown>;
  selectAddress: (address: string) => Promise<void>;
  refreshMailbox: (addressId?: string) => Promise<void>;
  toggleNotifications: () => Promise<void>;
  openAddressView: (address: Address) => void;
  refreshCurrentAddressMessages: () => Promise<void>;
  handleAddressDomainChanged: (address: string) => Promise<void>;
  navigateFromAddressToMailbox: () => void;
  handleAddressUnarchive: (account: Address) => Promise<void>;
  handleAddressAutoExtend: (account: Address) => Promise<void>;
  handleAddressExtend: (account: Address) => Promise<void>;
  toggleSelectAll: () => void;
  toggleSelect: (id: string) => void;
  archiveSelected: () => void;
  unarchiveSelected: () => void;
  deleteSelected: () => void;
  exportSelected: () => Promise<void>;
  deleteAddressesDirect: (addresses: Address[]) => Promise<void>;
  archiveAddress: (account: Address) => Promise<void>;
  unarchiveAddress: (account: Address) => Promise<void>;
  archiveAddressesBulk: (accounts: Address[]) => Promise<void>;
  unarchiveAddressesBulk: (accounts: Address[]) => Promise<void>;
  renewAddressesBulk: (accounts: Address[]) => Promise<void>;
  removeAddress: (address: string) => Promise<void>;
  restoreAddress: (address: string) => Promise<void>;
  toggleAutoExtend: (account: Address) => Promise<void>;
  extendAddress: (account: Address) => Promise<void>;
  reorderAddressesById: (sourceId: string, targetId: string) => void;
  openMessageDetail: (thread: Email[]) => void;
  markSelectedThreadUnreadAndClose: (mode: 'split' | 'page') => void;
  archiveSelectedThread: (mode: 'split' | 'page') => void;
  deleteSelectedThread: (mode: 'split' | 'page') => void;
  searchFromMessage: (query: string) => void;
  navigateToPrevMessage: () => void;
  navigateToNextMessage: () => void;
  autofillForm: () => Promise<void>;
  copyOtpFromMessage: (otp: string, email?: Email) => Promise<void>;
  otpArchiveOfferOpen: boolean;
  otpArchiveOfferSaving: boolean;
  respondToOtpArchiveOffer: (enable: boolean) => Promise<void>;
  applySearchQuery: (v: string) => void;
  clearFilters: () => void;
  archiveSelectedEmails: (items: Email[]) => Promise<void>;
  deleteSelectedEmails: (items: Email[]) => Promise<void>;
  restoreSelectedEmails: (items: Email[]) => Promise<void>;
  saveFilter: (input: SaveFilterInput) => Promise<void>;
  loadFilter: (filter: SavedSearchFilter) => Promise<void>;
  renameFilter: (id: string, name: string) => Promise<void>;
  deleteFilter: (id: string) => Promise<void>;
  loadSavedSearchFilters: () => Promise<void>;
  saveSettings: () => Promise<void>;
  toggleDeveloperSettings: () => Promise<void>;
  toggleEnableLogging: () => Promise<void>;
  handleProviderChange: (provider: string) => Promise<void>;
  saveAutoCopy: () => Promise<void>;
  saveAutoRenew: () => Promise<void>;
  saveAutoRenewWindowMinutes: () => Promise<void>;
  handleColorChange: (color: string) => Promise<void>;
  loadProviderInstances: () => Promise<void>;
  addCustomInstance: (
    name: string,
    url: string,
    edit?: { provider: string; instanceId: string }
  ) => undefined | Promise<boolean | undefined>;
  hardReset: () => Promise<void>;
  updateAutoRefreshInterval: (intervalMs: number) => Promise<void>;
  openMailProviderSettings: () => void;
  exportData: () => void;
  importData: () => void;
  loadAnalytics: () => Promise<void>;
  handleResetAnalytics: () => Promise<void>;
  loadSettings: () => Promise<void>;
  loadLoginInfo: () => Promise<void>;
  loadAddresses: (skipEmailSelection?: boolean) => Promise<void>;
  stableLoadAddresses: (skipEmailSelection?: boolean) => Promise<void>;
  checkMessages: (addressId: string) => Promise<void>;
  openQrDialog: (email?: string) => void;
  closeQrDialog: () => void;
  downloadQrCode: () => void;
  copyQrImage: () => Promise<void>;
  handleExecuteExport: (format: string) => Promise<void>;
  exportAddressEmails: (target: Address | Address[]) => Promise<void>;
  // Receives the raw `showToast` implementation (ToastType) - cannot be ToastFn
  // (string), whose wider `type` param would reject the concrete implementation.
  showToast: (
    message: string | { message: string; type?: ToastType; icon?: ToastType },
    type?: ToastType,
    undoAction?: (() => void) | null,
    actionLabel?: string | null
  ) => void;
  showConfirm: (
    message: string,
    onConfirm: () => void,
    options?: Omit<ConfirmDialogState, 'message' | 'onConfirm'> | undefined
  ) => void;
  closeConfirm: () => void;
  startProductTour: () => void | Promise<void>;
  finishProductTour: () => void | Promise<void>;
  skipProductTour: () => void | Promise<void>;
  setSelectedIdentity: (id: string | null) => Promise<void>;
  handleRequestQuotaUnlimitedStorage: () => Promise<void>;
  dismissQuotaBanner: () => void;
  dismissRetentionCleanup: () => void;
  cleanupOldEmailsNow: () => Promise<void>;
  openAddressViewTagDialog: (address: Address) => void;
  openAddressViewTagDialogForSelected: () => void;
  closeAddressViewTagDialog: () => void;
  saveAddressViewTags: (tags: Array<{ name: string; color: string }>) => unknown;
  addressDetailToast: ToastFn;
  removeFromAutofillBlocklist: (domain: string) => void;
  addToAutofillBlocklistSetting: (domain: string) => void;
  toggleAutofillBlocklistSetting: (domain: string) => void;
  onDeleteLogin: (id: string) => Promise<void>;
  onReorderLogin: (sourceId: string, targetId: string) => Promise<void>;
};

let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : MIN_VIEWPORT_SIZE);
let viewportHeight = $state(typeof window !== 'undefined' ? window.innerHeight : MIN_VIEWPORT_SIZE);
const viewportTooSmall = $derived(
  viewportWidth < MIN_VIEWPORT_SIZE || viewportHeight < MIN_VIEWPORT_SIZE
);
let viewportRestrictionOverlay = $state<HTMLElement | null>(null);

function handleViewportRestrictionKeydown(e: KeyboardEvent): void {
  if (!viewportTooSmall) return;
  e.preventDefault();
  e.stopPropagation();
  viewportRestrictionOverlay?.focus();
}

function handleViewportRestrictionFocus(e: FocusEvent): void {
  if (!viewportTooSmall || !viewportRestrictionOverlay) return;
  const target = e.target;
  if (target instanceof Node && !viewportRestrictionOverlay.contains(target)) {
    viewportRestrictionOverlay.focus();
  }
}

$effect(() => {
  if (!viewportTooSmall || !viewportRestrictionOverlay) return;
  void tick().then(() => {
    if (viewportTooSmall) viewportRestrictionOverlay?.focus();
  });
});

let {
  context,
  contentReloadRequiredTabId = null,
  onReloadRequiredTab,
  layoutWide,
  isOffline,
  offlineDismissed,
  isOnboardingShell,
  onboardingSkipped,
  onSkipOnboarding,
  contentBottomSafeAreaPx,
  themeMode,
  contrastLevel,
  totalUnreadCount,
  showHeaderBack,
  isMoreOnlyPage,
  headerPageTitle,
  headerPageIcon,
  uiDensity,
  hideFloatingFooterForDetail,
  addressBootstrapReady,
  loading,
  loadingEmails,
  version,
  layoutRootEl = $bindable<HTMLElement | null>(null),
  currentView = $bindable<View>('mailbox'),
  accountSelectorDropdownOpen = $bindable(false),
  organizeTabValue = $bindable<'tags' | 'labels' | 'filters'>('tags'),
  organizeTabSignal = $bindable(0),
  autofillTabValue = $bindable<'profiles' | 'credentials' | 'sites'>('profiles'),
  autofillTabSignal = $bindable(0),
  paletteWebsiteFilter = $bindable(''),
  paletteWebsiteFilterSignal = $bindable(0),
  tagCreateSignal = $bindable(0),
  labelCreateSignal = $bindable(0),
  identityCreateSignal = $bindable(0),
  /** Incremented on background vault lock so vault-dependent views re-read state. */
  vaultLockSignal = 0,
  savedLoginsFocusSignal = $bindable(0),
  settingsSubpage = $bindable<string | null>(null),
  previousViewBeforeSubpage = $bindable<View | null>(null),
  selectedThread = $bindable<Email[]>([]),
  openMessageTabs,
  utilityTabs,
  openUtilityTab,
  expandUtilityPage,
  activeUtilityView,
  activeMessageTabKey,
  selectMessageTab,
  closeMessageTab,
  onMessageScroll,
  splitSecondaryView = $bindable<View | null>(null),
  splitListWidthPx = $bindable(420),
  mailProviderSplitOpen = $bindable(false),
  currentEmailDetail = $bindable<Address | null>(null),
  selectedAddresses = $bindable<Set<string>>(new Set()),
  mgmtTab = $bindable('active'),
  mgmtSearch = $bindable(''),
  automationInitialSender = $bindable(''),
  displayedEmail = $bindable(''),
  mailboxListTab = $bindable<'inbox' | 'archived' | 'deleted' | 'storedLocally' | 'all'>('inbox'),
  activeMailboxLabel = $bindable<string | null>(null),
  sortBy = $bindable('newest'),
  otpOnly = $bindable(false),
  unreadOnly = $bindable(false),
  hasAttachment = $bindable(false),
  senderDomain = $bindable(''),
  senderEmail = $bindable(''),
  recipient = $bindable(''),
  subject = $bindable(''),
  notSenderDomain = $bindable(''),
  notSenderEmail = $bindable(''),
  notRecipient = $bindable(''),
  notSubject = $bindable(''),
  selectedSenders = $bindable<string[]>([]),
  dateFrom = $bindable(''),
  dateTo = $bindable(''),
  loginInfoEmailFilter = $bindable(''),
  identitiesEmailFilter = $bindable(''),
  settingsState,
  settingsSetters,
  settingsActions,
  pageZoomSettings,
  globalZoomScale,
  onTogglePageZoom,
  onChangePageZoom,
  onApplyAutoRenewToAll,
  overlayState,
  overlaySetters,
  qrCanvas = $bindable<HTMLCanvasElement | null>(null),
  qrDialogEmail = null,
  tooltipRef = $bindable<HTMLElement | null>(null),
  bottomFloatingLayerEl = $bindable<HTMLElement | null>(null),
  splitHostRef = $bindable<HTMLElement | null>(null),
  accounts,
  allAddresses,
  unreadByAddress,
  selectedEmail,
  emails,
  savedLogins,
  allStoredEmails,

  exportWizardAddress,
  exportWizardMessages,
  sidebarMailboxLabels,
  mailboxLabelCounts,
  mailboxFolderCounts,
  sidebarLiveCount,
  sidebarInactiveCount,
  sidebarProfileCount,
  sidebarCredentialCount,
  mgmtAddresses,
  allSelected,
  loadingAddresses,
  addressViewTagDialogOpen,
  addressViewTagTarget,
  addressViewTagTargets,
  allExistingTags,
  allTagColors,
  allTagAddresses,
  highlightAddress,
  layoutSplit,
  layoutVerticalSplit,
  splitModeFlash,
  showSplitPane,
  splitPaneCollapsed,
  hasPrevMessage,
  hasNextMessage,
  prevMessage,
  nextMessage,
  analytics,
  analyticsLoading,
  savedSearchFilters,
  identities,
  selectedIdentityId,
  identityEditIdSignal,
  autofillBlocklist,
  scrollChromeHidden,
  searchQuery,
  filteredEmails,
  latestOtp,
  latestOtpSender,
  latestOtpSenderName,
  otpContext,
  formDetected,
  humanVerificationRequired,
  archivedSectionOpen,
  providerFailoverHint,
  confirmDialog,
  paletteCommands,
  retentionCleanupDismissed,
  oldEmailCount,
  showQuotaBanner,
  setThemeMode,
  setContrastLevel,
  handleHeaderBack,
  handleSettingsSubpageBack,
  handleScrollDirection,
  handleLongPressNavbar,
  expandCurrentView,
  toggleSplitPane,
  sidebarCollapsed,
  sidebarPosition,
  onToggleSidebarCollapse,
  onDensityChange,
  expandSplitPane,
  openCreateAddressDialog,
  handleCreateAddressWithProvider,
  handleCreateAddress,
  createAddress,
  selectAddress,
  refreshMailbox,
  toggleNotifications,
  openAddressView,
  refreshCurrentAddressMessages,
  handleAddressDomainChanged,
  navigateFromAddressToMailbox,
  handleAddressUnarchive,
  handleAddressAutoExtend,
  handleAddressExtend,
  toggleSelectAll,
  toggleSelect,
  archiveSelected,
  unarchiveSelected,
  deleteSelected,
  exportSelected,
  deleteAddressesDirect,
  archiveAddress,
  unarchiveAddress,
  archiveAddressesBulk,
  unarchiveAddressesBulk,
  renewAddressesBulk,
  removeAddress,
  restoreAddress,
  toggleAutoExtend,
  extendAddress,
  reorderAddressesById,
  openMessageDetail,
  markSelectedThreadUnreadAndClose,
  archiveSelectedThread,
  deleteSelectedThread,
  searchFromMessage,
  navigateToPrevMessage,
  navigateToNextMessage,
  autofillForm,
  copyOtpFromMessage,
  otpArchiveOfferOpen,
  otpArchiveOfferSaving,
  respondToOtpArchiveOffer,
  applySearchQuery,
  clearFilters,
  archiveSelectedEmails,
  deleteSelectedEmails,
  restoreSelectedEmails,
  saveFilter,
  loadFilter,
  renameFilter,
  deleteFilter,
  loadSavedSearchFilters,
  saveSettings,
  toggleDeveloperSettings,
  toggleEnableLogging,
  handleProviderChange,
  saveAutoRenew,
  handleColorChange,
  loadProviderInstances,
  addCustomInstance,
  hardReset,
  openMailProviderSettings,
  exportData,
  importData,
  loadAnalytics,
  handleResetAnalytics,
  loadSettings,
  loadLoginInfo,
  loadAddresses,
  stableLoadAddresses,
  checkMessages,
  openQrDialog,
  closeQrDialog,
  downloadQrCode,
  copyQrImage,
  handleExecuteExport,
  exportAddressEmails,
  showToast,
  showConfirm,
  closeConfirm,
  startProductTour,
  finishProductTour,
  skipProductTour,
  setSelectedIdentity,
  handleRequestQuotaUnlimitedStorage,
  dismissQuotaBanner,
  dismissRetentionCleanup,
  cleanupOldEmailsNow,
  openAddressViewTagDialog,
  openAddressViewTagDialogForSelected,
  closeAddressViewTagDialog,
  saveAddressViewTags,
  addressDetailToast,
  removeFromAutofillBlocklist,
  addToAutofillBlocklistSetting,
  toggleAutofillBlocklistSetting,
  onDeleteLogin,
  onReorderLogin,
}: AppShellProps = $props();

const selectionReplacesFooter = $derived(
  $activeSelectionStore !== null && !layoutWide && !hideFloatingFooterForDetail
);
let mailboxSearchOpen = $state(false);
/** A list page's search screen is open; it takes the bottom bar's place. */
let pageSearchOpen = $state(false);
let workspaceSearchFocused = $state(false);
/** Held here so the header search chips and the mailbox list share it. */
let starredOnly = $state(false);
const previewLabels = {
  autofill: 'nav.autofill',
  organize: 'nav.organize',
  automation: 'nav.automation',
} as const;
const previewDescriptions = {
  autofill: 'featureMode.autofillDescription',
  organize: 'featureMode.organizeDescription',
  automation: 'featureMode.automationDescription',
} as const;
const pendingPreviewKey = 'pendingPopupFeaturePreview';
let featurePreview = $state<PreviewFeature | null>(null);
let previewDecision = $state<PreviewFeature | null>(null);
let savingPreviewDecision = $state(false);

onMount(() => {
  if (context !== 'app') return;
  const id = new URL(window.location.href).searchParams.get(AUTOMATION_SEARCH_PARAM);
  if (!id) return;
  let mounted = true;
  void browser.storage.local
    .get(['savedSearchFilters'])
    .then(({ savedSearchFilters }) => {
      if (!mounted) return;
      const filter = parseSavedSearchFilters(savedSearchFilters).find((item) => item.id === id);
      if (filter) return applyOrganizeFilter(filter);
    })
    .catch((error) => logError('Could not open automation saved search', error));
  return () => {
    mounted = false;
  };
});

onMount(() => {
  if (context !== 'popup' || !browser.storage.session) return;
  let mounted = true;
  void browser.storage.session
    .get(pendingPreviewKey)
    .then((stored) => {
      const pending = PREVIEW_FEATURES.find((feature) => feature === stored[pendingPreviewKey]);
      if (mounted && pending && !featurePreview) previewDecision = pending;
    })
    .catch((error) => logError('Could not restore feature preview', error));
  return () => {
    mounted = false;
  };
});

// Make the scroll surface reachable even in browsers that do not focus it natively.
function focusablePreviewScroll(node: HTMLElement) {
  node.tabIndex = 0;
}

function openFeaturePreview(event: MouseEvent, feature: PreviewFeature) {
  event.stopPropagation();
  if (hasFeature($featureMode, feature)) {
    currentView = feature;
    return;
  }
  featurePreview = feature;
  if (context === 'popup')
    void browser.storage.session
      ?.set({ [pendingPreviewKey]: feature })
      .catch((error) => logError('Could not remember feature preview', error));
}

function closeFeaturePreview() {
  previewDecision = featurePreview;
  featurePreview = null;
}

async function resolveFeaturePreview(choice: 'one' | 'all' | 'none') {
  if (!previewDecision || savingPreviewDecision) return;
  const feature = previewDecision;
  savingPreviewDecision = true;
  try {
    if (choice === 'one') await saveFeatureMode({ minimalFeatures: { [feature]: true } });
    if (choice === 'all') await saveFeatureMode({ mode: 'extended', features: DEFAULT_FEATURES });
    if (context === 'popup') await browser.storage.session?.remove(pendingPreviewKey);
    previewDecision = null;
  } catch (error) {
    logError('Could not save feature preview choice', error);
    showToast($t('toasts.operationFailed'), 'error');
  } finally {
    savingPreviewDecision = false;
  }
}

let managementView = $state<'organize' | 'automation' | null>(null);
$effect(() => {
  if (managementView && !allowsView($featureMode, managementView)) closeManagement();
});
let directRuleEditor = $state(false);
let ruleMessageRecipient = $state('');
let managementOpener: HTMLElement | null = null;
const sidebarVisible = $derived(
  layoutWide && !(isOffline && !offlineDismissed) && !isOnboardingShell
);
$effect(() => {
  if (!sidebarVisible) workspaceSearchFocused = false;
});

function openManagement(view: 'organize' | 'automation', directEditor = false) {
  if (!allowsView($featureMode, view)) return;
  if (!sidebarVisible && !directEditor) {
    currentView = view;
    return;
  }
  managementOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  directRuleEditor = directEditor;
  managementView = view;
}

function closeManagement(restoreFocus = true) {
  const opener = managementOpener;
  const view = managementView;
  managementOpener = null;
  managementView = null;
  if (directRuleEditor) {
    automationInitialSender = '';
    ruleMessageRecipient = '';
  }
  directRuleEditor = false;
  tagCreateSignal = 0;
  labelCreateSignal = 0;
  filterCreateSignal = 0;
  if (restoreFocus)
    void tick().then(() => {
      const fallback = layoutRootEl?.querySelector<HTMLElement>(
        `[data-sidebar-destination="${view}"]`
      );
      (opener?.isConnected && layoutRootEl?.contains(opener) ? opener : fallback)?.focus({
        preventScroll: true,
      });
    });
}

function createRuleInWorkspace(from?: string, recipient?: string) {
  automationInitialSender = from || '';
  ruleMessageRecipient = recipient || selectedEmail;
  openManagement('automation', true);
}
let filterCreateSignal = $state(0);
let editingMailboxLabel = $state<string | null>(null);
let mailboxSearchPrevious: {
  query: string;
  sort: string;
  otp: boolean;
  unread: boolean;
  starred: boolean;
  attachment: boolean;
  domain: string;
  senderEmail: string;
  recipient: string;
  subject: string;
  notDomain: string;
  notSender: string;
  notRecipient: string;
  notSubject: string;
  senders: string[];
  from: string;
  to: string;
} | null = null;
function setMailboxSearchOpen(open: boolean) {
  if (open && !mailboxSearchOpen) {
    mailboxSearchPrevious = {
      query: searchQuery,
      sort: sortBy,
      otp: otpOnly,
      unread: unreadOnly,
      starred: starredOnly,
      attachment: hasAttachment,
      domain: senderDomain,
      senderEmail,
      recipient,
      subject,
      notDomain: notSenderDomain,
      notSender: notSenderEmail,
      notRecipient,
      notSubject,
      senders: [...selectedSenders],
      from: dateFrom,
      to: dateTo,
    };
  } else if (!open && mailboxSearchOpen && mailboxSearchPrevious) {
    const previous = mailboxSearchPrevious;
    mailboxSearchPrevious = null;
    applySearchQuery(previous.query);
    sortBy = previous.sort;
    otpOnly = previous.otp;
    unreadOnly = previous.unread;
    starredOnly = previous.starred;
    hasAttachment = previous.attachment;
    senderDomain = previous.domain;
    senderEmail = previous.senderEmail;
    recipient = previous.recipient;
    subject = previous.subject;
    notSenderDomain = previous.notDomain;
    notSenderEmail = previous.notSender;
    notRecipient = previous.notRecipient;
    notSubject = previous.notSubject;
    selectedSenders = previous.senders;
    dateFrom = previous.from;
    dateTo = previous.to;
  }
  mailboxSearchOpen = open;
}

const saveMailboxFilter: SaveFilterFn = (
  name,
  sq,
  otp,
  att,
  sd,
  df,
  dt,
  senders,
  sort,
  rec,
  subj,
  unread
) => {
  void saveFilter({
    name,
    searchQuery: sq,
    hasOTP: otp,
    hasAttachment: att,
    unreadOnly: unread,
    senderDomain: sd,
    senderEmail,
    dateFrom: df,
    dateTo: dt,
    selectedSenders: senders,
    sortBy: sort,
    recipient: rec || '',
    subject: subj || '',
    notSenderDomain,
    notSenderEmail,
    notRecipient,
    notSubject,
  });
};

const mailboxFilters = $derived({
  searchQuery,
  sortBy,
  otpOnly,
  unreadOnly,
  hasAttachment,
  senderDomain,
  senderEmail,
  recipient,
  subject,
  notSenderDomain,
  notSenderEmail,
  notRecipient,
  notSubject,
  selectedSenders,
  dateFrom,
  dateTo,
  emails,
  savedSearchFilters: hasFeature($featureMode, 'organize') ? savedSearchFilters : [],
  onSearchChange: applySearchQuery,
  onSortChange: (value: string) => (sortBy = value),
  onOtpOnlyChange: (value: boolean) => (otpOnly = value),
  onUnreadOnlyChange: (value: boolean) => (unreadOnly = value),
  onHasAttachmentChange: (value: boolean) => (hasAttachment = value),
  onSenderDomainChange: (value: string) => (senderDomain = value),
  onSelectedSendersChange: (value: string[]) => (selectedSenders = value),
  onDateFromChange: (value: string) => (dateFrom = value),
  onDateToChange: (value: string) => (dateTo = value),
  onClearFilters: () => {
    starredOnly = false;
    clearFilters();
  },
  starredOnly,
  onStarredOnlyChange: (value: boolean) => (starredOnly = value),
  onSaveFilter: saveMailboxFilter,
  onLoadFilter: loadFilter,
  onRenameFilter: renameFilter,
  onDeleteFilter: deleteFilter,
});

function activateWorkspaceSearch() {
  currentView = 'mailbox';
  setMailboxSearchOpen(true);
}

// --- Quota banner numbers: measured when the banner shows, so the {used} /
// {limit} slots render real values through formatBytes (the single byte
// formatter) instead of hardcoded '4.8 MB' / '5.0 MB' literals.
let quotaUsedBytes = $state(0);
$effect(() => {
  if (!showQuotaBanner) return;
  let cancelled = false;
  void getStorageUsage().then((bytes) => {
    if (!cancelled) quotaUsedBytes = bytes;
  });
  return () => {
    cancelled = true;
  };
});

// --- About back FAB: remember the view shown before About so its contextual
// back button returns exactly where the user came from (logo, More menu, tour).
let viewBeforeAbout = $state<View>('mailbox');
$effect(() => {
  const view = currentView;
  if (view !== 'about' && view !== viewBeforeAbout) viewBeforeAbout = view;
});

function handleAboutBack() {
  const target = viewBeforeAbout && viewBeforeAbout !== 'about' ? viewBeforeAbout : 'mailbox';
  currentView = target;
}

function openOrganizeTab(tab: 'tags' | 'labels' | 'filters') {
  accountSelectorDropdownOpen = false;
  organizeTabValue = tab;
  organizeTabSignal += 1;
  openManagement('organize');
}

function settingsDetail(view: View, inPane: boolean) {
  if (inPane && isUtilityView(view)) openUtilityTab(view);
  else if (layoutSplit || layoutVerticalSplit) splitSecondaryView = view;
  else currentView = view;
}
function utilityBack(inPane: boolean, fallback: View) {
  if (inPane && activeUtilityView) closeMessageTab(utilityTabKey(activeUtilityView));
  else currentView = fallback;
}

let initialSiteDomain = $state('');
function openSiteOverview(domain: string) {
  initialSiteDomain = domain;
  autofillTabValue = 'sites';
  autofillTabSignal += 1;
  currentView = 'autofill';
}

async function applyOrganizeFilter(filter: SavedSearchFilter) {
  await loadFilter(filter);
  activeMailboxLabel = null;
  mailboxListTab = 'all';
  currentView = 'mailbox';
}

/** A saved filter's own keys apply it, outside text fields and dialogs. */
function handleFilterShortcut(event: KeyboardEvent) {
  if (event.repeat || !hasFeature($featureMode, 'organize')) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
    return;
  if (document.querySelector('[aria-modal="true"]:not([hidden])')) return;
  const filter = filterForShortcut(event, $liveKeybindings, savedSearchFilters);
  if (!filter) return;
  event.preventDefault();
  void applyOrganizeFilter(filter);
}

async function openActivityEvent(
  event: ActivityEvent,
  target: 'inbox' | 'message' | 'login' | 'settings'
) {
  try {
    if (target === 'settings') {
      currentView = 'diagnostics';
      return;
    }
    if (target === 'login') {
      const domain = normalizeDomain(event.data.website || '');
      if (!domain) throw new Error('Activity event has no website');
      loginInfoEmailFilter = event.data.address || '';
      paletteWebsiteFilter = domain;
      paletteWebsiteFilterSignal += 1;
      autofillTabValue = 'credentials';
      autofillTabSignal += 1;
      currentView = 'autofill';
      return;
    }
    const addresses = await getAddresses();
    const address = addresses.find(
      (item) =>
        item.address.toLowerCase() === event.data.address?.toLowerCase() &&
        item.accountStatus !== 'deleted'
    );
    if (!address) {
      showToast($t('errors.addressNotFound'), 'error');
      return;
    }
    if (target === 'message') {
      // IDs are provider-local: resolve only inside the event's recorded inbox.
      const [stored, archived] = await Promise.all([
        getStoredEmailsForAddress(address.id),
        getArchivedEmailsForAddress(address.id),
      ]);
      const email = [...stored, ...archived].find((item) => item.id === event.data.emailId);
      if (!email) {
        showToast($t('emailList.noEmailsFound'), 'warning');
        return;
      }
      await selectAddress(address.address);
      openMessageDetail([email]);
    } else {
      await selectAddress(address.address);
      currentView = 'mailbox';
    }
  } catch (error) {
    logError('Failed to open activity record:', error);
    showToast($t('toasts.operationFailed'), 'error');
  }
}

// Prefetch the default (mailbox) view chunk as soon as the shell mounts so the
// popup never shows a loading state for it - the chunk downloads in parallel
// with the rest of the shell while storage bootstrapping is still in flight.
// (Fire-and-forget: the bundler dedupes this with MailboxSplitView's import.)
void import('@/ui/views/mailbox/MailboxView.svelte');

// --- Bulk mark read/unread (shared helper; the 4 template handlers delegate here) ---
const markReadDeps: MarkReadUnreadDeps = {
  ext: browser,
  getStoredEmails: () => allStoredEmails,
  showToast: (message, type) => showToast(message, type as ToastType | undefined),
  getTranslation: createTranslator(),
  queueReadStates: (ops) => queueEmailReadStates(ops),
  flushReadStates: () => flushQueuedEmailReadState(),
};

/** Provider state and actions shared by every routed provider-aware view. */
const providerProps = $derived.by(() => ({
  selectedProvider: settingsState.selectedProvider,
  selectedProviderInstance: settingsState.selectedProviderInstance,
  providerInstances: settingsState.providerInstances,
  autoRenew: settingsState.autoRenew,
  autoRenewScope: settingsState.autoRenewScope,
  notificationsEnabled: settingsState.notificationsEnabled,
  soundEnabled: settingsState.soundEnabled,
  expiryWarningThreshold: settingsState.expiryWarningThreshold,
  autoRefreshInterval: settingsState.autoRefreshInterval,
  emailPreviewMode: settingsState.emailPreviewMode,
  defaultDomain: settingsState.defaultDomain,
  onProviderChange: handleProviderChange,
  onSetAutoRenew: settingsSetters.setAutoRenew,
  onSetAutoRenewScope: settingsSetters.setAutoRenewScope,
  onSaveAutoRenewScope: settingsActions.saveAutoRenewScope,
  onApplyAutoRenewToAll,
  onSetNotificationsEnabled: settingsSetters.setNotificationsEnabled,
  onSetSoundEnabled: settingsSetters.setSoundEnabled,
  onSetExpiryWarningThreshold: settingsSetters.setExpiryWarningThreshold,
  onSetAutoRefreshInterval: settingsActions.updateAutoRefreshInterval,
  onSetEmailPreviewMode: settingsSetters.setEmailPreviewMode,
  onSetProviderInstance: settingsSetters.setSelectedProviderInstance,
  onAddCustomInstance: addCustomInstance,
  onLoadProviderInstances: loadProviderInstances,
  onSetDefaultDomain: settingsSetters.setDefaultDomain,
  onSaveSettings: saveSettings,
}));
</script>

<svelte:window
  bind:innerWidth={viewportWidth}
  bind:innerHeight={viewportHeight}
  onkeydown={(event) => {
    handleViewportRestrictionKeydown(event);
    handleFilterShortcut(event);
  }}
  onfocusin={handleViewportRestrictionFocus}
/>

<!--
  Header/footer MUST NOT use z-index stacking contexts.
  View overlays use position:fixed; if chrome is z-10 and content is z-0,
  header/footer paint ABOVE fixed dialogs inside content (stacking trap).
-->
<div
  class="flex justify-center items-stretch bg-md-background overflow-x-hidden
    {context === 'popup' ? 'w-[360px] h-[600px] min-h-0' : 'min-h-screen'}
    {context === 'sidepanel' || context === 'app' ? 'h-screen w-full' : ''}"
>
  <!--
    Popup: exactly 360×600, no outer padding (padding was clipping ~8-15px).
    Sidepanel/app: fill host; no fixed phone frame.
  -->
  <div
    bind:this={layoutRootEl}
    inert={!!managementView}
    class="relative bg-md-surface flex flex-col transition-all duration-300 ease-in-out overflow-x-hidden box-border
      {context === 'popup'
      ? 'w-[360px] max-w-[360px] min-w-[360px] h-[600px] min-h-[600px] max-h-[600px] page-inset py-2 rounded-none shadow-none overflow-x-auto'
      : layoutWide
        ? 'w-full max-w-none h-full min-h-0 max-h-none flex-1 p-0 rounded-none shadow-none'
        : 'w-full max-w-none h-full min-h-0 max-h-none flex-1 page-inset py-2 rounded-none shadow-none'}"
    style="--footer-safe: {layoutWide
      ? '12px'
      : `${contentBottomSafeAreaPx}px`}; --bottom-safe-area: {layoutWide
      ? '12px'
      : selectionReplacesFooter
        ? '0px'
        : `${contentBottomSafeAreaPx}px`}; --selection-bar-offset: {selectionBarHeightPx}px;"
  >
    {#if sidebarVisible}
      <WorkspaceHeader
        alignWithSidebar={!sidebarCollapsed &&
          uiDensity !== 'minimised' &&
          sidebarPosition === (isRTL($locale || 'en') ? 'right' : 'left')}
        themeMode={themeMode === 'system' ? 'auto' : themeMode}
        onThemeChange={(mode) => setThemeMode(mode === 'auto' ? 'system' : mode)}
        {contrastLevel}
        onContrastChange={(level) => void setContrastLevel(level)}
        onLogoClick={() => {
          accountSelectorDropdownOpen = false;
          currentView = 'about';
        }}
        {selectedEmail}
        notificationsEnabled={settingsState.notificationsEnabled}
        onToggleNotifications={toggleNotifications}
        {showToast}
      >
        {#snippet search()}
          {#if workspaceFilters.component}
            {@const WorkspaceFilters = workspaceFilters.component}
            <WorkspaceFilters
              inHeader
              expanded={mailboxSearchOpen}
              {...mailboxFilters}
              currentAddress={selectedEmail}
              onSearchActivate={activateWorkspaceSearch}
              onSearchDismiss={() => setMailboxSearchOpen(false)}
              onFilterClick={() => {
                currentView = 'mailbox';
              }}
              onSearchFocus={() => (workspaceSearchFocused = true)}
              onSearchBlur={() => (workspaceSearchFocused = false)}
            />
          {/if}
        {/snippet}
      </WorkspaceHeader>
    {/if}
    <div
      class="flex min-h-0 min-w-0 flex-1 {layoutWide
        ? (sidebarPosition === 'left') !== isRTL($locale || 'en')
          ? 'flex-row'
          : 'flex-row-reverse'
        : 'flex-col'}"
    >
      {#if sidebarVisible}
        <SidebarNav
          {currentView}
          activeUtilityRoute={currentView === 'mailbox' && activeUtilityView
            ? utilityRoute(activeUtilityView)
            : undefined}
          {context}
          collapsed={sidebarCollapsed}
          position={sidebarPosition}
          onToggleCollapse={onToggleSidebarCollapse}
          {onDensityChange}
          onNavigate={(view) => {
            accountSelectorDropdownOpen = false;
            if (view === 'organize' || view === 'automation') openManagement(view);
            else currentView = view;
          }}
          onExpandApp={expandCurrentView}
          organizeTab={organizeTabValue}
          autofillTab={autofillTabValue}
          {mgmtTab}
          {mailboxListTab}
          onMailboxListTab={(tab) => {
            mailboxListTab = tab as typeof mailboxListTab;
          }}
          mailboxLabels={hasFeature($featureMode, 'organize') ? sidebarMailboxLabels : []}
          {mailboxLabelCounts}
          {activeMailboxLabel}
          onMailboxLabel={(lab) => {
            activeMailboxLabel = lab;
          }}
          onEditMailboxLabel={(label) => (editingMailboxLabel = label)}
          onMailboxFolderDrop={(tab) => {
            const items = draggedItems('mailbox');
            if (!items) return;
            const ids = items.map((item) => item.id);
            if (tab === 'archived') {
              void selectionFor('mailbox')?.api.run('archive', ids);
              mailboxListTab = 'archived';
              activeMailboxLabel = null;
            } else if (tab === 'deleted') {
              void selectionFor('mailbox')?.api.run('delete', ids);
              mailboxListTab = 'deleted';
              activeMailboxLabel = null;
            } else if (tab === 'inbox') {
              if (mailboxListTab === 'archived' || mailboxListTab === 'deleted') {
                void selectionFor('mailbox')?.api.run('restore', ids);
              }
              mailboxListTab = 'inbox';
              activeMailboxLabel = null;
            } else if (tab === 'all') {
              mailboxListTab = 'all';
              activeMailboxLabel = null;
            } else if (tab === 'storedLocally') {
              mailboxListTab = 'storedLocally';
              activeMailboxLabel = null;
            }
          }}
          onMailboxLabelDrop={(lab) => {
            const items = draggedItems('mailbox');
            if (!items) return;
            void selectionFor('mailbox')?.api.applyTag?.(
              lab,
              items.map((item) => item.id)
            );
            activeMailboxLabel = lab;
          }}
          onAutofillTab={(tab) => {
            autofillTabValue = tab;
            autofillTabSignal += 1;
          }}
          onMgmtTab={(tab) => {
            mgmtTab = tab;
          }}
          totalUnread={totalUnreadCount}
          {unreadByAddress}
          showBack={showHeaderBack}
          onBack={handleHeaderBack}
          density={uiDensity}
          loading={loading || loadingEmails}
          providerInstances={settingsState.providerInstances}
          onCreateAddressWithProvider={handleCreateAddressWithProvider}
          onOpenProviderSettings={openMailProviderSettings}
          {selectedEmail}
          {allAddresses}
          onSelectAddress={(addr) => void selectAddress(addr)}
          {mailboxFolderCounts}
          liveCount={sidebarLiveCount}
          inactiveCount={sidebarInactiveCount}
          profileCount={sidebarProfileCount}
          credentialCount={sidebarCredentialCount}
          onFabClick={(kind) => {
            // Same handlers as floating Footer FAB
            if (kind === 'refresh') {
              const id =
                allAddresses.find((a) => a.address === selectedEmail)?.id ||
                accounts.find((a) => a.address === selectedEmail)?.id;
              if (id) void refreshMailbox(id);
              else void refreshMailbox();
            } else if (kind === 'createAddress') {
              openCreateAddressDialog();
            } else if (kind === 'createIdentity') {
              identityCreateSignal += 1;
              autofillTabValue = 'profiles';
              autofillTabSignal += 1;
              if (currentView !== 'autofill') currentView = 'autofill';
            } else if (kind === 'createTag') {
              tagCreateSignal += 1;
              organizeTabValue = 'tags';
              organizeTabSignal += 1;
              openManagement('organize');
            } else if (kind === 'createLabel') {
              labelCreateSignal += 1;
              organizeTabValue = 'labels';
              organizeTabSignal += 1;
              openManagement('organize');
            } else if (kind === 'createFilter') {
              filterCreateSignal += 1;
              organizeTabValue = 'filters';
              organizeTabSignal += 1;
              openManagement('organize');
              // Filters are created from mailbox search; open filters tab for management
            } else if (kind === 'ghostLogin') {
              autofillTabValue = 'credentials';
              autofillTabSignal += 1;
              if (currentView !== 'autofill') currentView = 'autofill';
              savedLoginsFocusSignal += 1;
            } else if (kind === 'ghostExpand') {
              // FAB "expand" on message detail → open the full app window with
              // the current view (same as the header expand button).
              void expandCurrentView();
            } else if (kind === 'ghost') {
              try {
                document.querySelector('.view-crossfade')?.scrollTo({ top: 0, behavior: 'smooth' });
              } catch {
                /* ignore */
              }
            }
          }}
        />
      {/if}
      <!-- Shell content column (right of sidebar). -->
      <div
        class="flex flex-col flex-1 min-h-0 relative min-w-0
        {layoutWide ? 'page-inset-wide py-2' : ''}"
        data-density={uiDensity}
        data-content-shell
      >
        {#if isOffline && !offlineDismissed}
          <OfflineBanner
            onDismiss={() => {
              offlineDismissed = true;
            }}
          />
        {:else if (!layoutWide || (mailboxSearchOpen && !sidebarVisible)) && addressBootstrapReady}
          <!-- Header title + More chrome are driven by the shared nav layout
           (computeNavLayout), so they always mirror the real More menu. -->
          <Header
            {contrastLevel}
            onContrastChange={(level) => void setContrastLevel(level)}
            themeMode={themeMode === 'system' ? 'auto' : themeMode}
            onThemeChange={(mode) => setThemeMode(mode === 'auto' ? 'system' : mode)}
            onExpand={expandCurrentView}
            showBack={showHeaderBack}
            morePageChrome={isMoreOnlyPage && !showHeaderBack}
            pageTitle={isMoreOnlyPage && !showHeaderBack ? headerPageTitle : ''}
            pageIcon={isMoreOnlyPage && !showHeaderBack ? headerPageIcon : undefined}
            onBack={handleHeaderBack}
            onLogoClick={() => {
              if (isOnboardingShell) return;
              accountSelectorDropdownOpen = false;
              currentView = 'about';
            }}
          />
        {/if}

        <!-- Main content - floats under the floating nav; each view has its own end-of-list spacer -->
        <ClipboardCountdown presentation="controller" />
        <PostUnsubscribeDialog />
        <div
          class="flex-1 min-h-0 overflow-hidden overflow-x-hidden relative grid grid-cols-1 [grid-template-rows:minmax(0,1fr)]"
        >
          {#if !addressBootstrapReady}
            <AppLoadingSkeleton
              className="flex-1 min-h-0 flex flex-col gap-3 p-3 bg-md-surface"
              ariaLabel={$t('common.loading')}
            />
          {:else}
            {#snippet routeContent(
              view: View,
              inPane = false,
              inlineSettingsPage: InlineSettingsPage | null = null,
              managed = false
            )}
              {#if view === 'addresses'}
                {#if addressesRoute.component}
                  {@const AddressesSplitView = addressesRoute.component}
                  <AddressesSplitView
                    onSearchModeChange={(open) => (pageSearchOpen = open)}
                    {layoutSplit}
                    {layoutVerticalSplit}
                    {splitModeFlash}
                    {showSplitPane}
                    {splitPaneCollapsed}
                    hideDetailWhileSelecting={layoutVerticalSplit &&
                      currentView === 'addresses' &&
                      $activeSelectionStore?.surface === 'addresses'}
                    {splitListWidthPx}
                    {currentEmailDetail}
                    {emails}
                    {savedLogins}
                    {loading}
                    {mgmtTab}
                    {mgmtSearch}
                    {selectedAddresses}
                    {mgmtAddresses}
                    {allAddresses}
                    {allSelected}
                    {loadingAddresses}
                    {allStoredEmails}
                    autoRenewWindowMinutes={settingsState.autoRenewWindowMinutes}
                    {addressViewTagDialogOpen}
                    {addressViewTagTarget}
                    {addressViewTagTargets}
                    {allExistingTags}
                    {allTagColors}
                    {allTagAddresses}
                    {highlightAddress}
                    onBack={() => {
                      currentView = 'mailbox';
                      selectedAddresses = new Set();
                      currentEmailDetail = null;
                    }}
                    onDetailBack={() => {
                      currentEmailDetail = null;
                    }}
                    onTabChange={(tab) => {
                      mgmtTab = tab;
                      selectedAddresses = new Set();
                    }}
                    onSearchChange={(value) => (mgmtSearch = value)}
                    onScrollDirection={handleScrollDirection}
                    onToggleSelectAll={toggleSelectAll}
                    onToggleSelect={toggleSelect}
                    onArchiveSelected={archiveSelected}
                    onUnarchiveSelected={unarchiveSelected}
                    onDeleteSelected={deleteSelected}
                    onExportSelected={exportSelected}
                    onMarkSelectedRead={async () => {
                      await markAddressesReadUnread(
                        markReadDeps,
                        Array.from(selectedAddresses)
                          .map((id) => allAddresses.find((a) => a.id === id))
                          .filter((a): a is Address => Boolean(a)),
                        true
                      );
                    }}
                    onMarkSelectedUnread={async () => {
                      await markAddressesReadUnread(
                        markReadDeps,
                        Array.from(selectedAddresses)
                          .map((id) => allAddresses.find((a) => a.id === id))
                          .filter((a): a is Address => Boolean(a)),
                        false
                      );
                    }}
                    onTagSelected={openAddressViewTagDialogForSelected}
                    onOpenMailbox={async (account) => {
                      const selection = selectAddress(account.address);
                      currentEmailDetail = null;
                      selectedAddresses = new Set();
                      currentView = 'mailbox';
                      await selection;
                    }}
                    onOpenAddressView={openAddressView}
                    onArchiveAddress={archiveAddress}
                    onUnarchiveAddress={unarchiveAddress}
                    onDeleteAddresses={deleteAddressesDirect}
                    onArchiveAddresses={archiveAddressesBulk}
                    onUnarchiveAddresses={unarchiveAddressesBulk}
                    onRenewAddresses={renewAddressesBulk}
                    onExportAddressEmails={exportAddressEmails}
                    onGenerateNewAddress={() => openCreateAddressDialog()}
                    onEditAddress={openAddressView}
                    onExtendAddress={extendAddress}
                    onToggleAutoExtend={toggleAutoExtend}
                    onTagAddress={openAddressViewTagDialog}
                    onMarkAddressAllRead={async (account) => {
                      await markAddressesReadUnread(markReadDeps, [account], true);
                    }}
                    onMarkAddressAllUnread={async (account) => {
                      await markAddressesReadUnread(markReadDeps, [account], false);
                    }}
                    onReorderAddresses={reorderAddressesById}
                    onOpenMessageDetail={openMessageDetail}
                    onRefreshMessages={refreshCurrentAddressMessages}
                    onExportEmail={() => {
                      if (currentEmailDetail) exportAddressEmails(currentEmailDetail);
                    }}
                    onAddressDomainChanged={handleAddressDomainChanged}
                    onNavigateToMailbox={navigateFromAddressToMailbox}
                    onRemoveAddress={async (address) => {
                      await removeAddress(address);
                      currentEmailDetail = null;
                    }}
                    onToggleDetailAutoExtend={handleAddressAutoExtend}
                    onExtendDetailAddress={handleAddressExtend}
                    onOpenDetailTagDialog={() => {
                      if (currentEmailDetail) openAddressViewTagDialog(currentEmailDetail);
                    }}
                    onOpenSite={openSiteOverview}
                    onOpenQrDialog={openQrDialog}
                    onOpenSavedLogins={(email, domain) => {
                      loginInfoEmailFilter = email;
                      paletteWebsiteFilter = domain || '';
                      paletteWebsiteFilterSignal += 1;
                      autofillTabValue = 'credentials';
                      autofillTabSignal += 1;
                      currentView = 'autofill';
                    }}
                    onOpenIdentities={(email) => {
                      identitiesEmailFilter = email;
                      autofillTabValue = 'profiles';
                      autofillTabSignal += 1;
                      currentView = 'autofill';
                    }}
                    showToast={addressDetailToast}
                    onCloseTagDialog={closeAddressViewTagDialog}
                    onManageTags={() => openOrganizeTab('tags')}
                    onSaveTags={saveAddressViewTags}
                    onToggleSplitPane={toggleSplitPane}
                    onWidthChange={(value) => (splitListWidthPx = value)}
                    onExpandSplitPane={expandSplitPane}
                  />
                {:else}
                  <ViewFallback failed={addressesRoute.failed} />
                {/if}
              {:else if view === 'addressView'}
                <AddressDetailPane
                  mode="page"
                  onOpenSite={openSiteOverview}
                  {currentEmailDetail}
                  {emails}
                  {savedLogins}
                  {loading}
                  onBack={() => {
                    currentView = 'addresses';
                    currentEmailDetail = null;
                  }}
                  onNavigateToMailbox={navigateFromAddressToMailbox}
                  onOpenMessageDetail={openMessageDetail}
                  onRefreshMessages={refreshCurrentAddressMessages}
                  onExportEmail={() => {
                    if (currentEmailDetail) exportAddressEmails(currentEmailDetail);
                  }}
                  onAddressDomainChanged={handleAddressDomainChanged}
                  onArchiveAddress={archiveAddress}
                  onUnarchiveAddress={handleAddressUnarchive}
                  onRemoveAddress={removeAddress}
                  onToggleAutoExtend={handleAddressAutoExtend}
                  onExtendAddress={handleAddressExtend}
                  onOpenTagDialog={() => {
                    if (currentEmailDetail) openAddressViewTagDialog(currentEmailDetail);
                  }}
                  onOpenQrDialog={openQrDialog}
                  onOpenSavedLogins={(email, domain) => {
                    loginInfoEmailFilter = email;
                    paletteWebsiteFilter = domain || '';
                    paletteWebsiteFilterSignal += 1;
                    autofillTabValue = 'credentials';
                    autofillTabSignal += 1;
                    currentView = 'autofill';
                  }}
                  onOpenIdentities={(email) => {
                    identitiesEmailFilter = email;
                    autofillTabValue = 'profiles';
                    autofillTabSignal += 1;
                    currentView = 'autofill';
                  }}
                  tagUsage={allTagAddresses}
                  tagColors={allTagColors}
                  showToast={addressDetailToast}
                />
              {:else if view === 'settings'}
                {#if settingsRoute.component}
                  {@const SettingsView = settingsRoute.component}
                  <SettingsView
                    {context}
                    {...providerProps}
                    initialSubpage={inPane ? inlineSettingsPage : settingsSubpage}
                    onOpenSubpage={inPane
                      ? (page: InlineSettingsPage) => openUtilityTab(`settings:${page}`)
                      : undefined}
                    onSubpageBack={inPane
                      ? () => utilityBack(true, 'settings')
                      : handleSettingsSubpageBack}
                    onBack={() => {
                      if (inPane) {
                        utilityBack(true, 'mailbox');
                        return;
                      }
                      settingsSubpage = null;
                      if (previousViewBeforeSubpage && previousViewBeforeSubpage !== 'settings') {
                        currentView = previousViewBeforeSubpage;
                        previousViewBeforeSubpage = null;
                      } else {
                        currentView = 'mailbox';
                      }
                    }}
                    autoCopy={settingsState.autoCopy}
                    autoRenewWindowMinutes={settingsState.autoRenewWindowMinutes}
                    savingSettings={settingsState.savingSettings}
                    loading={settingsState.settingsLoading}
                    onSetAutoCopy={settingsSetters.setAutoCopy}
                    onSetAutoRenewWindowMinutes={settingsSetters.setAutoRenewWindowMinutes}
                    onHardReset={hardReset}
                    onExportData={exportData}
                    onImportData={importData}
                    loadAddresses={stableLoadAddresses}
                    customColor={settingsState.customColor}
                    globalZoomEnabled={settingsState.globalZoomEnabled}
                    {globalZoomScale}
                    {pageZoomSettings}
                    {onTogglePageZoom}
                    {onChangePageZoom}
                    onToggleGlobalZoom={async (enabled) => {
                      settingsSetters.setGlobalZoomEnabled(enabled);
                      await writeWithRetry({ globalZoomEnabled: enabled });
                    }}
                    onColorChange={handleColorChange}
                    addressColorThemeEnabled={settingsState.addressColorThemeEnabled}
                    onToggleAddressColorTheme={async () => {
                      settingsSetters.setAddressColorThemeEnabled(
                        !settingsState.addressColorThemeEnabled
                      );
                      await writeWithRetry({
                        addressColorThemeEnabled: settingsState.addressColorThemeEnabled,
                      });
                    }}
                    themeMode={themeMode === 'system' ? 'auto' : themeMode}
                    onThemeChange={(mode) => setThemeMode(mode === 'auto' ? 'system' : mode)}
                    {contrastLevel}
                    onContrastLevelChange={setContrastLevel}
                    showDeveloperSettings={settingsState.showDeveloperSettings}
                    enableLogging={settingsState.enableLogging}
                    onToggleDeveloperSettings={toggleDeveloperSettings}
                    onOpenPlayground={() => {
                      currentView = 'playground';
                    }}
                    onToggleEnableLogging={toggleEnableLogging}
                    emailRetentionDays={settingsState.emailRetentionDays}
                    onSetEmailRetentionDays={settingsSetters.setEmailRetentionDays}
                    onClearOldEmails={cleanupOldEmailsNow}
                    faviconCaching={settingsState.faviconCaching}
                    onSetFaviconCaching={settingsSetters.setFaviconCaching}
                    {identities}
                    {selectedIdentityId}
                    onSetSelectedIdentityId={setSelectedIdentity}
                    onNavigateToIdentities={() => (currentView = 'identities')}
                    onCreateIdentity={() => {
                      identityCreateSignal += 1;
                      autofillTabValue = 'profiles';
                      autofillTabSignal += 1;
                      if (currentView !== 'autofill') currentView = 'autofill';
                    }}
                    soundEnabled={settingsState.soundEnabled}
                    keybindings={settingsState.keybindings}
                    onSetKeybindings={settingsSetters.setKeybindings}
                    onNavigateToKeybindings={() => {
                      settingsDetail('keybindings', inPane);
                    }}
                    onNavigateToTagManagement={() => {
                      openOrganizeTab('tags');
                    }}
                    onNavigateToFiltersManagement={() => {
                      openOrganizeTab('filters');
                    }}
                    onNavigateToMailProvider={() => {
                      if (inPane) settingsDetail('mailProvider', true);
                      else if (layoutSplit || layoutVerticalSplit)
                        splitSecondaryView = 'mailProvider';
                      else openMailProviderSettings();
                    }}
                    onNavigateToStoragePerformance={() => {
                      settingsDetail('storagePerformance', inPane);
                    }}
                    onNavigateToAddressAccentColors={() => {
                      settingsDetail('addressAccentColors', inPane);
                    }}
                    onNavigateToLabelManagement={() => {
                      openOrganizeTab('labels');
                    }}
                    onNavigateToAddresses={() => {
                      currentView = 'addresses';
                    }}
                    onNavigateToAutomation={() => openManagement('automation')}
                    onNavigateToConstantsSettings={() => {
                      settingsDetail('constantsSettings', inPane);
                    }}
                    onNavigateToDiagnostics={() => {
                      settingsDetail('diagnostics', inPane);
                    }}
                    {allAddresses}
                    {autofillBlocklist}
                    onRemoveFromBlocklist={removeFromAutofillBlocklist}
                    onAddToBlocklist={addToAutofillBlocklistSetting}
                    onToggleBlocklist={toggleAutofillBlocklistSetting}
                    layoutSplit={!inPane && layoutSplit}
                    layoutVerticalSplit={!inPane && layoutVerticalSplit}
                    {splitModeFlash}
                    showSplitPane={!inPane && showSplitPane}
                    {splitPaneCollapsed}
                    {splitListWidthPx}
                    splitSecondaryView={inPane ? null : splitSecondaryView}
                    onToggleSplitPane={toggleSplitPane}
                    onWidthChange={(value) => (splitListWidthPx = value)}
                    onExpandSplitPane={expandSplitPane}
                    onCloseSecondary={() => (splitSecondaryView = null)}
                  />
                {:else}
                  <ViewFallback failed={settingsRoute.failed} />
                {/if}
              {:else if view === 'analytics'}
                {#if secondaryRoute.component}
                  {@const SecondaryViews = secondaryRoute.component}
                  <SecondaryViews
                    currentView="analytics"
                    active={!inPane || activeUtilityView === 'analytics'}
                    titleInShell={!inPane &&
                      !layoutWide &&
                      isMoreOnlyPage &&
                      !showHeaderBack &&
                      !(isOffline && !offlineDismissed)}
                    onOpenActivityEvent={openActivityEvent}
                    onOpenOrganizeAddress={async (address) => {
                      await openAddressView(address);
                    }}
                    onOpenOrganizeMessage={(email) => openMessageDetail([email])}
                    onApplyOrganizeFilter={applyOrganizeFilter}
                    {context}
                    {...providerProps}
                    {version}
                    {selectedThread}
                    {hasPrevMessage}
                    {hasNextMessage}
                    {prevMessage}
                    {nextMessage}
                    {selectedEmail}
                    {analytics}
                    {analyticsLoading}
                    keybindings={settingsState.keybindings}
                    {allAddresses}
                    {savedSearchFilters}
                    {organizeTabValue}
                    {organizeTabSignal}
                    {tagCreateSignal}
                    {labelCreateSignal}
                    {filterCreateSignal}
                    onFilterCreateHandled={() => (filterCreateSignal = 0)}
                    faviconCaching={settingsState.faviconCaching}
                    emailRetentionDays={settingsState.emailRetentionDays}
                    onBackToMailbox={() => utilityBack(inPane, 'mailbox')}
                    onBackToSettings={() => {
                      if (inPane) utilityBack(true, 'settings');
                      else currentView = 'settings';
                    }}
                    onLoadAnalytics={loadAnalytics}
                    onResetAnalytics={handleResetAnalytics}
                    onSetKeybindings={settingsSetters.setKeybindings}
                    onReloadAddresses={async () => {
                      await loadAddresses(true);
                    }}
                    onFiltersChange={async () => {
                      await loadSavedSearchFilters();
                    }}
                    {showConfirm}
                    onTabChange={(tab) => (organizeTabValue = tab)}
                    onSetFaviconCaching={settingsSetters.setFaviconCaching}
                    onSetEmailRetentionDays={settingsSetters.setEmailRetentionDays}
                    onClearOldEmails={cleanupOldEmailsNow}
                    onMailBack={() => {
                      currentView = 'mailbox';
                      selectedThread = [];
                    }}
                    onPrevMessage={navigateToPrevMessage}
                    onNextMessage={navigateToNextMessage}
                    onMarkUnread={() => markSelectedThreadUnreadAndClose('page')}
                    onArchiveMessage={() => archiveSelectedThread('page')}
                    onDeleteMessage={() => deleteSelectedThread('page')}
                    onSearchText={searchFromMessage}
                    onManageLabels={() => openOrganizeTab('labels')}
                    {showToast}
                    onStartProductTour={startProductTour}
                    onOpenKeyboardShortcuts={() => overlaySetters.setCheatSheetOpen(true)}
                    onOpenDiagnostics={hasFeature($featureMode, 'advanced')
                      ? () => (currentView = 'diagnostics')
                      : undefined}
                    onAboutBack={() => (inPane ? utilityBack(true, 'mailbox') : handleAboutBack())}
                    {automationInitialSender}
                  />
                {:else}
                  <ViewFallback failed={secondaryRoute.failed} />
                {/if}
              {:else if view === 'autofill' || view === 'loginInfo' || view === 'identities'}
                {#if autofillRoute.component}
                  {@const AutofillSplitView = autofillRoute.component}
                  <AutofillSplitView
                    {context}
                    {layoutSplit}
                    {layoutVerticalSplit}
                    {splitModeFlash}
                    {showSplitPane}
                    {splitPaneCollapsed}
                    {splitListWidthPx}
                    bind:splitHostRef
                    initialTab={currentView === 'loginInfo'
                      ? 'credentials'
                      : currentView === 'identities'
                        ? 'profiles'
                        : autofillTabValue}
                    tabSignal={autofillTabSignal}
                    tabSignalValue={autofillTabValue}
                    onTabChange={(tab) => {
                      autofillTabValue = tab;
                    }}
                    {paletteWebsiteFilter}
                    {paletteWebsiteFilterSignal}
                    {initialSiteDomain}
                    {savedLogins}
                    {identities}
                    {allAddresses}
                    mailboxAddresses={allAddresses.map((a) => a.address).filter(Boolean)}
                    activeMailboxAddress={selectedEmail || accounts[0]?.address || ''}
                    {loginInfoEmailFilter}
                    {identitiesEmailFilter}
                    focusSearchSignal={savedLoginsFocusSignal}
                    {identityCreateSignal}
                    {identityEditIdSignal}
                    {vaultLockSignal}
                    {onDeleteLogin}
                    {onReorderLogin}
                    onOpenInbox={async (address) => {
                      // Saved mail paints first; don't hold the screen while the provider is checked.
                      const selecting = selectAddress(address);
                      currentView = 'mailbox';
                      await selecting;
                    }}
                    onShowToast={(message) => showToast(message)}
                    onShowConfirm={(message, onConfirm, options) =>
                      showConfirm(message, onConfirm, options)}
                    onToggleSplitPane={toggleSplitPane}
                    onWidthChange={(value) => (splitListWidthPx = value)}
                    onExpandSplitPane={expandSplitPane}
                    onSearchModeChange={(open) => (pageSearchOpen = open)}
                  />
                {:else}
                  <ViewFallback failed={autofillRoute.failed} />
                {/if}
              {:else if view === 'keybindings' || view === 'organize' || view === 'tagManagement' || view === 'labelManagement' || view === 'filtersManagement' || view === 'mailProvider' || view === 'storagePerformance' || view === 'addressAccentColors' || view === 'constantsSettings' || view === 'diagnostics' || view === 'mailView' || view === 'automation' || view === 'playground' || view === 'about'}
                {#if secondaryRoute.component}
                  {@const SecondaryViews = secondaryRoute.component}
                  <SecondaryViews
                    currentView={view}
                    directEditor={managed && directRuleEditor}
                    initialRuleRecipient={managed && directRuleEditor ? ruleMessageRecipient : ''}
                    onOpenActivityEvent={openActivityEvent}
                    onOpenOrganizeAddress={async (address) => {
                      await openAddressView(address);
                      if (managed) closeManagement(false);
                    }}
                    onOpenOrganizeMessage={(email) => {
                      if (managed) closeManagement(false);
                      openMessageDetail([email]);
                    }}
                    onApplyOrganizeFilter={async (filter) => {
                      await applyOrganizeFilter(filter);
                      if (managed) closeManagement(false);
                    }}
                    {context}
                    {...providerProps}
                    {version}
                    {selectedThread}
                    {hasPrevMessage}
                    {hasNextMessage}
                    {prevMessage}
                    {nextMessage}
                    {selectedEmail}
                    {analytics}
                    {analyticsLoading}
                    keybindings={settingsState.keybindings}
                    {allAddresses}
                    {savedSearchFilters}
                    {organizeTabValue}
                    {organizeTabSignal}
                    {tagCreateSignal}
                    {labelCreateSignal}
                    {filterCreateSignal}
                    onFilterCreateHandled={() => (filterCreateSignal = 0)}
                    faviconCaching={settingsState.faviconCaching}
                    emailRetentionDays={settingsState.emailRetentionDays}
                    onBackToMailbox={() => utilityBack(inPane, 'mailbox')}
                    onBackToSettings={() => {
                      if (inPane) utilityBack(true, 'settings');
                      else currentView = 'settings';
                    }}
                    onLoadAnalytics={loadAnalytics}
                    onResetAnalytics={handleResetAnalytics}
                    onSetKeybindings={settingsSetters.setKeybindings}
                    onReloadAddresses={async () => {
                      await loadAddresses(true);
                    }}
                    onFiltersChange={async () => {
                      await loadSavedSearchFilters();
                    }}
                    {showConfirm}
                    onTabChange={(tab) => (organizeTabValue = tab)}
                    onSetFaviconCaching={settingsSetters.setFaviconCaching}
                    onSetEmailRetentionDays={settingsSetters.setEmailRetentionDays}
                    onClearOldEmails={cleanupOldEmailsNow}
                    onMailBack={() => {
                      currentView = 'mailbox';
                      selectedThread = [];
                    }}
                    onPrevMessage={navigateToPrevMessage}
                    onNextMessage={navigateToNextMessage}
                    onMarkUnread={() => markSelectedThreadUnreadAndClose('page')}
                    onArchiveMessage={() => archiveSelectedThread('page')}
                    onDeleteMessage={() => deleteSelectedThread('page')}
                    onSearchText={searchFromMessage}
                    onCreateMessageRule={hasFeature($featureMode, 'automation')
                      ? createRuleInWorkspace
                      : undefined}
                    {showToast}
                    onStartProductTour={startProductTour}
                    onOpenKeyboardShortcuts={() => overlaySetters.setCheatSheetOpen(true)}
                    onOpenDiagnostics={hasFeature($featureMode, 'advanced')
                      ? () => settingsDetail('diagnostics', inPane)
                      : undefined}
                    onAboutBack={() => (inPane ? utilityBack(true, 'mailbox') : handleAboutBack())}
                    automationInitialSender={managed && !directRuleEditor
                      ? ''
                      : automationInitialSender}
                  />
                {:else}
                  <ViewFallback failed={secondaryRoute.failed} />
                {/if}
              {:else if addressBootstrapReady && !onboardingSkipped && accounts.length === 0 && !loadingAddresses && allAddresses.length === 0}
                {#if onboarding.component}
                  {@const Onboarding = onboarding.component}
                  <Onboarding
                    introBoundsEl={layoutRootEl}
                    onSkip={onSkipOnboarding}
                    onCreateAddress={async (provider, preparationId) => {
                      if (preparationId) {
                        const prepared = (await browser.runtime.sendMessage({
                          type: 'adoptOnboardingAddress',
                          sessionId: preparationId,
                          provider,
                        })) as {
                          success?: boolean;
                          unavailable?: boolean;
                          address?: string;
                          error?: string;
                        };
                        if (prepared.success && prepared.address) {
                          await loadAddresses();
                          await loadSettings();
                          return;
                        }
                        // Only an unavailable draft permits a fresh create. Storage/commit
                        // errors must not silently create a second inbox after a partial write.
                        if (!prepared.unavailable) throw new AddressCreationError(provider);
                      }
                      const addr = await createAddress(provider);
                      await loadSettings();
                      if (!addr) {
                        // Keyed error: Onboarding renders it through the error-code map, so
                        // the failure copy stays localized (never a hardcoded English string).
                        throw new AddressCreationError(provider);
                      }
                    }}
                    onStartProductTour={() => {
                      setTimeout(() => {
                        void startProductTour();
                      }, 450);
                    }}
                    onImportBackup={() => {
                      overlayState.showImportBackupDialog = true;
                    }}
                  />
                {:else}
                  <ViewFallback failed={onboarding.failed} />
                {/if}
              {:else}
                <!-- Floor for an unrenderable view id: the handoff layer validates ids,
         so this state means a writer bypassed validation or shipped a view
         the switch does not know. Render an explicit state, never mailbox
         content under an unknown id. -->
                {#if !isView(currentView)}
                  <div class="flex-1 min-h-0 flex flex-col items-center justify-center p-6">
                    <EmptyState
                      icon="warning"
                      title={$t('common.unknownViewTitle')}
                      description={$t('common.unknownViewDescription')}
                      actionLabel={$t('nav.mailbox')}
                      onAction={() => (currentView = 'mailbox')}
                    />
                  </div>
                {:else}
                  {#if hasFeature($featureMode, 'autofill') && currentView === 'mailbox' && contentReloadRequiredTabId !== null}
                    <section
                      role="status"
                      aria-live="polite"
                      class="shrink-0 mx-1 mb-1 px-3 py-2 bg-md-error/10 border border-md-error/20 rounded-xl flex items-center gap-2 text-xs"
                    >
                      <Icon name="warning" class="w-4 h-4 text-md-error flex-shrink-0" />
                      <div class="min-w-0 flex-1 text-md-on-surface">
                        <p class="font-semibold">{$t('inbox.staleContentTitle')}</p>
                        <p class="text-md-on-surface/75">{$t('inbox.staleContentMessage')}</p>
                      </div>
                      <button
                        class="shrink-0 px-2 py-1 rounded-lg bg-md-error text-md-on-error text-label-sm font-semibold hover:bg-md-error/90 active:brightness-95 transition-colors"
                        onclick={() => void onReloadRequiredTab?.()}
                      >
                        {$t('inbox.staleContentReload')}
                      </button>
                    </section>
                  {/if}
                  {#if hasFeature($featureMode, 'autofill') && currentView === 'mailbox' && humanVerificationRequired}
                    <section
                      role="status"
                      aria-live="polite"
                      class="shrink-0 mx-1 mb-2 p-3 rounded-xl bg-md-tertiary-container text-md-on-tertiary-container flex items-start gap-2"
                    >
                      <Icon name="warning" class="w-5 h-5 shrink-0" />
                      <p class="text-body-md">{$t('contentAutofill.humanVerificationRequired')}</p>
                    </section>
                  {/if}
                  {#if showQuotaBanner}
                    <div
                      class="shrink-0 mx-1 mb-1 px-3 py-2 bg-md-error/10 border border-md-error/20 rounded-xl flex items-center gap-2 text-xs"
                    >
                      <Icon name="warning" class="w-4 h-4 text-md-error flex-shrink-0" />
                      <span class="flex-1 text-md-on-surface">
                        {$t('settings.storageNearLimit', {
                          values: {
                            used: formatBytes(quotaUsedBytes),
                            limit: formatBytes(CONSTANTS.STORAGE_LIMIT),
                          },
                        })}
                      </span>
                      <div
                        class="flex flex-nowrap items-center gap-2 shrink-0"
                        use:responsiveButtonLayout
                        data-action-tier="XS"
                      >
                        <button
                          class="h-8 rounded-lg bg-md-error text-md-on-error font-semibold hover:bg-md-error/90 active:brightness-95 transition-colors"
                          onclick={(e) => {
                            e.stopPropagation();
                            void handleRequestQuotaUnlimitedStorage();
                          }}
                        >
                          {$t('common.confirm')}
                        </button>
                        <button
                          class="h-8 flex items-center justify-center rounded-full hover:bg-md-secondary-container active:bg-md-secondary-container-pressed transition-colors"
                          onclick={(e) => {
                            e.stopPropagation();
                            void dismissQuotaBanner();
                          }}
                          aria-label={$t('common.close')}
                        >
                          <Icon name="close" class="w-4 h-4 text-md-on-surface/60" />
                        </button>
                      </div>
                    </div>
                  {/if}
                  {#snippet featurePreviewPanel()}
                    <div class="px-3 py-2">
                      <p class="text-xs font-medium text-md-on-surface-variant">
                        {$t('featureMode.previewQuestion')}
                      </p>
                      <div class="grid grid-cols-3 gap-1">
                        {#each PREVIEW_FEATURES as feature (feature)}
                          <button
                            type="button"
                            class="md-action min-h-9 min-w-0 rounded-full px-1 truncate text-xs font-medium text-md-primary hover:bg-md-primary/10 active:bg-md-primary/30"
                            onclick={(event) => openFeaturePreview(event, feature)}
                            >{$t(previewLabels[feature])}</button
                          >
                        {/each}
                      </div>
                    </div>
                  {/snippet}
                  {#snippet otpArchivePanel()}
                    <div data-otp-archive-offer class="px-3 py-2">
                      <p class="ui-support text-md-on-surface">
                        {$t('automation.otpArchiveOffer')}
                      </p>
                      <div class="mt-2 flex flex-wrap justify-end gap-2">
                        <Btn
                          size="sm"
                          variant="ghost"
                          disabled={otpArchiveOfferSaving}
                          onclick={(event) => {
                            event.stopPropagation();
                            void respondToOtpArchiveOffer(false);
                          }}>{$t('automation.otpArchiveKeepOff')}</Btn
                        >
                        <Btn
                          size="sm"
                          variant="tonal"
                          disabled={otpArchiveOfferSaving}
                          onclick={(event) => {
                            event.stopPropagation();
                            void respondToOtpArchiveOffer(true);
                          }}>{$t('automation.otpArchiveEnable')}</Btn
                        >
                      </div>
                    </div>
                  {/snippet}
                  {#snippet retentionCleanupPanel()}
                    <div class="px-3 py-2 flex items-center gap-2 text-xs">
                      <Icon name="schedule" class="w-4 h-4 text-md-primary flex-shrink-0" />
                      <span class="flex-1 text-md-on-surface">
                        {$t('inbox.retentionCleanupPrompt', { values: { count: oldEmailCount } })}
                      </span>
                      <div
                        class="flex flex-nowrap items-center gap-2 shrink-0"
                        use:responsiveButtonLayout
                        data-action-tier="XS"
                      >
                        <button
                          class="h-8 rounded-lg bg-md-primary text-md-on-primary font-semibold hover:bg-md-primary/90 active:brightness-95 transition-colors"
                          onclick={(e) => {
                            e.stopPropagation();
                            void cleanupOldEmailsNow();
                          }}
                        >
                          {$t('common.apply')}
                        </button>
                        <button
                          class="h-8 flex items-center justify-center rounded-full hover:bg-md-secondary-container active:bg-md-secondary-container-pressed transition-colors"
                          onclick={(e) => {
                            e.stopPropagation();
                            void dismissRetentionCleanup();
                          }}
                          aria-label={$t('common.close')}
                        >
                          <Icon name="close" class="w-4 h-4 text-md-on-surface/60" />
                        </button>
                      </div>
                    </div>
                  {/snippet}
                  <MailboxSplitView
                    featurePrompt={currentView === 'mailbox' &&
                    $featureMode.mode === 'minimal' &&
                    allAddresses.length > 0 &&
                    !mailboxSearchOpen
                      ? featurePreviewPanel
                      : undefined}
                    otpArchivePrompt={currentView === 'mailbox' &&
                    otpArchiveOfferOpen &&
                    hasFeature($featureMode, 'automation')
                      ? otpArchivePanel
                      : undefined}
                    retentionPrompt={currentView === 'mailbox' &&
                    !retentionCleanupDismissed &&
                    oldEmailCount > 0
                      ? retentionCleanupPanel
                      : undefined}
                    {context}
                    {...providerProps}
                    {...mailboxFilters}
                    {layoutWide}
                    {layoutSplit}
                    {layoutVerticalSplit}
                    {splitModeFlash}
                    {showSplitPane}
                    hideDetailForSearch={mailboxSearchOpen}
                    {splitPaneCollapsed}
                    hideDetailWhileSelecting={layoutVerticalSplit &&
                      currentView === 'mailbox' &&
                      $activeSelectionStore?.surface === 'mailbox'}
                    {splitListWidthPx}
                    {selectedThread}
                    {openMessageTabs}
                    {utilityTabs}
                    {activeUtilityView}
                    {utilityContent}
                    {activeMessageTabKey}
                    onSelectMessageTab={selectMessageTab}
                    onCloseMessageTab={closeMessageTab}
                    {onMessageScroll}
                    {providerFailoverHint}
                    {allAddresses}
                    {mailProviderSplitOpen}
                    {hasPrevMessage}
                    {hasNextMessage}
                    {prevMessage}
                    {nextMessage}
                    onToggleSplitPane={toggleSplitPane}
                    onWidthChange={(value) => (splitListWidthPx = value)}
                    onExpandSplitPane={expandSplitPane}
                    onSetMailProviderSplitOpen={(open) => (mailProviderSplitOpen = open)}
                    onCloseMessageDetail={() => closeMessageTab(activeMessageTabKey)}
                    onMarkUnread={markSelectedThreadUnreadAndClose}
                    onArchiveThread={archiveSelectedThread}
                    onDeleteThread={deleteSelectedThread}
                    onPrevMessage={navigateToPrevMessage}
                    onNextMessage={navigateToNextMessage}
                    onSearchText={searchFromMessage}
                    {selectedEmail}
                    bind:displayedEmail
                    bind:emailListTab={mailboxListTab}
                    bind:activeLabelFilter={activeMailboxLabel}
                    dropdownOpen={accountSelectorDropdownOpen}
                    {accounts}
                    loading={loading || loadingEmails}
                    onSearchModeChange={setMailboxSearchOpen}
                    workspaceSearch={sidebarVisible}
                    workspaceSearchActive={mailboxSearchOpen}
                    {workspaceSearchFocused}
                    activeThreadMessageId={selectedThread[0]?.id || ''}
                    activeThreadInbox={selectedThread[0]?.original_inbox || selectedEmail}
                    {filteredEmails}
                    {allStoredEmails}
                    {latestOtp}
                    {latestOtpSender}
                    {latestOtpSenderName}
                    {otpContext}
                    formDetected={hasFeature($featureMode, 'autofill') && formDetected}
                    savedLogins={hasFeature($featureMode, 'autofill') ? savedLogins : []}
                    openSection={archivedSectionOpen}
                    onOpenMagicLink={(url, address) => {
                      void (async () => {
                        try {
                          const inbox = address || selectedEmail;
                          const addressId =
                            allAddresses.find((a) => a.address === inbox)?.id ||
                            accounts.find((a) => a.address === inbox)?.id;
                          const open = async () => {
                            const response = await browser.runtime.sendMessage({
                              type: 'openSignupVerificationLink',
                              url,
                              addressId,
                            });
                            if (!response?.success) throw new Error('operation-failed');
                          };
                          const host = await checkLinkDestination(url, addressId);
                          if (!host) return await open();
                          showConfirm(
                            $t('inbox.linkCheckMessage', { values: { host } }),
                            () =>
                              void open().catch((error) => {
                                logError('Could not open verification link', error);
                                showToast($t('toasts.operationFailed'), 'error');
                              }),
                            {
                              title: $t('inbox.linkCheckTitle'),
                              confirmLabel: $t('inbox.linkCheckConfirm'),
                            }
                          );
                        } catch (error) {
                          logError('Could not open verification link', error);
                          showToast($t('toasts.operationFailed'), 'error');
                        }
                      })();
                    }}
                    onRefillSavedLogin={(login) => {
                      void (async () => {
                        try {
                          const [tab] = await browser.tabs.query({
                            active: true,
                            currentWindow: true,
                          });
                          if (tab?.id) {
                            let tabHost = '';
                            try {
                              tabHost = tab.url ? new URL(tab.url).hostname : '';
                            } catch {
                              // Browser-internal and malformed URLs cannot receive saved credentials.
                            }
                            if (!hostMatchesDomainScope(tabHost, login.domain)) {
                              showToast($t('toasts.autofillFailed'), 'error');
                              return;
                            }
                            // One frame only: other frames must never receive the password.
                            const frameId = await findRefillFrame(tab.id, login.domain);
                            if (frameId === null) {
                              showToast($t('toasts.autofillFailed'), 'error');
                              return;
                            }
                            const response = (await browser.tabs.sendMessage(
                              tab.id,
                              {
                                type: 'refillSavedLogin',
                                credential: {
                                  domain: login.domain,
                                  email: login.email,
                                  password: login.password,
                                  username: login.username,
                                  name: login.name,
                                  phone: login.phone,
                                },
                              },
                              { frameId }
                            )) as { success?: boolean } | undefined;
                            if (response?.success === true) {
                              showToast($t('toasts.autofillStarted'), 'success');
                            } else {
                              showToast($t('toasts.autofillFailed'), 'error');
                            }
                          }
                        } catch (e) {
                          logError('refillSavedLogin failed', e);
                          showToast($t('toasts.autofillFailed'), 'error');
                        }
                      })();
                    }}
                    onSaveFilterQuick={() => {
                      // Localized default name; a raw `Filter <date>` leaked English into every locale.
                      const name = $t('filtersManagement.quickSaveDefaultName', {
                        values: { date: localDateStamp() },
                      });
                      void saveFilter({
                        name,
                        searchQuery,
                        hasOTP: otpOnly,
                        hasAttachment,
                        unreadOnly,
                        senderDomain,
                        senderEmail,
                        dateFrom,
                        dateTo,
                        selectedSenders,
                        sortBy,
                        recipient: selectedEmail,
                        subject,
                        notSenderDomain,
                        notSenderEmail,
                        notRecipient,
                        notSubject,
                      });
                      showToast($t('inbox.filterSavedToast'), 'success');
                    }}
                    onDropdownOpenChange={(open) => (accountSelectorDropdownOpen = open)}
                    onSelectAddress={selectAddress}
                    onCopyEmail={async () => {
                      try {
                        const success = await copyToClipboardAndSchedulePurge(
                          displayedEmail || selectedEmail,
                          60000
                        );
                        if (success) showToast($t('toasts.emailCopiedToClipboard'));
                        return success;
                      } catch (e) {
                        logError('Failed to copy email', e);
                        return false;
                      }
                    }}
                    onOpenQrDialog={openQrDialog}
                    onCreateAddress={openCreateAddressDialog}
                    onCreateAddressWithProvider={handleCreateAddressWithProvider}
                    onOpenProviderSettings={openMailProviderSettings}
                    showToast={(message, type, undo) =>
                      showToast(
                        message,
                        (type as ToastType) || 'success',
                        undo ?? null,
                        undo ? $t('common.undo') : null
                      )}
                    showConfirm={(message, onConfirm, options) =>
                      showConfirm(message, onConfirm, options)}
                    onRefreshMailbox={refreshMailbox}
                    onAddressDrop={(action, addresses) =>
                      action === 'archive'
                        ? archiveAddressesBulk(addresses)
                        : deleteAddressesDirect(addresses)}
                    onArchiveAddress={archiveAddress}
                    onUnarchiveAddress={unarchiveAddress}
                    onRemoveAddress={removeAddress}
                    onRestoreAddress={restoreAddress}
                    onReloadAddresses={loadAddresses}
                    onToggleAutoExtend={toggleAutoExtend}
                    onExtendAddress={extendAddress}
                    onAutofillForm={() => void autofillForm()}
                    onCreateIdentity={() => {
                      identityCreateSignal += 1;
                      autofillTabValue = 'profiles';
                      autofillTabSignal += 1;
                      currentView = 'autofill';
                    }}
                    {scrollChromeHidden}
                    onScrollDirection={handleScrollDirection}
                    onOpenMessageDetail={openMessageDetail}
                    onEditMailboxLabel={(label) => (editingMailboxLabel = label)}
                    onArchiveEmails={archiveSelectedEmails}
                    onDeleteEmails={deleteSelectedEmails}
                    onRestoreEmails={restoreSelectedEmails}
                    onNavigateToManage={() => {
                      accountSelectorDropdownOpen = false;
                      // Safety: remove any portaled account-selector overlay left on document.body
                      try {
                        document
                          .querySelectorAll('.account-selector-overlay')
                          .forEach((n) => n.remove());
                      } catch {
                        /* ignore */
                      }
                      currentView = 'addresses';
                    }}
                    onToggleAutoRenew={async () => {
                      settingsState.autoRenew = !settingsState.autoRenew;
                      await saveAutoRenew();
                    }}
                    onCopyOtpFromMessage={copyOtpFromMessage}
                    onCreateRuleFromEmail={hasFeature($featureMode, 'automation')
                      ? createRuleInWorkspace
                      : undefined}
                    onManageTags={() => openOrganizeTab('tags')}
                    onManageLabels={() => openOrganizeTab('labels')}
                  />
                {/if}
              {/if}
            {/snippet}
            {#snippet utilityContent(view: UtilityView)}
              <div class="relative flex min-h-0 flex-1 flex-col">
                {@render routeContent(utilityRoute(view), true, settingsPageFor(view))}
                <button
                  type="button"
                  class="md-action absolute bottom-4 end-4 rounded-full bg-md-primary text-md-on-primary px-4 py-2 {ELEVATION.level2} flex items-center gap-2"
                  onclick={() => expandUtilityPage(view)}
                >
                  <Icon name="openInNew" class="w-4 h-4" />
                  {$t('common.expand')}
                </button>
              </div>
            {/snippet}
            {#key currentView}
              <div
                class="view-crossfade col-start-1 row-start-1 min-h-0 min-w-0 flex flex-col overflow-hidden"
                transition:fly={{
                  y: 4,
                  duration: motionPreference.enabled ? 0 : 180,
                  easing: cubicOut,
                }}
              >
                {@render routeContent(currentView)}
              </div>
            {/key}
            {#if featurePreview && $featureMode.mode === 'minimal'}
              <ModalDialog
                open={true}
                activityDialogKey="dialog:other"
                maxWidth="lg"
                title={$t(previewLabels[featurePreview])}
                onClose={closeFeaturePreview}
              >
                <p class="mb-2 text-sm text-md-on-surface-variant">
                  {$t(previewDescriptions[featurePreview])}
                  {$t('featureMode.previewReadOnly')}
                </p>
                <div
                  use:focusablePreviewScroll
                  class="max-h-[50vh] overflow-auto rounded-lg border border-md-outline-variant focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-md-primary"
                  role="region"
                  aria-label={$t(previewLabels[featurePreview])}
                >
                  <div inert class="flex min-h-[22rem] flex-col">
                    {@render routeContent(featurePreview, false, null, true)}
                  </div>
                </div>
                {#snippet footer()}
                  <Btn
                    variant="tonal"
                    onclick={(event) => {
                      event.stopPropagation();
                      closeFeaturePreview();
                    }}>{$t('common.back')}</Btn
                  >
                {/snippet}
              </ModalDialog>
            {/if}
            {#if previewDecision && $featureMode.mode === 'minimal'}
              <ModalDialog
                open={true}
                activityDialogKey="dialog:other"
                maxWidth="sm"
                title={$t('featureMode.previewDecision')}
                onClose={() => void resolveFeaturePreview('none')}
              >
                {#snippet footer()}
                  <div class="flex flex-wrap justify-end gap-2">
                    <Btn
                      variant="ghost"
                      disabled={savingPreviewDecision}
                      onclick={(event) => {
                        event.stopPropagation();
                        void resolveFeaturePreview('none');
                      }}>{$t('featureMode.keepMinimal')}</Btn
                    >
                    <Btn
                      variant="tonal"
                      disabled={savingPreviewDecision}
                      onclick={(event) => {
                        event.stopPropagation();
                        void resolveFeaturePreview('one');
                      }}
                      >{$t('featureMode.enablePreviewFeature', {
                        values: { feature: $t(previewLabels[previewDecision!]) },
                      })}</Btn
                    >
                    <Btn
                      variant="primary"
                      disabled={savingPreviewDecision}
                      onclick={(event) => {
                        event.stopPropagation();
                        void resolveFeaturePreview('all');
                      }}>{$t('featureMode.enableExtended')}</Btn
                    >
                  </div>
                {/snippet}
              </ModalDialog>
            {/if}
            {#if managementView}
              <ManagementDialog
                title={managementView === 'organize' ? $t('nav.organize') : $t('nav.automation')}
                directEditor={directRuleEditor}
                onClose={closeManagement}
              >
                {@render routeContent(managementView, false, null, true)}
              </ManagementDialog>
            {/if}
          {/if}

          <!-- Toasts share the shell's position so they stay aligned with its footer. -->
          <ToastContainer demoModeActive={overlayState.demoModeActive} />

          <!-- Footer - hidden in wide sidebar layout -->
          {#if addressBootstrapReady && !layoutWide && !mailboxSearchOpen && !pageSearchOpen && !hideFloatingFooterForDetail && !selectionReplacesFooter && (onboardingSkipped || accounts.length > 0 || allAddresses.length > 0) && !isOnboardingShell}
            <FloatingFooter
              bind:rootElement={bottomFloatingLayerEl}
              {currentView}
              {scrollChromeHidden}
              organizeTab={organizeTabValue}
              {accounts}
              {unreadByAddress}
              loading={loading || loadingEmails}
              providerInstances={settingsState.providerInstances}
              onNavigate={(view) => {
                accountSelectorDropdownOpen = false;
                mailProviderSplitOpen = false;
                settingsSubpage = null;
                currentView = view;
              }}
              onLongPressNavbar={handleLongPressNavbar}
              onCreateAddressWithProvider={handleCreateAddressWithProvider}
              onOpenProviderSettings={openMailProviderSettings}
              onRefresh={() => {
                const id =
                  allAddresses.find((a) => a.address === selectedEmail)?.id ||
                  accounts.find((a) => a.address === selectedEmail)?.id;
                return id ? refreshMailbox(id) : refreshMailbox();
              }}
              onCreateAddress={openCreateAddressDialog}
              onCreateIdentity={() => {
                identityCreateSignal += 1;
                autofillTabValue = 'profiles';
                autofillTabSignal += 1;
                if (currentView !== 'autofill') currentView = 'autofill';
              }}
              onCreateTag={() => {
                tagCreateSignal += 1;
                organizeTabValue = 'tags';
                organizeTabSignal += 1;
                if (currentView !== 'organize') currentView = 'organize';
              }}
              onCreateLabel={() => {
                labelCreateSignal += 1;
                organizeTabValue = 'labels';
                organizeTabSignal += 1;
                if (currentView !== 'organize') currentView = 'organize';
              }}
              onCreateFilter={() => {
                filterCreateSignal += 1;
                organizeTabValue = 'filters';
                organizeTabSignal += 1;
                if (currentView !== 'organize') currentView = 'organize';
              }}
              onOpenSavedLogins={() => {
                autofillTabValue = 'credentials';
                autofillTabSignal += 1;
                if (currentView !== 'autofill') currentView = 'autofill';
                savedLoginsFocusSignal += 1;
              }}
              onExpandCurrentView={expandCurrentView}
              onScrollToTop={() => {
                try {
                  document
                    .querySelector('.view-crossfade, .flex-1.min-h-0.overflow-y-auto, main')
                    ?.scrollTo?.({ top: 0, behavior: 'smooth' });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } catch {
                  /* ignore */
                }
              }}
              demoModeActive={overlayState.demoModeActive}
              onExitDemoMode={async () => {
                const { exitDemoMode } = await import('@/features/demo/demo-mode.js');
                await exitDemoMode(browser);
                overlayState.demoModeActive = false;
                await loadAddresses();
                showToast($t('preferences.demoModeDisabled'), 'info');
              }}
            />
          {/if}
          <!-- THE selection strip, for every list that publishes one. It renders
           whichever surface is live (mailbox, addresses, identities, saved
           logins), so it needs no view gate: a published surface only exists
           while its list is mounted, and addresses/identities are ALSO rendered
           inside settings subpages that a `currentView === 'mailbox'` test would
           have hidden it from. Its measured height rides out as
           `--selection-bar-offset` so a list's own bottom chrome lifts above it. -->
          <ListSelectionBar onMeasure={(heightPx: number) => (selectionBarHeightPx = heightPx)} />
          <ItemDragFeedback />
        </div>
        <!-- content area -->
      </div>
      <!-- main column (header/content/footer) -->
    </div>
    <!-- workspace row -->
  </div>
  <!-- shell -->
</div>
<!-- outer -->

{#if editingMailboxLabel}
  <LabelEditDialog name={editingMailboxLabel} onClose={() => (editingMailboxLabel = null)} />
{/if}

{#if overlayState.QrDialogComponent}
  {@const QrDialogComponent = overlayState.QrDialogComponent}
  <QrDialogComponent
    open={overlayState.qrDialogOpen}
    selectedEmail={qrDialogEmail || displayedEmail || selectedEmail}
    bind:qrCanvas
    onClose={closeQrDialog}
    onDownload={downloadQrCode}
    onCopyImage={copyQrImage}
  />
{/if}

{#if overlayState.createAddressDialogOpen || createAddressDialog.resolved}
  {#if createAddressDialog.component}
    {@const CreateAddressDialog = createAddressDialog.component}
    <CreateAddressDialog
      open={overlayState.createAddressDialogOpen}
      onClose={() => {
        overlayState.createAddressDialogOpen = false;
        overlayState.pendingCreateProviderConfig = undefined;
      }}
      onCreate={handleCreateAddress}
      providerConfig={overlayState.pendingCreateProviderConfig}
    />
  {:else if overlayState.createAddressDialogOpen}<LazyOverlayFallback
      failed={createAddressDialog.failed}
      onClose={() => {
        overlayState.createAddressDialogOpen = false;
        overlayState.pendingCreateProviderConfig = undefined;
      }}
    />{/if}
{/if}

<ConfirmDialog {confirmDialog} onClose={closeConfirm} />
<WebmcpCreateConfirm />
<!-- Tag dialog for non-split EmailDetail (full mainview) -->
{#if addressViewTagDialogOpen && !(layoutSplit || layoutVerticalSplit)}
  {#if tagDialog.component}
    {@const TagDialog = tagDialog.component}
    <TagDialog
      open={addressViewTagDialogOpen}
      currentTags={addressViewTagTargets.length > 1 ? [] : addressTagsList(addressViewTagTarget)}
      existingTags={allExistingTags}
      tagColors={allTagColors}
      tagAddresses={allTagAddresses}
      onClose={closeAddressViewTagDialog}
      onManageTags={() => openOrganizeTab('tags')}
      onSaveTags={saveAddressViewTags}
      portal={true}
    />
  {:else}<LazyOverlayFallback failed={tagDialog.failed} onClose={closeAddressViewTagDialog} />{/if}
{/if}

{#if overlayState.commandPaletteOpen || commandPalette.resolved}
  {#if commandPalette.component}
    {@const CommandPalette = commandPalette.component}
    <CommandPalette
      bind:open={overlayState.commandPaletteOpen}
      commands={paletteCommands}
      onRunWorkflow={hasFeature($featureMode, 'automation')
        ? (id) => {
            accountSelectorDropdownOpen = false;
            workflowLaunchRequest.set({ id });
            openManagement('automation');
          }
        : undefined}
    />
  {:else if overlayState.commandPaletteOpen}<LazyOverlayFallback
      failed={commandPalette.failed}
      onClose={() => (overlayState.commandPaletteOpen = false)}
    />{/if}
{/if}

<!-- Keyboard Shortcuts Cheat Sheet Overlay -->
{#if overlayState.cheatSheetOpen || cheatSheet.resolved}
  {#if cheatSheet.component}
    {@const KeyboardShortcutsCheatSheet = cheatSheet.component}
    <KeyboardShortcutsCheatSheet
      open={overlayState.cheatSheetOpen}
      keybindings={settingsState.keybindings}
      onClose={() => (overlayState.cheatSheetOpen = false)}
      onOpenSettings={() => {
        overlayState.cheatSheetOpen = false;
        if (layoutSplit || layoutVerticalSplit) {
          openUtilityTab('keybindings');
        } else {
          currentView = 'keybindings';
        }
      }}
    />
  {:else if overlayState.cheatSheetOpen}<LazyOverlayFallback
      failed={cheatSheet.failed}
      onClose={() => (overlayState.cheatSheetOpen = false)}
    />{/if}
{/if}

<!-- Interactive Export & Backup Wizard (email formats) -->
{#if overlayState.ExportWizardDialogComponent && overlayState.exportWizardOpen}
  {@const ExportWizardDialog = overlayState.ExportWizardDialogComponent}
  <ExportWizardDialog
    open={overlayState.exportWizardOpen}
    account={exportWizardAddress}
    messages={exportWizardMessages}
    onClose={() => (overlayState.exportWizardOpen = false)}
    onExecuteExport={handleExecuteExport}
  />
{/if}

<!-- Interactive product tour (spotlight) -->
{#if overlayState.productTourOpen || productTour.resolved}
  {#if productTour.component}
    {@const ProductTour = productTour.component}
    <ProductTour
      open={overlayState.productTourOpen}
      steps={PRODUCT_OVERVIEW_STEPS}
      {currentView}
      onNavigate={async (view) => {
        currentView = view;
      }}
      onComplete={() => {
        void finishProductTour();
      }}
      onSkip={() => {
        void skipProductTour();
      }}
    />
  {:else if overlayState.productTourOpen}<LazyOverlayFallback
      failed={productTour.failed}
      onClose={() => (overlayState.productTourOpen = false)}
    />{/if}
{/if}

<!-- Full extension backup export/import (lazy-loaded; see AppLayout) -->
<PageTour
  currentView={currentView === 'mailbox' && activeUtilityView
    ? utilityRoute(activeUtilityView)
    : currentView}
  section={currentView === 'autofill'
    ? autofillTabValue
    : currentView === 'organize'
      ? organizeTabValue
      : undefined}
  ready={addressBootstrapReady &&
    !isOnboardingShell &&
    (currentView !== 'mailbox' || !!activeUtilityView || allAddresses.length > 0)}
  blocked={overlayState.productTourOpen}
/>
{#if overlayState.ExportBackupDialogComponent && overlayState.showExportBackupDialog}
  {@const ExportBackupDialog = overlayState.ExportBackupDialogComponent}
  <ExportBackupDialog
    open={overlayState.showExportBackupDialog}
    onClose={() => (overlayState.showExportBackupDialog = false)}
    onSuccess={(msg) => showToast(msg || $t('toasts.dataExportedSuccessfully'))}
    onError={(msg) => showToast(msg || $t('toasts.exportFailed'), 'error')}
  />
{/if}
{#if overlayState.ImportBackupDialogComponent && overlayState.showImportBackupDialog}
  {@const ImportBackupDialog = overlayState.ImportBackupDialogComponent}
  <ImportBackupDialog
    open={overlayState.showImportBackupDialog}
    onClose={() => (overlayState.showImportBackupDialog = false)}
    loadAddresses={async () => {
      await loadAddresses();
      // loadAddresses only refreshes the account selector - the visible email
      // list stays "Inbox is empty" until something fetches it. Kick off a
      // fetch for the now-active inbox so a backup import / re-authentication
      // actually paints the imported mail instead of waiting for the next poll.
      try {
        const active =
          allAddresses.find((a) => a.address === selectedEmail) ||
          accounts.find((a) => a.address === selectedEmail);
        if (active?.id) void checkMessages(active.id);
      } catch {
        /* ignore */
      }
      try {
        await loadSettings();
      } catch {
        /* ignore */
      }
      try {
        await loadLoginInfo();
      } catch {
        /* ignore */
      }
    }}
    onSuccess={(
      summary?: string,
      result?: import('@/features/settings/backup-actions.js').ImportSummary
    ) => {
      // A replace-mode address import snapshotted the pre-import surface
      // (addresses / index / overflow / ID-keyed bags) - offer a true undo.
      // showToast extends the duration to 10s when an action is attached.
      const undoRevision = result?.undoRevision;
      if (result?.undoAvailable && undoRevision === undefined) {
        logError('Import undo snapshot has no revision; refusing to restore it');
      }
      const undoImport =
        result?.undoAvailable && undoRevision !== undefined
          ? async () => {
              // A delete/archive/domain-switch/import that landed while this
              // toast was on screen made this undo's pre-import snapshot stale:
              // running it would walk that newer work back. The callback is only
              // offered when the import supplied a revision stamp.
              if (!(await isUndoCurrent(undoRevision))) {
                showToast($t('toasts.undoSuperseded'), 'warning');
                return;
              }
              void restoreImportUndo(browser, undoRevision)
                .then((restored) => {
                  if (!restored) showToast($t('toasts.undoSuperseded'), 'warning');
                })
                .finally(() => {
                  void loadAddresses();
                  void loadSettings().catch(() => {});
                  void loadLoginInfo().catch(() => {});
                });
            }
          : null;
      showToast(
        summary || $t('toasts.dataImportedSuccessfully'),
        'success',
        undoImport,
        undoImport ? $t('common.undo') : null
      );
      void loadAddresses();
      void loadSettings().catch(() => {});
      void loadLoginInfo().catch(() => {});
      if (result && result.renewableExpiredImported > 0) {
        setTimeout(() => {
          showToast(
            $t('backup.renewableExpiredImportedToast', {
              values: { n: result.renewableExpiredImported },
            }),
            'info'
          );
        }, 500);
      }
    }}
    onError={(msg?: string) => showToast(msg || $t('toasts.importFailed'), 'error')}
  />
{/if}
{#if overlayState.activeTooltip}
  <!-- INVARIANT: this tooltip is `position: fixed` against the VIEWPORT - it
         must never gain a transformed / filtered / will-change ancestor, because
         such an ancestor would make fixed position relative to IT, re-introducing
         the stacking trap it was designed to avoid. layoutRootEl's transition-all
         is fine (no transform value is ever applied to it today) - keep it that
         way; if a transform is ever needed above this point, portal this element
         to document.body first. -->
  {@const _tipAlign = overlayState.activeTooltip.align ?? 'center'}
  <div
    bind:this={tooltipRef}
    class="fixed {PORTAL_Z_CLASS.tooltip} py-1.5 rounded-lg text-xs font-medium bg-md-inverse-surface text-md-inverse-on-surface {ELEVATION.level2} pointer-events-none transition-opacity duration-150 opacity-0 w-max max-w-[min(360px,92vw)] break-words leading-snug {_tipAlign ===
    'start'
      ? 'px-[5px] text-start whitespace-pre-line'
      : 'px-2.5 text-center whitespace-normal'}"
  >
    {overlayState.activeTooltip.text}
  </div>
{/if}

{#if viewportTooSmall}
  <!-- This is intentionally non-dismissible: the extension is unusable below
         360px in either dimension, so every pointer and keyboard interaction
         must remain blocked until the host viewport is enlarged. -->
  <div
    bind:this={viewportRestrictionOverlay}
    use:portalDialogAction
    class="fixed inset-0 {PORTAL_Z_CLASS.viewportRestriction} flex items-center justify-center bg-md-scrim/95 p-4 text-md-on-surface overflow-y-auto"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="viewport-restriction-title"
    tabindex="0"
    onclick={(e) => e.stopPropagation()}
    onkeydown={(e) => {
      e.preventDefault();
      e.stopPropagation();
      viewportRestrictionOverlay?.focus();
    }}
  >
    <div
      class="w-full max-w-sm min-w-0 rounded-2xl bg-md-surface-container {ELEVATION.level3} border border-md-outline-variant/30 p-5 text-center"
    >
      <Icon name="expand" class="mx-auto mb-3 h-10 w-10 text-md-primary" />
      <h2 id="viewport-restriction-title" class="text-base font-bold">
        {$t('common.viewportTooSmallTitle')}
      </h2>
      <p class="mt-2 text-sm text-md-on-surface/70">
        {$t('common.viewportTooSmallDescription', { values: { min: MIN_VIEWPORT_SIZE } })}
      </p>
      <p class="mt-3 text-xs text-md-on-surface/50 tabular-nums">
        {$t('common.viewportTooSmallCurrent', {
          values: { width: viewportWidth, height: viewportHeight },
        })}
      </p>
    </div>
  </div>
{/if}
