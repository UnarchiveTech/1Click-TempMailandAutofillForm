<script lang="ts">
import type { Snippet } from 'svelte';
import { t } from 'svelte-i18n';
import { messageTabDomId, type OpenedMessageTab } from '@/features/address/message-tabs.js';
import {
  type OpenedUtilityTab,
  type UtilityView,
  utilityTabKey,
} from '@/features/address/workspace-tabs.js';
import { loadLazyComponent } from '@/ui/blocks/layout/lazy-view.svelte.js';
import MessageDetailPane from '@/ui/blocks/layout/MessageDetailPane.svelte';
import SplitPaneEmptyState from '@/ui/blocks/layout/SplitPaneEmptyState.svelte';
import SplitViewShell from '@/ui/blocks/layout/SplitViewShell.svelte';
import { type ToastFn } from '@/ui/blocks/layout/use-toast.js';
import ViewFallback from '@/ui/blocks/layout/ViewFallback.svelte';
import MessageTabs from '@/ui/blocks/mail/MessageTabs.svelte';
import type {
  Address,
  CredentialsHistoryItem,
  Email,
  EmailPreviewMode,
  ProviderInstance,
  SavedSearchFilter,
} from '@/utils/types.js';
import WorkspacePage from './WorkspacePage.svelte';

type Context = 'popup' | 'sidepanel' | 'app';
type EmailListTab = 'inbox' | 'archived' | 'deleted' | 'storedLocally' | 'all';
type ProviderFailoverHint = {
  addressId: string;
  show: boolean;
  otherProvidersOk: boolean;
  nextRetryAt: number;
  failCount: number;
};
type MailboxForwardedProps = {
  context: Context;
  featurePrompt?: Snippet;
  otpArchivePrompt?: Snippet;
  retentionPrompt?: Snippet;
  selectedEmail: string;
  dropdownOpen: boolean;
  accounts: Address[];
  allAddresses: Address[];
  loading: boolean;
  searchQuery: string;
  sortBy: string;
  otpOnly: boolean;
  unreadOnly: boolean;
  hasAttachment: boolean;
  senderDomain: string;
  senderEmail: string;
  recipient: string;
  subject: string;
  notSenderDomain: string;
  notSenderEmail: string;
  notRecipient: string;
  notSubject: string;
  selectedSenders: string[];
  dateFrom: string;
  dateTo: string;
  activeThreadMessageId: string;
  activeThreadInbox: string;
  filteredEmails: Email[];
  emails: Email[];
  allStoredEmails: Record<string, Email[]>;
  latestOtp: string;
  latestOtpSender: string;
  latestOtpSenderName: string;
  otpContext: string;
  formDetected: boolean;
  savedSearchFilters: SavedSearchFilter[];
  savedLogins: CredentialsHistoryItem[];
  openSection: 'active' | 'archived' | 'expired' | null;
  onOpenMagicLink: (url: string, address?: string) => void;
  onRefillSavedLogin: (login: CredentialsHistoryItem) => void | Promise<void>;
  onSaveFilterQuick: () => void;
  onDropdownOpenChange: (open: boolean) => void;
  onSelectAddress: (email: string) => void | Promise<void>;
  onCopyEmail: () => boolean | undefined | Promise<boolean | undefined>;
  onOpenQrDialog: () => void;
  onCreateAddressWithProvider: (provider: string, instanceId?: string) => void | Promise<void>;
  onOpenProviderSettings: () => void;
  onCreateAddress: (provider?: string, instanceId?: string) => void | Promise<void>;
  emailPreviewMode: EmailPreviewMode;
  showToast: ToastFn;
  showConfirm: (
    message: string,
    onConfirm: () => void,
    options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions
  ) => void;
  onRefreshMailbox: (id?: string) => Promise<void>;
  onArchiveAddress: (account: Address) => void | Promise<void>;
  onUnarchiveAddress: (account: Address) => void | Promise<void>;
  onRemoveAddress: (address: string) => void | Promise<void>;
  onRestoreAddress: (address: string) => void | Promise<void>;
  onAddressDrop?: import('@/utils/ui/selection-api.js').AddressDropHandler;
  onReloadAddresses: (skipEmailSelection?: boolean) => Promise<void>;
  onToggleAutoExtend: (account: Address) => void | Promise<void>;
  onExtendAddress: (account: Address) => void | Promise<void>;
  onAutofillForm: () => void;
  onCreateIdentity: () => void;
  scrollChromeHidden: boolean;
  onScrollDirection: (direction: 'up' | 'down', atTop?: boolean) => void;
  onOpenMessageDetail: (thread: Email[]) => void;
  onSearchChange: (value: string) => void;
  onSearchModeChange: (open: boolean) => void;
  workspaceSearch?: boolean;
  workspaceSearchActive?: boolean;
  workspaceSearchFocused?: boolean;
  onSortChange: (value: string) => void;
  onOtpOnlyChange: (value: boolean) => void;
  onUnreadOnlyChange: (value: boolean) => void;
  onHasAttachmentChange: (value: boolean) => void;
  onSenderDomainChange: (value: string) => void;
  onSelectedSendersChange: (value: string[]) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onClearFilters: () => void | Promise<void>;
  onArchiveEmails: (messages: Email[]) => void | Promise<void>;
  onDeleteEmails: (messages: Email[]) => void | Promise<void>;
  onRestoreEmails: (messages: Email[]) => void | Promise<void>;
  onSaveFilter: (
    name: string,
    searchQuery: string,
    hasOTP: boolean,
    hasAttachment: boolean,
    senderDomain: string,
    dateFrom: string,
    dateTo: string,
    selectedSenders: string[],
    sortBy: string,
    recipient: string,
    subject: string,
    unreadOnly: boolean
  ) => void;
  onLoadFilter: (filter: SavedSearchFilter) => void;
  onRenameFilter: (id: string, name: string) => void;
  onDeleteFilter: (id: string) => void;
  onNavigateToManage: () => void | Promise<void>;
  autoRenew: boolean;
  onToggleAutoRenew: () => void | Promise<void>;
  onCopyOtpFromMessage: (otp: string, email?: Email) => void;
  onCreateRuleFromEmail?: (from?: string, recipient?: string) => void;
  onManageTags: () => void;
  onManageLabels: () => void;
  onEditMailboxLabel: (label: string) => void;
};

