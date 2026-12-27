<script lang="ts">
/**
 * Wide-layout sidebar (≥800px):
 *   App logo → Create CTA → primary nav → utilities → language + theme → collapse
 *
 * Collapsed rail mode (collapsed=true, or density='minimised'): compact icon strip showing
 * only the app mark, a create/CTA icon button, primary nav icons, and a
 * language above the vertically oriented theme toggle. Labels
 * become title/aria tooltips. Nested tabs, address pickers and
 * drag targets are intentionally dropped in rail mode - the rail is a compact
 * navigator, not a substitute for the pane.
 */
import { onDestroy, tick } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import type { View } from '@/features/types/view-types.js';
import LazyOverlayFallback from '@/ui/blocks/layout/LazyOverlayFallback.svelte';
import { layoutStore } from '@/ui/blocks/layout/layout-store.svelte.js';
import { loadLazyComponent } from '@/ui/blocks/layout/lazy-view.svelte.js';
import SidebarAddressPicker from '@/ui/blocks/layout/SidebarAddressPicker.svelte';
import { activeFabActionStore } from '@/ui/components/composites/fab-action-store.js';
import {
  sidebarActiveTabsStore,
  sidebarTabsVisible,
} from '@/ui/components/composites/tabs-sidebar-store.js';
import Icon from '@/ui/components/icons/Icon.svelte';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import NavIconIndicator from '@/ui/components/primitives/NavIconIndicator.svelte';
import { isSettingsSplitView } from '@/ui/views/view-registry.js';
import { logError } from '@/utils/logger.js';
import {
  DEFAULT_SIDEBAR_POSITION,
  type SidebarPosition,
  type UiDensity,
} from '@/utils/storage/storage-keys.js';
import type { Address, ProviderInstance } from '@/utils/types.js';
import { navKeyForView, normalizeNavOrder } from '@/utils/ui/nav-layout.js';
import { rowSurface } from '@/utils/ui/row-surface.js';
import {
  fabIconForKind,
  fabKindForView,
  fabLabelKeyForKind,
  isFabActionDisabled,
  type SidebarFabKind,
} from '@/utils/ui/sidebar-fab.js';
import { toastStore } from '@/utils/ui/toastStore.js';

type NavItem = { view: View; labelKey: string; iconName: KnownIconName };
type NestedItem = {
  id: string;
  labelKey: string;
  view?: View;
  tab?: string;
  label?: string;
  count?: number;
  subtitle?: string;
  description?: string;
  icon?: KnownIconName;
};

