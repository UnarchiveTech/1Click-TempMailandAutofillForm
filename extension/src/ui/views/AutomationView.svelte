<script lang="ts">
import { getContext, onMount } from 'svelte';
import { cubicOut } from 'svelte/easing';
import { slide } from 'svelte/transition';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  ACCOUNT_WORKSPACE_KEY,
  type AccountWorkflow,
  loadAccountWorkspace,
} from '@/features/accounts/account-workspace.js';
import { workflowLaunchRequest } from '@/features/accounts/workflow-launch.js';
import {
  type AllowlistEntryError,
  parseSenderListJson,
  validateAllowlistInput,
} from '@/features/address/mailbox-rule-validation.js';
import type {
  MailboxRule,
  MailboxRuleAction,
  MailboxRuleField,
  MailboxRuleMatchStats,
} from '@/features/address/mailbox-rules.js';
import { ruleActionList } from '@/features/automation/action-format.js';
import { orderedMailboxEffects } from '@/features/automation/action-order.js';
import type { ActionMatchGuards } from '@/features/automation/action-text-guards.js';
import type { DeferredRuleTiming, RuleTiming } from '@/features/automation/engine.js';
import {
  loadAutomationQuietHours,
  saveAutomationQuietHours,
} from '@/features/automation/execution-policy.js';
import {
  AUTOMATION_METRIC_KEYS,
  AUTOMATION_TRIGGER_KEYS,
} from '@/features/automation/field-labels.js';
import { INBOX_METRICS, MESSAGE_METRICS } from '@/features/automation/fields.js';
import {
  dismissAutomationWorkflowReview,
  getAutomationWorkflowReviews,
  openAutomationWorkflowReview,
  WORKFLOW_REVIEW_KEY,
} from '@/features/automation/mail-state-journal.js';
import type {
  PreviewAction,
  PreviewLimit,
  PreviewReceipt,
  PreviewStatus,
  previewMailboxDraft,
} from '@/features/automation/mailbox-preview.js';
import type { MatchCheck, MatchConditionGroup } from '@/features/automation/match-conditions.js';
import type { PreviewChange } from '@/features/automation/preview-changes.js';
import { loadQuotaThreshold, saveQuotaThreshold } from '@/features/automation/quota-protection.js';
import {
  RULE_CONTROLS_KEY,
  RULE_REPORTS_KEY,
  readRuleControls,
  readRuleReports,
  ruleIsStopped,
} from '@/features/automation/rule-controls.js';
import { AUTOMATION_RULES_KEY } from '@/features/automation/rule-storage.js';
import {
  AUTOMATION_RUNS_KEY,
  type RuleRunSummary,
  readRecentRuleRunSummaries,
  ruleRunKey,
} from '@/features/automation/run-history.js';
import { loadAutomationSearches } from '@/features/automation/saved-search.js';
import {
  hasNotificationRuleAction,
  type MailboxNotificationOptions,
  notificationPreference,
} from '@/features/intelligence/notification-rule.js';
import {
  type AutomationActivityType,
  type GuardedMailboxAction,
  hasMailboxRuleAction,
  hasSiteRuleAction,
  isDeferredMailboxTrigger,
  isEventOnlyMailboxTrigger,
  isMailboxAgeCondition,
  isMailboxConditionGroup,
  isReviewOnlyMailboxTrigger,
  MAILBOX_GROUP_DEPTH,
  MAILBOX_TREE_NODES,
  type MailboxActionGuards,
  type MailboxChangeCondition,
  type MailboxConditionGroup,
  type MailboxMessageType,
  type MailboxRuleTrigger,
  type MailboxSchedule,
  type MailboxTextCondition,
  mailboxOperatorNeedsText,
  normalizeRuleDomain,
  type OrderableMailboxEffect,
  validAdditionalLabels,
  validArchiveDays,
  validateMailboxRuleInput,
} from '@/features/intelligence/rule-validation.js';
import {
  type SiteActionCondition,
  type SiteMatchCondition,
  type SiteRule,
  type SiteWorkflowTrigger,
  siteRuleMatches,
  validSiteActionGuards,
  validSiteMatchConditions,
} from '@/features/intelligence/site-rules.js';
import RuleRunStats from '@/ui/blocks/activity/RuleRunStats.svelte';
import ActionTextConditions from '@/ui/blocks/dialogs/ActionTextConditions.svelte';
import AutomationActionDialog from '@/ui/blocks/dialogs/AutomationActionDialog.svelte';
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import MatchConditions from '@/ui/blocks/dialogs/MatchConditions.svelte';
import MatchExplanation from '@/ui/blocks/dialogs/MatchExplanation.svelte';
import PreviewChanges from '@/ui/blocks/dialogs/PreviewChanges.svelte';
import RuleTimingFields from '@/ui/blocks/dialogs/RuleTimingFields.svelte';
import EmptyState from '@/ui/components/composites/EmptyState.svelte';
import FloatingAction from '@/ui/components/composites/FloatingAction.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import {
  MANAGEMENT_DIALOG,
  type ManagementDialogContext,
} from '@/ui/components/composites/management-dialog-context.js';
import SearchFilterHeader from '@/ui/components/composites/SearchFilterHeader.svelte';
import Tabs from '@/ui/components/composites/Tabs.svelte';
import { sidebarTabsVisible } from '@/ui/components/composites/tabs-sidebar-store.js';
import Icon from '@/ui/components/icons/Icon.svelte';
import { Btn, Checkbox, Dropdown, InputField } from '@/ui/components/primitives';
import type { EmailLabelDef } from '@/utils/email/email-label-catalog.js';
import {
  getEmailLabelCatalog,
  labelColorFor,
  mergeLabelsIntoCatalog,
  updateEmailLabelCatalog,
} from '@/utils/email/email-label-catalog.js';
import { getAllProviderConfigs } from '@/utils/email/provider-client.js';
import { MESSAGE_FACT_LABEL_KEYS, MESSAGE_FACTS } from '@/utils/email/virtual-email-labels.js';
import { pluralMessage } from '@/utils/i18n/i18n-plural.js';
import { logError } from '@/utils/logger.js';
import { getRawAddresses } from '@/utils/storage/storage-keys.js';
import { isUndoCurrent, markAddressMutation } from '@/utils/storage/undo-generation.js';
import { formatFullDateTime, formatMilliseconds, timeAgo } from '@/utils/time/time-format.js';
import type { Identity } from '@/utils/types.js';
import { horizontalRowScroll } from '@/utils/ui/horizontal-row-scroll.js';
import { PORTAL_Z, PORTAL_Z_CLASS } from '@/utils/ui/portal-layers.js';
import { useReducedMotion } from '@/utils/ui/reduced-motion.svelte.js';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';
import { rowSurface } from '@/utils/ui/row-surface.js';
import { toastStore } from '@/utils/ui/toastStore.js';

const manager = getContext<ManagementDialogContext | undefined>(MANAGEMENT_DIALOG);
const tabsIdPrefix = $props.id();

let {
  initialRecipient = '',
  initialSender = '',
  directEditor = false,
}: {
  initialRecipient?: string;
  initialSender?: string;
  directEditor?: boolean;
} = $props();

// Only pre-fill the recipient on the FIRST Automation visit per session, so a
// returning user never has a half-typed form overwritten by the pre-fill.
// Module-level flag covers component remounts; storage.session covers page
// reloads within the same browser session.
const RULE_RECIPIENT_PREFILL_KEY = 'mailboxRulesRecipientPrefilled';
let recipientPrefilled = false;
/** Recipient value granted by the session prefill ('' = none). The form reset
 * restores exactly this value, so returning visits never re-prefill. */
let sessionRecipient = '';

// ── Tabs: Mailbox rules / Site rules ────────────────────────────────────────
type AutomationTab = 'mailbox' | 'sites';
let activeTabId = $state<AutomationTab>('mailbox');

// Add-rule dialogs - opened by the contextual FAB for the active tab.
let batchOpen = $state(false);
let runningRule = $state(false);
let storedPreview =
  $state.raw<
    Awaited<
      ReturnType<typeof import('@/features/address/mailbox-rules.js').previewStoredMailboxRule>
    >
  >(null);
let runLabel = $state(false);
let runArchive = $state(false);

async function loadStoredPreview(id: string) {
  if (runningRule) return;
  runningRule = true;
  try {
    const { previewStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
    storedPreview = await previewStoredMailboxRule(id);
    runLabel = Boolean(storedPreview?.labelChanges.size);
    runArchive = false;
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    runningRule = false;
  }
}

async function applyStoredPreview() {
  if (runningRule || !storedPreview || (!runLabel && !runArchive)) return;
  runningRule = true;
  try {
    const { applyStoredMailboxRule } = await import('@/features/address/mailbox-rules.js');
    let undoLabels: (() => Promise<boolean>) | undefined;
    await applyStoredMailboxRule(
      storedPreview,
      { label: runLabel, archive: runArchive },
      (undo) => {
        undoLabels = undo;
      }
    );
    const undo = undoLabels;
    const undoRevision = undo ? await markAddressMutation() : undefined;
    storedPreview = null;
    if (undo && undoRevision) {
      const undoAction = async () => {
        try {
          if ((await isUndoCurrent(undoRevision)) && (await undo()))
            toastStore.success($t('toasts.labelsUndone'));
          else toastStore.info($t('toasts.undoSuperseded'));
        } catch {
          toastStore.error($t('toasts.labelsUpdateFailed'));
        }
      };
      toastStore.success($t('automation.ruleApplyDone'), undefined, undoAction);
    } else toastStore.success($t('automation.ruleApplyDone'));
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    runningRule = false;
  }
}

let mailboxRuleDialogOpen = $state(false);
let siteRuleDialogOpen = $state(false);
let workflowsOpen = $state(false);
$effect(() => {
  if ($workflowLaunchRequest) workflowsOpen = true;
});

// Delete-rule confirmation - guards against accidental taps on the Delete button.
// Supports both single-rule deletions and "Clear all" bulk deletions per tab.
let deleteConfirm = $state<
  | { kind: 'mailbox'; id: string; name: string }
  | { kind: 'sites'; id: string; name: string }
  | { kind: 'mailboxAll'; count: number }
  | { kind: 'sitesAll'; count: number }
  | null
>(null);

// Edit-rule targets - when set, the add dialogs pre-fill and save (upsert) in place.
let editingMailboxRuleId = $state<string | null>(null);
let editingSiteRuleId = $state<string | null>(null);

// Live search - narrows the active tab's rule list by sender, domain, or label.
let ruleSearch = $state('');

// Focused rule - keyboard shortcuts (E edit · D duplicate · Del delete) act on
// the rule row currently focused in the active tab's (filtered) list.
let focusedRuleId = $state<string | null>(null);
let ruleListRoot: HTMLElement | null = $state(null);

function focusRuleInList(
  list: ReadonlyArray<{ id: string }>,
  currentId: string | null,
  delta: -1 | 1
) {
  if (list.length === 0) return;
  let idx = currentId ? list.findIndex((r) => r.id === currentId) : -1;
  if (idx < 0) idx = delta > 0 ? -1 : 0;
  const next = Math.min(list.length - 1, Math.max(0, idx + delta));
  focusedRuleId = list[next].id;
  ruleListRoot
    ?.querySelector<HTMLElement>(`#${CSS.escape(`rule-row-${list[next].id}`)}`)
    ?.focus({ preventScroll: false });
}

function handleRuleShortcut(e: KeyboardEvent) {
  // Never hijack typing in the search box, dialog inputs, or dropdowns.
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return;
  }
  if (
    mailboxRuleDialogOpen ||
    siteRuleDialogOpen ||
    deleteConfirm ||
    storedPreview ||
    workflowsOpen ||
    (manager ? !ruleListRoot?.contains(target) : document.querySelector('[aria-modal="true"]'))
  )
    return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
  if (
    e.key.toLowerCase() === 'r' &&
    activeTabId === 'mailbox' &&
    target?.id === `rule-row-${focusedRuleId}`
  ) {
    const rule = filteredMailboxRules.find(
      (item) => item.id === focusedRuleId && item.enabled && (item.label || item.autoArchiveDays)
    );
    if (rule) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (
        !e.repeat &&
        !isEventOnlyMailboxTrigger(rule.trigger) &&
        !ruleIsStopped(rule, ruleControls)
      )
        void loadStoredPreview(rule.id);
    }
    return;
  }

  // "/" focuses the rule search box (Gmail-style). Captured before the app's
  // global "/" handler so it never falls through to mailbox navigation.
  if (e.key === '/') {
    e.preventDefault();
    e.stopPropagation();
    const searchEl = ruleListRoot?.querySelector<HTMLInputElement>('[data-rule-search]');
    searchEl?.focus();
    searchEl?.select?.();
    return;
  }

  const list = activeTabId === 'mailbox' ? filteredMailboxRules : filteredSiteRules;
  if (list.length === 0) return;

  // Arrow Up/Down move focus between the visible (filtered) rule rows.
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    focusRuleInList(list, focusedRuleId, e.key === 'ArrowUp' ? -1 : 1);
    return;
  }

  // Action shortcuts require a focused rule in the active tab's list.
  if (!focusedRuleId || !list.some((r) => r.id === focusedRuleId)) return;
  const key = e.key.toLowerCase();
  if (key !== 'e' && key !== 'd' && e.key !== 'Delete') return;
  const rule = list.find((r) => r.id === focusedRuleId);
  if (!rule) return;
  e.preventDefault();
  if (activeTabId === 'mailbox') {
    const mailboxRule = rule as MailboxRule;
    if (key === 'e') editMailboxRule(mailboxRule);
    else if (key === 'd') duplicateMailboxRule(mailboxRule);
    else deleteConfirm = { kind: 'mailbox', id: mailboxRule.id, name: mailboxRule.name };
  } else {
    const siteRule = rule as SiteRuleRow;
    if (key === 'e') editSiteRule(siteRule);
    else if (key === 'd') duplicateSiteRule(siteRule);
    else deleteConfirm = { kind: 'sites', id: siteRule.id, name: siteRule.domainPattern };
  }
}

// Last active tab (Mailbox vs Site rules), persisted per browser session so
// Automation opens where you left off.
const ACTIVE_TAB_STORAGE_KEY = 'automationActiveTab';

async function loadActiveTab() {
  try {
    const res = (await browser.storage.session.get([ACTIVE_TAB_STORAGE_KEY])) as Record<
      string,
      unknown
    >;
    const val = res[ACTIVE_TAB_STORAGE_KEY];
    if (val === 'mailbox' || val === 'sites') activeTabId = val;
  } catch {
    /* ignore */
  }
}

async function persistActiveTab(tab: AutomationTab) {
  try {
    await browser.storage.session.set({ [ACTIVE_TAB_STORAGE_KEY]: tab });
  } catch {
    /* ignore */
  }
}

// Search query, persisted per browser session (debounced) so a filtered view
// survives view switches.
const RULE_SEARCH_STORAGE_KEY = 'automationRuleSearch';
let ruleSearchTimer: ReturnType<typeof setTimeout> | null = null;

async function loadRuleSearch() {
  try {
    const res = (await browser.storage.session.get([RULE_SEARCH_STORAGE_KEY])) as Record<
      string,
      unknown
    >;
    const val = res[RULE_SEARCH_STORAGE_KEY];
    if (typeof val === 'string') ruleSearch = val;
  } catch {
    /* ignore */
  }
}

function persistRuleSearchDebounced() {
  if (ruleSearchTimer) clearTimeout(ruleSearchTimer);
  ruleSearchTimer = setTimeout(() => {
    ruleSearchTimer = null;
    void browser.storage.session.set({ [RULE_SEARCH_STORAGE_KEY]: ruleSearch }).catch(() => {});
  }, 250);
}

$effect(() => {
  void ruleSearch;
  persistRuleSearchDebounced();
});

// Per-tab collapsed state, persisted per browser session so long rule lists
// stay navigable in the popup (survives view switches and reloads).
const COLLAPSED_STORAGE_KEY = 'automationRulesCollapsed';
let mailboxRulesCollapsed = $state(false);
const motionPreference = useReducedMotion();
let siteRulesCollapsed = $state(false);

async function loadCollapsedState() {
  try {
    const res = (await browser.storage.session.get([COLLAPSED_STORAGE_KEY])) as Record<
      string,
      unknown
    >;
    const val = res[COLLAPSED_STORAGE_KEY] as { mailbox?: boolean; sites?: boolean } | undefined;
    if (typeof val?.mailbox === 'boolean') mailboxRulesCollapsed = val.mailbox;
    if (typeof val?.sites === 'boolean') siteRulesCollapsed = val.sites;
  } catch {
    /* ignore */
  }
}

function toggleMailboxRulesCollapsed() {
  mailboxRulesCollapsed = !mailboxRulesCollapsed;
  void persistCollapsedState();
}

function toggleSiteRulesCollapsed() {
  siteRulesCollapsed = !siteRulesCollapsed;
  void persistCollapsedState();
}

async function persistCollapsedState() {
  try {
    await browser.storage.session.set({
      [COLLAPSED_STORAGE_KEY]: { mailbox: mailboxRulesCollapsed, sites: siteRulesCollapsed },
    });
  } catch {
    /* ignore */
  }
}

// ── Site rules (domain → identity / provider / auto-archive) ────────────────
/** Site rules: domain → identity / provider / auto-archive */
type SiteRuleRow = SiteRule;
let siteRules = $state<SiteRuleRow[]>([]);
let newRuleDomain = $state('');
let newRuleIncludeSubdomains = $state(true);
let newRuleMatchRoot = $state(false);
let ruleFormError = $state('');
let savingRule = $state(false);
let previewWebsite = $state('');
let rulePreviewText = $state('');
let rulePreviewRows = $state<{ subject: string; conflict: string }[]>([]);
let mailboxPreview = $state.raw<Awaited<ReturnType<typeof previewMailboxDraft>>>();
const PREVIEW_STATUS_KEYS = {
  ready: 'automation.previewReady',
  deferred: 'automation.previewDeferred',
  timing: 'automation.previewSkippedUntil',
  closed: 'automation.previewWindowClosed',
  stopped: 'automation.ruleStoppedAfterRun',
  once: 'automation.previewOnceUsed',
  capacity: 'automation.previewLimitCapacity',
  sender: 'automation.previewSenderMissing',
  threshold: 'automation.previewThreshold',
  unlinked: 'automation.previewChainMissing',
  priority: 'automation.rulePreviewConflict',
  unchanged: 'automation.previewNoChange',
} as const satisfies Record<PreviewStatus, string>;
const PREVIEW_LIMIT_KEYS = {
  delay: 'automation.addressBatchDelay',
  quota: 'automation.ruleQuota',
  cooldown: 'automation.ruleCooldown',
  snooze: 'automation.ruleSnoozeAfterRun',
  window: 'automation.ruleWindowStart',
  quiet: 'automation.quietHours',
  schedule: 'automation.ruleTriggerSchedule',
  verification: 'automation.ruleTriggerOtpExpiring',
} as const satisfies Record<PreviewLimit, string>;
const PREVIEW_RECEIPT_KEYS = {
  workspaceNote: 'automation.actionWorkspaceNote',
  activityText: 'automation.actionActivityText',
  toastText: 'automation.actionToastText',
  archive: 'automation.ruleScheduleMailbox',
  copy: 'automation.previewReceiptCopy',
  site: 'automation.openVerificationSite',
  forward: 'automation.ruleForwardTo',
  notification: 'activity.notification',
  quiet: 'automation.previewReceiptQuiet',
  verification: 'automation.ruleAfterOtp',
  digest: 'automation.actionDigestWindow',
  export: 'automation.actionExportFolder',
  search: 'automation.actionOpenSavedSearch',
} as const satisfies Record<PreviewReceipt, string>;
let previewedMailboxRule = $state.raw<MailboxRule>();
let sitePreviewActions = $state<
  { kind: string; text: string; checks: MatchCheck[]; changes?: PreviewChange[] }[]
>([]);
let sitePreviewChecks = $state<MatchCheck[]>([]);
let sitePreviewMatches = $state<string[]>([]);
let testingRule = $state(false);
let newRuleIdentityId = $state('');
let newRuleProviderId = $state('');
let newRuleArchiveDays = $state(0);
let siteOtp = $state<'off' | 'off-checkout' | ''>('');
let siteScanning = $state<'off' | ''>('');
let siteAutofill = $state<'off' | ''>('');
let siteBlocklist = $state<'add' | 'remove' | ''>('');
let siteWorkflowId = $state('');
let siteWorkflowTrigger = $state<SiteWorkflowTrigger>('site.visited');
let workflows = $state<AccountWorkflow[]>([]);
const SITE_WORKFLOW_TRIGGER_KEYS = {
  'site.visited': 'automation.addressRuleVisit',
  'autofill.completed': 'automation.addressRuleAutofill',
  'signup.completed': 'automation.addressRuleSignupCompleted',
  'verification.completed': 'automation.addressRuleVerificationCompleted',
  'otp.filled': 'automation.ruleTriggerOtpFilled',
  'verification.linkOpened': 'automation.ruleTriggerVerificationLinkOpened',
} as const satisfies Record<SiteWorkflowTrigger, string>;
const workspaceStatusChoices = $derived([
  { value: 'prepared', label: $t('automation.fieldWorkspacePrepared') },
  { value: 'confirmed', label: $t('automation.fieldWorkspaceConfirmed') },
  { value: 'cancelled', label: $t('automation.fieldWorkspaceCancelled') },
]);
let showSiteIdentity = $state(false);
let siteFirstNames = $state('');
let siteLastNames = $state('');
let siteUsername = $state('');
const siteIdentityDraft = $derived(
  siteFirstNames.trim() || siteLastNames.trim() || siteUsername.trim()
    ? {
        ...(siteFirstNames.trim() ? { firstNames: siteFirstNames.trim() } : {}),
        ...(siteLastNames.trim() ? { lastNames: siteLastNames.trim() } : {}),
        ...(siteUsername.trim() ? { username: siteUsername.trim() } : {}),
      }
    : undefined
);
let siteNotifications = $state<'notify' | 'silence' | ''>('');
let siteReuse = $state<'replay' | 'generate' | ''>('');
let siteReuseAfterSignup = $state(false);
let siteManualSubmit = $state(false);
let siteContinue = $state(false);
let siteConditionTree = $state<MatchConditionGroup<SiteMatchCondition>>();
const siteMatchFields = $derived([
  { value: 'domain', label: $t('intelligence.ruleDomainLabel') },
  { value: 'host', label: $t('automation.matchHostExactly') },
  { value: 'siteRoot', label: $t('automation.siteRoot') },
]);
const createSiteMatch = (): SiteMatchCondition => ({ field: 'domain', text: '' });
let siteActionGuards = $state<ActionMatchGuards<SiteActionCondition>>({});
let siteTiming = $state<DeferredRuleTiming>({});
let receiptTiming = $state<RuleTiming>({});
const siteGuardOptions = $derived(
  [
    {
      value: 'identityId',
      label: $t('intelligence.ruleIdentityLabel'),
      enabled: newRuleIdentityId,
    },
    {
      value: 'providerId',
      label: $t('intelligence.ruleProviderLabel'),
      enabled: newRuleProviderId,
    },
    {
      value: 'autoArchiveDays',
      label: $t('intelligence.ruleArchiveDays'),
      enabled: newRuleArchiveDays,
    },
    {
      value: 'identityOverrides',
      label: $t('automation.siteIdentityOverrides'),
      enabled: siteIdentityDraft,
    },
    { value: 'otpAutofill', label: $t('automation.siteOtp'), enabled: siteOtp },
    { value: 'autofill', label: $t('automation.siteAutofillPolicy'), enabled: siteAutofill },
    { value: 'blocklist', label: $t('automation.siteBlocklist'), enabled: siteBlocklist },
    { value: 'workflowId', label: $t('automation.ruleWorkflowReview'), enabled: siteWorkflowId },
    { value: 'formScanning', label: $t('privacy.siteFormScanning'), enabled: siteScanning },
    { value: 'notifications', label: $t('ruleNotifications.mode'), enabled: siteNotifications },
    { value: 'addressReuse', label: $t('automation.siteReuse'), enabled: siteReuse },
    {
      value: 'manualSubmitAfterLogin',
      label: $t('automation.siteManualSubmit'),
      enabled: siteManualSubmit,
    },
  ].filter(({ enabled }) => enabled)
);
const siteExecutionTiming = $derived.by(() => {
  const { delayMinutes, ...timing } = $state.snapshot(siteTiming);
  if (siteWorkflowId && delayMinutes) return { ...timing, delayMinutes };
  return Object.values(timing).some(Boolean) ? timing : undefined;
});
const siteWorkflowScope = $derived({
  domainPattern: normalizeRuleDomain(newRuleDomain) ?? '',
  includeSubdomains: newRuleIncludeSubdomains,
  matchRootDomain: newRuleMatchRoot ? (true as const) : undefined,
  conditionTree: siteConditionTree,
});
const siteWorkflowChoices = $derived(
  validSiteMatchConditions(siteConditionTree)
    ? workflows.filter(({ domain }) => siteRuleMatches(domain, siteWorkflowScope))
    : []
);
const sitePreferences = $derived({
  conditionTree: siteConditionTree,
  otpAutofill: siteOtp || undefined,
  formScanning: siteScanning || undefined,
  autofill: siteAutofill || undefined,
  blocklist: siteBlocklist || undefined,
  workflowId: siteWorkflowId || undefined,
  workflowTrigger: siteWorkflowId ? siteWorkflowTrigger : undefined,
  identityOverrides: siteIdentityDraft,
  notifications: siteNotifications || undefined,
  addressReuse: siteReuse || undefined,
  addressReuseAfterSignup: siteReuse && siteReuseAfterSignup ? (true as const) : undefined,
  manualSubmitAfterLogin: siteManualSubmit ? (true as const) : undefined,
  continueMatching: siteContinue,
  executionTiming: siteExecutionTiming,
  actionGuards: Object.fromEntries(
    siteGuardOptions.flatMap(({ value }) =>
      siteActionGuards[value] ? [[value, siteActionGuards[value]]] : []
    )
  ),
});
let ruleIdentities = $state<Identity[]>([]);
let ruleProviders = $state<{ id: string; label: string }[]>([]);