type MailboxSplitViewProps = MailboxForwardedProps & {
  layoutWide: boolean;
  layoutSplit: boolean;
  layoutVerticalSplit: boolean;
  splitModeFlash: boolean;
  showSplitPane: boolean;
  splitPaneCollapsed: boolean;
  hideDetailWhileSelecting: boolean;
  hideDetailForSearch: boolean;
  splitListWidthPx: number;
  displayedEmail?: string;
  emailListTab?: EmailListTab;
  activeLabelFilter?: string | null;
  selectedThread: Email[];
  openMessageTabs: OpenedMessageTab[];
  utilityTabs: OpenedUtilityTab[];
  activeUtilityView: UtilityView | null;
  utilityContent: Snippet<[UtilityView]>;
  activeMessageTabKey: string;
  onSelectMessageTab: (key: string) => void;
  onCloseMessageTab: (key: string) => void;
  onMessageScroll: (key: string, scrollTop: number) => void;
  providerFailoverHint: ProviderFailoverHint | null;
  selectedProvider: string;
  selectedProviderInstance: string | null;
  providerInstances: ProviderInstance[];
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  expiryWarningThreshold: number;
  autoRefreshInterval: number;
  defaultDomain: string;
  mailProviderSplitOpen: boolean;
  hasPrevMessage: boolean;
  hasNextMessage: boolean;
  prevMessage?: Email;
  nextMessage?: Email;
  onProviderChange: (provider: string) => void | Promise<void>;
  onSetAutoRenew: (value: boolean) => void;
  onSetNotificationsEnabled: (value: boolean) => void;
  onSetSoundEnabled: (value: boolean) => void;
  onSetExpiryWarningThreshold: (value: number) => void;
  onSetAutoRefreshInterval: (value: number) => void;
  onSetEmailPreviewMode: (value: EmailPreviewMode) => void;
  onSetProviderInstance: (value: string) => void;
  onAddCustomInstance: (
    name: string,
    url: string,
    edit?: { provider: string; instanceId: string }
  ) => undefined | Promise<boolean | undefined>;
  onLoadProviderInstances: () => void | Promise<void>;
  onSetDefaultDomain: (value: string) => void;
  onSaveSettings: () => void | Promise<void>;
  onToggleSplitPane: () => void;
  onWidthChange: (width: number) => void;
  onExpandSplitPane: () => void;
  onSetMailProviderSplitOpen: (open: boolean) => void;
  onCloseMessageDetail: () => void;
  onMarkUnread: (mode: 'split') => void;
  onArchiveThread: (mode: 'split') => void;
  onDeleteThread: (mode: 'split') => void;
  onPrevMessage: () => void;
  onNextMessage: () => void;
  onSearchText: (query: string) => void;
};