let {
  currentView = 'mailbox' as View,
  activeUtilityRoute = undefined,
  context = 'popup' as 'popup' | 'sidepanel' | 'app',
  collapsed = false,
  position = DEFAULT_SIDEBAR_POSITION,
  onToggleCollapse = () => {},
  onNavigate = (_v: View) => {},
  organizeTab = 'tags' as 'tags' | 'labels' | 'filters',
  autofillTab = 'profiles' as 'profiles' | 'credentials' | 'sites',
  mgmtTab = 'active',
  onAutofillTab = (_t: 'profiles' | 'credentials' | 'sites') => {},
  onMgmtTab = (_t: string) => {},
  totalUnread = 0,
  showBack = false,
  onBack = () => {},
  density = 'expanded' as UiDensity,
  onDensityChange = (_d: UiDensity) => {},
  loading = false,
  onFabClick = (_kind: SidebarFabKind) => {},
  onCreateAddressWithProvider = (_p: string, _i?: string) => {},
  onOpenProviderSettings = () => {},
  providerInstances = [] as ProviderInstance[],
  mailboxListTab = 'inbox' as string,
  onMailboxListTab = (_tab: string) => {},
  mailboxLabels = [] as string[],
  mailboxLabelCounts = {} as Record<string, number>,
  activeMailboxLabel = null as string | null,
  onMailboxLabel = (_label: string | null) => {},
  onEditMailboxLabel = (_label: string) => {},
  onMailboxFolderDrop = (_tab: string) => {},
  onMailboxLabelDrop = (_label: string) => {},
  selectedEmail = '',
  allAddresses = [] as Address[],
  unreadByAddress = {} as Record<string, number>,
  onSelectAddress = (_addr: string) => {},
  mailboxFolderCounts = { all: 0, inbox: 0, archived: 0, deleted: 0, storedLocally: 0 } as Record<
    string,
    number
  >,
  liveCount = 0,
  inactiveCount = 0,
  profileCount = 0,
  credentialCount = 0,
  onExpandApp = undefined as (() => void) | undefined,
}: {
  currentView?: View;
  activeUtilityRoute?: View;
  context?: 'popup' | 'sidepanel' | 'app';
  /** Icon-only rail (single column) instead of the full labeled sidebar. */
  collapsed?: boolean;
  position?: SidebarPosition;
  /** Expand/collapse request (expansion state is owned by the parent shell). */
  onToggleCollapse?: () => void;
  onNavigate?: (view: View) => void;
  onExpandApp?: () => void;
  organizeTab?: 'tags' | 'labels' | 'filters';
  autofillTab?: 'profiles' | 'credentials' | 'sites';
  mgmtTab?: string;
  onAutofillTab?: (t: 'profiles' | 'credentials' | 'sites') => void;
  onMgmtTab?: (t: string) => void;
  totalUnread?: number;
  showBack?: boolean;
  onBack?: () => void;
  density?: UiDensity;
  /** Density switch request (owned + persisted by AppLayout). */
  onDensityChange?: (value: UiDensity) => void;
  loading?: boolean;
  onFabClick?: (kind: SidebarFabKind) => void;
  onCreateAddressWithProvider?: (providerId: string, instanceId?: string) => void;
  onOpenProviderSettings?: () => void;
  providerInstances?: ProviderInstance[];
  mailboxListTab?: string;
  onMailboxListTab?: (tab: string) => void;
  mailboxLabels?: string[];
  mailboxLabelCounts?: Record<string, number>;
  activeMailboxLabel?: string | null;
  onMailboxLabel?: (label: string | null) => void;
  onEditMailboxLabel?: (label: string) => void;
  onMailboxFolderDrop?: (tab: string) => void;
  onMailboxLabelDrop?: (label: string) => void;
  selectedEmail?: string;
  allAddresses?: Address[];
  unreadByAddress?: Record<string, number>;
  onSelectAddress?: (address: string) => void;
  mailboxFolderCounts?: Record<string, number>;
  liveCount?: number;
  inactiveCount?: number;
  profileCount?: number;
  credentialCount?: number;
} = $props();

let providerMenuOpen = $state(false);
const providerMenu = loadLazyComponent(
  () => import('@/ui/components/composites/ProviderCreateMenu.svelte')
);
let providerMenuPos = $state({ x: 0, y: 0 });
let addressPickerOpen = $state(false);
let addressPickerTrigger = $state<HTMLButtonElement>();
// Explicit choices survive navigation and rail toggles for this mounted sidebar.
let expandedSections = $state<Partial<Record<View, boolean>>>({});
let activePageTabs = $derived(
  $sidebarActiveTabsStore &&
    (!$sidebarActiveTabsStore.view || isActive($sidebarActiveTabsStore.view))
    ? $sidebarActiveTabsStore
    : null
);

/**
 * Mirror the Footer's nav configuration: same ordered items, including
 * whatever currently lives in the More menu (the sidebar has room for all of
 * them). Because the list comes from layoutStore.navLayout, the user's
 * customNavOrder reordering applies here too, and any future hide setting in
 * computeNavLayout is reflected automatically.
 */
const destinations = $derived(
  [...layoutStore.navLayout.primaryNav, ...layoutStore.navLayout.moreItems].filter(
    (item): item is NavItem => item.view !== 'more'
  )
);
const utilityDestinations: View[] = ['analytics', 'settings', 'about', 'automation', 'organize'];
const utilities = $derived.by(() => {
  const byKey = new Map(
    destinations
      .filter(({ view }) => utilityDestinations.includes(view))
      .map((item) => [navKeyForView(item.view), item])
  );
  return normalizeNavOrder(layoutStore.customNavOrder).flatMap((key) => {
    const item = byKey.get(key);
    return item ? [item] : [];
  });
});
const utilityViews = $derived(new Set(utilities.map((item) => item.view)));
const primary = $derived(destinations.filter((item) => !utilityViews.has(item.view)));

let dynamicFab = $derived($activeFabActionStore);

/** Icon-only rail when manually collapsed OR density is minimised. */
let hoverExpanded = $state(false);
let hoverTimer: ReturnType<typeof setTimeout> | undefined;