async function loadSiteRulesData() {
  try {
    const { loadSiteRules } = await import('@/features/intelligence/site-rules.js');
    [siteRules, ruleControls] = await Promise.all([loadSiteRules(), readRuleControls()]);
    const idRes = (await browser.storage.local.get(['identities'])) as {
      identities?: Identity[];
    };
    ruleIdentities = idRes.identities || [];
    ruleProviders = getAllProviderConfigs().map((p) => ({
      id: p.id,
      label: p.displayName || p.name || p.id,
    }));
  } catch {
    /* ignore */
  }
}

function mailboxRuleMatchesSearch(rule: MailboxRule, q: string): boolean {
  return [
    rule.name,
    rule.contains,
    ...(rule.conditions ?? []).map((condition) => condition.text),
    rule.label,
    rule.forwardTo,
    ...(rule.recipientAllowlist ?? []),
    ...(rule.senderAllowlist ?? []),
  ].some((s) => s?.toLowerCase().includes(q));
}

function siteRuleMatchesSearch(rule: SiteRuleRow, q: string): boolean {
  const identityName = rule.identityId
    ? (ruleIdentities.find((i) => i.id === rule.identityId)?.name ?? '')
    : '';
  const providerLabel = rule.providerId
    ? (ruleProviders.find((p) => p.id === rule.providerId)?.label ?? '')
    : '';
  return [rule.name, rule.domainPattern, identityName, providerLabel].some((s) =>
    s.toLowerCase().includes(q)
  );
}

const ruleSearchShortcuts = $derived([
  { prefix: 'is', token: 'is:active', label: $t('address.activeSubtitle'), description: '' },
  { prefix: 'is', token: 'is:inactive', label: $t('address.inactive'), description: '' },
]);

const ruleSearchCondition = $derived.by(() => {
  let enabled: boolean | undefined;
  const text = ruleSearch
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => {
      if (term !== 'is:active' && term !== 'is:inactive') return true;
      enabled = term === 'is:active';
      return false;
    })
    .join(' ');
  return { enabled, text };
});

const filteredMailboxRules = $derived.by(() =>
  mailboxRules.filter((rule) => {
    const { enabled, text } = ruleSearchCondition;
    return (
      (enabled === undefined || rule.enabled === enabled) &&
      (!text || mailboxRuleMatchesSearch(rule, text))
    );
  })
);

const filteredSiteRules = $derived(
  siteRules.filter((rule) => {
    const { enabled, text } = ruleSearchCondition;
    return (
      (enabled === undefined || rule.enabled === enabled) &&
      (!text || siteRuleMatchesSearch(rule, text))
    );
  })
);

async function addSiteRule() {
  if (savingRule) return;
  const domain = newRuleDomain.trim();
  if (
    !validSiteMatchConditions(siteConditionTree) ||
    !validSiteActionGuards(sitePreferences.actionGuards)
  ) {
    ruleFormError = $t('automation.invalidConditionGroup');
    return;
  }
  ruleFormError = !normalizeRuleDomain(domain)
    ? $t('automation.ruleInvalidDomain')
    : !validArchiveDays(newRuleArchiveDays)
      ? $t('automation.ruleInvalidDays')
      : !hasSiteRuleAction({
            identityId: newRuleIdentityId,
            providerId: newRuleProviderId,
            autoArchiveDays: newRuleArchiveDays,
            ...sitePreferences,
          })
        ? $t('automation.ruleNoAction')
        : '';
  if (ruleFormError) return;
  if (
    (newRuleIdentityId && !ruleIdentities.some((identity) => identity.id === newRuleIdentityId)) ||
    (newRuleProviderId && !ruleProviders.some((provider) => provider.id === newRuleProviderId)) ||
    (siteWorkflowId && !siteWorkflowChoices.some(({ id }) => id === siteWorkflowId))
  ) {
    ruleFormError = $t('automation.ruleMissingReference');
    return;
  }
  savingRule = true;
  try {
    const { upsertSiteRule } = await import('@/features/intelligence/site-rules.js');
    const editingId = editingSiteRuleId;
    await upsertSiteRule({
      id: editingId ?? undefined,
      domainPattern: domain,
      name: domain,
      enabled: editingId
        ? (siteRules.find((rule) => rule.id === editingId)?.enabled ?? false)
        : true,
      includeSubdomains: newRuleIncludeSubdomains,
      matchRootDomain: newRuleMatchRoot ? true : undefined,
      identityId: newRuleIdentityId || null,
      providerId: newRuleProviderId || null,
      autoArchiveDays: newRuleArchiveDays > 0 ? newRuleArchiveDays : null,
      ...$state.snapshot(sitePreferences),
    });
    await markAddressMutation();
    resetSiteRuleForm();
    await loadSiteRulesData();
    siteRuleDialogOpen = false;
    toastStore.success($t(editingId ? 'intelligence.ruleUpdated' : 'intelligence.ruleSaved'));
  } catch (e) {
    logError('Failed to save site rule', undefined, e instanceof Error ? e : new Error(String(e)));
    ruleFormError = ruleSaveError(e);
    toastStore.error(ruleFormError);
  } finally {
    savingRule = false;
  }
}