let {
  layoutWide,
  layoutSplit,
  layoutVerticalSplit,
  splitModeFlash,
  showSplitPane,
  splitPaneCollapsed,
  hideDetailWhileSelecting,
  hideDetailForSearch,
  splitListWidthPx,
  displayedEmail = $bindable(''),
  emailListTab = $bindable<EmailListTab>('inbox'),
  activeLabelFilter = $bindable<string | null>(null),
  selectedThread,
  openMessageTabs,
  utilityTabs,
  activeUtilityView,
  utilityContent,
  activeMessageTabKey,
  onSelectMessageTab,
  onCloseMessageTab,
  onMessageScroll,
  providerFailoverHint,
  selectedProvider,
  selectedProviderInstance,
  providerInstances,
  autoRenew,
  notificationsEnabled,
  soundEnabled,
  expiryWarningThreshold,
  autoRefreshInterval,
  emailPreviewMode,
  defaultDomain,
  allAddresses,
  openSection,
  mailProviderSplitOpen,
  hasPrevMessage,
  hasNextMessage,
  prevMessage,
  nextMessage,
  onProviderChange,
  onSetAutoRenew,
  onSetNotificationsEnabled,
  onSetSoundEnabled,
  onSetExpiryWarningThreshold,
  onSetAutoRefreshInterval,
  onSetEmailPreviewMode,
  onSetProviderInstance,
  onAddCustomInstance,
  onLoadProviderInstances,
  onSetDefaultDomain,
  onSaveSettings,
  onToggleSplitPane,
  onWidthChange,
  onExpandSplitPane,
  onSetMailProviderSplitOpen,
  onCloseMessageDetail,
  onMarkUnread,
  onArchiveThread,
  onDeleteThread,
  onPrevMessage,
  onNextMessage,
  onSearchText,
  ...mailboxProps
}: MailboxSplitViewProps = $props();

// MailboxView is the popup's default view and by far the largest component - it
// loads when its pane is first consumed instead of being baked into the shell.
// The closed provider pane does not load MailProviderView until it is requested.
const mailboxView = loadLazyComponent(() => import('@/ui/views/mailbox/MailboxView.svelte'));
const mailProviderView = loadLazyComponent(
  () => import('@/ui/views/settings/MailProviderView.svelte')
);
const messageTabsId = $props.id();
const activeTab = $derived(openMessageTabs.find((tab) => tab.key === activeMessageTabKey));
const workspaceTabs = $derived([...openMessageTabs, ...utilityTabs]);
const activePaneKey = $derived(
  activeUtilityView ? utilityTabKey(activeUtilityView) : activeMessageTabKey
);
</script>