function endHoverPreview() {
  clearTimeout(hoverTimer);
  hoverExpanded = false;
}

onDestroy(() => clearTimeout(hoverTimer));
let collapsedByPreference = $derived(collapsed || density === 'minimised');
let iconRail = $derived(collapsedByPreference && !hoverExpanded);

let fabKind = $derived(
  activeUtilityRoute || utilities.some((item) => isActive(item.view))
    ? 'none'
    : (dynamicFab?.kind ??
        fabKindForView(currentView, {
          organizeTab:
            currentView === 'organize' ||
            currentView === 'tagManagement' ||
            currentView === 'labelManagement' ||
            currentView === 'filtersManagement'
              ? organizeTab
              : undefined,
        }))
);
let fabIcon = $derived(dynamicFab?.icon ?? fabIconForKind(fabKind));
let fabLabel = $derived(
  dynamicFab?.label ??
    (dynamicFab?.labelKey
      ? ($t(dynamicFab.labelKey) as string)
      : ($t(fabLabelKeyForKind(fabKind)) as string))
);

function isActive(view: View): boolean {
  const activeView = activeUtilityRoute ?? currentView;
  if (view === 'settings') return activeView === 'settings' || isSettingsSplitView(activeView);
  if (view === 'mailbox') return activeView === 'mailbox' || activeView === 'mailView';
  if (view === 'addresses') return activeView === 'addresses' || activeView === 'addressView';
  if (view === 'autofill')
    return activeView === 'autofill' || activeView === 'loginInfo' || activeView === 'identities';
  if (view === 'organize')
    return (
      activeView === 'organize' ||
      activeView === 'tagManagement' ||
      activeView === 'labelManagement' ||
      activeView === 'filtersManagement'
    );
  return activeView === view;
}

function nestedFor(view: View): NestedItem[] {
  if (view === 'mailbox') {
    const base: NestedItem[] = [
      {
        id: 'all',
        labelKey: 'inbox.listTabs.allShort',
        tab: 'all',
        icon: 'allInbox',
        count: mailboxFolderCounts.all ?? 0,
      },
      {
        id: 'inbox',
        labelKey: 'inbox.listTabs.inboxShort',
        tab: 'inbox',
        icon: 'inbox',
        count: mailboxFolderCounts.inbox ?? 0,
      },
      {
        id: 'archived',
        labelKey: 'inbox.listTabs.archivedShort',
        tab: 'archived',
        icon: 'archive',
        count: mailboxFolderCounts.archived ?? 0,
      },
      {
        id: 'deleted',
        labelKey: 'inbox.listTabs.deletedShort',
        tab: 'deleted',
        icon: 'delete',
        count: mailboxFolderCounts.deleted ?? 0,
      },
    ];
    if ((mailboxFolderCounts.storedLocally ?? 0) > 0 || mailboxListTab === 'storedLocally') {
      base.push({
        id: 'storedLocally',
        labelKey: 'inbox.listTabs.storedLocallyShort',
        tab: 'storedLocally',
        icon: 'cloudOff',
        count: mailboxFolderCounts.storedLocally ?? 0,
      });
    }
    for (const lab of mailboxLabels) {
      base.push({
        id: `label:${lab}`,
        labelKey: '',
        label: lab,
        tab: `label:${lab}`,
        icon: 'label',
        count: mailboxLabelCounts[lab] ?? 0,
      });
    }
    return base;
  }

  // Use the live page's declared tabs when it is the current destination.
  // An expanded section for another destination must not accidentally reuse the
  // currently mounted page's tab list or callback.
  if (isActive(view) && activePageTabs && activePageTabs.tabs.length > 0) {
    return activePageTabs.tabs.map((tab) => ({
      id: tab.id,
      labelKey: '',
      label: tab.label,
      subtitle: tab.subheading,
      description: tab.description,
      icon: tab.icon,
      tab: tab.id,
      view: view,
      count: typeof tab.badge === 'number' ? tab.badge : undefined,
    }));
  }

  // These destinations have stable tabs, so users can expand and open them
  // directly from the sidebar without navigating to the parent first.
  if (view === 'addresses') {
    return [
      {
        id: 'live',
        labelKey: 'address.live',
        tab: 'live',
        icon: 'mail',
        count: liveCount,
        subtitle: $t('address.activeSubtitle'),
      },
      {
        id: 'inactive',
        labelKey: 'address.inactive',
        tab: 'inactive',
        icon: 'archive',
        count: inactiveCount,
        subtitle: $t('address.inactiveSubtitle'),
      },
    ];
  }
  if (view === 'autofill') {
    return [
      {
        id: 'profiles',
        labelKey: 'nav.profiles',
        tab: 'profiles',
        count: profileCount,
        icon: 'person',
      },
      {
        id: 'credentials',
        labelKey: 'nav.credentials',
        tab: 'credentials',
        count: credentialCount,
        subtitle: $t('nav.credentialsSubtitle'),
        icon: 'lock',
      },
      { id: 'sites', labelKey: 'nav.sites', tab: 'sites', icon: 'globe' },
    ];
  }

  return [];
}