async function toggleSiteRule(id: string, enabled: boolean, control?: HTMLInputElement) {
  const row = siteRules.find((r) => r.id === id);
  if (!row) return;
  if (
    enabled &&
    (!hasSiteRuleAction(row) ||
      (row.identityId && !ruleIdentities.some((identity) => identity.id === row.identityId)) ||
      (row.providerId && !ruleProviders.some((provider) => provider.id === row.providerId)))
  ) {
    toastStore.error(
      !hasSiteRuleAction(row)
        ? $t('automation.ruleNoAction')
        : $t('automation.ruleMissingReference')
    );
    if (control) control.checked = row.enabled;
    return;
  }
  const previousEnabled = row.enabled;
  row.enabled = enabled;
  try {
    const { upsertSiteRule } = await import('@/features/intelligence/site-rules.js');
    await upsertSiteRule({ ...row, enabled, domainPattern: row.domainPattern });
    await markAddressMutation();
    await loadSiteRulesData();
  } catch (error) {
    if (row.enabled === enabled) row.enabled = previousEnabled;
    logError(
      'Failed to update site rule',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function removeSiteRule(rule: SiteRule, index: number) {
  focusedRuleId = null;
  try {
    const { deleteSiteRule, loadSiteRules, saveSiteRules } =
      await import('@/features/intelligence/site-rules.js');
    await deleteSiteRule(rule.id);
    await loadSiteRulesData();
    // The delete LANDED: invalidate older undos and stamp this one (shared
    // counter - a delete/import/domain-switch elsewhere also stales it).
    const undoRevision = await markAddressMutation();
    toastStore.success($t('intelligence.ruleDeleted'), undefined, async () => {
      if (!(await isUndoCurrent(undoRevision))) {
        toastStore.warning($t('toasts.undoSuperseded') as string);
        return;
      }
      const rules = await loadSiteRules();
      rules.splice(Math.min(index, rules.length), 0, rule);
      await saveSiteRules(rules);
      await loadSiteRulesData();
    });
  } catch (error) {
    logError(
      'Failed to delete site rule',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    toastStore.error($t('toasts.operationFailed'));
  }
}

// ── Mailbox rules (sender/subject/body match → label · auto-archive · silence) ─
const RULE_FIELD_OPTIONS: { value: MailboxRuleField; label: string }[] = $derived([
  { value: 'messageLabel', label: $t('automation.fieldMessageLabel') },
  { value: 'couponCode', label: $t('automation.fieldCouponCode') },
  { value: 'otpFormat', label: $t('automation.fieldOtpFormat') },
  { value: 'messageLanguage', label: $t('automation.fieldLanguage') },
  { value: 'verificationKind', label: $t('automation.fieldVerificationKind') },
  { value: 'sender', label: $t('automation.ruleFieldSender') },
  { value: 'senderEmail', label: $t('automation.ruleFieldSenderEmail') },
  { value: 'senderDomain', label: $t('automation.ruleFieldSenderDomain') },
  { value: 'senderLocalPart', label: $t('automation.fieldSenderLocalPart') },
  { value: 'recipientDomain', label: $t('automation.fieldRecipientDomain') },
  { value: 'subjectPrefixTag', label: $t('automation.fieldSubjectPrefix') },
  { value: 'bodyHtml', label: $t('automation.fieldHtmlText') },
  { value: 'headers', label: $t('automation.fieldHeaders') },
  { value: 'attachmentName', label: $t('automation.ruleFieldAttachmentName') },
  { value: 'attachmentType', label: $t('automation.ruleFieldAttachmentType') },
  { value: 'senderOrRecipient', label: $t('automation.ruleFieldSenderOrRecipient') },
  { value: 'recipient', label: $t('automation.ruleFieldRecipient') },
  { value: 'subject', label: $t('automation.ruleFieldSubject') },
  { value: 'body', label: $t('automation.ruleFieldBody') },
  { value: 'anywhere', label: $t('automation.ruleFieldAnywhere') },
]);

let mailboxRules = $state<MailboxRule[]>([]);
/** Per-rule match stats (count + last match), shown under each rule row. */
let mailboxRuleStats = $state<Record<string, MailboxRuleMatchStats>>({});
let recentRuleRuns = $state.raw(new Map<string, RuleRunSummary>());

async function loadRecentRuleRuns() {
  try {
    recentRuleRuns = await readRecentRuleRunSummaries();
  } catch (error) {
    logError('Could not load rule activity', error);
  }
}
/** Label catalog with colors - drives the rule label color picker and row dots. */
let labelCatalog = $state<EmailLabelDef[]>([]);
let newRuleField = $state<MailboxRuleField>('sender');
let newRuleTrigger = $state<MailboxRuleTrigger>('mail.received');
let sampleChange = $state<MailboxChangeCondition['change'] | ''>('');
let sampleChangeLabel = $state('');
let sampleVerificationSite = $state('');
let sampleVerificationFormType = $state<'' | 'signup' | 'login' | 'checkout'>('');
const verificationFormChoices = $derived([
  { value: 'signup', label: $t('automation.fieldSignupForm') },
  { value: 'login', label: $t('automation.fieldLoginForm') },
  { value: 'checkout', label: $t('automation.fieldCheckoutForm') },
]);
const verificationStatusChoices = $derived([
  { value: 'current', label: $t('automation.verificationCurrent') },
  { value: 'earlier', label: $t('verification.earlier') },
  { value: 'expired', label: $t('automation.verificationExpired') },
]);
const mailboxFieldOptions = $derived([
  ...RULE_FIELD_OPTIONS,
  ...(newRuleTrigger === 'otp.filled' ||
  newRuleTrigger === 'otp.copied' ||
  newRuleTrigger === 'verification.linkOpened' ||
  newRuleTrigger === 'verification.completed'
    ? [{ value: 'verificationSite' as const, label: $t('automation.verificationSite') }]
    : []),
  ...(newRuleTrigger === 'otp.filled'
    ? [{ value: 'verificationFormType' as const, label: $t('automation.fieldFormContext') }]
    : []),
]);
const mailChangeOptions = $derived([
  { value: 'subject', label: $t('automation.changeSubject') },
  { value: 'sender', label: $t('automation.changeSender') },
  { value: 'body', label: $t('automation.changeBody') },
  { value: 'attachments', label: $t('automation.changeAttachments') },
  { value: 'labelAdded', label: $t('automation.changeLabelAdded') },
  { value: 'labelRemoved', label: $t('automation.changeLabelRemoved') },
] satisfies { value: MailboxChangeCondition['change']; label: string }[]);
const isMailChangeTrigger = $derived(
  newRuleTrigger === 'mail.updated' || newRuleTrigger === 'mail.labelChanged'
);
const triggerChangeOptions = $derived(
  mailChangeOptions.filter(({ value }) =>
    newRuleTrigger === 'mail.labelChanged'
      ? value === 'labelAdded' || value === 'labelRemoved'
      : value !== 'labelAdded' && value !== 'labelRemoved'
  )
);
const isDeferredRule = $derived(isDeferredMailboxTrigger(newRuleTrigger));
const isPurgeRule = $derived(isReviewOnlyMailboxTrigger(newRuleTrigger));
const deliveryAllowed = $derived(!isPurgeRule && newRuleTrigger !== 'mail.deleted');
const isAggregateReview = $derived(
  newRuleTrigger === 'activity.threshold' || newRuleTrigger === 'address.deleted'
);
let activityType = $state<AutomationActivityType>('email_received');
const isReadRule = $derived(isDeferredRule || isPurgeRule);
const canChangeMessage = $derived(!isPurgeRule && newRuleTrigger !== 'mail.deleted');
let savedSearchId = $state('');
let threshold = $state<number | undefined>(undefined);
let oncePer = $state<'' | NonNullable<MailboxRule['oncePer']>>('');
let stopAfterRun = $state(false);
let snoozeMinutes = $state<number | undefined>();
let nextRuleId = $state('');
let ruleControls = $state.raw<Awaited<ReturnType<typeof readRuleControls>>>(new Map());
let scheduledReport = $state(false);
let scheduledSummary = $state(false);
let digestMinutes = $state<number>();
let weeklyDigest = $state(false);
let digestWeekday = $state('1');
let digestUtcTime = $state('09:00');
let exportFolder = $state('');
let openSavedSearchId = $state('');
let actionGuards = $state<MailboxActionGuards>({});
let effectOrder = $state<OrderableMailboxEffect[]>([]);
let stopOnError = $state(false);
let guardAction = $state<GuardedMailboxAction>('label');

function toggleActionGuard(action: GuardedMailboxAction, mode: 'if' | 'unless') {
  const next = { ...actionGuards[action] };
  if (next[mode]) delete next[mode];
  else next[mode] = { join: 'all', children: [{ field: 'subject', text: '' }] };
  if (next.if || next.unless) actionGuards[action] = next;
  else delete actionGuards[action];
}
let scheduledBackup = $state(false);
let scheduledCleanup = $state<number>();
let scheduledPromoCleanup = $state<number>();
let scheduledBinCleanup = $state<number>();
let binCleanupConfirmed = $state(false);
let inboxProfileNickname = $state('');
let inboxProfilePinned = $state<'' | 'on' | 'off'>('');
let inboxProfileLabel = $state('');
let inboxProfileLabelColor = $state('#6750a4');
const hasInboxProfile = $derived(
  !!(inboxProfileNickname.trim() || inboxProfilePinned || inboxProfileLabel.trim())
);
let messageState = $state<'' | NonNullable<MailboxRule['messageState']>>('');
let readState = $state<'' | NonNullable<MailboxRule['readState']>>('');
let starred = $state<'' | NonNullable<MailboxRule['starred']>>('');
const metricOptions = $derived(
  [...MESSAGE_METRICS, ...INBOX_METRICS].map((value) => ({
    value,
    label: $t(AUTOMATION_METRIC_KEYS[value]),
  }))
);
const messageStateOptions = $derived([
  { value: '', label: $t('ruleNotifications.inherit') },
  { value: 'archive', label: $t('automation.ruleArchiveMessage') },
  { value: 'delete', label: $t('automation.actionBinMessage') },
]);
const readStateOptions = $derived([
  { value: '', label: $t('ruleNotifications.inherit') },
  { value: 'read', label: $t('mailActions.markRead') },
  { value: 'unread', label: $t('inbox.emailActions.markUnread') },
]);
const starOptions = $derived([
  { value: '', label: $t('ruleNotifications.inherit') },
  { value: 'star', label: $t('inbox.emailActions.star') },
  { value: 'unstar', label: $t('automation.actionUnstar') },
]);
let ruleReports = $state.raw<Awaited<ReturnType<typeof readRuleReports>>>([]);
let savedSearches = $state<{ value: string; label: string }[]>([]);
let quietFrom = $state('');
let quietUntil = $state('');
let quietLoaded = false;
let savingQuietHours = $state(false);
let quotaThreshold = $state<number>();
let savingQuota = $state(false);

async function saveQuotaProtection() {
  savingQuota = true;
  try {
    if (await saveQuotaThreshold(quotaThreshold)) toastStore.success($t('automation.ruleSaved'));
    else toastStore.error($t('toasts.operationFailed'));
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    savingQuota = false;
  }
}

async function saveQuietHours() {
  savingQuietHours = true;
  try {
    if (
      await saveAutomationQuietHours(
        quietFrom || quietUntil ? { from: quietFrom, until: quietUntil } : undefined
      )
    )
      toastStore.success($t('automation.ruleSaved'));
    else toastStore.error($t('automation.quietHoursInvalid'));
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    savingQuietHours = false;
  }
}
let conditionTree = $state<MailboxConditionGroup | undefined>(undefined);
let maxPerHour = $state<number | undefined>(undefined);
let cooldownMinutes = $state<number | undefined>(undefined);
let labelExpiryDays = $state<number | undefined>(undefined);
let scheduleAddress = $state('');
let scheduleTime = $state('09:00');
let scheduleWeekday = $state('');
let scheduleMonthDay = $state<number>(1);
let reportFailuresOnly = $state(false);
let retireAfterDays = $state<number | undefined>(undefined);
let inactivityDays = $state<number | undefined>(undefined);
let inactivityTag = $state('');
let inactivityAllTagged = $state(false);
let windowStart = $state('');
let windowLocal = $state(false);
let windowDays = $state<number[]>([]);
let windowStartsOn = $state('');
let windowEndsOn = $state('');
let windowEnd = $state('');
let workflowId = $state('');
let addressTag = $state('');
let addressTagOperation = $state<'' | 'remove'>('');
let workflowReviews = $state<Awaited<ReturnType<typeof getAutomationWorkflowReviews>>>([]);
let scheduleAddresses = $state<{ value: string; label: string }[]>([]);
const schedule = $derived<MailboxSchedule | undefined>(
  newRuleTrigger === 'schedule.cron'
    ? {
        addressId: scheduledSummary && inactivityDays && inactivityAllTagged ? '' : scheduleAddress,
        utcTime: scheduleTime,
        utcWeekday:
          scheduleWeekday === '' || scheduleWeekday === 'monthly'
            ? undefined
            : Number(scheduleWeekday),
        utcMonthDay: scheduleWeekday === 'monthly' ? scheduleMonthDay : undefined,
        failuresOnly: scheduledReport && reportFailuresOnly ? true : undefined,
        retireAfterDays,
        inactivity:
          scheduledSummary && inactivityDays !== undefined
            ? {
                days: inactivityDays,
                tag: inactivityTag.trim() || undefined,
                allTagged: inactivityAllTagged ? true : undefined,
              }
            : undefined,
      }
    : undefined
);
const ageOptions = $derived([
  { value: 'atLeast', label: $t('automation.ageAtLeast') },
  { value: 'atMost', label: $t('automation.ageAtMost') },
]);
const countOptions = $derived([
  ...ageOptions,
  { value: 'equals', label: $t('automation.operatorEquals') },
  { value: 'between', label: $t('automation.operatorBetween') },
]);
const metricOperatorOptions = $derived([
  ...countOptions,
  { value: 'greaterThan', label: $t('automation.metricGreaterThan') },
  { value: 'lessThan', label: $t('automation.metricLessThan') },
]);
const dateOptions = $derived([
  { value: 'today', label: $t('time.today') },
  { value: 'before', label: $t('automation.dateBefore') },
  { value: 'on', label: $t('automation.dateOn') },
  { value: 'after', label: $t('automation.dateAfter') },
  { value: 'between', label: $t('automation.operatorBetween') },
]);
const factOptions = $derived([
  ...MESSAGE_FACTS.map((value) => ({ value, label: $t(MESSAGE_FACT_LABEL_KEYS[value]) })),
  { value: 'duplicate', label: $t('automation.factDuplicate') },
  { value: 'notSpam', label: $t('inbox.emailActions.notSpam') },
]);
const textOperatorOptions = $derived([
  { value: '', label: $t('automation.operatorDefault') },
  { value: 'contains', label: $t('automation.operatorContains') },
  { value: 'equals', label: $t('automation.operatorEquals') },
  { value: 'startsWith', label: $t('automation.operatorStarts') },
  { value: 'endsWith', label: $t('automation.operatorEnds') },
  { value: 'glob', label: $t('automation.operatorGlob') },
  { value: 'regex', label: $t('automation.operatorRegex') },
  { value: 'exists', label: $t('automation.operatorExists') },
  { value: 'missing', label: $t('automation.operatorMissing') },
  { value: 'notContains', label: $t('automation.operatorNotContains') },
  { value: 'notEquals', label: $t('automation.operatorNotEquals') },
  { value: 'in', label: $t('automation.operatorIn') },
  { value: 'notIn', label: $t('automation.operatorNotIn') },
]);
const groupOptions = $derived([
  { value: 'all', label: $t('automation.groupAll') },
  { value: 'any', label: $t('automation.groupAny') },
  { value: 'none', label: $t('automation.groupNone') },
]);
const weekdays = $derived([
  { value: 'monthly', label: $t('automation.scheduleMonthly') },
  { value: '', label: $t('automation.scheduleDaily') },
  ...Array.from({ length: 7 }, (_, weekday) => ({
    value: String(weekday),
    label: new Intl.DateTimeFormat($locale || 'en', { weekday: 'long', timeZone: 'UTC' }).format(
      Date.UTC(2025, 0, 5 + weekday)
    ),
  })),
]);

function treeSize(group: MailboxConditionGroup): number {
  return (
    1 +
    group.children.reduce(
      (count, child) => count + (isMailboxConditionGroup(child) ? treeSize(child) : 1),
      0
    )
  );
}

async function loadDeferredOptions() {
  const [addresses, workspace, reviews, searches, quiet, quota] = await Promise.all([
    getRawAddresses(),
    loadAccountWorkspace(),
    getAutomationWorkflowReviews(),
    loadAutomationSearches(),
    loadAutomationQuietHours(),
    loadQuotaThreshold(),
  ]);
  scheduleAddresses = addresses
    .filter((address) => address.accountStatus !== 'deleted')
    .map(({ id, address }) => ({ value: id, label: address }));
  workflows = workspace.workflows;
  savedSearches = searches.map(({ id, name }) => ({ value: id, label: name }));
  if (!quietLoaded) {
    quietFrom = quiet?.from ?? '';
    quietUntil = quiet?.until ?? '';
    quotaThreshold = quota;
    quietLoaded = true;
  }
  workflowReviews = reviews;
}

function refreshDeferredOptions() {
  void loadDeferredOptions().catch((error) => logError('Failed to load automation options', error));
}

function onDeferredStorageChange(changes: Record<string, unknown>, area: string) {
  if (
    area === 'local' &&
    (WORKFLOW_REVIEW_KEY in changes || ACCOUNT_WORKSPACE_KEY in changes || 'addresses' in changes)
  )
    refreshDeferredOptions();
}

async function openReview(id: string, workflowId: string) {
  try {
    if (await openAutomationWorkflowReview(id))
      workflowLaunchRequest.set({ id: workflowId, queuedRequestKey: id });
    else toastStore.info($t('toasts.undoSuperseded'));
  } catch (error) {
    logError('Could not open an automation workflow review', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function dismissReview(id: string) {
  try {
    await dismissAutomationWorkflowReview(id);
    workflowReviews = workflowReviews.filter((review) => review.id !== id);
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  }
}

const triggerOptions = $derived(
  Object.entries(AUTOMATION_TRIGGER_KEYS).map(([value, key]) => ({ value, label: $t(key) }))
);

let readDelayMinutes = $state<number | undefined>(undefined);
let newRuleContains = $state('');
let conditions = $state<MailboxTextCondition[]>([]);
let anyConditions = $state(false);
let messageType = $state<MailboxMessageType | ''>('');
let continueMatching = $state(false);
let verificationCleanup = $state<NonNullable<MailboxRule['verificationCleanup']> | ''>('');
const conditionFields = $derived([
  { value: '', label: $t('automation.ruleTypeAny') },
  { value: 'otp', label: $t('automation.ruleTypeOtp') },
  { value: 'magicLink', label: $t('automation.ruleTypeMagicLink') },
  { value: 'coupon', label: $t('automation.ruleTypeCoupon') },
  { value: 'attachment', label: $t('automation.ruleTypeAttachment') },
]);
let matchAnyTerm = $state(false);
let newRuleRecipient = $state('');
let newRuleAllowlist = $state('');
let newRuleRecipientError = $state('');
let newRuleAllowlistError = $state('');
let senderListInput: HTMLInputElement;
let senderListRequest = 0;

async function importSenderList(input: HTMLInputElement) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const request = ++senderListRequest;
  const ruleId = editingMailboxRuleId;
  const entries =
    file.size <= 16_384 ? await file.text().then(parseSenderListJson, () => undefined) : undefined;
  if (!mailboxRuleDialogOpen || editingMailboxRuleId !== ruleId || request !== senderListRequest)
    return;
  const combined = entries && [
    ...new Set([...(parseAllowlist(newRuleAllowlist) ?? []), ...entries]),
  ];
  if (!combined || combined.length > 50) {
    newRuleAllowlistError = $t('automation.invalidSenderListFile');
    return;
  }
  newRuleAllowlist = combined.join(', ');
  newRuleAllowlistError = '';
}
let newRuleLabel = $state('');
let newRuleAdditionalLabels = $state<string[]>([]);
const extraLabels = $derived(newRuleAdditionalLabels.map((label) => label.trim()).filter(Boolean));
let replacesLabel = $state('');
let newRuleLabelOperation = $state<'' | 'remove'>('');
const replacesLabelOption = $derived(
  !isPurgeRule && !newRuleLabelOperation && newRuleLabel.trim()
    ? replacesLabel.trim() || undefined
    : undefined
);
let newRuleLabelColor = $state('#6750a4');
/** False until the user edits the picker, so it can track the typed label's color. */
let newRuleLabelColorTouched = $state(false);
let newRuleArchiveInboxDays = $state(0);
let newRuleNotification =
  $state<NonNullable<MailboxNotificationOptions['notificationMode']>>('inherit');
let newRuleSound = $state<NonNullable<MailboxNotificationOptions['notificationSound']>>('inherit');
let newRuleGrouping =
  $state<NonNullable<MailboxNotificationOptions['notificationGrouping']>>('inherit');
const newRuleSilence = $derived(newRuleNotification === 'silence');
const notificationForm = $derived({
  notificationMode: newRuleNotification,
  notificationSound: newRuleSound,
  notificationGrouping: newRuleGrouping,
});
let newRuleAutoCopyOtp = $state(false);
let verificationSite = $state('');
let newRuleForwardTo = $state('');
let forwardTemplate = $state('');
let workspaceNoteHost = $state('');
let workspaceNoteTemplate = $state('');
let activityText = $state('');
let toastText = $state('');
let toastWarning = $state(false);
const canForwardDraft = $derived(!isReadRule || newRuleTrigger === 'savedSearch.matched');
const receiptActions = $derived({
  workspaceNote:
    deliveryAllowed && (workspaceNoteHost.trim() || workspaceNoteTemplate.trim())
      ? { host: workspaceNoteHost.trim().toLowerCase(), template: workspaceNoteTemplate.trim() }
      : undefined,
  activityText: deliveryAllowed ? activityText.trim() || undefined : undefined,
  toastText: deliveryAllowed ? toastText.trim() || undefined : undefined,
  toastMode: deliveryAllowed && toastText.trim() && toastWarning ? ('warning' as const) : undefined,
  autoArchiveDays:
    (!isReadRule || newRuleTrigger === 'otp.copied' || newRuleTrigger === 'otp.filled') &&
    newRuleArchiveInboxDays > 0
      ? newRuleArchiveInboxDays
      : null,
  verificationCleanup: !isReadRule && verificationCleanup ? verificationCleanup : undefined,
  autoCopyOtp: (!isReadRule || newRuleTrigger === 'otp.detected') && newRuleAutoCopyOtp,
  openVerificationSite:
    !isReadRule || newRuleTrigger === 'otp.detected'
      ? verificationSite.trim() || undefined
      : undefined,
  forwardTo: canForwardDraft ? newRuleForwardTo.trim() || undefined : undefined,
  forwardTemplate:
    canForwardDraft && newRuleForwardTo.trim() ? forwardTemplate.trim() || undefined : undefined,
  silenceNotifications: !isReadRule && newRuleSilence,
  notificationMode:
    !isReadRule ||
    newRuleTrigger === 'otp.detected' ||
    (newRuleTrigger === 'otp.copied' && newRuleNotification === 'silence')
      ? newRuleNotification
      : undefined,
  notificationSound:
    !isReadRule || (newRuleTrigger === 'otp.detected' && newRuleNotification === 'notify')
      ? newRuleSound
      : undefined,
  notificationGrouping: isReadRule ? undefined : newRuleGrouping,
});

function notificationSummary(rule: MailboxNotificationOptions): string {
  const preference = notificationPreference(rule);
  return [
    preference.mode === 'notify'
      ? $t('ruleNotifications.notify')
      : preference.mode === 'silence'
        ? $t('automation.ruleSilenceApplied')
        : '',
    preference.silent ? $t('ruleNotifications.silent') : '',
    preference.separate ? $t('ruleNotifications.separate') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
const guardOptions = $derived(
  (
    [
      ['label', newRuleLabel.trim(), 'automation.ruleLabelAction'],
      ['autoArchiveDays', newRuleArchiveInboxDays, 'automation.ruleArchiveDaysLabel'],
      [
        'notificationMode',
        newRuleNotification !== 'inherit' ||
          newRuleSound !== 'inherit' ||
          newRuleGrouping !== 'inherit',
        'ruleNotifications.mode',
      ],
      ['openVerificationSite', verificationSite.trim(), 'automation.openVerificationSite'],
      ['autoCopyOtp', newRuleAutoCopyOtp, 'automation.ruleAutoCopyOtp'],
      ['forwardTo', newRuleForwardTo, 'automation.ruleForwardTo'],
      ['workspaceNote', receiptActions.workspaceNote, 'automation.actionWorkspaceNote'],
      ['activityText', receiptActions.activityText, 'automation.actionActivityText'],
      ['toastText', receiptActions.toastText, 'automation.actionToastText'],
      ['verificationCleanup', verificationCleanup, 'automation.ruleAfterOtp'],
      ['addressTag', !isAggregateReview && addressTag.trim(), 'automation.ruleInboxTag'],
      [
        'inboxProfile',
        !isPurgeRule && newRuleTrigger !== 'mail.deleted' && hasInboxProfile,
        'automation.actionInboxProfile',
      ],
      ['workflowId', workflowId, 'automation.ruleWorkflowReview'],
      ['disableAfterRun', isDeferredRule && stopAfterRun, 'automation.ruleStopAfterRun'],
      [
        'snoozeAfterMinutes',
        isDeferredRule && !stopAfterRun && snoozeMinutes,
        'automation.ruleSnoozeAfterRun',
      ],
      ['nextRuleId', (isDeferredRule || !isReadRule) && nextRuleId, 'automation.ruleChainTo'],
      [
        'scheduledReport',
        newRuleTrigger === 'schedule.cron' && scheduledReport,
        'automation.ruleScheduledReport',
      ],
      [
        'scheduledSummary',
        newRuleTrigger === 'schedule.cron' && scheduledSummary,
        'automation.actionScheduledSummary',
      ],
      [
        'scheduledBackup',
        newRuleTrigger === 'schedule.cron' && scheduledBackup,
        'automation.actionScheduledBackup',
      ],
      [
        'scheduledCleanup',
        newRuleTrigger === 'schedule.cron' && (scheduledCleanup || scheduledPromoCleanup),
        'automation.actionCleanupDays',
      ],
      ['messageState', canChangeMessage && messageState, 'automation.actionMessageState'],
      ['readState', isDeferredRule && readState, 'automation.actionReadState'],
      ['starred', canChangeMessage && starred, 'automation.actionStarState'],
      ['digestMinutes', digestMinutes || weeklyDigest, 'automation.actionDigestWindow'],
      ['exportFolder', exportFolder.trim(), 'automation.actionExportFolder'],
      ['openSavedSearchId', openSavedSearchId, 'automation.actionOpenSavedSearch'],
    ] as const
  )
    .filter(([, enabled]) => enabled)
    .map(([value, , key]) => ({ value, label: $t(key) }))
);
const selectedGuardAction = $derived(
  guardOptions.some(({ value }) => value === guardAction) ? guardAction : guardOptions[0]?.value
);

const orderableEffects = $derived.by(() => {
  const recordEffects = [
    {
      kind: 'workspaceNote',
      label: $t('automation.actionWorkspaceNote'),
      active: !!receiptActions.workspaceNote,
    },
    {
      kind: 'activityText',
      label: $t('automation.actionActivityText'),
      active: !!receiptActions.activityText,
    },
    {
      kind: 'toastText',
      label: $t('automation.actionToastText'),
      active: !!receiptActions.toastText,
    },
  ] satisfies { kind: OrderableMailboxEffect; label: string; active: boolean }[];
  const options: { kind: OrderableMailboxEffect; label: string; active: boolean }[] =
    newRuleTrigger === 'schedule.cron'
      ? [
          {
            kind: 'summary',
            label: $t('automation.actionScheduledSummary'),
            active: scheduledSummary,
          },
          {
            kind: 'backup',
            label: $t('automation.actionScheduledBackup'),
            active: scheduledBackup,
          },
          {
            kind: 'cleanup',
            label: $t('automation.actionCleanupDays'),
            active: !!(scheduledCleanup || scheduledPromoCleanup),
          },
          {
            kind: 'binCleanup',
            label: $t('automation.actionBinCleanupDays'),
            active: !!scheduledBinCleanup,
          },
        ]
      : !isReadRule
        ? [
            {
              kind: 'notification',
              label: $t('ruleNotifications.mode'),
              active:
                newRuleNotification !== 'inherit' ||
                newRuleSound !== 'inherit' ||
                newRuleGrouping !== 'inherit',
            },
            {
              kind: 'forward',
              label: $t('automation.ruleForwardTo'),
              active: !!newRuleForwardTo.trim(),
            },
            {
              kind: 'label',
              label: $t('automation.ruleLabelAction'),
              active: !!newRuleLabel.trim(),
            },
            {
              kind: 'addressTag',
              label: $t('automation.ruleInboxTag'),
              active: !!addressTag.trim(),
            },
            {
              kind: 'inboxProfile',
              label: $t('automation.actionInboxProfile'),
              active: hasInboxProfile,
            },
            { kind: 'copy', label: $t('automation.ruleAutoCopyOtp'), active: newRuleAutoCopyOtp },
            {
              kind: 'archive',
              label: $t('automation.ruleArchiveDaysLabel'),
              active: !!newRuleArchiveInboxDays && verificationCleanup !== 'mailbox',
            },
            {
              kind: 'message',
              label: $t('automation.actionMessageChanges'),
              active: messageState === 'archive' || !!starred,
            },
            {
              kind: 'workflow',
              label: $t('automation.ruleWorkflowReview'),
              active: !!workflowId,
            },
            ...recordEffects,
            {
              kind: 'export',
              label: $t('automation.actionExportFolder'),
              active: !!exportFolder.trim(),
            },
            {
              kind: 'search',
              label: $t('automation.actionOpenSavedSearch'),
              active: !!openSavedSearchId,
            },
          ]
        : [
            {
              kind: 'notification',
              label: $t('ruleNotifications.notify'),
              active:
                (newRuleTrigger === 'otp.detected' && newRuleNotification === 'notify') ||
                (newRuleTrigger === 'otp.copied' && newRuleNotification === 'silence'),
            },
            {
              kind: 'site',
              label: $t('automation.openVerificationSite'),
              active: newRuleTrigger === 'otp.detected' && !!verificationSite.trim(),
            },
            {
              kind: 'copy',
              label: $t('automation.ruleAutoCopyOtp'),
              active: newRuleTrigger === 'otp.detected' && newRuleAutoCopyOtp,
            },
            {
              kind: 'archive',
              label: $t('automation.ruleArchiveDaysLabel'),
              active:
                (newRuleTrigger === 'otp.copied' || newRuleTrigger === 'otp.filled') &&
                !!newRuleArchiveInboxDays,
            },
            {
              kind: 'forward',
              label: $t('automation.ruleForwardTo'),
              active: newRuleTrigger === 'savedSearch.matched' && !!newRuleForwardTo.trim(),
            },
            {
              kind: 'export',
              label: $t('automation.actionExportFolder'),
              active: deliveryAllowed && !!exportFolder.trim(),
            },
            {
              kind: 'message',
              label: $t('automation.actionMessageChanges'),
              active: isDeferredRule && !!(messageState || readState || starred),
            },
            ...recordEffects,
          ];
  return orderedMailboxEffects(
    effectOrder,
    options.filter(({ active }) => active),
    ({ kind }) => kind
  );
});

function moveEffect(index: number, offset: -1 | 1) {
  const next = orderableEffects.map(({ kind }) => kind);
  const destination = index + offset;
  [next[index], next[destination]] = [next[destination], next[index]];
  effectOrder = next;
}
const deferredActions = $derived({
  additionalLabels: !isPurgeRule && extraLabels.length ? extraLabels : undefined,
  effectOrder: effectOrder.length ? orderableEffects.map(({ kind }) => kind) : undefined,
  stopOnError: stopOnError && orderableEffects.length > 0 ? (true as const) : undefined,
  digestMinutes: deliveryAllowed && !weeklyDigest ? digestMinutes : undefined,
  digestWeekly:
    deliveryAllowed && weeklyDigest
      ? { utcWeekday: Number(digestWeekday), utcTime: digestUtcTime }
      : undefined,
  exportFolder: deliveryAllowed ? exportFolder.trim() || undefined : undefined,
  openSavedSearchId: deliveryAllowed ? openSavedSearchId || undefined : undefined,
  actionGuards: !isPurgeRule
    ? (Object.fromEntries(
        guardOptions.flatMap(({ value }) =>
          actionGuards[value] ? [[value, actionGuards[value]]] : []
        )
      ) as MailboxActionGuards)
    : undefined,
  schedule,
  activeWindow: !isReadRule
    ? receiptTiming.activeWindow
    : isDeferredRule &&
        (windowStart ||
          windowEnd ||
          windowLocal ||
          windowDays.length ||
          windowStartsOn ||
          windowEndsOn)
      ? {
          from: windowStart,
          until: windowEnd,
          tz: windowLocal ? ('local' as const) : undefined,
          days: windowDays.length ? [...windowDays].sort((left, right) => left - right) : undefined,
          startsOn: windowStartsOn || undefined,
          endsOn: windowEndsOn || undefined,
        }
      : undefined,
  workflowId: workflowId || undefined,
  savedSearchId: newRuleTrigger === 'savedSearch.matched' ? savedSearchId : undefined,
  threshold:
    newRuleTrigger === 'counter.threshold' || newRuleTrigger === 'activity.threshold'
      ? threshold
      : undefined,
  activityType: newRuleTrigger === 'activity.threshold' ? activityType : undefined,
  oncePer: isDeferredRule
    ? oncePer || undefined
    : !isReadRule && receiptTiming.oncePerDay
      ? ('day' as const)
      : undefined,
  disableAfterRun: isDeferredRule && stopAfterRun ? (true as const) : undefined,
  snoozeAfterMinutes: isDeferredRule && !stopAfterRun ? snoozeMinutes : undefined,
  nextRuleId: (isDeferredRule || !isReadRule) && nextRuleId ? nextRuleId : undefined,
  scheduledReport:
    newRuleTrigger === 'schedule.cron' && scheduledReport ? (true as const) : undefined,
  scheduledSummary:
    newRuleTrigger === 'schedule.cron' && scheduledSummary ? (true as const) : undefined,
  scheduledBackup:
    newRuleTrigger === 'schedule.cron' && scheduledBackup ? (true as const) : undefined,
  scheduledCleanup: newRuleTrigger === 'schedule.cron' ? scheduledCleanup : undefined,
  scheduledPromoCleanup: newRuleTrigger === 'schedule.cron' ? scheduledPromoCleanup : undefined,
  scheduledBinCleanup: newRuleTrigger === 'schedule.cron' ? scheduledBinCleanup : undefined,
  inboxProfile:
    !isPurgeRule && newRuleTrigger !== 'mail.deleted' && hasInboxProfile
      ? {
          nickname: inboxProfileNickname.trim() || undefined,
          pinned: inboxProfilePinned === '' ? undefined : inboxProfilePinned === 'on',
          addressLabel: inboxProfileLabel.trim()
            ? { text: inboxProfileLabel.trim(), color: inboxProfileLabelColor }
            : undefined,
        }
      : undefined,
  messageState:
    canChangeMessage && (isDeferredRule || messageState === 'archive')
      ? messageState || undefined
      : undefined,
  readState:
    isDeferredRule && newRuleTrigger !== 'mail.deleted' ? readState || undefined : undefined,
  starred: canChangeMessage ? starred || undefined : undefined,
  addressTag: !isAggregateReview ? addressTag.trim() || undefined : undefined,
  addressTagOperation:
    !isAggregateReview && addressTag.trim() ? addressTagOperation || undefined : undefined,
  maxPerHour: isDeferredRule ? maxPerHour : !isReadRule ? receiptTiming.maxPerHour : undefined,
  cooldownMinutes: isDeferredRule
    ? cooldownMinutes
    : !isReadRule
      ? receiptTiming.cooldownMinutes
      : undefined,
  labelExpiryDays:
    isDeferredRule && newRuleLabelOperation !== 'remove' && newRuleLabel.trim()
      ? labelExpiryDays
      : undefined,
});
const previewSignature = $derived(
  JSON.stringify([
    newRuleDomain,
    newRuleIncludeSubdomains,
    newRuleMatchRoot,
    newRuleIdentityId,
    newRuleProviderId,
    newRuleArchiveDays,
    sitePreferences,
    previewWebsite,
    newRuleField,
    newRuleTrigger,
    sampleChange,
    sampleChangeLabel,
    sampleVerificationSite,
    sampleVerificationFormType,
    readDelayMinutes,
    conditionTree,
    deferredActions,
    newRuleContains,
    matchAnyTerm,
    conditions,
    anyConditions,
    messageType,
    continueMatching,
    verificationCleanup,
    newRuleRecipient,
    newRuleAllowlist,
    newRuleLabel,
    replacesLabel,
    newRuleLabelOperation,
    newRuleArchiveInboxDays,
    newRuleSilence,
    newRuleNotification,
    newRuleSound,
    newRuleGrouping,
    newRuleAutoCopyOtp,
    verificationSite,
    newRuleForwardTo,
    forwardTemplate,
    receiptActions.workspaceNote,
    receiptActions.activityText,
    receiptActions.toastText,
    receiptActions.toastMode,
    editingMailboxRuleId,
    editingSiteRuleId,
    mailboxRuleDialogOpen,
    siteRuleDialogOpen,
  ])
);
$effect(() => {
  void previewSignature;
  rulePreviewText = '';
  rulePreviewRows = [];
  mailboxPreview = undefined;
  previewedMailboxRule = undefined;
  sitePreviewMatches = [];
  sitePreviewActions = [];
  sitePreviewChecks = [];
});

async function previewRule() {
  if (testingRule) return;
  testingRule = true;
  const signature = previewSignature;
  try {
    if (siteRuleDialogOpen) {
      if (
        !validSiteMatchConditions(siteConditionTree) ||
        !validSiteActionGuards(sitePreferences.actionGuards)
      ) {
        ruleFormError = $t('automation.invalidConditionGroup');
        return;
      }
      const { previewSiteRule } = await import('@/features/intelligence/site-rules.js');
      const host = normalizeRuleDomain(previewWebsite);
      const domainPattern = normalizeRuleDomain(newRuleDomain);
      if (!domainPattern || !host || host.startsWith('*.')) {
        ruleFormError = $t('automation.ruleInvalidDomain');
        return;
      }
      const draft: SiteRule = {
        id: editingSiteRuleId ?? 'preview',
        name: newRuleDomain,
        createdAt: 0,
        updatedAt: siteRules.find(({ id }) => id === editingSiteRuleId)?.updatedAt ?? 0,
        enabled: true,
        domainPattern,
        includeSubdomains: newRuleIncludeSubdomains,
        matchRootDomain: newRuleMatchRoot ? true : undefined,
        identityId: newRuleIdentityId || null,
        providerId: newRuleProviderId || null,
        autoArchiveDays: newRuleArchiveDays,
        ...$state.snapshot(sitePreferences),
      };
      const candidates = siteRules.map((rule) => (rule.id === editingSiteRuleId ? draft : rule));
      if (!editingSiteRuleId) candidates.unshift(draft);
      const now = Date.now();
      const { matches, actions, checks } = await previewSiteRule(host, draft, candidates, now);
      sitePreviewChecks = checks;
      const [winner, ...continued] = matches;
      if (signature !== previewSignature) return;
      sitePreviewMatches = continued.map((rule) => rule.domainPattern);
      const playbookTrigger = draft.workflowTrigger ?? 'site.visited';
      const detail = {
        identityId: ruleIdentities.find(({ id }) => id === draft.identityId)?.name,
        identityOverrides: Object.values(draft.identityOverrides ?? {})
          .filter(Boolean)
          .join(' · '),
        providerId: ruleProviders.find(({ id }) => id === draft.providerId)?.label,
        autoArchiveDays: draft.autoArchiveDays
          ? $t('automation.ruleArchiveApplied', { values: { n: draft.autoArchiveDays } })
          : '',
        otpAutofill: $t(
          draft.otpAutofill === 'off-checkout'
            ? 'automation.siteOtpCheckoutOff'
            : 'automation.siteOtpOff'
        ),
        autofill: $t('common.off'),
        formScanning: $t('common.off'),
        blocklist: $t(
          draft.blocklist === 'add'
            ? 'automation.siteBlocklistAdd'
            : 'automation.siteBlocklistRemove'
        ),
        notifications: $t(
          draft.notifications === 'notify'
            ? 'ruleNotifications.notify'
            : 'automation.ruleSilenceApplied'
        ),
        addressReuse: [
          $t(
            draft.addressReuse === 'generate' ? 'automation.siteGenerate' : 'automation.siteReplay'
          ),
          draft.addressReuseAfterSignup && $t('automation.siteReuseAfterSignup'),
        ]
          .filter(Boolean)
          .join(' · '),
        manualSubmitAfterLogin: $t('automation.addressRuleAutofill'),
        workflowId: [
          workflows.find(({ id }) => id === draft.workflowId)?.name,
          $t(SITE_WORKFLOW_TRIGGER_KEYS[playbookTrigger]),
        ]
          .filter(Boolean)
          .join(' · '),
      };
      sitePreviewActions = actions.map(({ kind, outcome, eligibleAt, checks, changes }) => ({
        kind,
        checks,
        changes,
        text: [
          siteGuardOptions.find(({ value }) => value === kind)?.label,
          detail[kind],
          outcome === 'ready'
            ? $t('automation.previewReady')
            : outcome === 'review'
              ? $t('automation.previewRequiresApproval')
              : outcome === 'event'
                ? $t(
                    kind === 'addressReuse'
                      ? 'automation.addressRuleSignupCompleted'
                      : 'automation.addressRuleAutofill'
                  )
                : outcome === 'deferred'
                  ? $t('automation.previewDeferred', {
                      values: { time: formatFullDateTime(eligibleAt) },
                    })
                  : eligibleAt > now && Number.isFinite(eligibleAt)
                    ? $t('automation.previewSkippedUntil', {
                        values: { time: formatFullDateTime(eligibleAt) },
                      })
                    : $t('automation.runSkipped'),
        ]
          .filter(Boolean)
          .join(' · '),
      }));
      rulePreviewText = winner
        ? $t('automation.rulePreviewWinner', { values: { rule: winner.domainPattern } })
        : $t('automation.rulePreviewNoMatch');
      if (winner && !matches.some(({ id }) => id === draft.id))
        rulePreviewRows = [{ subject: '', conflict: winner.domainPattern }];
    } else {
      const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
      const draft: MailboxRule = {
        id: editingMailboxRuleId ?? 'preview',
        trigger: newRuleTrigger,
        readDelayMinutes: isDeferredRule ? readDelayMinutes : undefined,
        name: newRuleContains,
        contains: newRuleContains,
        conditions: $state.snapshot(conditions),
        conditionTree: $state.snapshot(conditionTree),
        ...$state.snapshot(deferredActions),
        label: isPurgeRule ? undefined : newRuleLabel.trim() || undefined,
        labelOperation: !isPurgeRule && newRuleLabelOperation === 'remove' ? 'remove' : undefined,
        replacesLabel: replacesLabelOption,
        ...$state.snapshot(receiptActions),
        conditionJoin: anyConditions ? 'any' : undefined,
        messageType: isAggregateReview ? undefined : messageType || undefined,
        continueMatching,
        matchAnyTerm: !isAggregateReview && matchAnyTerm,
        field: newRuleField,
        enabled: true,
        senderAllowlist: parseAllowlist(newRuleAllowlist),
        recipientAllowlist: parseAllowlist(newRuleRecipient),
        createdAt: 0,
        updatedAt:
          mailboxRules.find(
            ({ id, trigger }) => id === editingMailboxRuleId && trigger === newRuleTrigger
          )?.updatedAt ?? 0,
      };
      const validation = validateMailboxRuleInput(draft);
      if (validation || !hasMailboxRuleAction(draft)) {
        ruleFormError = ruleSaveError(new Error(validation || 'rule-no-action'));
        return;
      }
      const candidates = mailboxRules.map((rule) =>
        rule.id === editingMailboxRuleId ? draft : rule
      );
      if (!editingMailboxRuleId) candidates.unshift(draft);
      const observed =
        triggerChangeOptions.some(({ value }) => value === sampleChange) && sampleChange;
      const sampleLabel = sampleChangeLabel.trim().toLowerCase();
      const sample =
        !isMailChangeTrigger || !observed
          ? undefined
          : observed === 'labelAdded' || observed === 'labelRemoved'
            ? sampleLabel
              ? {
                  labels: {
                    added: observed === 'labelAdded' ? [sampleLabel] : [],
                    removed: observed === 'labelRemoved' ? [sampleLabel] : [],
                  },
                }
              : undefined
            : { fields: [observed] };
      const verificationSite =
        sampleVerificationSite && normalizeRuleDomain(sampleVerificationSite);
      const result = await previewMailboxDraft(draft, candidates, Date.now(), {
        ...sample,
        ...(verificationSite && !verificationSite.startsWith('*.') ? { verificationSite } : {}),
        verificationFormType: sampleVerificationFormType || undefined,
      });
      if (signature !== previewSignature) return;
      rulePreviewText = result.aggregate
        ? $t('automation.previewInboxMatches', { values: { count: result.matches } })
        : pluralMessage(
            $t,
            {
              oneKey: 'automation.rulePreviewCount',
              otherKey: 'automation.rulePreviewCountPlural',
            },
            result.matches
          );
      mailboxPreview = result;
      previewedMailboxRule = draft;
    }
    ruleFormError = '';
  } catch (error) {
    logError('Could not preview automation rule', error);
    ruleFormError = $t('toasts.operationFailed');
  } finally {
    testingRule = false;
  }
}

/** Parse a comma/whitespace-separated list of senders/domains into entries. */
function parseAllowlist(raw: string): string[] | undefined {
  const items = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

function ruleFieldLabel(field: MailboxRuleField): string {
  return (
    RULE_FIELD_OPTIONS.find((item) => item.value === field)?.label ??
    $t('automation.ruleFieldSender')
  );
}

function completedActionLabel(action: MailboxRuleAction): string {
  switch (action) {
    case 'notify':
      return $t('ruleNotifications.notify');
    case 'label':
      return $t('automation.ruleSucceededLabel');
    case 'inboxProfile':
      return $t('automation.actionInboxProfile');
    case 'archive':
      return $t('automation.ruleSucceededArchive');
    case 'silence':
      return $t('automation.ruleSucceededSilence');
    case 'copy':
      return $t('automation.ruleSucceededCopy');
    case 'forward':
      return $t('automation.ruleSucceededForward');
    case 'site':
      return $t('automation.openVerificationSite');
  }
}

const EFFECT_LABEL_KEYS = {
  summary: 'automation.actionScheduledSummary',
  backup: 'automation.actionScheduledBackup',
  cleanup: 'automation.actionCleanupDays',
  binCleanup: 'automation.actionBinCleanupDays',
  message: 'automation.actionMessageChanges',
  notification: 'automation.ruleTriggerOtpDetected',
  digest: 'automation.actionDigestWindow',
  export: 'automation.actionExportFolder',
  forward: 'automation.ruleForwardTo',
  search: 'automation.actionOpenSavedSearch',
  site: 'automation.openVerificationSite',
  copy: 'automation.previewReceiptCopy',
  archive: 'automation.ruleScheduleMailbox',
  workspaceNote: 'automation.actionWorkspaceNote',
  activityText: 'automation.actionActivityText',
  toastText: 'automation.actionToastText',
} as const;

async function loadMailboxRulesData() {
  try {
    const { loadMailboxRuleStats, loadMailboxRules } =
      await import('@/features/address/mailbox-rules.js');
    mailboxRules = await loadMailboxRules();
    mailboxRuleStats = await loadMailboxRuleStats();
    ruleControls = await readRuleControls();
    ruleReports = await readRuleReports();
  } catch {
    /* ignore */
  }
}

async function loadLabelCatalog() {
  try {
    labelCatalog = await getEmailLabelCatalog();
  } catch {
    labelCatalog = [];
  }
}

// Default the rule label color to the label's catalog/hash color until the
// user picks their own, so new labels get a distinct color without extra work.
$effect(() => {
  const label = newRuleLabel.trim();
  if (!label || newRuleLabelColorTouched) return;
  newRuleLabelColor = labelColorFor(labelCatalog, label);
});

function allowlistErrorMessage(code: AllowlistEntryError | undefined): string {
  switch (code) {
    case 'spaceAroundAt':
      return $t('automation.allowlistErrorSpaceAt');
    case 'multipleAt':
      return $t('automation.allowlistErrorMultipleAt');
    case 'missingDomain':
      return $t('automation.allowlistErrorMissingDomain');
    case 'missingTld':
      return $t('automation.allowlistErrorMissingTld');
    case 'invalidPrefix':
      return $t('automation.allowlistErrorPrefix');
    default:
      return '';
  }
}

async function addMailboxRule() {
  if (savingRule) return;
  if (!validAdditionalLabels(deferredActions.additionalLabels, newRuleLabel)) {
    ruleFormError = $t('automation.ruleAdditionalLabelsInvalid');
    return;
  }
  const contains = isAggregateReview ? '' : newRuleContains.trim();
  if (
    newRuleTrigger === 'schedule.cron' &&
    scheduledBinCleanup &&
    (!binCleanupConfirmed ||
      contains ||
      messageType ||
      conditionTree ||
      conditions.length ||
      newRuleAllowlist.trim())
  ) {
    ruleFormError = $t(
      binCleanupConfirmed
        ? 'automation.actionBinCleanupScope'
        : 'automation.actionBinCleanupConsent'
    );
    return;
  }
  const actionOptions = $state.snapshot(receiptActions);
  const validation = validateMailboxRuleInput({
    contains,
    conditions: isAggregateReview ? undefined : conditions,
    conditionTree: isAggregateReview ? undefined : conditionTree,
    ...deferredActions,
    senderAllowlist: parseAllowlist(newRuleAllowlist),
    messageType: messageType || undefined,
    matchAnyTerm: !isAggregateReview && matchAnyTerm,
    field: newRuleField,
    trigger: newRuleTrigger,
    readDelayMinutes: isDeferredRule ? readDelayMinutes : undefined,
    label: isPurgeRule ? undefined : newRuleLabel,
    labelOperation: newRuleLabelOperation || undefined,
    replacesLabel: replacesLabelOption,
    ...actionOptions,
  });
  ruleFormError = validation
    ? ruleSaveError(new Error(validation))
    : !hasMailboxRuleAction({
          label: isPurgeRule ? undefined : newRuleLabel,
          ...deferredActions,
          ...actionOptions,
        })
      ? $t('automation.ruleNoAction')
      : '';
  if (ruleFormError) return;
  // Validate allowlist inputs at save time so typos never get persisted.
  newRuleRecipientError = allowlistErrorMessage(
    newRuleRecipient.trim() ? validateAllowlistInput(newRuleRecipient)[0] : undefined
  );
  newRuleAllowlistError = allowlistErrorMessage(
    newRuleAllowlist.trim() ? validateAllowlistInput(newRuleAllowlist)[0] : undefined
  );
  if (newRuleRecipientError || newRuleAllowlistError) return;
  savingRule = true;
  try {
    const { upsertMailboxRule } = await import('@/features/address/mailbox-rules.js');
    const editingId = editingMailboxRuleId;
    await upsertMailboxRule({
      id: editingId ?? undefined,
      name:
        contains ||
        (!isAggregateReview ? conditions.find((condition) => !condition.exclude)?.text : '') ||
        (!isAggregateReview && conditionTree ? $t('automation.conditionGroup') : '') ||
        (!isAggregateReview
          ? conditionFields.find((field) => field.value === messageType)?.label
          : '') ||
        savedSearches.find((search) => search.value === deferredActions.savedSearchId)?.label ||
        triggerOptions.find((option) => option.value === newRuleTrigger)?.label ||
        '',
      enabled: editingId
        ? (mailboxRules.find((rule) => rule.id === editingId)?.enabled ?? false)
        : true,
      field: newRuleField,
      contains,
      conditions: isAggregateReview ? undefined : $state.snapshot(conditions),
      conditionTree: isAggregateReview ? undefined : $state.snapshot(conditionTree),
      ...$state.snapshot(deferredActions),
      conditionJoin: anyConditions ? 'any' : undefined,
      messageType: isAggregateReview ? undefined : messageType || undefined,
      continueMatching,
      trigger: newRuleTrigger,
      readDelayMinutes: isDeferredRule ? readDelayMinutes : undefined,
      matchAnyTerm: !isAggregateReview && matchAnyTerm,
      recipientAllowlist: parseAllowlist(newRuleRecipient),
      senderAllowlist: parseAllowlist(newRuleAllowlist),
      label: isPurgeRule ? undefined : newRuleLabel.trim() || undefined,
      labelOperation: newRuleLabelOperation || undefined,
      replacesLabel: replacesLabelOption,
      ...actionOptions,
    });
    await markAddressMutation();
    // Register the rule's label in the catalog with the picked color so mail
    // labeled by this rule renders in that color.
    const labelName = isPurgeRule ? '' : newRuleLabel.trim();
    if (labelName && newRuleLabelOperation !== 'remove') {
      try {
        labelCatalog = await updateEmailLabelCatalog((current) =>
          mergeLabelsIntoCatalog(current, [labelName, ...extraLabels]).map((def) =>
            def.name.toLowerCase() === labelName.toLowerCase() && newRuleLabelColorTouched
              ? { ...def, color: newRuleLabelColor, colorMode: undefined }
              : def
          )
        );
      } catch {
        /* label color write is non-fatal for the rule itself */
      }
    }
    resetMailboxRuleForm();
    await loadMailboxRulesData();
    mailboxRuleDialogOpen = false;
    toastStore.success($t(editingId ? 'automation.ruleUpdated' : 'automation.ruleSaved'));
  } catch (e) {
    logError('Failed to save inbox rule', undefined, e instanceof Error ? e : new Error(String(e)));
    ruleFormError = ruleSaveError(e);
    toastStore.error(ruleFormError);
  } finally {
    savingRule = false;
  }
}

async function toggleMailboxRule(id: string, enabled: boolean, control?: HTMLInputElement) {
  const row = mailboxRules.find((r) => r.id === id);
  if (!row) return;
  if (enabled && !hasMailboxRuleAction(row)) {
    toastStore.error($t('automation.ruleNoAction'));
    if (control) control.checked = row.enabled;
    return;
  }
  const previousEnabled = row.enabled;
  row.enabled = enabled;
  try {
    const { upsertMailboxRule } = await import('@/features/address/mailbox-rules.js');
    await upsertMailboxRule({ ...row, enabled, contains: row.contains });
    await markAddressMutation();
    await loadMailboxRulesData();
  } catch (error) {
    if (row.enabled === enabled) row.enabled = previousEnabled;
    logError(
      'Failed to update mailbox rule',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function removeMailboxRule(rule: MailboxRule, index: number) {
  focusedRuleId = null;
  try {
    const { deleteMailboxRule, loadMailboxRules, saveMailboxRules } =
      await import('@/features/address/mailbox-rules.js');
    await deleteMailboxRule(rule.id);
    await loadMailboxRulesData();
    // The delete LANDED: invalidate older undos and stamp this one (shared
    // counter - a delete/import/domain-switch elsewhere also stales it).
    const undoRevision = await markAddressMutation();
    toastStore.success($t('intelligence.ruleDeleted'), undefined, async () => {
      if (!(await isUndoCurrent(undoRevision))) {
        toastStore.warning($t('toasts.undoSuperseded') as string);
        return;
      }
      const rules = await loadMailboxRules();
      rules.splice(Math.min(index, rules.length), 0, rule);
      await saveMailboxRules(rules);
      await loadMailboxRulesData();
    });
  } catch (error) {
    logError(
      'Failed to delete inbox rule',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function moveMailboxRule(id: string, delta: -1 | 1) {
  try {
    const { moveMailboxRule } = await import('@/features/address/mailbox-rules.js');
    await moveMailboxRule(id, delta);
    await markAddressMutation();
    await loadMailboxRulesData();
  } catch (error) {
    logError(
      'Failed to reorder mailbox rule',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function moveSiteRule(id: string, delta: -1 | 1) {
  try {
    const { moveSiteRule } = await import('@/features/intelligence/site-rules.js');
    await moveSiteRule(id, delta);
    await markAddressMutation();
    await loadSiteRulesData();
  } catch (error) {
    logError('Failed to reorder site rule', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

function ruleSaveError(error: unknown): string {
  switch (error instanceof Error ? error.message : '') {
    case 'rule-limit-exceeded':
      return $t('automation.ruleLimit');
    case 'rule-invalid-domain':
      return $t('automation.ruleInvalidDomain');
    case 'rule-invalid-days':
      return $t('automation.ruleInvalidDays');
    case 'rule-invalid-match':
      return $t('automation.ruleInvalidMatch');
    case 'rule-invalid-forward':
      return $t('automation.ruleInvalidForward');
    default:
      return $t('intelligence.ruleSaveFailed');
  }
}

onMount(() => {
  refreshDeferredOptions();
  void loadRecentRuleRuns();
  browser.storage.onChanged.addListener(onDeferredStorageChange);
  // Pre-fill the recipient condition with the mailbox the user came from
  // (active inbox, or the address of the message they were reading) - but
  // only on the first Automation visit of this session. The sender prefill is
  // applied by resetMailboxRuleForm() whenever the add-rule dialog opens.
  void (async () => {
    const recipient = initialRecipient?.trim();
    if (!recipient || recipientPrefilled) return;
    try {
      const res = (await browser.storage.session.get([RULE_RECIPIENT_PREFILL_KEY])) as Record<
        string,
        unknown
      >;
      if (res[RULE_RECIPIENT_PREFILL_KEY]) {
        recipientPrefilled = true;
        return;
      }
      await browser.storage.session.set({ [RULE_RECIPIENT_PREFILL_KEY]: true });
    } catch {
      /* session storage unavailable → still pre-fill (fallback) */
    }
    recipientPrefilled = true;
    sessionRecipient = recipient;
    if (!mailboxRuleDialogOpen) newRuleRecipient = recipient;
  })();
  void loadSiteRulesData();
  void loadMailboxRulesData();
  void loadLabelCatalog();
  void loadCollapsedState();
  if (directEditor) {
    resetMailboxRuleForm();
    mailboxRuleDialogOpen = true;
  } else void loadActiveTab();
  void loadRuleSearch();

  const onLabelCatalogChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && AUTOMATION_RUNS_KEY in changes) void loadRecentRuleRuns();
    if (area === 'local' && changes.emailLabelCatalog) void loadLabelCatalog();
    if (
      area === 'local' &&
      (changes.mailboxRules ||
        changes[AUTOMATION_RULES_KEY] ||
        changes.mailboxRuleMatchStats ||
        RULE_CONTROLS_KEY in changes ||
        RULE_REPORTS_KEY in changes)
    )
      void loadMailboxRulesData();
    if (
      area === 'local' &&
      (changes.siteRules ||
        changes[AUTOMATION_RULES_KEY] ||
        changes.identities ||
        changes.providerInstances)
    )
      void loadSiteRulesData();
  };
  browser.storage.onChanged.addListener(onLabelCatalogChanged);

  // Capture-phase so "/" (and rule shortcuts) run before AppLayout's global
  // keydown handler - otherwise "/" would fall through to mailbox search nav.
  window.addEventListener('keydown', handleRuleShortcut, { capture: true });
  return () => {
    window.removeEventListener('keydown', handleRuleShortcut, { capture: true });
    browser.storage.onChanged.removeListener(onLabelCatalogChanged);
    browser.storage.onChanged.removeListener(onDeferredStorageChange);
    // Flush any pending debounced search write so the last keystroke survives.
    if (ruleSearchTimer) {
      clearTimeout(ruleSearchTimer);
      ruleSearchTimer = null;
      void browser.storage.session.set({ [RULE_SEARCH_STORAGE_KEY]: ruleSearch }).catch(() => {});
    }
  };
});

/** Matched/total counts for the active tab - feeds the search match counter. */
let visibleRuleCounts = $derived(
  activeTabId === 'mailbox'
    ? { matched: filteredMailboxRules.length, total: mailboxRules.length }
    : { matched: filteredSiteRules.length, total: siteRules.length }
);

// Dismiss a pending delete confirmation if its target is already gone before
// the user confirms - confirming a rule that no longer exists (or an
// already-empty list) is meaningless.
$effect(() => {
  const target = deleteConfirm;
  if (!target) return;
  if (target.kind === 'mailboxAll' && mailboxRules.length === 0) {
    deleteConfirm = null;
  } else if (target.kind === 'sitesAll' && siteRules.length === 0) {
    deleteConfirm = null;
  } else if (target.kind === 'mailbox' && !mailboxRules.some((r) => r.id === target.id)) {
    deleteConfirm = null;
  } else if (target.kind === 'sites' && !siteRules.some((r) => r.id === target.id)) {
    deleteConfirm = null;
  }
});

function resetMailboxRuleForm() {
  senderListRequest++;
  receiptTiming = {};
  sampleChange = '';
  sampleChangeLabel = '';
  sampleVerificationSite = '';
  sampleVerificationFormType = '';
  ruleFormError = '';
  editingMailboxRuleId = null;
  newRuleField = 'sender';
  newRuleTrigger = 'mail.received';
  readDelayMinutes = undefined;
  savedSearchId = '';
  threshold = undefined;
  activityType = 'email_received';
  oncePer = '';
  stopAfterRun = false;
  snoozeMinutes = undefined;
  nextRuleId = '';
  scheduledReport = false;
  scheduledSummary = false;
  digestMinutes = undefined;
  weeklyDigest = false;
  digestWeekday = '1';
  digestUtcTime = '09:00';
  exportFolder = '';
  openSavedSearchId = '';
  actionGuards = {};
  effectOrder = [];
  stopOnError = false;
  guardAction = 'label';
  scheduledBackup = false;
  scheduledCleanup = undefined;
  scheduledPromoCleanup = undefined;
  scheduledBinCleanup = undefined;
  binCleanupConfirmed = false;
  inboxProfileNickname = '';
  inboxProfilePinned = '';
  inboxProfileLabel = '';
  inboxProfileLabelColor = '#6750a4';
  messageState = '';
  readState = '';
  starred = '';
  conditionTree = undefined;
  maxPerHour = undefined;
  cooldownMinutes = undefined;
  labelExpiryDays = undefined;
  scheduleAddress = '';
  reportFailuresOnly = false;
  retireAfterDays = undefined;
  inactivityDays = undefined;
  inactivityTag = '';
  inactivityAllTagged = false;
  scheduleTime = '09:00';
  scheduleWeekday = '';
  scheduleMonthDay = 1;
  windowStart = '';
  windowLocal = false;
  windowDays = [];
  windowStartsOn = '';
  windowEndsOn = '';
  windowEnd = '';
  workflowId = '';
  addressTag = '';
  addressTagOperation = '';
  newRuleContains = '';
  matchAnyTerm = false;
  conditions = [];
  anyConditions = false;
  messageType = '';
  continueMatching = false;
  verificationCleanup = '';
  newRuleRecipient = '';
  newRuleAllowlist = '';
  newRuleLabel = '';
  newRuleAdditionalLabels = [];
  replacesLabel = '';
  newRuleLabelOperation = '';
  newRuleLabelColor = '#6750a4';
  newRuleLabelColorTouched = false;
  newRuleArchiveInboxDays = 0;
  newRuleNotification = 'inherit';
  newRuleSound = 'inherit';
  newRuleGrouping = 'inherit';
  newRuleAutoCopyOtp = false;
  verificationSite = '';
  newRuleForwardTo = '';
  forwardTemplate = '';
  workspaceNoteHost = '';
  workspaceNoteTemplate = '';
  activityText = '';
  toastText = '';
  toastWarning = false;
  newRuleRecipientError = '';
  newRuleAllowlistError = '';
  // Re-apply the contextual sender prefill (always applied per email).
  const sender = initialSender?.trim();
  if (sender) {
    newRuleField = 'sender';
    newRuleContains = sender;
  }
  // Re-apply the session-based recipient prefill if it was granted.
  newRuleRecipient = directEditor ? initialRecipient.trim() : sessionRecipient;
}

function resetSiteRuleForm() {
  ruleFormError = '';
  newRuleIncludeSubdomains = true;
  newRuleMatchRoot = false;
  previewWebsite = '';
  editingSiteRuleId = null;
  newRuleDomain = '';
  newRuleIdentityId = '';
  newRuleProviderId = '';
  newRuleArchiveDays = 0;
  siteOtp = '';
  siteScanning = '';
  siteAutofill = '';
  siteBlocklist = '';
  siteWorkflowId = '';
  siteWorkflowTrigger = 'site.visited';
  showSiteIdentity = false;
  siteFirstNames = '';
  siteLastNames = '';
  siteUsername = '';
  siteNotifications = '';
  siteReuse = '';
  siteReuseAfterSignup = false;
  siteManualSubmit = false;
  siteContinue = false;
  siteConditionTree = undefined;
  siteActionGuards = {};
  siteTiming = {};
}

function openRuleDialogForActiveTab() {
  if (activeTabId === 'mailbox') {
    resetMailboxRuleForm();
    mailboxRuleDialogOpen = true;
  } else {
    resetSiteRuleForm();
    siteRuleDialogOpen = true;
  }
}

function confirmDeleteRule() {
  if (!deleteConfirm) return;
  const target = deleteConfirm;
  if (target.kind === 'mailbox') {
    const idx = mailboxRules.findIndex((r) => r.id === target.id);
    if (idx >= 0) void removeMailboxRule(mailboxRules[idx], idx);
  } else if (target.kind === 'sites') {
    const idx = siteRules.findIndex((r) => r.id === target.id);
    if (idx >= 0) void removeSiteRule(siteRules[idx] as SiteRule, idx);
  } else if (target.kind === 'mailboxAll') {
    void clearAllMailboxRules();
  } else {
    void clearAllSiteRules();
  }
}

async function clearAllMailboxRules() {
  focusedRuleId = null;
  try {
    const { clearMailboxRuleStats, loadMailboxRules, saveMailboxRules } =
      await import('@/features/address/mailbox-rules.js');
    const snapshot = await loadMailboxRules();
    await saveMailboxRules([]);
    await clearMailboxRuleStats();
    await loadMailboxRulesData();
    // The clear LANDED: invalidate older undos and stamp this one (shared
    // counter - a delete/import/domain-switch elsewhere also stales it).
    const undoRevision = await markAddressMutation();
    toastStore.success($t('automation.ruleClearedAll'), undefined, async () => {
      if (!(await isUndoCurrent(undoRevision))) {
        toastStore.warning($t('toasts.undoSuperseded') as string);
        return;
      }
      await saveMailboxRules(snapshot);
      await loadMailboxRulesData();
    });
  } catch (error) {
    logError('Failed to clear all mailbox rules', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function clearAllSiteRules() {
  focusedRuleId = null;
  try {
    const { loadSiteRules, saveSiteRules } = await import('@/features/intelligence/site-rules.js');
    const snapshot = await loadSiteRules();
    await saveSiteRules([]);
    await loadSiteRulesData();
    // The clear LANDED: invalidate older undos and stamp this one (shared
    // counter - a delete/import/domain-switch elsewhere also stales it).
    const undoRevision = await markAddressMutation();
    toastStore.success($t('intelligence.ruleClearedAll'), undefined, async () => {
      if (!(await isUndoCurrent(undoRevision))) {
        toastStore.warning($t('toasts.undoSuperseded') as string);
        return;
      }
      await saveSiteRules(snapshot);
      await loadSiteRulesData();
    });
  } catch (error) {
    logError('Failed to clear all site rules', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

function populateMailboxRuleForm(rule: MailboxRule) {
  receiptTiming = $state.snapshot({
    oncePerDay: rule.oncePer === 'day' ? true : undefined,
    activeWindow: rule.activeWindow,
    maxPerHour: rule.maxPerHour,
    cooldownMinutes: rule.cooldownMinutes,
  });
  ruleFormError = '';
  newRuleField = rule.field;
  newRuleTrigger = rule.trigger ?? 'mail.received';
  readDelayMinutes = rule.readDelayMinutes;
  savedSearchId = rule.savedSearchId ?? '';
  threshold = rule.threshold;
  activityType = rule.activityType ?? 'email_received';
  oncePer = rule.oncePer ?? '';
  stopAfterRun = rule.disableAfterRun === true;
  snoozeMinutes = rule.snoozeAfterMinutes;
  nextRuleId = rule.nextRuleId ?? '';
  scheduledReport = rule.scheduledReport === true;
  scheduledSummary = rule.scheduledSummary === true;
  digestMinutes = rule.digestMinutes;
  weeklyDigest = !!rule.digestWeekly;
  digestWeekday = String(rule.digestWeekly?.utcWeekday ?? 1);
  digestUtcTime = rule.digestWeekly?.utcTime ?? '09:00';
  exportFolder = rule.exportFolder ?? '';
  openSavedSearchId = rule.openSavedSearchId ?? '';
  actionGuards = $state.snapshot(rule.actionGuards ?? {});
  effectOrder = [...(rule.effectOrder ?? [])];
  stopOnError = rule.stopOnError === true;
  guardAction = 'label';
  scheduledBackup = rule.scheduledBackup === true;
  scheduledCleanup = rule.scheduledCleanup;
  scheduledPromoCleanup = rule.scheduledPromoCleanup;
  scheduledBinCleanup = rule.scheduledBinCleanup;
  binCleanupConfirmed = false;
  inboxProfileNickname = rule.inboxProfile?.nickname ?? '';
  inboxProfileLabel = rule.inboxProfile?.addressLabel?.text ?? '';
  inboxProfileLabelColor = rule.inboxProfile?.addressLabel?.color ?? '#6750a4';
  inboxProfilePinned =
    rule.inboxProfile?.pinned === undefined ? '' : rule.inboxProfile.pinned ? 'on' : 'off';
  messageState = rule.messageState ?? '';
  readState = rule.readState ?? '';
  starred = rule.starred ?? '';
  conditionTree = rule.conditionTree
    ? structuredClone($state.snapshot(rule.conditionTree))
    : undefined;
  maxPerHour = rule.maxPerHour;
  cooldownMinutes = rule.cooldownMinutes;
  labelExpiryDays = rule.labelExpiryDays;
  scheduleAddress = rule.schedule?.addressId ?? '';
  reportFailuresOnly = rule.schedule?.failuresOnly === true;
  retireAfterDays = rule.schedule?.retireAfterDays;
  inactivityDays = rule.schedule?.inactivity?.days;
  inactivityTag = rule.schedule?.inactivity?.tag ?? '';
  inactivityAllTagged = rule.schedule?.inactivity?.allTagged === true;
  scheduleTime = rule.schedule?.utcTime ?? '09:00';
  scheduleWeekday =
    rule.schedule?.utcMonthDay !== undefined
      ? 'monthly'
      : (rule.schedule?.utcWeekday?.toString() ?? '');
  scheduleMonthDay = rule.schedule?.utcMonthDay ?? 1;
  windowStart = rule.activeWindow?.from ?? '';
  windowLocal = rule.activeWindow?.tz === 'local';
  windowDays = [...(rule.activeWindow?.days ?? [])];
  windowStartsOn = rule.activeWindow?.startsOn ?? '';
  windowEndsOn = rule.activeWindow?.endsOn ?? '';
  windowEnd = rule.activeWindow?.until ?? '';
  workflowId = rule.workflowId ?? '';
  addressTag = rule.addressTag ?? '';
  addressTagOperation = rule.addressTagOperation ?? '';
  newRuleContains = rule.contains;
  matchAnyTerm = rule.matchAnyTerm === true;
  newRuleRecipient = rule.recipientAllowlist?.join(', ') ?? '';
  newRuleAllowlist = rule.senderAllowlist?.join(', ') ?? '';
  newRuleLabel = rule.label ?? '';
  newRuleAdditionalLabels = [...(rule.additionalLabels ?? [])];
  replacesLabel = rule.replacesLabel ?? '';
  newRuleLabelOperation = rule.labelOperation ?? '';
  newRuleLabelColorTouched = false;
  newRuleArchiveInboxDays = rule.autoArchiveDays ?? 0;
  const notification = notificationPreference(rule);
  newRuleNotification = notification.mode;
  newRuleSound = notification.silent ? 'silent' : 'inherit';
  newRuleGrouping = notification.separate ? 'separate' : 'inherit';
  newRuleAutoCopyOtp = rule.autoCopyOtp === true;
  verificationSite = rule.openVerificationSite ?? '';
  conditions = (rule.conditions ?? []).map((condition) => ({ ...condition }));
  anyConditions = rule.conditionJoin === 'any';
  messageType = rule.messageType ?? '';
  continueMatching = rule.continueMatching === true;
  verificationCleanup = rule.verificationCleanup ?? '';
  newRuleForwardTo = rule.forwardTo ?? '';
  forwardTemplate = rule.forwardTemplate ?? '';
  workspaceNoteHost = rule.workspaceNote?.host ?? '';
  workspaceNoteTemplate = rule.workspaceNote?.template ?? '';
  activityText = rule.activityText ?? '';
  toastText = rule.toastText ?? '';
  toastWarning = rule.toastMode === 'warning';
  newRuleRecipientError = '';
  newRuleAllowlistError = '';
}

function editMailboxRule(rule: MailboxRule) {
  editingMailboxRuleId = rule.id;
  populateMailboxRuleForm(rule);
  mailboxRuleDialogOpen = true;
}

function duplicateMailboxRule(rule: MailboxRule) {
  // Copy the rule's values into a fresh add (no id → upsert creates a new rule).
  editingMailboxRuleId = null;
  populateMailboxRuleForm(rule);
  mailboxRuleDialogOpen = true;
}

function populateSiteRuleForm(rule: SiteRuleRow) {
  ruleFormError = '';
  newRuleDomain = rule.domainPattern;
  newRuleIncludeSubdomains = rule.includeSubdomains !== false;
  newRuleMatchRoot = rule.matchRootDomain === true;
  newRuleIdentityId = rule.identityId ?? '';
  newRuleProviderId = rule.providerId ?? '';
  newRuleArchiveDays = rule.autoArchiveDays ?? 0;
  siteOtp = rule.otpAutofill ?? '';
  siteScanning = rule.formScanning ?? '';
  siteAutofill = rule.autofill ?? '';
  siteBlocklist = rule.blocklist ?? '';
  siteWorkflowId = rule.workflowId ?? '';
  siteWorkflowTrigger = rule.workflowTrigger ?? 'site.visited';
  showSiteIdentity = !!rule.identityOverrides;
  siteFirstNames = rule.identityOverrides?.firstNames ?? '';
  siteLastNames = rule.identityOverrides?.lastNames ?? '';
  siteUsername = rule.identityOverrides?.username ?? '';
  siteNotifications = rule.notifications ?? '';
  siteReuse = rule.addressReuse ?? '';
  siteReuseAfterSignup = rule.addressReuseAfterSignup === true;
  siteManualSubmit = rule.manualSubmitAfterLogin === true;
  siteContinue = rule.continueMatching === true;
  siteConditionTree = $state.snapshot(rule.conditionTree);
  siteActionGuards = $state.snapshot(rule.actionGuards ?? {});
  siteTiming = $state.snapshot(rule.executionTiming ?? {});
}

function editSiteRule(rule: SiteRuleRow) {
  editingSiteRuleId = rule.id;
  populateSiteRuleForm(rule);
  siteRuleDialogOpen = true;
}

function duplicateSiteRule(rule: SiteRuleRow) {
  // Copy the rule's values into a fresh add (no id → upsert creates a new rule).
  editingSiteRuleId = null;
  populateSiteRuleForm(rule);
  siteRuleDialogOpen = true;
}
</script>

{#snippet editSiteCondition(leaf: SiteMatchCondition, change: (leaf: SiteMatchCondition) => void)}
  <Dropdown
    label={$t('automation.ruleField')}
    value={leaf.field}
    options={siteMatchFields}
    zIndex={PORTAL_Z.dialogMenu}
    onchange={(field) => change({ ...leaf, field: field as SiteMatchCondition['field'] })}
  />
  <InputField
    label={$t('automation.conditionValue')}
    value={leaf.text}
    maxlength={253}
    oninput={(event) => change({ ...leaf, text: event.currentTarget.value })}
  />
{/snippet}

{#snippet editSiteGuard(leaf: SiteActionCondition, change: (leaf: SiteActionCondition) => void)}
  {#if typeof leaf === 'string'}
    <InputField
      label={$t('intelligence.ruleDomainLabel')}
      value={leaf}
      maxlength={253}
      oninput={(event) => change(event.currentTarget.value)}
    />
  {:else}
    {@render editSiteCondition(leaf, change)}
  {/if}
{/snippet}

<div
  bind:this={ruleListRoot}
  class="scroll-frame flex flex-col h-full min-h-0 bg-md-surface text-md-on-surface"
>
  <!-- Tabs: Mailbox rules / Site rules - pill style like AddressesView/OrganizeView -->
  <div class="scroll-edge shrink-0 {$sidebarTabsVisible && !manager ? '' : 'pt-3 pb-1'}">
    <Tabs
      idPrefix={tabsIdPrefix}
      ariaLabel={$t('nav.automation')}
      tabs={[
        {
          id: 'mailbox',
          label: $t('automation.mailboxRulesTitle'),
          icon: 'mail',
          badge: mailboxRules.length,
        },
        {
          id: 'sites',
          label: $t('intelligence.rulesTitle'),
          icon: 'globe',
          badge: siteRules.length,
        },
      ]}
      bind:activeTab={activeTabId}
      variant="pill"
      fullWidth
      showInSidebar={!manager}
      sidebarView="automation"
      onchange={(id) => {
        focusedRuleId = null;
        if (id === 'mailbox' || id === 'sites') void persistActiveTab(id);
      }}
    />
  </div>

  <!-- Search / filter the active tab's rules - reusable search bar -->
  <div class="shrink-0 relative {PORTAL_Z_CLASS.chrome}">
    <SearchFilterHeader
      scope="automation"
      bind:value={ruleSearch}
      placeholder={$t('automation.searchRules')}
      ariaLabel={$t('automation.searchRules')}
      settingsStyle={true}
      showSlashButton
      shortcuts={ruleSearchShortcuts}
      paddingClass="p-0"
      filteredCount={visibleRuleCounts.matched}
      totalCount={visibleRuleCounts.total}
      onChange={(v) => (ruleSearch = v)}
    >
      {#snippet extraActions()}
        <Btn
          variant="tonal"
          label={$t('accountWorkspace.workflows')}
          onclick={() => {
            workflowsOpen = true;
          }}
        />
        <FloatingAction
          icon="add"
          labelKey={activeTabId === 'mailbox' ? 'automation.ruleAdd' : 'intelligence.ruleAdd'}
          onclick={openRuleDialogForActiveTab}
        />
      {/snippet}
    </SearchFilterHeader>
    <details class="rounded-lg p-2">
      <summary class="ui-label cursor-pointer">{$t('automation.quietHours')}</summary>
      <div class="rule-field-grid">
        <InputField
          label={$t('automation.ruleWindowStart')}
          placeholder={$t('automation.scheduleTimePlaceholder')}
          bind:value={quietFrom}
        />
        <InputField
          label={$t('automation.ruleWindowEnd')}
          placeholder={$t('automation.scheduleTimePlaceholder')}
          bind:value={quietUntil}
        />
      </div>
      <Btn
        disabled={savingQuietHours}
        onclick={(event) => {
          event.stopPropagation();
          void saveQuietHours();
        }}
      >
        {$t('common.save')}
      </Btn>
    </details>
    <details class="rounded-lg p-2">
      <summary class="ui-label cursor-pointer">{$t('automation.quotaProtection')}</summary>
      <InputField
        type="number"
        min={1}
        max={1000000}
        step={1}
        label={$t('automation.quotaThreshold')}
        bind:value={quotaThreshold}
      />
      <Btn
        disabled={savingQuota}
        onclick={(event) => {
          event.stopPropagation();
          void saveQuotaProtection();
        }}
      >
        {$t('common.save')}
      </Btn>
    </details>
    {#if ruleReports.length}
      <details class="rounded-lg p-2">
        <summary class="ui-label cursor-pointer">{$t('automation.ruleReports')}</summary>
        <ul class="space-y-2">
          {#each [...ruleReports]
            .reverse()
            .slice(0, 10) as report (JSON.stringify([report.ruleId, report.slot]))}
            <li class="ui-support break-words">
              {report.name} · {formatFullDateTime(report.slot)} · {pluralMessage(
                $t,
                {
                  oneKey: 'automation.rulePreviewCount',
                  otherKey: 'automation.rulePreviewCountPlural',
                },
                report.count
              )}
              {#if report.ruleFailures?.length}
                <ul class="ps-3">
                  {#each report.ruleFailures as failure (failure.ruleId)}
                    <li>
                      {failure.name} · {$t('automation.runActionsFailed')}
                      {failure.failedActions}
                    </li>
                  {/each}
                </ul>
              {:else if report.failedActionsToDate}
                · {$t('automation.runActionsFailed')} {report.failedActionsToDate}
              {/if}
            </li>
          {/each}
        </ul>
      </details>
    {/if}
    {#each workflowReviews as review (review.id)}
      {@const workflow = workflows.find(({ id }) => id === review.workflowId)}
      {@const rule = (review.site ? siteRules : mailboxRules).find(
        ({ id }) => id === review.ruleId
      )}
      {#if workflow && (review.addressRule ? workflow.updatedAt === review.addressRule.workflowRevision : rule?.enabled && rule.updatedAt === review.ruleUpdatedAt && rule.workflowId === workflow.id && (!review.site || (workflow.domain === review.site.host && workflow.updatedAt === review.site.workflowRevision)) && (!review.receipt || workflow.updatedAt === review.receipt.workflowRevision))}
        <div class="flex flex-wrap items-center gap-2">
          <span class="ui-label">{workflow.name}</span>
          <Btn
            variant="tonal"
            onclick={(event) => {
              event.stopPropagation();
              void openReview(review.id, workflow.id);
            }}>{$t('automation.reviewWorkflow')}</Btn
          >
          <Btn
            variant="ghost"
            onclick={(event) => {
              event.stopPropagation();
              void dismissReview(review.id);
            }}
          >
            {$t('offline.dismiss')}
          </Btn>
        </div>
      {/if}
    {/each}
    {#if (activeTabId === 'mailbox' ? mailboxRules : siteRules).length > 0}
      <p class="text-xs text-md-on-surface-variant mt-1">{$t('automation.ruleShortcutsHint')}</p>
    {/if}
  </div>

  <div
    id="{tabsIdPrefix}-panel-{activeTabId}"
    class="scroll-body scroll-body-framed flex-1 min-h-0 overflow-y-auto py-3 pb-24"
    role="tabpanel"
    aria-labelledby="{tabsIdPrefix}-tab-{activeTabId}"
    tabindex="0"
  >
    {#if activeTabId === 'mailbox'}
      <!-- Mailbox rules -->
      {#if mailboxRules.length === 0}
        <EmptyState
          icon="threads"
          title={$t('automation.ruleEmpty')}
          description={$t('automation.mailboxRulesHint')}
          fillParent
        />
      {:else}
        <div
          class="rounded-xl border border-md-outline-variant/20 bg-md-surface-container-low px-3 py-2.5 space-y-2"
        >
          <div class="flex items-center justify-between gap-2">
            {#if mailboxRulesCollapsed}
              <p class="text-xs text-md-on-surface-variant">
                {$t('automation.mailboxRulesTitle')} · {mailboxRules.length}
              </p>
            {:else}
              <p class="text-xs text-md-on-surface-variant">{$t('automation.rulePriorityHint')}</p>
            {/if}
            <div
              class="flex flex-nowrap items-center gap-2 shrink-0"
              use:responsiveButtonLayout
              data-action-tier="XS"
            >
              <button
                type="button"
                class="md-action h-8 flex items-center justify-center rounded-full text-md-on-surface-variant transition-colors"
                aria-label={mailboxRulesCollapsed ? $t('common.expand') : $t('common.collapse')}
                title={mailboxRulesCollapsed ? $t('common.expand') : $t('common.collapse')}
                aria-expanded={!mailboxRulesCollapsed}
                onclick={toggleMailboxRulesCollapsed}
              >
                <Icon
                  name="chevronRight"
                  class="w-4 h-4 rtl-flip transition-transform {mailboxRulesCollapsed
                    ? ''
                    : 'rotate-90'}"
                />
              </button>
              <button
                type="button"
                class="h-8 font-semibold text-md-error/80 hover:text-md-error transition-colors"
                onclick={() => (deleteConfirm = { kind: 'mailboxAll', count: mailboxRules.length })}
              >
                {$t('automation.ruleClearAll')}
              </button>
            </div>
          </div>
          {#if !mailboxRulesCollapsed}
            {#if filteredMailboxRules.length === 0}
              <p
                class="ui-support text-md-on-surface-variant text-center py-6"
                transition:slide={{
                  duration: motionPreference.enabled ? 0 : 180,
                  easing: cubicOut,
                }}
              >
                {$t('automation.ruleNoMatch')}
              </p>
            {:else}
              <div
                class="space-y-1.5"
                transition:slide={{
                  duration: motionPreference.enabled ? 0 : 180,
                  easing: cubicOut,
                }}
              >
                {#each filteredMailboxRules as rule (rule.id)}
                  {@const fullIdx = mailboxRules.indexOf(rule)}
                  <div
                    use:horizontalRowScroll={{
                      delete: () => {
                        deleteConfirm = { kind: 'mailbox', id: rule.id, name: rule.name };
                      },
                    }}
                    id={`rule-row-${rule.id}`}
                    role="button"
                    tabindex="0"
                    class="flex items-start gap-2 rounded-lg bg-md-surface/70 px-2 py-1.5 border border-md-outline-variant/20 cursor-default focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2 {rowSurface(
                      { active: focusedRuleId === rule.id }
                    )}"
                    onfocus={() => (focusedRuleId = rule.id)}
                    onclick={() => (focusedRuleId = rule.id)}
                    aria-keyshortcuts={rule.enabled && (rule.label || rule.autoArchiveDays)
                      ? 'Space R'
                      : 'Space'}
                    onkeydown={(event) => {
                      if (event.target !== event.currentTarget || event.key !== ' ') return;
                      event.preventDefault();
                      event.stopPropagation();
                      if (!event.repeat) void toggleMailboxRule(rule.id, !rule.enabled);
                    }}
                  >
                    <label class="flex items-center pt-0.5 cursor-pointer shrink-0">
                      <Checkbox
                        checked={rule.enabled}
                        onchange={(e) =>
                          void toggleMailboxRule(rule.id, e.currentTarget.checked, e.currentTarget)}
                      />
                    </label>
                    <div class="flex flex-col items-center shrink-0 gap-0.5 pt-0.5">
                      <button
                        type="button"
                        class="md-action h-8 w-8 flex items-center justify-center rounded-full disabled:opacity-30 disabled:cursor-default text-md-on-surface-variant"
                        onclick={() => void moveMailboxRule(rule.id, -1)}
                        disabled={fullIdx === 0}
                        aria-label={$t('automation.ruleMoveUp')}
                        title={$t('automation.ruleMoveUp')}
                      >
                        <Icon name="chevronUp" class="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        class="md-action h-8 w-8 flex items-center justify-center rounded-full disabled:opacity-30 disabled:cursor-default text-md-on-surface-variant"
                        onclick={() => void moveMailboxRule(rule.id, 1)}
                        disabled={fullIdx === mailboxRules.length - 1}
                        aria-label={$t('automation.ruleMoveDown')}
                        title={$t('automation.ruleMoveDown')}
                      >
                        <Icon name="chevronDown" class="w-5 h-5" />
                      </button>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="ui-row-primary text-md-on-surface truncate">
                        {#if isDeferredMailboxTrigger(rule.trigger)}{triggerOptions.find(
                            (option) => option.value === rule.trigger
                          )?.label} ·
                        {/if}{rule.contains
                          ? `${ruleFieldLabel(rule.field)} “${rule.contains}”`
                          : rule.name}
                      </div>
                      {#if ruleControls.get(rule.id)?.revision === rule.updatedAt && ruleControls.get(rule.id)?.until === null}
                        <p class="ui-support">
                          {$t(
                            ruleControls.get(rule.id)?.reason === 'budget'
                              ? 'automation.ruleStoppedBudget'
                              : 'automation.ruleStoppedAfterRun'
                          )}
                        </p>
                      {/if}
                      {#if rule.messageType || rule.conditions?.length || rule.continueMatching}
                        <div class="ui-support text-md-on-surface-variant truncate">
                          {[
                            conditionFields.find((field) => field.value === rule.messageType)
                              ?.label,
                            ...(rule.conditions ?? []).map((condition) =>
                              [
                                ruleFieldLabel(condition.field),
                                $t(
                                  condition.exclude
                                    ? 'automation.ruleException'
                                    : 'automation.ruleCondition'
                                ),
                                condition.text,
                              ].join(' ')
                            ),
                            rule.continueMatching ? $t('automation.ruleContinue') : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      {/if}
                      {#if mailboxRuleStats[rule.id]?.count}
                        <div class="text-xs text-md-primary truncate">
                          {pluralMessage(
                            $t,
                            {
                              oneKey: 'automation.ruleMatchedCount',
                              otherKey: 'automation.ruleMatchedCountPlural',
                            },
                            mailboxRuleStats[rule.id].count
                          )}
                          · {$t('automation.ruleLastMatch', {
                            values: { time: timeAgo(mailboxRuleStats[rule.id].lastMatchedAt) },
                          })}
                        </div>
                      {/if}
                      {#if mailboxRuleStats[rule.id]?.failedActions}
                        <div class="ui-support text-md-error">
                          {pluralMessage(
                            $t,
                            {
                              oneKey: 'automation.ruleFailedActions',
                              otherKey: 'automation.ruleFailedActionsPlural',
                            },
                            mailboxRuleStats[rule.id].failedActions ?? 0
                          )}
                        </div>
                      {/if}
                      {#if mailboxRuleStats[rule.id]?.lastEffect}
                        {@const effect = mailboxRuleStats[rule.id].lastEffect}
                        {#if effect && EFFECT_LABEL_KEYS[effect.kind]}
                          <div class="ui-support text-md-on-surface-variant">
                            {$t(
                              effect.outcome === 'failed'
                                ? 'automation.lastEffectFailed'
                                : effect.outcome === 'skipped'
                                  ? 'automation.lastEffectSkipped'
                                  : 'automation.lastEffectCompleted',
                              {
                                values: { action: $t(EFFECT_LABEL_KEYS[effect.kind]) },
                              }
                            )}
                            {#if effect.outcome !== 'skipped' && Number.isFinite(effect.durationMs)}
                              · {formatMilliseconds(effect.durationMs)}
                            {/if}
                          </div>
                        {/if}
                      {/if}
                      {#if mailboxRuleStats[rule.id]?.lastSucceeded?.length}
                        <div class="ui-support text-md-on-surface-variant">
                          {$t('automation.ruleSucceededActions', {
                            values: {
                              actions: (mailboxRuleStats[rule.id].lastSucceeded ?? [])
                                .map(completedActionLabel)
                                .join(' · '),
                            },
                          })}
                        </div>
                      {/if}
                      <RuleRunStats
                        summary={recentRuleRuns.get(ruleRunKey('mailbox', rule.id, rule.updatedAt))}
                      />
                      <div class="text-xs text-md-on-surface/50 truncate">
                        {#if rule.recipientAllowlist?.length}
                          {$t('automation.ruleRecipientApplied', {
                            values: { list: rule.recipientAllowlist.join(', ') },
                          })}
                        {/if}
                        {#if rule.senderAllowlist?.length}
                          {#if rule.recipientAllowlist?.length}
                            ·
                          {/if}
                          {$t('automation.ruleAllowlistApplied', {
                            values: { list: rule.senderAllowlist.join(', ') },
                          })}
                        {/if}
                        {#if rule.label}
                          {#if rule.recipientAllowlist?.length || rule.senderAllowlist?.length}
                            ·
                          {/if}
                          <span
                            class="inline-block w-2 h-2 rounded-full me-1 align-middle shrink-0"
                            style="background-color: {labelColorFor(labelCatalog, rule.label)};"
                          ></span>
                          {$t(
                            rule.labelOperation === 'remove'
                              ? 'automation.ruleLabelRemoveApplied'
                              : 'automation.ruleLabelApplied',
                            {
                              values: {
                                label: [rule.label, ...(rule.additionalLabels ?? [])].join(', '),
                              },
                            }
                          )}
                        {/if}
                        {#if rule.autoArchiveDays}
                          {#if rule.recipientAllowlist?.length || rule.senderAllowlist?.length || rule.label}
                            ·
                          {/if}
                          {$t('automation.ruleArchiveApplied', {
                            values: { n: rule.autoArchiveDays },
                          })}
                        {/if}
                        {#if hasNotificationRuleAction(rule)}
                          {#if rule.recipientAllowlist?.length || rule.senderAllowlist?.length || rule.label || rule.autoArchiveDays}
                            ·
                          {/if}
                          {notificationSummary(rule)}
                        {/if}
                        {#if rule.autoCopyOtp}
                          {#if rule.recipientAllowlist?.length || rule.senderAllowlist?.length || rule.label || rule.autoArchiveDays || hasNotificationRuleAction(rule)}
                            ·
                          {/if}
                          {$t('automation.ruleAutoCopyOtpApplied')}
                        {/if}
                        {#if rule.forwardTo}
                          {#if rule.recipientAllowlist?.length || rule.senderAllowlist?.length || rule.label || rule.autoArchiveDays || hasNotificationRuleAction(rule) || rule.autoCopyOtp}
                            ·
                          {/if}
                          {$t('automation.ruleForwardApplied', {
                            values: { email: rule.forwardTo },
                          })}
                        {/if}
                      </div>
                    </div>
                    <div
                      class="flex flex-nowrap items-center gap-2 shrink-0"
                      use:responsiveButtonLayout
                      data-action-tier="XS"
                    >
                      {#if rule.enabled && (rule.label || rule.autoArchiveDays)}
                        {#if !isEventOnlyMailboxTrigger(rule.trigger) && !ruleIsStopped(rule, ruleControls)}<button
                            type="button"
                            class="md-action size-9 rounded-lg"
                            aria-label={$t('automation.ruleApplyStored')}
                            title={$t('automation.ruleApplyStored')}
                            onclick={(event) => {
                              event.stopPropagation();
                              void loadStoredPreview(rule.id);
                            }}><Icon name="automation" class="size-5 mx-auto" /></button
                          >{/if}
                      {/if}
                      <button
                        type="button"
                        class="h-8 flex items-center justify-center rounded-full text-md-on-surface/60 hover:text-md-primary transition-colors"
                        aria-label={$t('common.edit')}
                        title={$t('common.edit')}
                        onclick={() => editMailboxRule(rule)}
                      >
                        <Icon name="edit" class="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        class="h-8 flex items-center justify-center rounded-full text-md-on-surface/60 hover:text-md-primary transition-colors"
                        aria-label={$t('common.duplicate')}
                        title={$t('common.duplicate')}
                        onclick={() => duplicateMailboxRule(rule)}
                      >
                        <Icon name="contentCopy" class="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        class="h-8 font-semibold text-md-error"
                        onclick={() =>
                          (deleteConfirm = { kind: 'mailbox', id: rule.id, name: rule.name })}
                      >
                        {$t('common.delete')}
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      {/if}
    {:else}
      <!-- Site rules -->
      {#if siteRules.length === 0}
        <EmptyState
          icon="filter"
          title={$t('intelligence.rulesEmpty')}
          description={$t('intelligence.rulesHint')}
          fillParent
        />
      {:else}
        <div
          class="rounded-xl border border-md-outline-variant/20 bg-md-surface-container-low px-3 py-2.5 space-y-2"
        >
          <div class="flex items-center justify-between gap-2">
            {#if siteRulesCollapsed}
              <p class="text-xs text-md-on-surface-variant">
                {$t('intelligence.rulesTitle')} · {siteRules.length}
              </p>
            {:else}
              <p class="text-xs text-md-on-surface-variant">{$t('automation.rulePriorityHint')}</p>
            {/if}
            <div
              class="flex flex-nowrap items-center gap-2 shrink-0"
              use:responsiveButtonLayout
              data-action-tier="XS"
            >
              <button
                type="button"
                class="md-action h-8 flex items-center justify-center rounded-full text-md-on-surface-variant transition-colors"
                aria-label={siteRulesCollapsed ? $t('common.expand') : $t('common.collapse')}
                title={siteRulesCollapsed ? $t('common.expand') : $t('common.collapse')}
                aria-expanded={!siteRulesCollapsed}
                onclick={toggleSiteRulesCollapsed}
              >
                <Icon
                  name="chevronRight"
                  class="w-4 h-4 rtl-flip transition-transform {siteRulesCollapsed
                    ? ''
                    : 'rotate-90'}"
                />
              </button>
              <button
                type="button"
                class="h-8 font-semibold text-md-error/80 hover:text-md-error transition-colors"
                onclick={() => (deleteConfirm = { kind: 'sitesAll', count: siteRules.length })}
              >
                {$t('intelligence.ruleClearAll')}
              </button>
            </div>
          </div>
          {#if !siteRulesCollapsed}
            {#if filteredSiteRules.length === 0}
              <p
                class="ui-support text-md-on-surface-variant text-center py-6"
                transition:slide={{
                  duration: motionPreference.enabled ? 0 : 180,
                  easing: cubicOut,
                }}
              >
                {$t('intelligence.ruleNoMatch')}
              </p>
            {:else}
              <div
                class="space-y-1.5"
                transition:slide={{
                  duration: motionPreference.enabled ? 0 : 180,
                  easing: cubicOut,
                }}
              >
                {#each filteredSiteRules as rule (rule.id)}
                  {@const fullIdx = siteRules.indexOf(rule)}
                  <div
                    use:horizontalRowScroll={{
                      delete: () => {
                        deleteConfirm = { kind: 'sites', id: rule.id, name: rule.domainPattern };
                      },
                    }}
                    id={`rule-row-${rule.id}`}
                    role="button"
                    tabindex="0"
                    class="flex items-start gap-2 rounded-lg bg-md-surface/70 px-2 py-1.5 border border-md-outline-variant/20 cursor-default focus-visible:outline-2 focus-visible:outline-md-primary focus-visible:outline-offset-2 {rowSurface(
                      { active: focusedRuleId === rule.id }
                    )}"
                    onfocus={() => (focusedRuleId = rule.id)}
                    onclick={() => (focusedRuleId = rule.id)}
                    aria-keyshortcuts="Space"
                    onkeydown={(event) => {
                      if (event.target !== event.currentTarget || event.key !== ' ') return;
                      event.preventDefault();
                      event.stopPropagation();
                      if (!event.repeat) void toggleSiteRule(rule.id, !rule.enabled);
                    }}
                  >
                    <label class="flex items-center pt-0.5 cursor-pointer shrink-0">
                      <Checkbox
                        checked={rule.enabled}
                        onchange={(e) =>
                          void toggleSiteRule(rule.id, e.currentTarget.checked, e.currentTarget)}
                      />
                    </label>
                    <div class="flex flex-col items-center shrink-0 gap-0.5 pt-0.5">
                      <button
                        type="button"
                        class="md-action h-8 w-8 flex items-center justify-center rounded-full disabled:opacity-30 disabled:cursor-default text-md-on-surface-variant"
                        onclick={() => void moveSiteRule(rule.id, -1)}
                        disabled={fullIdx === 0}
                        aria-label={$t('automation.ruleMoveUp')}
                        title={$t('automation.ruleMoveUp')}
                      >
                        <Icon name="chevronUp" class="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        class="md-action h-8 w-8 flex items-center justify-center rounded-full disabled:opacity-30 disabled:cursor-default text-md-on-surface-variant"
                        onclick={() => void moveSiteRule(rule.id, 1)}
                        disabled={fullIdx === siteRules.length - 1}
                        aria-label={$t('automation.ruleMoveDown')}
                        title={$t('automation.ruleMoveDown')}
                      >
                        <Icon name="chevronDown" class="w-5 h-5" />
                      </button>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="ui-row-primary text-md-on-surface truncate">
                        {rule.domainPattern}
                      </div>
                      {#if ruleIsStopped({ id: `site:${rule.id}`, updatedAt: rule.updatedAt ?? 0 }, ruleControls)}
                        <p class="ui-support">{$t('automation.ruleStoppedBudget')}</p>
                      {/if}
                      <RuleRunStats
                        summary={recentRuleRuns.get(ruleRunKey('site', rule.id, rule.updatedAt))}
                      />
                      <div class="text-xs text-md-on-surface/50 truncate">
                        {#if rule.identityId}
                          {$t('intelligence.ruleIdentityLabel')}:
                          {ruleIdentities.find((i) => i.id === rule.identityId)?.name ||
                            rule.identityId}
                        {/if}
                        {#if rule.providerId}
                          · {$t('intelligence.ruleProviderLabel')}:
                          {ruleProviders.find((p) => p.id === rule.providerId)?.label ||
                            rule.providerId}
                        {/if}
                        {#if rule.autoArchiveDays}
                          · {$t('intelligence.ruleArchiveLabel', {
                            values: { n: rule.autoArchiveDays },
                          })}
                        {/if}
                        {#if rule.otpAutofill === 'off'}
                          · {$t('automation.siteOtp')} {$t('common.off')}
                        {:else if rule.otpAutofill === 'off-checkout'}
                          · {$t('automation.siteOtpCheckoutOff')}{/if}
                        {#if rule.formScanning === 'off'}
                          · {$t('privacy.siteFormScanning')} {$t('common.off')}{/if}
                        {#if rule.autofill === 'off'}
                          · {$t('automation.siteAutofillPolicy')} {$t('common.off')}{/if}
                        {#if rule.notifications}
                          · {$t(
                            rule.notifications === 'silence'
                              ? 'automation.ruleSilence'
                              : 'ruleNotifications.notify'
                          )}{/if}
                        {#if rule.addressReuse}
                          · {$t(
                            rule.addressReuse === 'replay'
                              ? 'automation.siteReplay'
                              : 'automation.siteGenerate'
                          )}{/if}
                        {#if rule.continueMatching}
                          · {$t('automation.ruleContinue')}{/if}
                      </div>
                    </div>
                    <div
                      class="flex flex-nowrap items-center gap-2 shrink-0"
                      use:responsiveButtonLayout
                      data-action-tier="XS"
                    >
                      <button
                        type="button"
                        class="h-8 flex items-center justify-center rounded-full text-md-on-surface/60 hover:text-md-primary transition-colors"
                        aria-label={$t('common.edit')}
                        title={$t('common.edit')}
                        onclick={() => editSiteRule(rule)}
                      >
                        <Icon name="edit" class="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        class="h-8 flex items-center justify-center rounded-full text-md-on-surface/60 hover:text-md-primary transition-colors"
                        aria-label={$t('common.duplicate')}
                        title={$t('common.duplicate')}
                        onclick={() => duplicateSiteRule(rule)}
                      >
                        <Icon name="contentCopy" class="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        class="h-8 font-semibold text-md-error"
                        onclick={() =>
                          (deleteConfirm = {
                            kind: 'sites',
                            id: rule.id,
                            name: rule.domainPattern,
                          })}
                      >
                        {$t('common.delete')}
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      {/if}
    {/if}
  </div>

  <!-- Add mailbox rule dialog -->
  {#if storedPreview}
    {@const preview = storedPreview}
    <ModalDialog
      open
      managementStep
      busy={() => runningRule}
      title={$t('automation.ruleApplyStored')}
      onClose={() => {
        if (!runningRule) storedPreview = null;
      }}
    >
      {#snippet children()}
        <div class="dialog-content-stack">
          <p>
            {pluralMessage(
              $t,
              {
                oneKey: 'automation.rulePreviewCount',
                otherKey: 'automation.rulePreviewCountPlural',
              },
              preview.matches.size
            )}
          </p>
          {#each [...preview.matches.entries()].slice(0, 5) as [key, item] (key)}
            <div class="min-w-0 ui-support">
              <p class="truncate">
                {item.subject || $t('notifications.noSubject')} · {item.address}
              </p>
              {#if preview.labelDiff.get(key)}
                {@const diff = preview.labelDiff.get(key)!}
                <p class="break-words">
                  {diff.before.join(', ') || $t('automation.previewNoLabels')} → {diff.after.join(
                    ', '
                  ) || $t('automation.previewNoLabels')}
                </p>
              {/if}
            </div>
          {/each}
          {#if preview.rule.label}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={runLabel} disabled={!preview.labelChanges.size} />{$t(
                preview.rule.labelOperation === 'remove'
                  ? 'automation.ruleLabelRemoveApplied'
                  : 'automation.ruleLabelApplied',
                {
                  values: {
                    label: [preview.rule.label, ...(preview.rule.additionalLabels ?? [])].join(
                      ', '
                    ),
                  },
                }
              )}</label
            >
            <p class="ui-support">
              {$t('automation.ruleLabelChangeCount', { values: { n: preview.labelChanges.size } })}
            </p>
          {/if}
          {#if preview.rule.autoArchiveDays}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={runArchive} disabled={!preview.archiveTargets.length} />{$t(
                'automation.ruleArchiveApplied',
                { values: { n: preview.rule.autoArchiveDays } }
              )}</label
            >
            <ul class="ui-support">
              {#each preview.archiveTargets as address (address.id)}
                <li class="break-all" dir="auto">
                  {address.address} · {formatFullDateTime(address.deadline)}
                </li>
              {/each}
            </ul>
          {/if}
          {@render previewEventActions(preview.rule)}
        </div>
      {/snippet}
      {#snippet footer()}
        <Btn
          variant="ghost"
          disabled={runningRule}
          onclick={() => {
            storedPreview = null;
          }}>{$t('common.cancel')}</Btn
        >
        <Btn
          variant="primary"
          disabled={runningRule || !preview.matches.size || (!runLabel && !runArchive)}
          onclick={() => void applyStoredPreview()}>{$t('common.apply')}</Btn
        >
      {/snippet}
    </ModalDialog>
  {/if}
  <ModalDialog
    managementStep
    busy={() => savingRule}
    draft={() => [
      newRuleField,
      newRuleTrigger,
      readDelayMinutes,
      conditionTree,
      deferredActions,
      newRuleContains,
      matchAnyTerm,
      conditions,
      anyConditions,
      messageType,
      continueMatching,
      verificationCleanup,
      newRuleRecipient,
      newRuleAllowlist,
      newRuleLabel,
      newRuleLabelOperation,
      newRuleLabelColorTouched ? newRuleLabelColor : null,
      newRuleArchiveInboxDays,
      notificationForm,
      verificationSite,
      newRuleAutoCopyOtp,
      newRuleForwardTo,
      forwardTemplate,
      workspaceNoteHost,
      workspaceNoteTemplate,
      activityText,
      toastText,
      toastWarning,
    ]}
    open={mailboxRuleDialogOpen}
    title={editingMailboxRuleId ? $t('common.edit') : $t('automation.mailboxRulesTitle')}
    subtitle={$t('automation.mailboxRulesHint')}
    maxWidth="xl"
    onClose={() => {
      mailboxRuleDialogOpen = false;
      batchOpen = false;
      editingMailboxRuleId = null;
    }}
  >
    {#snippet children()}
      <div class="dialog-content-stack">
        {#if !editingMailboxRuleId}
          <Btn
            variant="secondary"
            aria-expanded={batchOpen}
            onclick={(event) => {
              event.stopPropagation();
              batchOpen = !batchOpen;
            }}
          >
            {$t('automation.scheduleAddresses')}
          </Btn>
          {#if batchOpen}
            <AutomationActionDialog
              inline
              target={{ kind: 'schedule' }}
              onClose={() => {
                batchOpen = false;
              }}
            />
          {/if}
        {/if}
        <Dropdown
          label={$t('automation.ruleTrigger')}
          bind:value={newRuleTrigger}
          onchange={(trigger) => {
            if (trigger === 'mail.deleted') newRuleLabelOperation = 'remove';
            if (trigger !== 'otp.filled' && newRuleField === 'verificationFormType') {
              newRuleField = 'sender';
              newRuleContains = '';
            }
            if (trigger !== 'mail.received') {
              for (const child of conditionTree?.children ?? [])
                if ('kind' in child && child.kind === 'metric') child.recordedMatches = undefined;
            }
          }}
          zIndex={PORTAL_Z.dialogMenu}
          options={triggerOptions}
        />
        {#if newRuleTrigger === 'savedSearch.matched'}
          <Dropdown
            label={$t('automation.triggerSavedSearch')}
            bind:value={savedSearchId}
            options={savedSearches}
            zIndex={PORTAL_Z.dialogMenu}
          />
        {:else if newRuleTrigger === 'counter.threshold' || newRuleTrigger === 'activity.threshold'}
          {#if newRuleTrigger === 'activity.threshold'}
            <Dropdown
              label={$t('automation.thresholdActivityType')}
              bind:value={activityType}
              zIndex={PORTAL_Z.dialogMenu}
              options={[
                { value: 'email_received', label: $t('automation.ruleTriggerReceived') },
                { value: 'otp_detected', label: $t('automation.ruleTriggerOtpDetected') },
                { value: 'address_created', label: $t('automation.addressRuleCreated') },
                { value: 'auto_extend', label: $t('automation.addressRuleRenewed') },
              ]}
            />
          {/if}
          <InputField
            type="number"
            min="2"
            max="100"
            bind:value={threshold}
            label={$t('automation.triggerThresholdHelp')}
          />
        {/if}
        {#if schedule}
          {#if !schedule.inactivity?.allTagged}
            <Dropdown
              label={$t('automation.scheduleInbox')}
              bind:value={scheduleAddress}
              zIndex={PORTAL_Z.dialogMenu}
              options={scheduleAddresses}
            />
          {/if}
          <InputField
            type="text"
            placeholder={$t('automation.scheduleTimePlaceholder')}
            label={$t('automation.scheduleUtcTime')}
            bind:value={scheduleTime}
          />
          <Dropdown
            label={$t('automation.scheduleFrequency')}
            bind:value={scheduleWeekday}
            options={weekdays}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {#if scheduleWeekday === 'monthly'}
            <InputField
              type="number"
              min="1"
              max="31"
              label={$t('automation.scheduleMonthDay')}
              bind:value={scheduleMonthDay}
            />
          {/if}
        {/if}
        {#if !isAggregateReview}
          <div class="rule-field-grid">
            <Dropdown
              class="min-w-0"
              label={$t('automation.ruleField')}
              size="sm"
              variant="outlined"
              ariaLabel={$t('automation.ruleField')}
              bind:value={newRuleField}
              options={mailboxFieldOptions}
              zIndex={PORTAL_Z.dialogMenu}
            />
            {#if newRuleField === 'verificationFormType'}
              <Dropdown
                label={$t('automation.conditionValue')}
                bind:value={newRuleContains}
                options={verificationFormChoices}
                zIndex={PORTAL_Z.dialogMenu}
              />
            {:else}
              <InputField
                type="text"
                label={$t(matchAnyTerm ? 'automation.matchAnyTerms' : 'automation.ruleMatchText')}
                placeholder={$t('automation.ruleContainsPlaceholder')}
                bind:value={newRuleContains}
              />
              <label class="flex items-center gap-2 ui-label"
                ><Checkbox bind:checked={matchAnyTerm} />{$t('automation.useMultipleTerms')}</label
              >
            {/if}
            <Dropdown
              label={$t('automation.ruleMessageType')}
              bind:value={messageType}
              options={conditionFields}
              zIndex={PORTAL_Z.dialogMenu}
            />
            <InputField
              type="text"
              label={$t('automation.ruleRecipients')}
              placeholder={$t('automation.ruleRecipientPlaceholder')}
              bind:value={newRuleRecipient}
              error={newRuleRecipientError}
              oninput={() => {
                newRuleRecipientError = '';
              }}
            />
          </div>
          {#if conditions.filter((condition) => !condition.exclude).length > 1}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={anyConditions} />{$t(
                'automation.ruleAnyAdditionalCondition'
              )}</label
            >
          {/if}
          {#each conditions as condition, index (condition)}
            <div class="rule-field-grid">
              <Dropdown
                label={$t('automation.ruleField')}
                bind:value={condition.field}
                options={mailboxFieldOptions}
                zIndex={PORTAL_Z.dialogMenu}
              />
              {@render conditionOperator(condition)}
              {#if mailboxOperatorNeedsText(condition.operator)}<InputField
                  label={$t(
                    condition.exclude ? 'automation.ruleException' : 'automation.ruleCondition'
                  )}
                  bind:value={condition.text}
                  maxlength={200}
                />{/if}
              <Btn
                variant="ghost"
                onclick={() => {
                  conditions = conditions.filter((_, i) => i !== index);
                }}>{$t('common.remove')}</Btn
              >
            </div>
          {/each}
          {#if conditions.length < 8}
            <div class="flex flex-wrap gap-2">
              <Btn
                variant="outline"
                onclick={() => {
                  conditions.push({ field: 'subject', text: '' });
                }}>{$t('automation.ruleAddCondition')}</Btn
              >
              <Btn
                variant="outline"
                onclick={() => {
                  conditions.push({ field: 'subject', text: '', exclude: true });
                }}>{$t('automation.ruleAddException')}</Btn
              >
            </div>
          {/if}
          {#if conditionTree}
            {@render conditionGroup(conditionTree, 1)}
            <Btn
              variant="ghost"
              onclick={(event) => {
                event.stopPropagation();
                conditionTree = undefined;
              }}
            >
              {$t('automation.removeConditionGroup')}
            </Btn>
          {:else}
            <Btn
              variant="outline"
              onclick={(event) => {
                event.stopPropagation();
                conditionTree = { join: 'all', children: [{ field: 'subject', text: '' }] };
              }}
            >
              {$t('automation.addConditionGroup')}
            </Btn>
          {/if}
        {:else}
          <InputField
            label={$t('automation.ruleRecipients')}
            placeholder={$t('automation.ruleRecipientPlaceholder')}
            bind:value={newRuleRecipient}
            error={newRuleRecipientError}
          />
        {/if}
        <label class="flex items-center gap-2 ui-label"
          ><Checkbox bind:checked={continueMatching} />{$t('automation.ruleContinue')}</label
        >
        <div class="rule-field-grid">
          <InputField
            type="text"
            label={$t('automation.ruleAllowedSenders')}
            placeholder={$t('automation.ruleAllowlistPlaceholder')}
            bind:value={newRuleAllowlist}
            error={newRuleAllowlistError}
            oninput={() => {
              newRuleAllowlistError = '';
            }}
          />
          <input
            bind:this={senderListInput}
            type="file"
            accept=".json,application/json"
            hidden
            onchange={(event) => void importSenderList(event.currentTarget)}
          />
          <Btn
            type="button"
            variant="outline"
            onclick={(event) => {
              event.stopPropagation();
              senderListInput.click();
            }}>{$t('automation.importSenderListFile')}</Btn
          >
          {#if canForwardDraft}
            <InputField
              type="email"
              label={$t('automation.ruleForwardTo')}
              placeholder={$t('automation.ruleForwardToPlaceholder')}
              bind:value={newRuleForwardTo}
            />
            {#if newRuleForwardTo.trim()}
              <InputField
                label={$t('automation.forwardTemplate')}
                bind:value={forwardTemplate}
                maxlength={500}
              />
              <p class="rule-grid-full ui-support">
                {$t('automation.forwardTemplateHint', {
                  values: { sender: '{sender}', subject: '{subject}', date: '{date}' },
                })}
              </p>
            {/if}
          {/if}
        </div>
        <div class="dialog-content-stack">
          {#if !isPurgeRule}
            <Dropdown
              label={$t('automation.ruleLabelAction')}
              bind:value={newRuleLabelOperation}
              zIndex={PORTAL_Z.dialogMenu}
              options={[
                ...(newRuleTrigger === 'mail.deleted'
                  ? []
                  : [{ value: '', label: $t('automation.ruleLabelAdd') }]),
                { value: 'remove', label: $t('automation.ruleLabelRemove') },
              ]}
            />
            {#if newRuleLabel.trim() && newRuleLabelOperation !== 'remove'}
              <input
                type="color"
                class="w-7 h-7 rounded-lg cursor-pointer border-0 p-0.5 bg-transparent shrink-0"
                bind:value={newRuleLabelColor}
                oninput={() => {
                  newRuleLabelColorTouched = true;
                }}
                aria-label={$t('automation.ruleLabelColor')}
                title={$t('automation.ruleLabelColor')}
              />
            {/if}
            <InputField
              type="text"
              label={$t('automation.ruleLabelPlaceholder')}
              bind:value={newRuleLabel}
            />
            {#if newRuleLabel.trim()}
              {#each newRuleAdditionalLabels as _, index}
                <div class="flex min-w-0 items-end gap-2">
                  <InputField
                    class="min-w-0 flex-1"
                    label={$t('automation.ruleAdditionalLabel')}
                    maxlength={64}
                    bind:value={newRuleAdditionalLabels[index]}
                  />
                  <Btn
                    variant="ghost"
                    onclick={(event) => {
                      event.stopPropagation();
                      newRuleAdditionalLabels = newRuleAdditionalLabels.filter(
                        (_, itemIndex) => itemIndex !== index
                      );
                    }}>{$t('common.remove')}</Btn
                  >
                </div>
              {/each}
              {#if newRuleAdditionalLabels.length < 7}
                <Btn
                  variant="ghost"
                  onclick={(event) => {
                    event.stopPropagation();
                    newRuleAdditionalLabels = [...newRuleAdditionalLabels, ''];
                  }}>{$t('automation.ruleAddAnotherLabel')}</Btn
                >
              {/if}
            {/if}
            {#if !newRuleLabelOperation && newRuleLabel.trim() && newRuleTrigger !== 'mail.deleted'}<InputField
                label={$t('automation.actionReplaceLabel')}
                bind:value={replacesLabel}
                maxlength={64}
              />{/if}
          {/if}
          {#if isReadRule}
            {#if isDeferredRule}
              {#if newRuleTrigger === 'otp.detected'}
                <InputField
                  label={$t('automation.openVerificationSite')}
                  bind:value={verificationSite}
                  maxlength={512}
                />
                <label class="flex items-center gap-2 ui-label"
                  ><Checkbox bind:checked={newRuleAutoCopyOtp} />{$t(
                    'automation.ruleAutoCopyOtp'
                  )}</label
                >
                <Dropdown
                  label={$t('ruleNotifications.mode')}
                  bind:value={newRuleNotification}
                  zIndex={PORTAL_Z.dialogMenu}
                  options={[
                    { value: 'inherit', label: $t('ruleNotifications.inherit') },
                    { value: 'notify', label: $t('ruleNotifications.notify') },
                    { value: 'silence', label: $t('automation.ruleSilence') },
                  ]}
                />
                {#if newRuleNotification === 'notify'}
                  <label class="flex items-center gap-2 ui-label">
                    <Checkbox
                      checked={newRuleSound === 'silent'}
                      onchange={(event) => {
                        newRuleSound = event.currentTarget.checked ? 'silent' : 'inherit';
                      }}
                    />
                    {$t('ruleNotifications.silent')}
                  </label>
                {/if}
              {/if}
              {#if newRuleTrigger === 'otp.copied' || newRuleTrigger === 'otp.filled'}
                <InputField
                  type="number"
                  min="0"
                  max="365"
                  label={$t('automation.ruleArchiveDaysLabel')}
                  bind:value={newRuleArchiveInboxDays}
                />
              {/if}
              {#if newRuleTrigger === 'otp.copied'}
                <label class="flex items-center gap-2 ui-label">
                  <Checkbox
                    checked={newRuleNotification === 'silence'}
                    onchange={(event) => {
                      newRuleNotification = event.currentTarget.checked ? 'silence' : 'inherit';
                    }}
                  />
                  {$t('automation.dismissOtpNotification')}
                </label>
              {/if}
              <Dropdown
                label={$t('automation.oncePer')}
                bind:value={oncePer}
                zIndex={PORTAL_Z.dialogMenu}
                options={[
                  { value: '', label: $t('ruleNotifications.inherit') },
                  { value: 'message', label: $t('automation.oncePerMessage') },
                  { value: 'inbox-day', label: $t('automation.oncePerDay') },
                  { value: 'sender-day', label: $t('automation.oncePerSenderDay') },
                  { value: 'sender', label: $t('automation.oncePerSender') },
                  { value: 'inbox', label: $t('automation.oncePerInbox') },
                  { value: 'day', label: $t('automation.oncePerCalendarDay') },
                ]}
              />
              <label class="flex items-center gap-2 ui-label"
                ><Checkbox bind:checked={stopAfterRun} />{$t('automation.ruleStopAfterRun')}</label
              >
              {#if newRuleTrigger === 'schedule.cron'}
                <label class="flex items-center gap-2 ui-label"
                  ><Checkbox bind:checked={scheduledReport} />{$t(
                    'automation.ruleScheduledReport'
                  )}</label
                >
                {#if scheduledReport}
                  <label class="flex items-center gap-2 ui-label"
                    ><Checkbox bind:checked={reportFailuresOnly} />{$t(
                      'automation.reportFailuresOnly'
                    )}</label
                  >
                {/if}
                <InputField
                  type="number"
                  min="1"
                  max="3650"
                  label={$t('automation.retireRuleAfterDays')}
                  bind:value={retireAfterDays}
                />
                <label class="flex items-center gap-2 ui-label"
                  ><Checkbox bind:checked={scheduledSummary} />{$t(
                    'automation.actionScheduledSummary'
                  )}</label
                >
                {#if scheduledSummary}
                  <InputField
                    type="number"
                    min="1"
                    max="365"
                    label={$t('automation.inactiveInboxDays')}
                    bind:value={inactivityDays}
                  />
                  {#if inactivityDays}
                    <label class="flex items-center gap-2 ui-label"
                      ><Checkbox bind:checked={inactivityAllTagged} />{$t(
                        'automation.inactiveAllTaggedInboxes'
                      )}</label
                    >
                    <InputField
                      maxlength={64}
                      label={$t(
                        inactivityAllTagged
                          ? 'automation.inactiveInboxRequiredTag'
                          : 'automation.inactiveInboxTag'
                      )}
                      bind:value={inactivityTag}
                    />
                  {/if}
                {/if}
                <label class="flex items-center gap-2 ui-label"
                  ><Checkbox bind:checked={scheduledBackup} />{$t(
                    'automation.actionScheduledBackup'
                  )}</label
                >
                <InputField
                  type="number"
                  min="7"
                  max="365"
                  label={$t('automation.actionCleanupDays')}
                  bind:value={scheduledCleanup}
                />
                {#if scheduledCleanup || scheduledPromoCleanup}
                  <p class="ui-support">{$t('automation.standaloneCleanupWarning')}</p>
                {/if}
                <InputField
                  type="number"
                  min="1"
                  max="365"
                  label={$t('automation.actionPromoCleanupDays')}
                  bind:value={scheduledPromoCleanup}
                />
                <InputField
                  type="number"
                  min="1"
                  max="3650"
                  label={$t('automation.actionBinCleanupDays')}
                  bind:value={scheduledBinCleanup}
                  oninput={() => {
                    binCleanupConfirmed = false;
                  }}
                />
                {#if scheduledBinCleanup}
                  <p class="ui-support">{$t('automation.actionBinCleanupScope')}</p>
                  <label class="flex items-center gap-2 ui-label"
                    ><Checkbox bind:checked={binCleanupConfirmed} />{$t(
                      'automation.actionBinCleanupConsent'
                    )}</label
                  >
                {/if}
              {/if}
              {#if newRuleTrigger !== 'mail.deleted'}
                <Dropdown
                  label={$t('automation.actionMessageState')}
                  bind:value={messageState}
                  options={messageStateOptions}
                  zIndex={PORTAL_Z.dialogMenu}
                />
                <Dropdown
                  label={$t('automation.actionReadState')}
                  bind:value={readState}
                  options={readStateOptions}
                  zIndex={PORTAL_Z.dialogMenu}
                />
                <Dropdown
                  label={$t('automation.actionStarState')}
                  bind:value={starred}
                  options={starOptions}
                  zIndex={PORTAL_Z.dialogMenu}
                />
              {/if}
              {#if !stopAfterRun}<InputField
                  type="number"
                  min="1"
                  max="1440"
                  label={$t('automation.ruleSnoozeAfterRun')}
                  bind:value={snoozeMinutes}
                />{/if}
              <Dropdown
                label={$t('automation.ruleChainTo')}
                bind:value={nextRuleId}
                zIndex={PORTAL_Z.dialogMenu}
                options={[
                  { value: '', label: $t('automation.previewNoLabels') },
                  ...mailboxRules
                    .filter(
                      (rule) => rule.trigger === 'rule.chained' && rule.id !== editingMailboxRuleId
                    )
                    .map((rule) => ({ value: rule.id, label: rule.name })),
                ]}
              />
              <InputField
                type="number"
                min="0"
                max="1440"
                label={$t('automation.addressBatchDelay')}
                bind:value={readDelayMinutes}
              />
              <InputField
                type="number"
                min="1"
                max="120"
                label={$t('automation.ruleQuota')}
                bind:value={maxPerHour}
              />
              <InputField
                type="number"
                min="1"
                max="1440"
                label={$t('automation.ruleCooldown')}
                bind:value={cooldownMinutes}
              />
              <div class="rule-field-grid">
                <InputField
                  label={$t('automation.ruleWindowStart')}
                  placeholder={$t('automation.scheduleTimePlaceholder')}
                  bind:value={windowStart}
                />
                <InputField
                  label={$t('automation.ruleWindowEnd')}
                  placeholder={$t('automation.scheduleTimePlaceholder')}
                  bind:value={windowEnd}
                />
              </div>
              <label class="flex items-center gap-2 ui-label"
                ><Checkbox bind:checked={windowLocal} />{$t('automation.windowLocalTime')}</label
              >
              <fieldset class="flex flex-wrap gap-x-2">
                <legend class="ui-label">{$t('automation.windowWeekdays')}</legend>
                {#each weekdays.filter(({ value }) => value !== '' && value !== 'monthly') as day (day.value)}
                  <label class="flex items-center gap-1 ui-label">
                    <Checkbox
                      checked={windowDays.includes(Number(day.value))}
                      onchange={(event) => {
                        const value = Number(day.value);
                        windowDays = event.currentTarget.checked
                          ? [...windowDays, value]
                          : windowDays.filter((day) => day !== value);
                      }}
                    />{day.label}
                  </label>
                {/each}
              </fieldset>
              <div class="rule-field-grid">
                <InputField
                  type="date"
                  label={$t('automation.windowStartsOn')}
                  bind:value={windowStartsOn}
                />
                <InputField
                  type="date"
                  label={$t('automation.windowEndsOn')}
                  bind:value={windowEndsOn}
                />
              </div>
              {#if newRuleLabel.trim() && newRuleLabelOperation !== 'remove'}
                <InputField
                  type="number"
                  min="1"
                  max="365"
                  label={$t('automation.ruleLabelExpiry')}
                  bind:value={labelExpiryDays}
                />
              {/if}
              <div class="rule-field-grid">
                <InputField
                  label={$t('automation.ruleInboxTag')}
                  maxlength={64}
                  bind:value={addressTag}
                />
                {#if addressTag.trim()}
                  <Dropdown
                    label={$t('automation.ruleInboxTagAction')}
                    bind:value={addressTagOperation}
                    options={[
                      { value: '', label: $t('automation.ruleInboxTagAdd') },
                      { value: 'remove', label: $t('automation.ruleInboxTagRemove') },
                    ]}
                    zIndex={PORTAL_Z.dialogMenu}
                  />
                {/if}
              </div>
            {/if}
            <Dropdown
              label={$t('automation.ruleWorkflowReview')}
              bind:value={workflowId}
              zIndex={PORTAL_Z.dialogMenu}
              options={[
                { value: '', label: $t('automation.ruleWorkflowNone') },
                ...workflows.map(({ id, name }) => ({ value: id, label: name })),
              ]}
            />
          {:else}
            <RuleTimingFields bind:timing={receiptTiming} />
            <Dropdown
              label={$t('automation.ruleChainTo')}
              bind:value={nextRuleId}
              zIndex={PORTAL_Z.dialogMenu}
              options={[
                { value: '', label: $t('automation.previewNoLabels') },
                ...mailboxRules
                  .filter(
                    (rule) => rule.trigger === 'rule.chained' && rule.id !== editingMailboxRuleId
                  )
                  .map((rule) => ({ value: rule.id, label: rule.name })),
              ]}
            />
            <div class="rule-field-grid">
              <Dropdown
                label={$t('automation.actionMessageState')}
                bind:value={messageState}
                options={messageStateOptions.filter(({ value }) => value !== 'delete')}
                zIndex={PORTAL_Z.dialogMenu}
              />
              <Dropdown
                label={$t('automation.actionStarState')}
                bind:value={starred}
                options={starOptions}
                zIndex={PORTAL_Z.dialogMenu}
              />
              <Dropdown
                label={$t('automation.ruleWorkflowReview')}
                bind:value={workflowId}
                zIndex={PORTAL_Z.dialogMenu}
                options={[
                  { value: '', label: $t('automation.ruleWorkflowNone') },
                  ...workflows.map(({ id, name }) => ({ value: id, label: name })),
                ]}
              />
              <InputField
                label={$t('automation.ruleInboxTag')}
                maxlength={64}
                bind:value={addressTag}
              />
              {#if addressTag.trim()}
                <Dropdown
                  label={$t('automation.ruleInboxTagAction')}
                  bind:value={addressTagOperation}
                  options={[
                    { value: '', label: $t('automation.ruleInboxTagAdd') },
                    { value: 'remove', label: $t('automation.ruleInboxTagRemove') },
                  ]}
                  zIndex={PORTAL_Z.dialogMenu}
                />
              {/if}
            </div>
            <InputField
              type="number"
              min="0"
              max="365"
              label={$t('automation.ruleArchiveDaysLabel')}
              bind:value={newRuleArchiveInboxDays}
            />
            <div class="dialog-section rule-field-grid">
              <Dropdown
                label={$t('automation.ruleAfterOtp')}
                bind:value={verificationCleanup}
                zIndex={PORTAL_Z.dialogMenu}
                options={[
                  { value: '', label: $t('ruleNotifications.inherit') },
                  { value: 'message', label: $t('automation.ruleArchiveMessage') },
                  { value: 'mailbox', label: $t('automation.ruleScheduleMailbox') },
                  { value: 'keep', label: $t('automation.ruleKeepMailbox') },
                ]}
              />
              <Dropdown
                zIndex={PORTAL_Z.dialogMenu}
                label={$t('ruleNotifications.mode')}
                ariaLabel={$t('ruleNotifications.mode')}
                bind:value={newRuleNotification}
                options={[
                  { value: 'inherit', label: $t('ruleNotifications.inherit') },
                  { value: 'notify', label: $t('ruleNotifications.notify') },
                  { value: 'silence', label: $t('automation.ruleSilence') },
                ]}
              />
              <Dropdown
                zIndex={PORTAL_Z.dialogMenu}
                label={$t('ruleNotifications.sound')}
                ariaLabel={$t('ruleNotifications.sound')}
                bind:value={newRuleSound}
                disabled={newRuleSilence}
                options={[
                  { value: 'inherit', label: $t('ruleNotifications.inherit') },
                  { value: 'silent', label: $t('ruleNotifications.silent') },
                ]}
              />
              <Dropdown
                zIndex={PORTAL_Z.dialogMenu}
                label={$t('ruleNotifications.grouping')}
                ariaLabel={$t('ruleNotifications.grouping')}
                bind:value={newRuleGrouping}
                disabled={newRuleSilence}
                options={[
                  { value: 'inherit', label: $t('ruleNotifications.inherit') },
                  { value: 'separate', label: $t('ruleNotifications.separate') },
                ]}
              />
              <p class="ui-support text-md-on-surface-variant rule-grid-full">
                {$t('ruleNotifications.hint')}
              </p>
              <label
                class="rule-grid-full flex items-center gap-1.5 px-1 text-sm text-md-on-surface-variant cursor-pointer select-none"
              >
                <Checkbox class="shrink-0" bind:checked={newRuleAutoCopyOtp} />
                <span class="whitespace-nowrap">{$t('automation.ruleAutoCopyOtp')}</span>
              </label>
              <InputField
                class="rule-grid-full"
                label={$t('automation.openVerificationSite')}
                bind:value={verificationSite}
                maxlength={512}
              />
            </div>
          {/if}
        </div>
        {#if !isPurgeRule && newRuleTrigger !== 'mail.deleted'}
          <div class="rule-field-grid">
            <InputField
              label={$t('automation.addressNicknameField')}
              maxlength={80}
              bind:value={inboxProfileNickname}
            />
            <div class="flex min-w-0 items-end gap-2">
              <InputField
                class="min-w-0 flex-1"
                label={$t('automation.addressLabel')}
                maxlength={64}
                bind:value={inboxProfileLabel}
              />
              {#if inboxProfileLabel.trim()}
                <input
                  type="color"
                  class="h-8 w-8 shrink-0"
                  bind:value={inboxProfileLabelColor}
                  aria-label={$t('automation.ruleLabelColor')}
                />
              {/if}
            </div>
            <Dropdown
              label={$t('automation.addressRulePin')}
              bind:value={inboxProfilePinned}
              zIndex={PORTAL_Z.dialogMenu}
              options={[
                { value: '', label: $t('ruleNotifications.inherit') },
                { value: 'on', label: $t('common.on') },
                { value: 'off', label: $t('common.off') },
              ]}
            />
          </div>
        {/if}
        {#if deliveryAllowed}
          <details class="dialog-section">
            <summary class="cursor-pointer ui-label">{$t('automation.actionLocalRecords')}</summary>
            <div class="rule-field-grid">
              <InputField
                label={$t('automation.actionWorkspaceNoteHost')}
                bind:value={workspaceNoteHost}
                maxlength={253}
              />
              <InputField
                label={$t('automation.actionWorkspaceNote')}
                bind:value={workspaceNoteTemplate}
                maxlength={250}
              />
              {#if workspaceNoteTemplate}<p class="ui-support">
                  {$t('automation.forwardTemplateHint', {
                    values: { sender: '{sender}', subject: '{subject}', date: '{date}' },
                  })}
                </p>{/if}
              <InputField
                label={$t('automation.actionActivityText')}
                bind:value={activityText}
                maxlength={250}
              />
              <InputField
                label={$t('automation.actionToastText')}
                bind:value={toastText}
                maxlength={250}
              />
              {#if toastText.trim()}
                <label class="flex items-center gap-2 ui-label"
                  ><Checkbox bind:checked={toastWarning} />{$t(
                    'automation.actionToastWarning'
                  )}</label
                >
              {/if}
            </div>
          </details>
          <fieldset class="rule-field-grid">
            <legend class="ui-label">{$t('automation.deliveryActions')}</legend>
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={weeklyDigest} />{$t('automation.actionWeeklyDigest')}</label
            >
            {#if weeklyDigest}
              <Dropdown
                label={$t('automation.scheduleFrequency')}
                bind:value={digestWeekday}
                options={weekdays.filter(({ value }) => value !== '' && value !== 'monthly')}
                zIndex={PORTAL_Z.dialogMenu}
              />
              <InputField
                label={$t('automation.scheduleUtcTime')}
                bind:value={digestUtcTime}
                placeholder={$t('automation.scheduleTimePlaceholder')}
              />
            {:else}
              <InputField
                type="number"
                min="1"
                max="1440"
                label={$t('automation.actionDigestWindow')}
                bind:value={digestMinutes}
              />
            {/if}
            <InputField
              label={$t('automation.actionExportFolder')}
              bind:value={exportFolder}
              maxlength={48}
            />
            {#if exportFolder}<p class="ui-support">{$t('automation.exportFolderHint')}</p>{/if}
            <Dropdown
              label={$t('automation.actionOpenSavedSearch')}
              bind:value={openSavedSearchId}
              zIndex={PORTAL_Z.dialogMenu}
              options={[{ value: '', label: $t('automation.ruleWorkflowNone') }, ...savedSearches]}
            />
          </fieldset>
        {/if}
        {#if orderableEffects.length > 1 || (newRuleTrigger === 'mail.received' && orderableEffects.length > 0 && (digestMinutes || exportFolder.trim() || openSavedSearchId))}
          <fieldset class="flex flex-col gap-2">
            <legend class="ui-label">{$t('automation.actionOrder')}</legend>
            {#if orderableEffects.length > 1}<ol class="flex flex-col gap-1">
                {#each orderableEffects as effect, index (effect.kind)}
                  <li class="flex items-center justify-between gap-2">
                    <span class="ui-label">{effect.label}</span>
                    <div class="flex shrink-0 gap-1">
                      <Btn
                        variant="ghost"
                        disabled={index === 0}
                        onclick={(event) => {
                          event.stopPropagation();
                          moveEffect(index, -1);
                        }}
                      >
                        {$t('common.moveUp')}
                      </Btn>
                      <Btn
                        variant="ghost"
                        disabled={index === orderableEffects.length - 1}
                        onclick={(event) => {
                          event.stopPropagation();
                          moveEffect(index, 1);
                        }}
                      >
                        {$t('common.moveDown')}
                      </Btn>
                    </div>
                  </li>
                {/each}
              </ol>{/if}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={stopOnError} />{$t('automation.stopOnEffectError')}</label
            >
          </fieldset>
        {/if}
        {#if !isPurgeRule && selectedGuardAction}
          {@const action = selectedGuardAction}
          <fieldset class="rule-field-grid">
            <legend class="ui-label">{$t('automation.actionConditions')}</legend>
            <Dropdown
              label={$t('automation.actionToGuard')}
              value={action}
              options={guardOptions}
              zIndex={PORTAL_Z.dialogMenu}
              onchange={(value) => {
                guardAction = value as GuardedMailboxAction;
              }}
            />
            {#each ['if', 'unless'] as const as mode (mode)}
              {@const group = actionGuards[action]?.[mode]}
              <div class="rule-grid-full">
                <label class="flex items-center gap-2 ui-label">
                  <Checkbox checked={!!group} onchange={() => toggleActionGuard(action, mode)} />
                  {$t(mode === 'if' ? 'automation.actionOnlyIf' : 'automation.actionUnless')}
                </label>
                {#if group}{@render conditionGroup(group, 1)}{/if}
              </div>
            {/each}
          </fieldset>
        {/if}
        {#if ruleFormError}<p class="ui-support text-md-error" role="alert">{ruleFormError}</p>{/if}
        {#if isMailChangeTrigger}
          <Dropdown
            label={$t('automation.rulePreviewEventValue')}
            bind:value={sampleChange}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('automation.noSampleChange') },
              ...triggerChangeOptions,
            ]}
          />
          {#if newRuleTrigger === 'mail.labelChanged' && sampleChange}
            <InputField
              label={$t('automation.fieldMessageLabel')}
              bind:value={sampleChangeLabel}
              maxlength={128}
            />
          {/if}
        {/if}
        {#if newRuleTrigger === 'otp.filled' || newRuleTrigger === 'otp.copied' || newRuleTrigger === 'verification.linkOpened' || newRuleTrigger === 'verification.completed'}
          <InputField
            label={$t('automation.rulePreviewWebsite')}
            bind:value={sampleVerificationSite}
          />
        {/if}
        {#if newRuleTrigger === 'otp.filled'}
          <Dropdown
            label={$t('automation.fieldFormContext')}
            bind:value={sampleVerificationFormType}
            options={[{ value: '', label: $t('common.unknown') }, ...verificationFormChoices]}
            zIndex={PORTAL_Z.dialogMenu}
          />
        {/if}
        {@render rulePreviewControls()}
      </div>
    {/snippet}
    {#snippet footer()}
      {#if manager}
        <Btn variant="ghost" disabled={savingRule} onclick={() => manager.back()}
          >{$t('common.cancel')}</Btn
        >
      {/if}
      <Btn
        variant="primary"
        size="md"
        class={manager ? '' : 'w-full'}
        disabled={savingRule}
        onclick={() => void addMailboxRule()}
      >
        {editingMailboxRuleId ? $t('common.save') : $t('automation.ruleAdd')}
      </Btn>
    {/snippet}
  </ModalDialog>

  <!-- Add site rule dialog -->
  <ModalDialog
    managementStep
    busy={() => savingRule}
    draft={() => [
      newRuleDomain,
      newRuleIncludeSubdomains,
      newRuleMatchRoot,
      newRuleIdentityId,
      newRuleProviderId,
      newRuleArchiveDays,
      sitePreferences,
    ]}
    open={siteRuleDialogOpen}
    title={editingSiteRuleId ? $t('common.edit') : $t('intelligence.rulesTitle')}
    subtitle={$t('intelligence.rulesHint')}
    maxWidth="xl"
    onClose={() => {
      siteRuleDialogOpen = false;
      editingSiteRuleId = null;
    }}
  >
    {#snippet children()}
      <div class="dialog-content-stack">
        <InputField
          type="text"
          label={$t('intelligence.ruleDomainLabel')}
          placeholder={$t('intelligence.ruleDomainPlaceholder')}
          bind:value={newRuleDomain}
        />
        <label class="flex items-center gap-2 ui-label text-md-on-surface-variant">
          <Checkbox bind:checked={newRuleIncludeSubdomains} disabled={newRuleMatchRoot} />
          <span>{$t('automation.ruleIncludeSubdomains')}</span>
        </label>
        <label class="flex items-center gap-2 ui-label">
          <Checkbox bind:checked={newRuleMatchRoot} />
          <span>{$t('automation.matchSiteRoot')}</span>
        </label>
        <MatchConditions
          bind:tree={siteConditionTree}
          createLeaf={createSiteMatch}
          editor={editSiteCondition}
        />
        <div class="rule-field-grid">
          <Dropdown
            class="min-w-0"
            label={$t('intelligence.ruleIdentityLabel')}
            size="sm"
            variant="outlined"
            ariaLabel={$t('intelligence.ruleAnyIdentity')}
            bind:value={newRuleIdentityId}
            options={[
              { value: '', label: $t('intelligence.ruleAnyIdentity') },
              ...ruleIdentities.map((id) => ({ value: id.id, label: id.name })),
            ]}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <Dropdown
            class="min-w-0"
            label={$t('intelligence.ruleProviderLabel')}
            size="sm"
            variant="outlined"
            ariaLabel={$t('intelligence.ruleAnyProvider')}
            bind:value={newRuleProviderId}
            options={[
              { value: '', label: $t('intelligence.ruleAnyProvider') },
              ...ruleProviders.map((p) => ({ value: p.id, label: p.label })),
            ]}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <InputField
            type="number"
            min="0"
            max="365"
            label={$t('intelligence.ruleArchiveDays')}
            bind:value={newRuleArchiveDays}
          />
          <Dropdown
            label={$t('automation.siteOtp')}
            bind:value={siteOtp}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'off', label: $t('automation.siteOtpOff') },
              { value: 'off-checkout', label: $t('automation.siteOtpCheckoutOff') },
            ]}
          />
          <details bind:open={showSiteIdentity}>
            <summary class="cursor-pointer ui-label"
              >{$t('automation.siteIdentityOverrides')}</summary
            >
            <div class="flex flex-col gap-2 mt-2">
              <InputField
                label={$t('identities.firstNames')}
                maxlength={100}
                bind:value={siteFirstNames}
              />
              <InputField
                label={$t('identities.lastNames')}
                maxlength={100}
                bind:value={siteLastNames}
              />
              <InputField
                label={$t('identities.username')}
                maxlength={100}
                bind:value={siteUsername}
              />
            </div>
          </details>
          <Dropdown
            label={$t('automation.siteAutofillPolicy')}
            bind:value={siteAutofill}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'off', label: $t('common.off') },
            ]}
          />
          <Dropdown
            label={$t('privacy.siteFormScanning')}
            bind:value={siteScanning}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'off', label: $t('common.off') },
            ]}
          />
          <Dropdown
            label={$t('automation.siteBlocklist')}
            bind:value={siteBlocklist}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'add', label: $t('automation.siteBlocklistAdd') },
              { value: 'remove', label: $t('automation.siteBlocklistRemove') },
            ]}
          />
          <Dropdown
            label={$t('automation.ruleWorkflowReview')}
            bind:value={siteWorkflowId}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('automation.ruleWorkflowNone') },
              ...siteWorkflowChoices.map(({ id, name }) => ({ value: id, label: name })),
            ]}
          />
          {#if siteWorkflowId}
            <Dropdown
              label={$t('automation.ruleTrigger')}
              bind:value={siteWorkflowTrigger}
              zIndex={PORTAL_Z.dialogMenu}
              options={Object.entries(SITE_WORKFLOW_TRIGGER_KEYS).map(([value, key]) => ({
                value,
                label: $t(key),
              }))}
            />
            <InputField
              type="number"
              min={1}
              max={10080}
              label={$t('automation.addressBatchDelay')}
              bind:value={siteTiming.delayMinutes}
            />
          {/if}
          <Dropdown
            label={$t('ruleNotifications.mode')}
            bind:value={siteNotifications}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'notify', label: $t('ruleNotifications.notify') },
              { value: 'silence', label: $t('automation.ruleSilence') },
            ]}
          />
          <Dropdown
            label={$t('automation.siteReuse')}
            bind:value={siteReuse}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'replay', label: $t('automation.siteReplay') },
              { value: 'generate', label: $t('automation.siteGenerate') },
            ]}
          />
        </div>
        {#if siteReuse}
          <label class="flex items-center gap-2 ui-label"
            ><Checkbox bind:checked={siteReuseAfterSignup} />{$t(
              'automation.siteReuseAfterSignup'
            )}</label
          >
        {/if}
        <label class="flex items-center gap-2 ui-label"
          ><Checkbox bind:checked={siteManualSubmit} />{$t('automation.siteManualSubmit')}</label
        >
        <label class="flex items-center gap-2 ui-label"
          ><Checkbox bind:checked={siteContinue} />{$t('automation.ruleContinue')}</label
        >
        <RuleTimingFields bind:timing={siteTiming} target="site" />
        {#if ruleFormError}<p class="ui-support text-md-error" role="alert">{ruleFormError}</p>{/if}
        <ActionTextConditions
          options={siteGuardOptions}
          bind:conditions={siteActionGuards}
          createLeaf={createSiteMatch}
          editor={editSiteGuard}
        />
        <InputField label={$t('automation.rulePreviewWebsite')} bind:value={previewWebsite} />
        {@render rulePreviewControls()}
      </div>
    {/snippet}
    {#snippet footer()}
      {#if manager}
        <Btn variant="ghost" disabled={savingRule} onclick={() => manager.back()}
          >{$t('common.cancel')}</Btn
        >
      {/if}
      <Btn
        variant="primary"
        size="md"
        class={manager ? '' : 'w-full'}
        disabled={savingRule}
        onclick={() => void addSiteRule()}
      >
        {editingSiteRuleId ? $t('common.save') : $t('intelligence.ruleAdd')}
      </Btn>
    {/snippet}
  </ModalDialog>

  {#snippet rulePreviewControls()}
    <div class="dialog-section">
      <Btn
        variant="secondary"
        size="sm"
        disabled={testingRule || savingRule}
        onclick={() => void previewRule()}>{$t('automation.rulePreview')}</Btn
      >
      <p class="ui-support text-md-on-surface-variant">{$t('automation.rulePreviewHint')}</p>
      {#if rulePreviewText}
        <div aria-live="polite" class="dialog-section ui-support">
          <p>{rulePreviewText}</p>
          {#if sitePreviewMatches.length}<p>{sitePreviewMatches.join(' · ')}</p>{/if}
          <MatchExplanation checks={sitePreviewChecks} />
          {#if sitePreviewActions.length}
            <ul class="list-disc ps-4">
              {#each sitePreviewActions as action (action.kind)}
                <li class="break-words">
                  {action.text}
                  <PreviewChanges changes={action.changes} />
                  <MatchExplanation checks={action.checks} />
                </li>
              {/each}
            </ul>
          {/if}
          {#if mailboxRuleDialogOpen && previewedMailboxRule && mailboxPreview}
            {@const rule = previewedMailboxRule}
            <p>{$t('automation.previewHypothetical')}</p>
            {#if mailboxPreview.missingSearch}<p>{$t('automation.previewSearchMissing')}</p>{/if}
            <p>{$t('automation.previewReadyCount', { values: { count: mailboxPreview.ready } })}</p>
            {#if rule.label}<p>
                {$t(
                  rule.labelOperation === 'remove'
                    ? 'automation.ruleLabelRemoveApplied'
                    : 'automation.ruleLabelApplied',
                  { values: { label: [rule.label, ...(rule.additionalLabels ?? [])].join(', ') } }
                )}
              </p>{/if}
            {#if rule.autoArchiveDays}<p>
                {$t('automation.ruleArchiveApplied', { values: { n: rule.autoArchiveDays } })}
              </p>{/if}
            {@render previewEventActions(rule)}
            {#each mailboxPreview.samples as row}
              <div>
                <p class="break-words">{row.subject || row.address}</p>
                <MatchExplanation checks={row.checks} />
                <p>
                  {$t(
                    row.status === 'timing' && !Number.isFinite(row.eligibleAt)
                      ? 'automation.ruleStoppedAfterRun'
                      : PREVIEW_STATUS_KEYS[row.status],
                    {
                      values: {
                        time:
                          row.eligibleAt && Number.isFinite(row.eligibleAt)
                            ? formatFullDateTime(row.eligibleAt)
                            : '',
                        rule: row.conflict ?? '',
                      },
                    }
                  )}
                </p>
                {#if row.limits?.length}<p>
                    {row.limits.map((limit) => $t(PREVIEW_LIMIT_KEYS[limit])).join(' · ')}
                  </p>{/if}
                {#if row.threshold}<p>
                    {$t('automation.previewThresholdProgress', { values: row.threshold })}
                  </p>{/if}
                {#if row.labelDiff}<p class="break-words">
                    {row.labelDiff
                      .map((labels) => labels.join(', ') || $t('automation.previewNoLabels'))
                      .join(' → ')}
                  </p>{/if}
                {#if row.tagChange}<p>
                    {$t(
                      row.tagChange === 'remove'
                        ? 'automation.ruleInboxTagRemove'
                        : 'automation.ruleInboxTagAdd'
                    )} · {rule.addressTag}
                  </p>{/if}
                {#if row.maintenanceCount !== undefined}
                  <p>
                    {pluralMessage(
                      $t,
                      {
                        oneKey: 'automation.rulePreviewCount',
                        otherKey: 'automation.rulePreviewCountPlural',
                      },
                      row.maintenanceCount
                    )}
                  </p>
                {/if}
                {#if row.workflow}<p>{$t('automation.ruleWorkflowReview')}</p>{/if}
                {#if row.actions.length}
                  {@render previewEventActions(rule, row.actions)}
                {:else if row.receipt?.length}<p>
                    {row.receipt.map((action) => $t(PREVIEW_RECEIPT_KEYS[action])).join(' · ')}
                  </p>{/if}
                {#if row.archiveAt}<p>{formatFullDateTime(row.archiveAt)}</p>{/if}
              </div>
            {/each}
            {#if mailboxPreview.unmatched.length}
              <p class="ui-label">{$t('automation.previewUnmatchedSamples')}</p>
              {#each mailboxPreview.unmatched as row}
                <div>
                  <p class="break-words">{row.subject || row.address}</p>
                  <MatchExplanation checks={row.checks} />
                </div>
              {/each}
            {/if}
          {/if}
          {#each rulePreviewRows as row}
            <div>
              {#if row.subject}<p class="truncate">{row.subject}</p>{/if}
              {#if row.conflict}<p class="text-md-error">
                  {$t('automation.rulePreviewConflict', { values: { rule: row.conflict } })}
                </p>{/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/snippet}

  {#snippet previewEventActions(rule: MailboxRule, plan?: PreviewAction[])}
    {@const actions =
      plan ??
      ruleActionList('mailboxRules', rule)
        .filter(({ kind, values }) =>
          kind === 'notificationMode'
            ? hasNotificationRuleAction(rule)
            : Object.values(values).some(Boolean)
        )
        .map(({ kind }) => ({
          kind,
          outcome: undefined,
          eligibleAt: undefined,
          checks: undefined,
          changes: undefined,
        }))}
    {#if actions.length}
      {#if !plan}<p class="ui-label">{$t('automation.previewOnTrigger')}</p>{/if}
      <ul class="ui-support list-disc ps-4">
        {#each actions as { kind, outcome, eligibleAt, checks, changes } (kind)}
          <li class="break-words">
            {#if kind === 'workspaceNote' && rule.workspaceNote}{$t(
                'automation.actionWorkspaceNote'
              )} · {rule.workspaceNote.host}
            {:else if kind === 'activityText' && rule.activityText}{$t(
                'automation.actionActivityText'
              )} · {rule.activityText}
            {:else if kind === 'toastText' && rule.toastText}{$t('automation.actionToastText')} · {rule.toastText}
            {:else if kind === 'notificationMode'}{rule.trigger === 'otp.copied' &&
              rule.notificationMode === 'silence'
                ? $t('automation.dismissOtpNotification')
                : notificationSummary(rule)}
            {:else if kind === 'openVerificationSite' && rule.openVerificationSite}{$t(
                'automation.openVerificationSite'
              )} · {rule.openVerificationSite}
            {:else if kind === 'autoCopyOtp' && rule.autoCopyOtp}{$t(
                'automation.ruleAutoCopyOtpApplied'
              )}
            {:else if kind === 'forwardTo' && rule.forwardTo}{$t('automation.ruleForwardApplied', {
                values: { email: rule.forwardTo },
              })}
            {:else if kind === 'label' && rule.label}{$t(
                rule.labelOperation === 'remove'
                  ? 'automation.ruleLabelRemoveApplied'
                  : 'automation.ruleLabelApplied',
                { values: { label: [rule.label, ...(rule.additionalLabels ?? [])].join(', ') } }
              )}
            {:else if kind === 'autoArchiveDays' && rule.autoArchiveDays}{$t(
                'automation.ruleArchiveApplied',
                { values: { n: rule.autoArchiveDays } }
              )}
            {:else if kind === 'verificationCleanup' && rule.verificationCleanup}{$t(
                'automation.ruleAfterOtp'
              )} · {$t(
                rule.verificationCleanup === 'keep'
                  ? 'automation.ruleKeepMailbox'
                  : rule.verificationCleanup === 'message'
                    ? 'automation.ruleArchiveMessage'
                    : 'common.archive'
              )}
            {:else if kind === 'addressTag' && rule.addressTag}{$t(
                rule.addressTagOperation === 'remove'
                  ? 'automation.ruleInboxTagRemove'
                  : 'automation.ruleInboxTagAdd'
              )} · {rule.addressTag}
            {:else if kind === 'inboxProfile' && rule.inboxProfile}{$t(
                'automation.actionInboxProfile'
              )}{#if rule.inboxProfile.nickname}
                · {rule.inboxProfile.nickname}{/if}{#if rule.inboxProfile.pinned !== undefined}
                · {$t('automation.addressRulePin')}
                {$t(
                  rule.inboxProfile.pinned ? 'common.on' : 'common.off'
                )}{/if}{#if rule.inboxProfile.addressLabel}
                · {rule.inboxProfile.addressLabel.text}{/if}
            {:else if kind === 'workflowId' && rule.workflowId}{$t('automation.ruleWorkflowReview')} ·
              {workflows.find(({ id }) => id === rule.workflowId)?.name ||
                $t('automation.ruleWorkflowNone')}
            {:else if kind === 'disableAfterRun' && rule.disableAfterRun}{$t(
                'automation.ruleStopAfterRun'
              )}
            {:else if kind === 'snoozeAfterMinutes' && rule.snoozeAfterMinutes}{$t(
                'automation.ruleSnoozeAfterRun'
              )} · {rule.snoozeAfterMinutes}
            {:else if kind === 'nextRuleId' && rule.nextRuleId}{$t('automation.ruleChainTo')} · {mailboxRules.find(
                ({ id }) => id === rule.nextRuleId
              )?.name || $t('automation.rulePreviewNoMatch')}
            {:else if kind === 'scheduledReport' && rule.scheduledReport}{$t(
                'automation.ruleScheduledReport'
              )}
            {:else if kind === 'scheduledSummary' && rule.scheduledSummary}{$t(
                'automation.actionScheduledSummary'
              )}
            {:else if kind === 'scheduledBackup' && rule.scheduledBackup}{$t(
                'automation.actionScheduledBackup'
              )}
            {:else if kind === 'scheduledCleanup'}
              {#if rule.scheduledCleanup}{$t('automation.actionCleanupDays')} · {rule.scheduledCleanup}{/if}
              {#if rule.scheduledPromoCleanup}
                {rule.scheduledCleanup ? ' · ' : ''}{$t('automation.actionPromoCleanupDays')} · {rule.scheduledPromoCleanup}
              {/if}
            {:else if kind === 'scheduledBinCleanup' && rule.scheduledBinCleanup}{$t(
                'automation.actionBinCleanupDays'
              )} · {rule.scheduledBinCleanup}
            {:else if kind === 'messageState' && rule.messageState}{messageStateOptions.find(
                ({ value }) => value === rule.messageState
              )?.label}
            {:else if kind === 'readState' && rule.readState}{readStateOptions.find(
                ({ value }) => value === rule.readState
              )?.label}
            {:else if kind === 'starred' && rule.starred}{starOptions.find(
                ({ value }) => value === rule.starred
              )?.label}
            {:else if kind === 'digestMinutes' && rule.digestWeekly}{$t(
                'automation.actionWeeklyDigest'
              )} · {weekdays.find(({ value }) => value === String(rule.digestWeekly?.utcWeekday))
                ?.label} · {rule.digestWeekly.utcTime} UTC
            {:else if kind === 'digestMinutes' && rule.digestMinutes}{$t(
                'automation.actionDigestWindow'
              )} · {rule.digestMinutes}
            {:else if kind === 'exportFolder' && rule.exportFolder}{$t(
                'automation.actionExportFolder'
              )} · {rule.exportFolder}
            {:else if kind === 'openSavedSearchId' && rule.openSavedSearchId}{$t(
                'automation.actionOpenSavedSearch'
              )} · {savedSearches.find(({ value }) => value === rule.openSavedSearchId)?.label ||
                $t('automation.ruleMissingReference')}
            {/if}
            {#if outcome === 'skipped'}
              · {$t('automation.runSkipped')}
            {:else if outcome === 'ready'}
              · {$t('automation.previewReady')}
            {:else if outcome === 'review'}
              · {$t('automation.previewRequiresApproval')}
            {:else if outcome === 'deferred' && eligibleAt}
              · {$t('automation.previewDeferred', {
                values: { time: formatFullDateTime(eligibleAt) },
              })}
            {/if}
            <PreviewChanges {changes} />
            <MatchExplanation {checks} />
          </li>
        {/each}
      </ul>
    {/if}
  {/snippet}

  <!-- Delete-rule confirmation -->
  {#if workflowsOpen}
    <ModalDialog
      open
      managementStep
      title={$t('accountWorkspace.workflows')}
      maxWidth="lg"
      onClose={() => {
        workflowsOpen = false;
        workflowLaunchRequest.set(null);
      }}
    >
      {#await import('@/ui/blocks/accounts/AccountWorkflows.svelte')}
        <p role="status">{$t('common.loading')}</p>
      {:then module}
        <module.default
          initialWorkflowId={$workflowLaunchRequest?.id || ''}
          initialRequestKey={$workflowLaunchRequest?.queuedRequestKey}
        />
      {:catch error}
        <p role="alert" class="text-sm text-md-error">{$t('toasts.operationFailed')}</p>
        <Btn
          variant="tonal"
          label={$t('common.retry')}
          onclick={() => {
            logError('Failed to load account workflows', error);
            workflowsOpen = false;
          }}
        />
      {/await}
    </ModalDialog>
  {/if}
  <ConfirmDialog
    confirmDialog={deleteConfirm
      ? {
          title:
            deleteConfirm.kind === 'mailbox' || deleteConfirm.kind === 'mailboxAll'
              ? $t('automation.mailboxRulesTitle')
              : $t('intelligence.rulesTitle'),
          message:
            deleteConfirm.kind === 'mailboxAll'
              ? $t('automation.ruleClearAllConfirm', {
                  values: { n: deleteConfirm.count },
                })
              : deleteConfirm.kind === 'sitesAll'
                ? $t('intelligence.ruleClearAllConfirm', {
                    values: { n: deleteConfirm.count },
                  })
                : deleteConfirm.kind === 'mailbox'
                  ? $t('automation.ruleDeleteConfirm', {
                      values: { name: deleteConfirm.name },
                    })
                  : $t('intelligence.ruleDeleteConfirm', {
                      values: { name: deleteConfirm.name },
                    }),
          confirmLabel: $t('common.delete'),
          onConfirm: confirmDeleteRule,
          destructive: true,
        }
      : null}
    onClose={() => (deleteConfirm = null)}
  />
</div>

{#snippet conditionOperator(condition: MailboxTextCondition)}
  <Dropdown
    label={$t('automation.conditionOperator')}
    value={condition.operator ?? ''}
    options={textOperatorOptions}
    zIndex={PORTAL_Z.dialogMenu}
    onchange={(value) => {
      condition.operator = (value || undefined) as MailboxTextCondition['operator'];
    }}
  />
  {#if condition.operator === 'regex'}
    <p class="ui-support rule-grid-full">{$t('automation.regexHint')}</p>
  {/if}
{/snippet}

{#snippet conditionGroup(
  group: MailboxConditionGroup,
  depth: number,
  root: MailboxConditionGroup = group
)}
  <div class="dialog-content-stack rounded-lg border border-md-outline-variant p-2">
    <Dropdown
      label={$t('automation.conditionGroup')}
      bind:value={group.join}
      options={groupOptions}
      zIndex={PORTAL_Z.dialogMenu}
    />
    {#each group.children as child, index (child)}
      {#if isMailboxConditionGroup(child)}
        {@render conditionGroup(child, depth + 1, root)}
      {:else if isMailboxAgeCondition(child)}
        <div class="rule-field-grid">
          <Dropdown
            label={$t('automation.ageCondition')}
            bind:value={child.compare}
            options={ageOptions}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <InputField
            type="number"
            min="0"
            max="525600"
            label={$t('automation.ageMinutes')}
            bind:value={child.minutes}
          />
        </div>
      {:else if 'kind' in child && child.kind === 'attachmentCount'}
        <div class="rule-field-grid">
          <Dropdown
            label={$t('automation.attachmentCount')}
            bind:value={child.compare}
            options={metricOperatorOptions}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <InputField
            type="number"
            min="0"
            max="1000"
            label={$t('automation.attachmentCount')}
            bind:value={child.count}
          />
          {#if child.compare === 'between'}<InputField
              type="number"
              min={child.count}
              max="1000"
              label={$t('automation.maxAttachmentCount')}
              bind:value={child.maxCount}
            />{/if}
        </div>
      {:else if 'kind' in child && child.kind === 'receivedDate'}
        <div class="rule-field-grid">
          <Dropdown
            label={$t('automation.conditionOperator')}
            bind:value={child.compare}
            options={dateOptions}
            onchange={(value) => {
              if (value === 'today') {
                child.date = '';
                child.untilDate = undefined;
              }
            }}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {#if child.compare !== 'today'}<InputField
              type="date"
              label={$t('automation.receivedDateUtc')}
              bind:value={child.date}
            />{/if}
          {#if child.compare === 'between'}<InputField
              type="date"
              label={$t('automation.receivedUntilUtc')}
              bind:value={child.untilDate}
            />{/if}
        </div>
      {:else if 'kind' in child && child.kind === 'metric'}
        <div class="rule-field-grid">
          <Dropdown
            label={$t('automation.numericCondition')}
            bind:value={child.field}
            options={metricOptions}
            onchange={(value) => {
              child.windowMinutes = value === 'senderMessagesHour' ? 60 : undefined;
              child.recordedMatches = undefined;
            }}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {#if child.field === 'senderMessagesHour'}
            <InputField
              type="number"
              min="1"
              max="1440"
              label={$t('automation.senderWindowMinutes')}
              bind:value={child.windowMinutes}
              placeholder="60"
            />
            {#if child.recordedMatches || (newRuleTrigger === 'mail.received' && group === root && group.join === 'all')}
              <label class="flex items-center gap-2 ui-label">
                <Checkbox
                  checked={child.recordedMatches === true}
                  onchange={(event) => {
                    child.recordedMatches = event.currentTarget.checked ? true : undefined;
                  }}
                />
                {$t('automation.recordedSenderMatches')}
              </label>
            {/if}
          {/if}
          <Dropdown
            label={$t('automation.conditionOperator')}
            bind:value={child.compare}
            options={countOptions}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <InputField
            type="number"
            min="-1000000"
            max="1000000"
            label={$t('automation.conditionValue')}
            bind:value={child.count}
          />
          {#if child.compare === 'between'}<InputField
              type="number"
              min={child.count}
              max="1000000"
              label={$t('automation.conditionMaximum')}
              bind:value={child.maxCount}
            />{/if}
        </div>
      {:else if 'kind' in child && child.kind === 'fact'}
        <Dropdown
          label={$t('automation.messageFact')}
          bind:value={child.fact}
          options={factOptions}
          zIndex={PORTAL_Z.dialogMenu}
        />
      {:else if 'kind' in child && child.kind === 'workspaceStatus'}
        <Dropdown
          label={$t('automation.fieldWorkspaceStatus')}
          bind:value={child.status}
          options={workspaceStatusChoices}
          zIndex={PORTAL_Z.dialogMenu}
        />
      {:else if 'kind' in child && child.kind === 'verificationStatus'}
        <Dropdown
          label={$t('automation.verificationStatus')}
          bind:value={child.status}
          options={verificationStatusChoices}
          zIndex={PORTAL_Z.dialogMenu}
        />
      {:else if 'kind' in child && child.kind === 'mailChange'}
        <Dropdown
          label={$t('automation.mailChange')}
          bind:value={child.change}
          options={mailChangeOptions}
          zIndex={PORTAL_Z.dialogMenu}
        />
        {#if child.change === 'labelAdded' || child.change === 'labelRemoved'}
          <InputField
            label={$t('automation.fieldMessageLabel')}
            bind:value={child.label}
            maxlength={128}
          />
        {/if}
      {:else}
        <div class="rule-field-grid">
          <Dropdown
            label={$t('automation.ruleField')}
            bind:value={child.field}
            options={mailboxFieldOptions}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {@render conditionOperator(child)}
          {#if mailboxOperatorNeedsText(child.operator)}<InputField
              label={$t('automation.ruleCondition')}
              bind:value={child.text}
              maxlength={200}
            />{/if}
        </div>
      {/if}
      <Btn
        variant="ghost"
        onclick={(event) => {
          event.stopPropagation();
          group.children.splice(index, 1);
        }}
      >
        {$t('common.remove')}
      </Btn>
    {/each}
    {#if treeSize(root) < MAILBOX_TREE_NODES}
      <div class="flex flex-wrap gap-2">
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ field: 'subject', text: '' });
          }}>{$t('automation.ruleAddCondition')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'age', compare: 'atLeast', minutes: 60 });
          }}>{$t('automation.addAgeCondition')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'attachmentCount', compare: 'atLeast', count: 1 });
          }}>{$t('automation.attachmentCount')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'receivedDate', compare: 'on', date: '' });
          }}>{$t('automation.receivedDateUtc')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'fact', fact: 'attachment' });
          }}>{$t('automation.messageFact')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'workspaceStatus', status: 'prepared' });
          }}>{$t('automation.fieldWorkspaceStatus')}</Btn
        >
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({ kind: 'verificationStatus', status: 'expired' });
          }}>{$t('automation.verificationStatus')}</Btn
        >
        {#if isMailChangeTrigger}
          <Btn
            variant="outline"
            onclick={(event) => {
              event.stopPropagation();
              group.children.push({
                kind: 'mailChange',
                change: newRuleTrigger === 'mail.updated' ? 'subject' : 'labelAdded',
              });
            }}>{$t('automation.mailChange')}</Btn
          >
        {/if}
        <Btn
          variant="outline"
          onclick={(event) => {
            event.stopPropagation();
            group.children.push({
              kind: 'metric',
              field: 'wordCount',
              compare: 'atLeast',
              count: 1,
            });
          }}>{$t('automation.numericCondition')}</Btn
        >
        {#if depth < MAILBOX_GROUP_DEPTH && treeSize(root) + 1 < MAILBOX_TREE_NODES}
          <Btn
            variant="outline"
            onclick={(event) => {
              event.stopPropagation();
              group.children.push({ join: 'any', children: [{ field: 'subject', text: '' }] });
            }}>{$t('automation.addConditionGroup')}</Btn
          >
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

<style>
.rule-field-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(160px, (100% - 24px) / 3)), 1fr));
  gap: 12px;
  align-items: start;
}
.rule-grid-full {
  grid-column: 1 / -1;
}
</style>