{#snippet mainPane()}
  {#if mailboxView.component}
    {@const MailboxViewCmp = mailboxView.component}
    <MailboxViewCmp
      {...mailboxProps}
      bind:displayedEmail
      bind:emailListTab={emailListTab}
      bind:activeLabelFilter={activeLabelFilter}
      {defaultDomain}
      {allAddresses}
      {openSection}
      {emailPreviewMode}
      {providerFailoverHint}
      {providerInstances}
      {autoRenew}
    />
  {:else}
    <ViewFallback failed={mailboxView.failed} />
  {/if}
{/snippet}

{#snippet detailPane()}
  {#if mailProviderSplitOpen}
    {#if mailProviderView.component}
      {@const MailProviderViewCmp = mailProviderView.component}
      <MailProviderViewCmp
        onBack={() => onSetMailProviderSplitOpen(false)}
        {selectedProvider}
        {autoRenew}
        {notificationsEnabled}
        {soundEnabled}
        {expiryWarningThreshold}
        {autoRefreshInterval}
        {emailPreviewMode}
        {providerInstances}
        {selectedProviderInstance}
        {defaultDomain}
        {allAddresses}
        onProviderChange={onProviderChange}
        onSetAutoRenew={onSetAutoRenew}
        onSetNotificationsEnabled={onSetNotificationsEnabled}
        onSetSoundEnabled={onSetSoundEnabled}
        onSetExpiryWarningThreshold={onSetExpiryWarningThreshold}
        onSetAutoRefreshInterval={onSetAutoRefreshInterval}
        onSetEmailPreviewMode={onSetEmailPreviewMode}
        onSetProviderInstance={onSetProviderInstance}
        onAddCustomInstance={onAddCustomInstance}
        onLoadProviderInstances={onLoadProviderInstances}
        onSetDefaultDomain={onSetDefaultDomain}
        onSaveSettings={onSaveSettings}
      />
    {:else}
      <ViewFallback failed={mailProviderView.failed} />
    {/if}
  {:else}
    {#if workspaceTabs.length > 0}
      <MessageTabs tabs={workspaceTabs} activeKey={activePaneKey} idPrefix={messageTabsId} onSelect={onSelectMessageTab} onClose={onCloseMessageTab} />
    {/if}
    <div
      id={`${messageTabsId}-panel`}
      role={activeTab || activeUtilityView ? 'tabpanel' : 'region'}
      aria-labelledby={activeTab || activeUtilityView ? messageTabDomId(messageTabsId, activePaneKey) : undefined}
      aria-label={!activeTab && !activeUtilityView ? $t('inbox.messageTabsLabel') : undefined}
      tabindex="-1"
      class="flex min-h-0 flex-1 flex-col"
      data-message-tab-panel
    >
    {#each utilityTabs as tab (tab.key)}
      <WorkspacePage active={activeUtilityView === tab.view} view={tab.view}>
        {@render utilityContent(tab.view)}
      </WorkspacePage>
    {/each}
    {#if !activeUtilityView && selectedThread.length > 0}
    {#key activeMessageTabKey}
    <MessageDetailPane
      mode="split"
      context={mailboxProps.context}
      selectedThread={selectedThread}
      hasPrev={hasPrevMessage}
      hasNext={hasNextMessage}
      {prevMessage}
      {nextMessage}
      mailboxAddress={selectedThread[0]?.original_inbox || mailboxProps.selectedEmail}
      {allAddresses}
      messageScrollKey={activeMessageTabKey}
      scrollTop={activeTab?.scrollTop || 0}
      onScrollTopChange={onMessageScroll}
      onBack={onCloseMessageDetail}
      onPrev={onPrevMessage}
      onNext={onNextMessage}
      onManageLabels={mailboxProps.onManageLabels}
      onCreateRule={mailboxProps.onCreateRuleFromEmail}
      onMarkUnread={() => onMarkUnread('split')}
      onArchive={() => onArchiveThread('split')}
      onDelete={() => onDeleteThread('split')}
      onSearchText={onSearchText}
      showToast={(message) => mailboxProps.showToast(message)}
    />
    {/key}
    {:else if !activeUtilityView}
      <SplitPaneEmptyState kind="mailbox" />
    {/if}
    </div>
  {/if}
{/snippet}

<SplitViewShell
  {layoutSplit}
  {layoutVerticalSplit}
  {splitModeFlash}
  {showSplitPane}
  {splitPaneCollapsed}
  {hideDetailWhileSelecting}
  {hideDetailForSearch}
  {splitListWidthPx}
  detailClass="flex-1 overflow-hidden flex flex-col rounded-xl bg-md-surface"
  main={mainPane}
  detail={detailPane}
  onToggleSplitPane={onToggleSplitPane}
  onWidthChange={onWidthChange}
  onExpandSplitPane={onExpandSplitPane}
/>