function isNestedActive(parent: View, item: NestedItem): boolean {
  if (parent === 'mailbox') {
    if (item.tab?.startsWith('label:')) {
      const lab = item.tab.slice(6);
      return activeMailboxLabel === lab;
    }
    return mailboxListTab === item.tab && !activeMailboxLabel;
  }
  if (isActive(parent) && activePageTabs && item.tab) {
    return activePageTabs.activeTab === item.tab;
  }
  if (parent === 'addresses') return (mgmtTab === 'active' ? 'live' : 'inactive') === item.tab;
  if (parent === 'autofill') return autofillTab === item.tab;
  return false;
}

function handleNested(parent: View, item: NestedItem) {
  if (parent === 'mailbox' && item.tab) {
    onNavigate('mailbox');
    if (item.tab.startsWith('label:')) {
      onMailboxLabel(item.tab.slice(6));
    } else {
      onMailboxLabel(null);
      onMailboxListTab(item.tab);
    }
    return;
  }
  if (parent === 'addresses' && item.tab) {
    onMgmtTab(item.tab === 'live' ? 'active' : 'expired');
    onNavigate(parent);
    return;
  }
  if (parent === 'autofill' && item.tab) {
    onAutofillTab(item.tab as 'profiles' | 'credentials' | 'sites');
    onNavigate(parent);
    return;
  }
  if (item.tab && isActive(parent) && activePageTabs) {
    activePageTabs.onchange(item.tab);
    onNavigate(parent);
  }
}

const nestedByView = $derived.by(
  () => new Map(primary.map((item) => [item.view, nestedFor(item.view)]))
);

$effect(() => {
  sidebarTabsVisible.set(
    !iconRail &&
      primary.some(
        (item) =>
          isActive(item.view) &&
          (expandedSections[item.view] ?? true) &&
          (nestedByView.get(item.view)?.length ?? 0) > 0
      )
  );
});
onDestroy(() => sidebarTabsVisible.set(false));

function handleSectionKeydown(view: View, event: KeyboardEvent) {
  if (event.key === 'Escape' && (expandedSections[view] ?? isActive(view))) {
    event.preventDefault();
    event.stopPropagation();
    expandedSections[view] = false;
    const group = (event.currentTarget as HTMLElement).closest('[data-sidebar-nav-item]');
    group?.querySelector<HTMLButtonElement>('[data-sidebar-disclosure]')?.focus();
  }
}

function closeAddressPicker() {
  addressPickerOpen = false;
  addressPickerTrigger?.focus();
}

async function toggleAddressPicker() {
  addressPickerOpen = !addressPickerOpen;
  if (addressPickerOpen) {
    await tick();
    document.getElementById('sidebar-address-search')?.focus();
  }
}

async function expandApp() {
  try {
    if (onExpandApp) await onExpandApp();
    else await browser.tabs.create({ url: new URL('/app.html', window.location.href).href });
  } catch (error) {
    logError('Failed to open full app from sidebar', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

function nestedLabelBase(item: NestedItem): string {
  if (item.label) return item.label;
  return ($t(item.labelKey) as string) || '';
}

function openProviderMenu(e: MouseEvent | KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
  const menuW = 240;
  const menuH = 300;
  const rect =
    e.currentTarget instanceof HTMLElement ? e.currentTarget.getBoundingClientRect() : null;
  let x = e instanceof MouseEvent ? e.clientX : rect?.left || 8;
  let y = e instanceof MouseEvent ? e.clientY : rect?.bottom || 8;
  x = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
  y = Math.max(8, Math.min(y, window.innerHeight - menuH - 8));
  providerMenuPos = { x, y };
  providerMenuOpen = true;
}

function onProviderMenuKeydown(event: KeyboardEvent) {
  if (
    fabKind === 'createAddress' &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))
  )
    openProviderMenu(event);
}
</script>

<aside
  class="sidebar-nav flex flex-col shrink-0 h-full min-h-0 pt-2 {position === 'left'
    ? 'border-r'
    : 'border-l'} border-md-outline-variant/30 bg-md-surface-container-low/80
    {iconRail ? 'w-[60px]' : 'w-[228px]'}"
  onpointerenter={(event) => {
    if (collapsedByPreference && event.pointerType === 'mouse') {
      hoverTimer = setTimeout(() => {
        hoverExpanded = true;
      }, 140);
    }
  }}
  onpointerleave={endHoverPreview}
  data-density={density}
  data-icon-rail={iconRail}
  aria-label={$t('nav.mainNav')}
>
  {#if showBack}
    <div class="px-2 pt-2">
      <button
        type="button"
        class="sidebar-control w-full min-h-10 flex items-center gap-2 px-2.5 py-2 rounded-xl ui-label text-md-on-surface-variant hover:bg-[color-mix(in_srgb,var(--md-on-surface-variant)_8%,transparent)] active:bg-[color-mix(in_srgb,var(--md-on-surface-variant)_12%,transparent)] transition-colors focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2"
        aria-label={$t('common.back')}
        title={$t('common.back')}
        onclick={() => onBack()}
      >
        <Icon name="back" class="w-4 h-4" />
        {#if !iconRail}
          <span>{$t('common.back')}</span>
        {/if}
      </button>
    </div>
  {/if}

  {#if iconRail}
    {#if fabKind !== 'none'}
      <div class="px-1.5 pb-2">
        <button
          type="button"
          id="sidebar-create-cta"
          onkeydown={onProviderMenuKeydown}
          class="sidebar-control md-action w-full h-10 flex items-center justify-center rounded-xl
            bg-md-primary text-md-on-primary transition-colors
            disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2"
          aria-label={fabLabel}
          title={fabLabel}
          disabled={isFabActionDisabled(fabKind, loading)}
          oncontextmenu={(e) => {
            if (fabKind === 'createAddress') openProviderMenu(e);
            else {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onclick={(e) => {
            e.stopPropagation();
            if (dynamicFab?.onclick) {
              dynamicFab.onclick();
            } else {
              onFabClick(fabKind);
            }
          }}
        >
          <Icon
            name={providerMenuOpen && fabKind === 'createAddress' ? 'chevronDown' : fabIcon}
            class="w-4 h-4 shrink-0 {loading && fabKind === 'refresh' ? 'animate-spin' : ''}"
          />
        </button>
      </div>
    {/if}

    <nav
      class="sidebar-destinations flex-1 min-h-0 overflow-y-auto px-1.5 pb-2"
      aria-label={$t('nav.mainNav')}
    >
      {#each primary as item (item.view)}
        {@const active = isActive(item.view)}
        <div role="group" aria-label={$t(item.labelKey)}>
          <button
            type="button"
            data-sidebar-destination={item.view}
            class="sidebar-control w-full h-10 flex items-center justify-center rounded-xl {rowSurface(
              { selected: active }
            )} {active ? 'text-md-on-secondary-container' : 'text-md-on-surface-variant'}"
            aria-current={active ? 'page' : undefined}
            aria-label={item.view === 'mailbox' && totalUnread > 0
              ? $t('nav.mailboxUnread', { values: { n: totalUnread } })
              : $t(item.labelKey)}
            title={$t(item.labelKey)}
            onclick={() => onNavigate(item.view)}
          >
            <!-- MD3 active-destination rule: filled glyph on the current page. -->
            <span class="relative inline-flex w-4 h-4 shrink-0 text-sm" aria-hidden="true">
              <Icon name={item.iconName} class="w-full h-full" filled={active} />
              {#if item.view === 'mailbox' && totalUnread > 0}
                <NavIconIndicator
                  countText={totalUnread > 99 ? '99+' : String(totalUnread)}
                  iconSizePx={16}
                />
              {/if}
            </span>
          </button>
        </div>
      {/each}
      {@render utilityLinks()}
    </nav>

    <div class="mt-auto shrink-0 px-1.5 py-2.5 flex flex-col items-center gap-1.5">
      {#if context !== 'app'}
        <button
          type="button"
          class="sidebar-control md-action w-full h-10 flex items-center justify-center rounded-xl text-md-on-surface-variant"
          onclick={(event) => {
            event.stopPropagation();
            void expandApp();
          }}
          title={$t('navigation.openFullApp')}
          aria-label={$t('navigation.openFullApp')}
        >
          <Icon name="expand" class="w-4 h-4 shrink-0" />
        </button>
      {/if}
      {@render sidebarCollapseControl()}
    </div>
  {:else}
    <!-- Primary action CTA (create address / identity / etc.) -->
    {#if fabKind !== 'none'}
      <div class="px-2 pb-2">
        <button
          type="button"
          id="sidebar-create-cta"
          onkeydown={onProviderMenuKeydown}
          class="sidebar-control md-action w-full min-h-10 flex items-center justify-center gap-2 px-3 py-2 rounded-xl ui-row-primary
          bg-md-primary text-md-on-primary transition-colors
          disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2"
          aria-label={fabLabel}
          title={fabLabel}
          disabled={isFabActionDisabled(fabKind, loading)}
          oncontextmenu={(e) => {
            if (fabKind === 'createAddress') openProviderMenu(e);
            else {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onclick={(e) => {
            e.stopPropagation();
            if (dynamicFab?.onclick) {
              dynamicFab.onclick();
            } else {
              onFabClick(fabKind);
            }
          }}
        >
          <Icon
            name={providerMenuOpen && fabKind === 'createAddress' ? 'chevronDown' : fabIcon}
            class="w-4 h-4 shrink-0 {loading && fabKind === 'refresh' ? 'animate-spin' : ''}"
          />
          <span class="truncate">{fabLabel}</span>
        </button>
      </div>
    {/if}

    <nav class="sidebar-destinations flex-1 min-h-0 overflow-y-auto px-2 pb-2">
      {#each primary as item (item.view)}
        {@const active = isActive(item.view)}
        {@const nested = nestedByView.get(item.view) ?? []}
        {@const sectionOpen = expandedSections[item.view] ?? active}
        <div data-sidebar-nav-item={item.view} role="group" aria-label={$t(item.labelKey)}>
          <div class="flex items-center min-w-0">
            <button
              type="button"
              data-sidebar-destination={item.view}
              class="sidebar-control flex-1 min-w-0 min-h-10 flex items-center gap-2.5 px-2.5 py-2 rounded-xl ui-row-primary text-start {rowSurface(
                { selected: active }
              )}
            {active
                ? 'text-md-on-secondary-container'
                : 'text-md-on-surface-variant hover:text-md-on-surface'}"
              aria-current={active ? 'page' : undefined}
              aria-label={item.view === 'mailbox' && totalUnread > 0
                ? $t('nav.mailboxUnread', { values: { n: totalUnread } })
                : $t(item.labelKey)}
              onclick={(event) => {
                event.stopPropagation();
                expandedSections[item.view] = true;
                onNavigate(item.view);
              }}
            >
              <!-- MD3 active-destination rule: filled glyph on the current page. -->
              <span class="relative inline-flex w-4 h-4 shrink-0" aria-hidden="true">
                <Icon name={item.iconName} class="w-full h-full" filled={active} />
                {#if item.view === 'mailbox' && totalUnread > 0}
                  <NavIconIndicator
                    countText={totalUnread > 99 ? '99+' : String(totalUnread)}
                    iconSizePx={16}
                  />
                {/if}
              </span>
              <span class="truncate flex-1">{$t(item.labelKey)}</span>
            </button>
            {#if nested.length > 0}
              <button
                type="button"
                data-sidebar-disclosure
                class="sidebar-control md-action shrink-0 w-8 h-10 rounded-xl flex items-center justify-center text-md-on-surface-variant"
                aria-label={$t(item.labelKey)}
                title={sectionOpen ? $t('common.collapse') : $t('common.expand')}
                aria-expanded={sectionOpen}
                aria-controls="sidebar-submenu-{item.view}"
                onclick={(event) => {
                  event.stopPropagation();
                  expandedSections[item.view] = !sectionOpen;
                }}
              >
                <Icon name={sectionOpen ? 'chevronUp' : 'chevronDown'} class="w-4 h-4" />
              </button>
            {/if}
          </div>
          {#if active && sectionOpen && item.view === 'mailbox' && selectedEmail}
            <button
              type="button"
              bind:this={addressPickerTrigger}
              class="sidebar-control ms-4 mt-0.5 w-[calc(100%-1rem)] min-h-10 text-start px-2 py-1 rounded-lg ui-support text-md-primary {rowSurface()} flex items-center gap-1"
              title={selectedEmail}
              aria-expanded={addressPickerOpen}
              aria-controls="sidebar-address-picker"
              onclick={(e) => {
                e.stopPropagation();
                void toggleAddressPicker();
              }}
            >
              <bdi dir="ltr" class="truncate flex-1">{selectedEmail}</bdi>
              <Icon name="chevronRight" class="w-4 h-4 shrink-0" />
            </button>
            {#if addressPickerOpen}
              <SidebarAddressPicker
                anchor={addressPickerTrigger}
                placement={position === 'right' ? 'inline-start' : 'inline-end'}
                {allAddresses}
                {selectedEmail}
                {unreadByAddress}
                onClose={closeAddressPicker}
                onPick={(address) => {
                  onSelectAddress(address);
                  closeAddressPicker();
                  onNavigate('mailbox');
                }}
              />
            {/if}
          {/if}
          {#if nested.length > 0 && sectionOpen}
            <div
              class="ms-4 mt-0.5 mb-1 space-y-0.5 border-s border-md-outline-variant/40 ps-2"
              id="sidebar-submenu-{item.view}"
              data-sidebar-submenu={item.view}
              role="group"
              aria-label={$t(item.labelKey)}
            >
              {#each nested as child (child.id)}
                {@const childActive = isNestedActive(item.view, child)}
                <button
                  type="button"
                  class="sidebar-control w-full min-h-10 text-start px-2 py-2 rounded-lg ui-label {rowSurface(
                    { active: active && childActive }
                  )}
                  {active && childActive
                    ? 'text-md-on-secondary-container'
                    : 'text-md-on-surface-variant'}"
                  aria-current={active && childActive ? 'page' : undefined}
                  onkeydown={(event) => handleSectionKeydown(item.view, event)}
                  onclick={(event) => {
                    event.stopPropagation();
                    handleNested(item.view, child);
                  }}
                  oncontextmenu={(event) => {
                    if (item.view !== 'mailbox' || !child.tab?.startsWith('label:')) return;
                    event.preventDefault();
                    event.stopPropagation();
                    onEditMailboxLabel(child.tab.slice(6));
                  }}
                  title={child.description || child.subtitle || nestedLabelBase(child)}
                  data-drag-target={item.view === 'mailbox' && child.tab
                    ? nestedLabelBase(child)
                    : undefined}
                  data-drag-mode={child.tab?.startsWith('label:') ? 'action' : 'move'}
                  data-drag-surface="mailbox"
                  ondragover={(e) => {
                    if (item.view !== 'mailbox' || !child.tab) return;
                    e.preventDefault();
                    if (e.dataTransfer) {
                      e.dataTransfer.dropEffect = child.tab.startsWith('label:') ? 'copy' : 'move';
                    }
                  }}
                  ondrop={(e) => {
                    if (item.view !== 'mailbox' || !child.tab) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (child.tab.startsWith('label:')) {
                      onMailboxLabelDrop(child.tab.slice(6));
                    } else {
                      onMailboxFolderDrop(child.tab);
                    }
                  }}
                >
                  <div class="flex items-center justify-between gap-1 w-full min-w-0">
                    <span class="flex items-center gap-2 min-w-0">
                      {#if child.icon}<Icon name={child.icon} class="w-4 h-4 shrink-0" />{/if}
                      <span class="truncate">{nestedLabelBase(child)}</span>
                    </span>
                    {#if typeof child.count === 'number'}
                      <span
                        class="shrink-0 px-1.5 py-0.5 rounded-full text-label-sm font-bold bg-md-primary/15 text-md-primary tabular-nums min-w-[18px] text-center"
                        >{child.count}</span
                      >
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
      {@render utilityLinks()}
    </nav>

    <!-- Far bottom: Open Full Page and collapse -->
    <div class="mt-auto shrink-0 px-2 py-2.5 flex flex-col gap-1.5">
      {#if context !== 'app'}
        <button
          type="button"
          class="sidebar-control md-action w-full min-h-10 flex items-center gap-2.5 px-3 py-2 ui-support text-md-on-surface-variant rounded-xl"
          onclick={(event) => {
            event.stopPropagation();
            void expandApp();
          }}
          title={$t('navigation.openFullApp')}
        >
          <Icon name="expand" class="w-4 h-4 shrink-0" />
          <span class="truncate">{$t('navigation.openFullApp')}</span>
        </button>
      {/if}
      {@render sidebarCollapseControl()}
    </div>
  {/if}
  {#if (providerMenuOpen && fabKind === 'createAddress') || providerMenu.resolved}
    {#if providerMenu.component}
      {@const ProviderCreateMenu = providerMenu.component}
      <ProviderCreateMenu
        open={providerMenuOpen && fabKind === 'createAddress'}
        x={providerMenuPos.x}
        y={providerMenuPos.y}
        {providerInstances}
        onClose={() => (providerMenuOpen = false)}
        onPick={(pid, iid) => {
          providerMenuOpen = false;
          onCreateAddressWithProvider(pid, iid);
        }}
        onOpenProviderSettings={() => {
          providerMenuOpen = false;
          onOpenProviderSettings();
        }}
      />
    {:else if providerMenuOpen && fabKind === 'createAddress'}<LazyOverlayFallback
        failed={providerMenu.failed}
        onClose={() => (providerMenuOpen = false)}
      />{/if}
  {/if}
</aside>

{#snippet utilityLinks()}
  {#if utilities.length}
    <div class="sidebar-utilities" data-sidebar-utilities>
      {#each utilities as item (item.view)}
        {@const active = isActive(item.view)}
        <div data-sidebar-nav-item={item.view} data-sidebar-utility="true">
          <button
            type="button"
            data-sidebar-destination={item.view}
            class="sidebar-control w-full min-w-0 min-h-10 flex items-center gap-1 px-1.5 rounded-xl ui-label {iconRail
              ? 'justify-center'
              : ''} {rowSurface({ selected: active })}"
            aria-current={active ? 'page' : undefined}
            aria-label={$t(item.labelKey)}
            title={$t(item.labelKey)}
            onclick={(event) => {
              event.stopPropagation();
              onNavigate(item.view);
            }}
          >
            <Icon name={item.iconName} class="size-4 shrink-0" filled={active} />
            {#if !iconRail}<span class="truncate">{$t(item.labelKey)}</span>{/if}
          </button>
        </div>
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet sidebarCollapseControl()}
  <button
    type="button"
    data-sidebar-collapse
    class="sidebar-control w-10 justify-center min-h-10 shrink-0 flex items-center rounded-xl ui-label text-md-on-surface-variant md-action focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2"
    aria-label={$t(collapsedByPreference ? 'common.expandSidebar' : 'common.collapseSidebar')}
    title={$t(collapsedByPreference ? 'common.expandSidebar' : 'common.collapseSidebar')}
    aria-expanded={!collapsedByPreference}
    onclick={(event) => {
      event.stopPropagation();
      endHoverPreview();
      if (density === 'minimised') {
        onDensityChange('expanded');
        if (collapsed) onToggleCollapse();
      } else onToggleCollapse();
    }}
  >
    <Icon name="sideNavigation" class="w-5 h-5" rotate={position === 'right' ? 180 : 0} />
  </button>
{/snippet}

<style>
.sidebar-destinations {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sidebar-destinations > div {
  flex-shrink: 0;
}
.sidebar-utilities {
  display: grid;
  direction: ltr;
  grid-auto-flow: row;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 95px), 1fr));
  gap: 2px;
  margin-top: auto;
  padding-block: 8px;
  border-block: 1px solid color-mix(in srgb, var(--md-outline-variant) 40%, transparent);
}
:global(html[dir='rtl']) .sidebar-utilities > div {
  direction: rtl;
}
.sidebar-utilities button {
  text-align: start;
}
.sidebar-nav :global(button:focus-visible) {
  outline: 2px solid var(--md-primary);
  outline-offset: -2px;
}
@media (pointer: coarse) {
  .sidebar-nav[data-icon-rail='true'] {
    width: 64px;
  }
  .sidebar-control {
    min-height: 48px;
    min-width: 48px;
  }
}
</style>
