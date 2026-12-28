<script lang="ts">
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  ADDRESS_RULE_TRIGGERS,
  type AddressActionCondition,
  type AddressMatchCondition,
  type AddressMatchField,
  type AddressTagRule,
  addressAutomationIsStopped,
  addressMatchFieldAvailable,
  addressRuleIdentity,
  cancelAddressBatch,
  canRequestSoonerPoll,
  loadAddressBatch,
  loadAddressTagRules,
  previewAddressTagRule,
  saveAddressTagRule,
  scheduleAddressBatch,
  validAddressActionGuards,
  validAddressMatchConditions,
} from '@/features/address/address-automation.js';
import { automationTerms } from '@/features/address/automation-terms.js';
import { upsertMailboxRule } from '@/features/address/mailbox-rules.js';
import { orderedRuleActionOptions } from '@/features/automation/action-format.js';
import {
  type ActionMatchGuards,
  actionMatchLeaves,
} from '@/features/automation/action-text-guards.js';
import type { DeferredRuleTiming } from '@/features/automation/engine.js';
import {
  AUTOMATION_METRIC_KEYS,
  AUTOMATION_RUN_TRIGGER_KEYS,
} from '@/features/automation/field-labels.js';
import {
  ADDRESS_EVENT_METRICS,
  type AddressEventFacts,
  type AddressEventMetric,
  type AddressRuleMetric,
  FORM_PAGE_TYPES,
  INBOX_METRICS,
  isAddressEventMetric,
  type NumericComparison,
  WORKSPACE_CHANGE_STATUSES,
} from '@/features/automation/fields.js';
import type { PreviewStatus, previewMailboxDraft } from '@/features/automation/mailbox-preview.js';
import {
  type MatchConditionGroup,
  matchConditionLeaves,
} from '@/features/automation/match-conditions.js';
import { type RuleControl, readRuleControls } from '@/features/automation/rule-controls.js';
import {
  AUTOMATION_RUNS_KEY,
  type RuleRunSummary,
  readRecentRuleRunSummaries,
  ruleRunKey,
} from '@/features/automation/run-history.js';
import { addressNoteSource } from '@/features/automation/templates.js';
import { normalizeRuleDomain } from '@/features/intelligence/rule-validation.js';
import RuleRunStats from '@/ui/blocks/activity/RuleRunStats.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import { Btn, Checkbox, Dropdown, InputField } from '@/ui/components/primitives';
import { getAllProviderConfigs } from '@/utils/email/provider-client.js';
import { logError } from '@/utils/logger.js';
import { decryptSecret } from '@/utils/security/crypto.js';
import { filterPersistedIdentities } from '@/utils/storage/storage-keys.js';
import { formatFullDateTime } from '@/utils/time/time-format.js';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';
import { toastStore } from '@/utils/ui/toastStore.js';
import ActionTextConditions from './ActionTextConditions.svelte';
import MatchConditions from './MatchConditions.svelte';
import MatchExplanation from './MatchExplanation.svelte';
import PreviewChanges from './PreviewChanges.svelte';
import RuleTimingFields from './RuleTimingFields.svelte';

let {
  target,
  onClose,
  inline = false,
}: {
  target: { kind: 'schedule' } | { kind: 'tag' | 'label'; name: string; color: string };
  onClose: () => void;
  inline?: boolean;
} = $props();

let terms = $state('');
let initialTerms = '';
let provider = $state('');
let initialProvider = '';
let trigger = $state<NonNullable<AddressTagRule['trigger']>>('address.created');
let tagField = $state<'' | 'metric' | NonNullable<AddressTagRule['field']>>('');
let addressConditionTree = $state<MatchConditionGroup<AddressMatchCondition>>();
let addressActionGuards = $state<ActionMatchGuards<AddressActionCondition>>({});
const nestedLeaves = $derived([
  ...matchConditionLeaves(addressConditionTree),
  ...actionMatchLeaves(addressActionGuards).filter(
    (leaf): leaf is AddressMatchCondition => typeof leaf !== 'string'
  ),
]);
const createAddressMatch = (): AddressMatchCondition => ({
  kind: 'text',
  field: 'address',
  text: '',
});
let metricField = $state<AddressRuleMetric>('ageDays');
let metricCompare = $state<NumericComparison>('atLeast');
let metricCount = $state<number | undefined>(1);
let metricMax = $state<number>();
const metricChoices = $derived(
  [
    ...INBOX_METRICS,
    ...(Object.keys(ADDRESS_EVENT_METRICS) as AddressEventMetric[]).filter(
      (field) => ADDRESS_EVENT_METRICS[field] === trigger
    ),
  ].map((value) => ({ value, label: $t(AUTOMATION_METRIC_KEYS[value]) }))
);
const formTypeChoices = $derived([
  { value: 'signup', label: $t('automation.fieldSignupForm') },
  { value: 'login', label: $t('automation.fieldLoginForm') },
  { value: 'checkout', label: $t('automation.fieldCheckoutForm') },
  ...(trigger === 'otp.filled' ? [] : [{ value: 'unknown', label: $t('common.unknown') }]),
]);
const workspaceStatusChoices = $derived([
  { value: 'prepared', label: $t('automation.fieldWorkspacePrepared') },
  { value: 'confirmed', label: $t('automation.fieldWorkspaceConfirmed') },
  { value: 'cancelled', label: $t('automation.fieldWorkspaceCancelled') },
]);
let identityChoices = $state<{ value: string; label: string }[]>([]);
const addressMatchOptions = $derived(
  [
    { value: 'address', label: $t('automation.addressRuleAddress') },
    { value: 'domain', label: $t('automation.addressRuleDomain') },
    { value: 'instance', label: $t('automation.addressRuleInstance') },
    { value: 'status', label: $t('automation.addressRuleStatus') },
    { value: 'nickname', label: $t('automation.addressNicknameField') },
    { value: 'addressLabel', label: $t('automation.addressLabel') },
    { value: 'pollStatus', label: $t('automation.fieldPollStatus') },
    { value: 'pollError', label: $t('automation.fieldPollError') },
    { value: 'tag', label: $t('automation.ruleInboxTag') },
    { value: 'provider', label: $t('intelligence.ruleProviderLabel') },
    { value: 'website', label: $t('automation.addressRuleWebsite') },
    { value: 'siteRoot', label: $t('automation.siteRoot') },
    { value: 'signupIdentity', label: $t('automation.signupIdentity') },
    {
      value: 'formType',
      label:
        trigger === 'site.visited'
          ? $t('automation.fieldFormContext')
          : $t('automation.fieldFormType'),
    },
    { value: 'workspaceStatus', label: $t('automation.fieldWorkspaceStatus') },
    { value: 'tagAdded', label: $t('automation.fieldTagAdded') },
    { value: 'tagRemoved', label: $t('automation.fieldTagRemoved') },
  ].filter(({ value }) => addressMatchFieldAvailable(value as AddressMatchField, trigger))
);

const usesWebsite = $derived(
  tagField === 'website' ||
    tagField === 'siteRoot' ||
    nestedLeaves.some(
      (leaf) => leaf.kind === 'text' && (leaf.field === 'website' || leaf.field === 'siteRoot')
    )
);
const eventTextFields = [
  'formType',
  'workspaceStatus',
  'signupIdentity',
  'tagAdded',
  'tagRemoved',
] as const;
const eventMetricFields = Object.keys(ADDRESS_EVENT_METRICS) as AddressEventMetric[];
const previewEventFields = $derived([
  ...addressMatchOptions.filter(
    ({ value }) =>
      eventTextFields.some((key) => key === value) &&
      (tagField === value ||
        nestedLeaves.some((leaf) => leaf.kind === 'text' && leaf.field === value))
  ),
  ...metricChoices.filter(
    ({ value }) =>
      isAddressEventMetric(value) &&
      ((tagField === 'metric' && metricField === value) ||
        nestedLeaves.some((leaf) => leaf.kind === 'metric' && leaf.metric.field === value))
  ),
]);
let previewValues = $state<Record<string, string | number | undefined>>({});
const metricCompareChoices = $derived([
  { value: 'atLeast', label: $t('automation.metricAtLeast') },
  { value: 'atMost', label: $t('automation.metricAtMost') },
  { value: 'greaterThan', label: $t('automation.metricGreaterThan') },
  { value: 'lessThan', label: $t('automation.metricLessThan') },
  { value: 'equals', label: $t('automation.operatorEquals') },
  { value: 'between', label: $t('automation.metricBetween') },
]);
let operation = $state<'' | 'remove' | 'keep'>('');
let nickname = $state('');
let addressLabelText = $state('');
let addressLabelColor = $state('#6750a4');
let pinned = $state<'' | 'on' | 'off'>('');
let backupEvery = $state<number>();
let reviewAction = $state<AddressTagRule['reviewAction'] | ''>('');
let reviewDelayDays = $state<number>();
let fleetStop = $state(false);
let reviewEmptyOnly = $state(false);
let reviewProvider = $state('');
let notifyOnProviderReview = $state(false);
let workflowId = $state('');
let workflowChoices = $state<{ value: string; label: string }[]>([]);
let note = $state('');
let noteEdited = $state(false);
let noteAvailable = $state(true);
let noteLoad = 0;
let reviewCount = $state<number | undefined>(3);
let reviewMinutes = $state<number | undefined>(10);
let autoRenew = $state<'' | 'enable' | 'disable'>('');
let addressRuleEnabled = $state(true);
let executionTiming = $state<DeferredRuleTiming>({});
let pollBackoffMinutes = $state<number>();
let pollSoonMinutes = $state<number>();
let addressActionOrder = $state<string[]>([]);
const addressGuardOptions = $derived(
  [
    {
      value: 'pollBackoffMinutes',
      label: $t('automation.pollBackoffMinutes'),
      enabled: trigger === 'provider.pollFailed' && pollBackoffMinutes,
    },
    {
      value: 'pollSoonMinutes',
      label: $t('automation.pollSoonMinutes'),
      enabled: canRequestSoonerPoll(trigger) && pollSoonMinutes,
    },
    { value: 'tag', label: $t('automation.ruleInboxTagAction'), enabled: operation !== 'keep' },
    { value: 'nickname', label: $t('automation.addressRuleNickname'), enabled: nickname.trim() },
    {
      value: 'addressLabel',
      label: $t('automation.addressLabel'),
      enabled: addressLabelText.trim(),
    },
    {
      value: 'noteCipher',
      label: $t('automation.addressRuleNote'),
      enabled: note || !noteAvailable,
    },
    { value: 'autoRenew', label: $t('automation.addressRuleRenewal'), enabled: autoRenew },
    { value: 'pinned', label: $t('automation.addressRulePin'), enabled: pinned },
    {
      value: 'backupEvery',
      label: $t('automation.addressBackupEvery'),
      enabled: trigger === 'address.created' && backupEvery,
    },
    { value: 'reviewAction', label: $t('automation.addressRulePropose'), enabled: reviewAction },
    {
      value: 'fleetStop',
      label: $t('automation.fleetStopAction'),
      enabled: fleetStop && tagField === 'metric' && metricField === 'addressCount',
    },
    { value: 'workflowId', label: $t('automation.ruleWorkflowReview'), enabled: workflowId },
  ].filter(({ enabled }) => enabled)
);
const orderedAddressActions = $derived(
  orderedRuleActionOptions(
    'addressTagRules',
    addressActionOrder,
    addressGuardOptions,
    ({ value }) => value
  )
);
function moveAddressAction(index: number, offset: -1 | 1) {
  const next = orderedAddressActions.map(({ value }) => value);
  const destination = index + offset;
  [next[index], next[destination]] = [next[destination], next[index]];
  addressActionOrder = next;
}
let originalOptions = '';
let savedRules = $state<AddressTagRule[]>([]);
let recentRuleRuns = $state.raw(new Map<string, RuleRunSummary>());
const editedAddressRule = $derived(
  savedRules.find((rule) => (rule.trigger ?? 'address.created') === trigger)
);
let ruleControls = $state<Map<string, RuleControl>>(new Map());
const stoppedRule = $derived(
  savedRules.find(
    (rule) =>
      (rule.trigger ?? 'address.created') === trigger &&
      addressAutomationIsStopped(rule, ruleControls)
  )
);
const tagOptions = $derived(
  JSON.stringify([
    trigger,
    tagField,
    operation,
    nickname,
    addressLabelText,
    addressLabelColor,
    autoRenew,
    pinned,
    trigger === 'address.created' ? backupEvery : undefined,
    reviewAction,
    reviewAction === 'archive' ? reviewDelayDays : undefined,
    fleetStop,
    reviewAction === 'delete' && reviewEmptyOnly,
    reviewProvider,
    reviewAction === 'switchProvider' &&
      trigger === 'provider.pollFailed' &&
      notifyOnProviderReview,
    workflowId,
    reviewCount,
    reviewMinutes,
    metricField,
    metricCompare,
    metricCount,
    metricMax,
    addressActionGuards,
    addressActionOrder,
    addressRuleEnabled,
    pollBackoffMinutes,
    pollSoonMinutes,
    executionTiming,
    addressConditionTree,
  ])
);
const triggerChoices = $derived(
  ADDRESS_RULE_TRIGGERS.map((value) => ({ value, label: $t(AUTOMATION_RUN_TRIGGER_KEYS[value]) }))
);
const providerChoices = $derived([
  { value: '', label: $t('common.all') },
  ...getAllProviderConfigs().map((item) => ({
    value: item.id,
    label: item.displayName || item.id,
  })),
]);
let count = $state<number | undefined>(3);
let minutes = $state<number | undefined>(10);
let repeatMonthly = $state(false);
let zeroMatchRuleId = $state('');
let mailboxMatchChoices = $state<{ value: string; label: string }[]>([]);
let due = $state(0);
let busy = $state(true);
let testing = $state(false);
let previewWebsite = $state('');
let addressPreview = $state.raw<Awaited<ReturnType<typeof previewAddressTagRule>>>();
let labelPreview = $state.raw<Awaited<ReturnType<typeof previewMailboxDraft>>>();
const previewStatusKeys = {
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
const previewSignature = $derived(
  JSON.stringify([
    target,
    terms,
    provider,
    tagOptions,
    note,
    noteEdited,
    previewWebsite,
    previewValues,
  ])
);
const reviewLabels = $derived([
  { value: 'archive', label: $t('common.archive') },
  { value: 'delete', label: $t('common.delete') },
  { value: 'renew', label: $t('automation.addressRuleRenew') },
  { value: 'batch', label: $t('automation.scheduleAddresses') },
  { value: 'copy', label: $t('inbox.copyEmailAria') },
  { value: 'share', label: $t('inbox.shareAddress') },
  { value: 'switchProvider', label: $t('automation.switchProvider') },
]);

$effect(() => {
  void previewSignature;
  addressPreview = undefined;
  labelPreview = undefined;
});

function tagDraft(current: { name: string; color: string }): AddressTagRule {
  const guards = $state.snapshot(addressActionGuards);
  return {
    tag: current.name,
    enabled: addressRuleEnabled,
    executionTiming: Object.values(executionTiming).some(Boolean)
      ? $state.snapshot(executionTiming)
      : undefined,
    color: current.color,
    terms: terms.trim(),
    conditionTree: $state.snapshot(addressConditionTree),
    provider: provider || undefined,
    trigger,
    field: tagField === 'metric' ? undefined : tagField || undefined,
    metric:
      tagField === 'metric'
        ? {
            field: metricField,
            compare: metricCompare,
            count: Number(metricCount),
            maxCount: metricCompare === 'between' ? metricMax : undefined,
          }
        : undefined,
    operation: operation || undefined,
    nickname: nickname.trim() || undefined,
    addressLabel: addressLabelText.trim()
      ? { text: addressLabelText.trim(), color: addressLabelColor }
      : undefined,
    autoRenew: autoRenew || undefined,
    pollBackoffMinutes: trigger === 'provider.pollFailed' ? pollBackoffMinutes : undefined,
    pollSoonMinutes: canRequestSoonerPoll(trigger) ? pollSoonMinutes : undefined,
    pinned: pinned === '' ? undefined : pinned === 'on',
    reviewAction: reviewAction || undefined,
    reviewDelayDays: reviewAction === 'archive' ? reviewDelayDays : undefined,
    backupEvery: trigger === 'address.created' ? backupEvery : undefined,
    fleetStop:
      trigger === 'address.created' &&
      tagField === 'metric' &&
      metricField === 'addressCount' &&
      fleetStop
        ? true
        : undefined,
    actionOrder: addressActionOrder.length
      ? orderedAddressActions.map(({ value }) => value)
      : undefined,
    actionGuards: Object.fromEntries(
      addressGuardOptions.flatMap(({ value }) => (guards[value] ? [[value, guards[value]]] : []))
    ),
    reviewProvider: reviewAction === 'switchProvider' ? reviewProvider : undefined,
    notifyOnProviderReview:
      reviewAction === 'switchProvider' &&
      trigger === 'provider.pollFailed' &&
      notifyOnProviderReview
        ? true
        : undefined,
    reviewEmptyOnly: reviewAction === 'delete' && reviewEmptyOnly ? true : undefined,
    workflowId: workflowId || undefined,
    reviewBatch:
      reviewAction === 'batch'
        ? { count: Number(reviewCount), minutes: Number(reviewMinutes) }
        : undefined,
  };
}

function labelDraft(name: string) {
  return { contains: terms.trim(), field: 'anywhere' as const, matchAnyTerm: true, label: name };
}

async function testRule() {
  if (testing || busy || target.kind === 'schedule') return;
  const signature = previewSignature;
  testing = true;
  try {
    if (target.kind === 'tag') {
      if (
        !validAddressMatchConditions(addressConditionTree, trigger) ||
        !validAddressActionGuards(tagDraft(target).actionGuards, trigger)
      ) {
        toastStore.error($t('automation.invalidConditionGroup'));
        return;
      }
      const website = normalizeRuleDomain(previewWebsite);
      if (usesWebsite && previewWebsite.trim() && (!website || website.startsWith('*.'))) {
        toastStore.error($t('automation.ruleInvalidDomain'));
        return;
      }
      const result = await previewAddressTagRule(
        tagDraft(target),
        noteEdited,
        !!note.trim(),
        website || undefined,
        eventPreviewFacts(),
        true
      );
      if (signature === previewSignature) addressPreview = result;
    } else {
      const { previewMailboxDraft } = await import('@/features/automation/mailbox-preview.js');
      const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
      const draft = {
        ...labelDraft(target.name),
        id: 'preview',
        name: target.name,
        enabled: true,
        createdAt: 0,
        updatedAt: 0,
      };
      const result = await previewMailboxDraft(draft, [draft, ...(await loadMailboxRules())]);
      if (signature === previewSignature) labelPreview = result;
    }
  } catch {
    if (signature === previewSignature) toastStore.error($t('toasts.operationFailed'));
  } finally {
    testing = false;
  }
}

function eventPreviewFacts(): AddressEventFacts | undefined {
  const facts: AddressEventFacts = {};
  for (const { value: field } of previewEventFields) {
    const value = previewValues[field];
    const metric = eventMetricFields.find((key) => key === field);
    if (metric && typeof value === 'number' && Number.isFinite(value)) {
      facts[metric] = value;
    } else if (typeof value === 'string') {
      if (field === 'formType') facts.formType = FORM_PAGE_TYPES.find((type) => type === value);
      else if (field === 'workspaceStatus')
        facts.workspaceStatus = WORKSPACE_CHANGE_STATUSES.find((status) => status === value);
      else if (field === 'signupIdentity') facts.identityId = value || undefined;
      else if (field === 'tagAdded') facts.addedTags = automationTerms(value);
      else if (field === 'tagRemoved') facts.removedTags = automationTerms(value);
    }
  }
  return Object.keys(facts).length ? facts : undefined;
}

function loadTagRule(selected: NonNullable<AddressTagRule['trigger']>, keepDraft = false) {
  previewValues = {};
  const rule = savedRules.find((item) => (item.trigger ?? 'address.created') === selected);
  initialTerms = rule?.terms ?? '';
  initialProvider = rule?.provider ?? '';
  if (rule || !keepDraft) {
    const request = ++noteLoad;
    note = '';
    noteEdited = false;
    noteAvailable = !rule?.noteCipher;
    if (rule?.noteCipher) {
      void decryptSecret(rule.noteCipher).then((text) => {
        if (request !== noteLoad) return;
        note = addressNoteSource(text);
        noteAvailable = !!text;
      });
    }
    terms = initialTerms;
    addressConditionTree = $state.snapshot(rule?.conditionTree);
    provider = initialProvider;
    tagField = rule?.metric ? 'metric' : (rule?.field ?? '');
    metricField = rule?.metric?.field ?? 'ageDays';
    metricCompare = rule?.metric?.compare ?? 'atLeast';
    metricCount = rule?.metric?.count ?? 1;
    metricMax = rule?.metric?.maxCount;
    operation = rule?.operation ?? '';
    nickname = rule?.nickname ?? '';
    addressLabelText = rule?.addressLabel?.text ?? '';
    addressLabelColor = rule?.addressLabel?.color ?? '#6750a4';
    pinned = rule?.pinned === undefined ? '' : rule.pinned ? 'on' : 'off';
    reviewAction = rule?.reviewAction ?? '';
    reviewDelayDays = rule?.reviewDelayDays;
    fleetStop = rule?.fleetStop === true;
    reviewEmptyOnly = rule?.reviewEmptyOnly === true;
    backupEvery = rule?.backupEvery;
    reviewProvider = rule?.reviewProvider ?? '';
    notifyOnProviderReview = rule?.notifyOnProviderReview === true;
    workflowId = rule?.workflowId ?? '';
    reviewCount = rule?.reviewBatch?.count ?? 3;
    reviewMinutes = rule?.reviewBatch?.minutes ?? 10;
    autoRenew = rule?.autoRenew ?? '';
    addressActionGuards = $state.snapshot(rule?.actionGuards ?? {});
    addressActionOrder = [...(rule?.actionOrder ?? [])];
    addressRuleEnabled = rule?.enabled !== false;
    pollBackoffMinutes = rule?.pollBackoffMinutes;
    pollSoonMinutes = rule?.pollSoonMinutes;
    executionTiming = $state.snapshot(rule?.executionTiming ?? {});
  } else if (
    (tagField === 'website' || tagField === 'siteRoot') &&
    selected !== 'signup.completed' &&
    selected !== 'verification.completed' &&
    selected !== 'verification.linkOpened' &&
    selected !== 'otp.filled' &&
    selected !== 'site.visited' &&
    selected !== 'autofill.completed' &&
    selected !== 'workspace.changed'
  ) {
    tagField = '';
  }
  if (
    (tagField === 'formType' &&
      selected !== 'autofill.completed' &&
      selected !== 'site.visited' &&
      (selected !== 'otp.filled' || terms === 'unknown')) ||
    (tagField === 'workspaceStatus' &&
      selected !== 'workspace.changed' &&
      selected !== 'otp.filled') ||
    (tagField === 'signupIdentity' &&
      selected !== 'address.created' &&
      selected !== 'signup.completed' &&
      selected !== 'verification.completed') ||
    ((tagField === 'tagAdded' || tagField === 'tagRemoved') && selected !== 'address.tagChanged')
  ) {
    tagField = '';
    terms = '';
  }
  if (isAddressEventMetric(metricField) && ADDRESS_EVENT_METRICS[metricField] !== selected)
    metricField = 'ageDays';
  originalOptions = JSON.stringify([
    selected,
    rule?.metric ? 'metric' : (rule?.field ?? ''),
    rule?.operation ?? '',
    rule?.nickname ?? '',
    rule?.addressLabel?.text ?? '',
    rule?.addressLabel?.color ?? '#6750a4',
    rule?.autoRenew ?? '',
    rule?.pinned === undefined ? '' : rule.pinned ? 'on' : 'off',
    rule?.backupEvery,
    rule?.reviewAction ?? '',
    rule?.reviewDelayDays,
    rule?.fleetStop === true,
    rule?.reviewEmptyOnly === true,
    rule?.reviewProvider ?? '',
    rule?.notifyOnProviderReview === true,
    rule?.workflowId ?? '',
    rule?.reviewBatch?.count ?? 3,
    rule?.reviewBatch?.minutes ?? 10,
    rule?.metric?.field ?? 'ageDays',
    rule?.metric?.compare ?? 'atLeast',
    rule?.metric?.count ?? 1,
    rule?.metric?.maxCount,
    rule?.actionGuards ?? {},
    rule?.actionOrder ?? [],
    rule?.enabled !== false,
    rule?.pollBackoffMinutes,
    rule?.pollSoonMinutes,
    rule?.executionTiming ?? {},
    rule?.conditionTree,
  ]);
}

$effect(() => {
  let active = true;
  const current = target;
  function refreshActivity() {
    if (current.kind !== 'tag') return;
    void readRecentRuleRunSummaries()
      .then((summaries) => {
        if (active) recentRuleRuns = summaries;
      })
      .catch((error) => logError('Could not load address rule activity', error));
  }
  const onStorage = (changes: Record<string, unknown>, area: string) => {
    if (area === 'local' && AUTOMATION_RUNS_KEY in changes) refreshActivity();
  };
  if (current.kind === 'tag') {
    refreshActivity();
    browser.storage.onChanged.addListener(onStorage);
  }
  busy = true;
  void (async () => {
    try {
      if (current.kind === 'schedule') {
        const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
        const [job, rules] = await Promise.all([loadAddressBatch(), loadMailboxRules()]);
        if (active) {
          due = job?.due ?? 0;
          count = job?.count ?? 3;
          repeatMonthly = !!job?.monthly;
          zeroMatchRuleId = job?.monthly?.zeroMatches?.ruleId ?? '';
          mailboxMatchChoices = rules
            .filter(({ enabled }) => enabled)
            .map(({ id, name, contains }) => ({ value: id, label: name || contains || id }));
        }
      } else if (current.kind === 'tag') {
        const { loadAccountWorkspace } = await import('@/features/accounts/account-workspace.js');
        const [rules, controls, profile, workspace] = await Promise.all([
          loadAddressTagRules(),
          readRuleControls(),
          browser.storage.local.get('identities'),
          loadAccountWorkspace(),
        ]);
        if (active) {
          ruleControls = controls;
          identityChoices = filterPersistedIdentities(profile.identities).map(({ id, name }) => ({
            value: id,
            label: name,
          }));
          workflowChoices = workspace.workflows.map(({ id, name }) => ({ value: id, label: name }));
          savedRules = rules.filter(
            (item) => item.tag.toLowerCase() === current.name.toLowerCase()
          );
          trigger = savedRules[0]?.trigger ?? 'address.created';
          loadTagRule(trigger);
        }
      }
    } catch {
      if (active) toastStore.error($t('toasts.operationFailed'));
    } finally {
      if (active) busy = false;
    }
  })();
  return () => {
    active = false;
    browser.storage.onChanged.removeListener(onStorage);
  };
});

async function submit(cancel = false) {
  if (busy) return;
  if (
    target.kind === 'tag' &&
    (!validAddressMatchConditions(addressConditionTree, trigger) ||
      !validAddressActionGuards(tagDraft(target).actionGuards, trigger))
  ) {
    toastStore.error($t('automation.invalidConditionGroup'));
    return;
  }
  busy = true;
  const current = target;
  try {
    if (current.kind === 'schedule') {
      if (cancel) await cancelAddressBatch();
      else
        await scheduleAddressBatch(
          Number(count),
          Number(minutes),
          repeatMonthly,
          zeroMatchRuleId || undefined
        );
    } else if (current.kind === 'tag') {
      await saveAddressTagRule(tagDraft(current), noteEdited ? note : undefined);
    } else {
      await upsertMailboxRule(labelDraft(current.name));
    }
    if (current.kind !== 'schedule') toastStore.success($t('automation.ruleSaved'));
    onClose();
  } catch {
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
</script>

{#snippet editAddressCondition(
  leaf: AddressMatchCondition,
  change: (leaf: AddressMatchCondition) => void
)}
  <Dropdown
    label={$t('automation.ruleField')}
    value={leaf.kind === 'metric' ? 'metric' : leaf.field}
    options={[
      ...addressMatchOptions,
      { value: 'metric', label: $t('automation.numericCondition') },
    ]}
    zIndex={PORTAL_Z.dialogMenu}
    onchange={(field) =>
      change(
        field === 'metric'
          ? { kind: 'metric', metric: { field: 'ageDays', compare: 'atLeast', count: 1 } }
          : { kind: 'text', field: field as AddressMatchField, text: '' }
      )}
  />
  {#if leaf.kind === 'metric'}
    <Dropdown
      label={$t('automation.numericCondition')}
      value={leaf.metric.field}
      options={metricChoices}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(field) =>
        change({ kind: 'metric', metric: { ...leaf.metric, field: field as AddressRuleMetric } })}
    />
    <Dropdown
      label={$t('automation.conditionOperator')}
      value={leaf.metric.compare}
      options={metricCompareChoices}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(compare) =>
        change({
          kind: 'metric',
          metric: { ...leaf.metric, compare: compare as NumericComparison },
        })}
    />
    <InputField
      type="number"
      min="-1000000"
      max="1000000"
      label={$t('automation.conditionValue')}
      value={Number.isFinite(leaf.metric.count) ? leaf.metric.count : undefined}
      oninput={(event) =>
        change({
          kind: 'metric',
          metric: { ...leaf.metric, count: event.currentTarget.valueAsNumber },
        })}
    />
    {#if leaf.metric.compare === 'between'}
      <InputField
        type="number"
        min={leaf.metric.count}
        max="1000000"
        label={$t('automation.conditionMaximum')}
        value={leaf.metric.maxCount}
        oninput={(event) =>
          change({
            kind: 'metric',
            metric: {
              ...leaf.metric,
              maxCount: event.currentTarget.value ? event.currentTarget.valueAsNumber : undefined,
            },
          })}
      />
    {/if}
  {:else if leaf.field === 'formType' || leaf.field === 'workspaceStatus' || leaf.field === 'signupIdentity' || leaf.field === 'provider'}
    <Dropdown
      label={$t('automation.conditionValue')}
      value={leaf.text}
      options={leaf.field === 'formType'
        ? formTypeChoices
        : leaf.field === 'signupIdentity'
          ? identityChoices
          : leaf.field === 'provider'
            ? providerChoices.filter(({ value }) => !!value)
            : workspaceStatusChoices}
      zIndex={PORTAL_Z.dialogMenu}
      onchange={(value) => change({ ...leaf, text: String(value) })}
    />
  {:else}
    <InputField
      label={$t('automation.matchAnyTerms')}
      value={leaf.text}
      maxlength={200}
      oninput={(event) => change({ ...leaf, text: event.currentTarget.value })}
    />
  {/if}
{/snippet}

{#snippet editAddressGuard(
  leaf: AddressActionCondition,
  change: (leaf: AddressActionCondition) => void
)}
  {#if typeof leaf === 'string'}
    <InputField
      label={$t('automation.addressRuleAddress')}
      value={leaf}
      maxlength={200}
      oninput={(event) => change(event.currentTarget.value)}
    />
  {:else}
    {@render editAddressCondition(leaf, change)}
  {/if}
{/snippet}

{#snippet form()}
  <form
    class="space-y-3"
    onsubmit={(event) => {
      event.preventDefault();
      void submit();
    }}
  >
    {#if target.kind === 'schedule'}
      {#if due}<p class="ui-support">
          {$t('automation.addressBatchDue', {
            values: { date: new Date(due).toLocaleString($locale || undefined) },
          })}
        </p>{/if}
      <fieldset disabled={busy} aria-busy={busy} class="min-w-0 space-y-3">
        <legend class="sr-only">{$t('automation.scheduleAddresses')}</legend>
        <InputField
          label={$t('automation.addressBatchCount')}
          bind:value={count}
          type="number"
          min={1}
          max={10}
        />
        <InputField
          label={$t('automation.addressBatchDelay')}
          bind:value={minutes}
          type="number"
          min={0}
          max={10080}
        />
        <label class="flex items-center gap-2 ui-label"
          ><Checkbox bind:checked={repeatMonthly} />{$t(
            'automation.addressBatchRepeatMonthly'
          )}</label
        >
        {#if repeatMonthly}
          <Dropdown
            label={$t('automation.batchZeroMatchRule')}
            bind:value={zeroMatchRuleId}
            options={[
              { value: '', label: $t('automation.previewNoLabels') },
              ...mailboxMatchChoices,
            ]}
            zIndex={PORTAL_Z.dialogMenu}
          />
        {/if}
      </fieldset>
    {:else}
      <!-- Saved rules load after mount and overwrite the form, so hold input until then. -->
      <fieldset disabled={busy} aria-busy={busy} class="min-w-0 space-y-3">
        <p class="ui-label">{target.name}</p>
        {#if target.kind === 'tag' && (tagField === 'formType' || tagField === 'workspaceStatus' || tagField === 'signupIdentity')}
          <Dropdown
            label={$t('automation.conditionValue')}
            bind:value={terms}
            options={tagField === 'formType'
              ? formTypeChoices
              : tagField === 'signupIdentity'
                ? identityChoices
                : workspaceStatusChoices}
            zIndex={PORTAL_Z.dialogMenu}
          />
        {:else if target.kind !== 'tag' || tagField !== 'metric'}<InputField
            label={$t('automation.matchAnyTerms')}
            bind:value={terms}
            maxlength={200}
          />{/if}
        {#if target.kind === 'tag'}
          <label class="flex items-center gap-2 ui-label"
            ><Checkbox bind:checked={addressRuleEnabled} />{$t(
              'automation.addressRuleEnabled'
            )}</label
          >
          <RuleTimingFields bind:timing={executionTiming} target="address" />
          {#if trigger === 'address.created' && tagField === 'metric' && metricField === 'addressCount'}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={fleetStop} />{$t('automation.fleetStopAction')}</label
            >
          {/if}
          <InputField
            type="number"
            min={1}
            max={10080}
            label={$t('automation.addressBatchDelay')}
            bind:value={executionTiming.delayMinutes}
          />
          {#if stoppedRule}
            <p class="ui-support">
              {$t(
                ruleControls.get(`address:${addressRuleIdentity(stoppedRule)}`)?.reason === 'budget'
                  ? 'automation.ruleStoppedBudget'
                  : 'automation.ruleStoppedAfterRun'
              )}
            </p>
          {/if}
          <Dropdown
            label={$t('automation.ruleTrigger')}
            bind:value={trigger}
            options={triggerChoices}
            onchange={() => loadTagRule(trigger, true)}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {#if editedAddressRule}
            <RuleRunStats
              summary={recentRuleRuns.get(
                ruleRunKey(
                  'address',
                  addressRuleIdentity(editedAddressRule),
                  editedAddressRule.updatedAt ?? 0
                )
              )}
            />
          {/if}
          <Dropdown
            label={$t('automation.ruleField')}
            bind:value={tagField}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              ...addressMatchOptions
                .filter(({ value }) => value !== 'provider')
                .map((item) => (item.value === 'address' ? { ...item, value: '' } : item)),
              { value: 'metric', label: $t('automation.numericCondition') },
            ]}
          />
          {#if trigger === 'provider.pollFailed'}
            <InputField
              type="number"
              min={1}
              max={120}
              label={$t('automation.pollBackoffMinutes')}
              bind:value={pollBackoffMinutes}
            />
          {/if}
          {#if canRequestSoonerPoll(trigger)}
            <InputField
              type="number"
              min={1}
              max={60}
              label={$t('automation.pollSoonMinutes')}
              bind:value={pollSoonMinutes}
            />
          {/if}
          {#if tagField === 'status'}<p class="ui-support">
              {$t('automation.addressRuleStatusHint')}
            </p>{/if}
          {#if tagField === 'metric'}
            <Dropdown
              label={$t('automation.numericCondition')}
              bind:value={metricField}
              options={metricChoices}
              zIndex={PORTAL_Z.dialogMenu}
            />
            <Dropdown
              label={$t('automation.conditionOperator')}
              bind:value={metricCompare}
              options={metricCompareChoices}
              zIndex={PORTAL_Z.dialogMenu}
            />
            <InputField
              type="number"
              min="-1000000"
              max="1000000"
              label={$t('automation.conditionValue')}
              bind:value={metricCount}
            />
            {#if metricCompare === 'between'}<InputField
                type="number"
                min={metricCount}
                max="1000000"
                label={$t('automation.conditionMaximum')}
                bind:value={metricMax}
              />{/if}
          {/if}
          <MatchConditions
            bind:tree={addressConditionTree}
            createLeaf={createAddressMatch}
            editor={editAddressCondition}
          />
          <Dropdown
            label={$t('automation.ruleInboxTagAction')}
            bind:value={operation}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('automation.ruleInboxTagAdd') },
              { value: 'remove', label: $t('automation.ruleInboxTagRemove') },
              { value: 'keep', label: $t('automation.addressRuleKeepTags') },
            ]}
          />
          <InputField
            label={$t('automation.addressRuleNickname')}
            bind:value={nickname}
            maxlength={64}
          />
          <div class="flex min-w-0 items-end gap-2">
            <InputField
              class="min-w-0 flex-1"
              label={$t('automation.addressLabel')}
              maxlength={64}
              bind:value={addressLabelText}
            />
            {#if addressLabelText.trim()}
              <input
                type="color"
                class="h-8 w-8 shrink-0"
                bind:value={addressLabelColor}
                aria-label={$t('automation.ruleLabelColor')}
              />
            {/if}
          </div>
          <InputField
            label={$t('automation.addressRuleNote')}
            bind:value={note}
            maxlength={500}
            disabled={!noteAvailable}
            oninput={() => {
              noteEdited = true;
            }}
          />
          {#if note}<p class="ui-support">
              {$t('automation.noteTemplateHint', {
                values: {
                  address: '{address}',
                  domain: '{domain}',
                  provider: '{provider}',
                  date: '{date}',
                },
              })}
            </p>{/if}
          <Dropdown
            label={$t('automation.addressRuleRenewal')}
            bind:value={autoRenew}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'enable', label: $t('common.on') },
              { value: 'disable', label: $t('common.off') },
            ]}
          />
          <Dropdown
            label={$t('automation.addressRulePin')}
            bind:value={pinned}
            zIndex={PORTAL_Z.dialogMenu}
            options={[
              { value: '', label: $t('ruleNotifications.inherit') },
              { value: 'on', label: $t('common.on') },
              { value: 'off', label: $t('common.off') },
            ]}
          />
          {#if trigger === 'address.created'}
            <InputField
              type="number"
              min={1}
              max={100}
              label={$t('automation.addressBackupEvery')}
              bind:value={backupEvery}
            />
          {/if}
          <Dropdown
            label={$t('automation.addressRulePropose')}
            bind:value={reviewAction}
            zIndex={PORTAL_Z.dialogMenu}
            options={[{ value: '', label: $t('ruleNotifications.inherit') }, ...reviewLabels]}
          />
          {#if reviewAction === 'archive'}
            <InputField
              label={$t('automation.addressArchiveReviewDelay')}
              bind:value={reviewDelayDays}
              type="number"
              min={1}
              max={365}
            />
          {/if}
          {#if reviewAction === 'delete'}
            <label class="flex items-center gap-2 ui-label"
              ><Checkbox bind:checked={reviewEmptyOnly} />{$t(
                'automation.reviewDeleteEmptyOnly'
              )}</label
            >
          {/if}
          {#if reviewAction === 'batch'}
            <InputField
              label={$t('automation.addressBatchCount')}
              bind:value={reviewCount}
              type="number"
              min={1}
              max={10}
            />
            <InputField
              label={$t('automation.addressBatchDelay')}
              bind:value={reviewMinutes}
              type="number"
              min={1}
              max={10080}
            />
          {/if}
          {#if reviewAction === 'switchProvider'}
            <Dropdown
              label={$t('automation.fallbackProvider')}
              bind:value={reviewProvider}
              zIndex={PORTAL_Z.dialogMenu}
              options={providerChoices.filter(({ value }) => value !== '')}
            />
            {#if trigger === 'provider.pollFailed'}
              <label class="flex items-center gap-2 ui-label"
                ><Checkbox bind:checked={notifyOnProviderReview} />{$t(
                  'automation.addressProviderReviewNotify'
                )}</label
              >
            {/if}
          {/if}
          <Dropdown
            label={$t('intelligence.ruleProviderLabel')}
            bind:value={provider}
            options={providerChoices}
            zIndex={PORTAL_Z.dialogMenu}
          />
          {#if orderedAddressActions.length > 1}
            <fieldset class="flex flex-col gap-2">
              <legend class="ui-label">{$t('automation.actionOrder')}</legend>
              <ol class="flex flex-col gap-1">
                {#each orderedAddressActions as action, index (action.value)}
                  <li class="flex items-center justify-between gap-2">
                    <span class="ui-label">{action.label}</span>
                    <div class="flex shrink-0 gap-1">
                      <Btn
                        type="button"
                        variant="ghost"
                        disabled={index === 0}
                        onclick={(event) => {
                          event.stopPropagation();
                          moveAddressAction(index, -1);
                        }}
                      >
                        {$t('common.moveUp')}
                      </Btn>
                      <Btn
                        type="button"
                        variant="ghost"
                        disabled={index === orderedAddressActions.length - 1}
                        onclick={(event) => {
                          event.stopPropagation();
                          moveAddressAction(index, 1);
                        }}
                      >
                        {$t('common.moveDown')}
                      </Btn>
                    </div>
                  </li>
                {/each}
              </ol>
            </fieldset>
          {/if}
          <Dropdown
            label={$t('automation.ruleWorkflowReview')}
            bind:value={workflowId}
            options={[{ value: '', label: $t('automation.ruleWorkflowNone') }, ...workflowChoices]}
            zIndex={PORTAL_Z.dialogMenu}
          />
          <ActionTextConditions
            options={addressGuardOptions}
            bind:conditions={addressActionGuards}
            createLeaf={createAddressMatch}
            editor={editAddressGuard}
          />
          {#if !addressConditionTree && !backupEvery && tagField !== 'metric'}
            <p class="ui-support">{$t('automation.clearTagRuleHint')}</p>
          {/if}
          {#if usesWebsite}<InputField
              label={$t('automation.rulePreviewWebsite')}
              bind:value={previewWebsite}
            />{/if}
          {#each previewEventFields as { value: field, label } (field)}
            {@const inputLabel =
              previewEventFields.length === 1
                ? $t('automation.rulePreviewEventValue')
                : `${$t('automation.rulePreviewEventValue')} · ${label}`}
            {#if field === 'formType' || field === 'workspaceStatus' || field === 'signupIdentity'}
              <Dropdown
                label={inputLabel}
                value={String(previewValues[field] ?? '')}
                options={field === 'formType'
                  ? formTypeChoices
                  : field === 'signupIdentity'
                    ? identityChoices
                    : workspaceStatusChoices}
                zIndex={PORTAL_Z.dialogMenu}
                onchange={(value) => {
                  previewValues[field] = String(value);
                }}
              />
            {:else if isAddressEventMetric(field as AddressRuleMetric)}
              <InputField
                type="number"
                min="0"
                max="1000000"
                label={inputLabel}
                value={previewValues[field]}
                oninput={(event) => {
                  previewValues[field] = event.currentTarget.valueAsNumber;
                }}
              />
            {:else}
              <InputField
                maxlength={200}
                label={inputLabel}
                value={previewValues[field]}
                oninput={(event) => {
                  previewValues[field] = event.currentTarget.value;
                }}
              />
            {/if}
          {/each}
        {/if}
        <div aria-live="polite" class="ui-support space-y-2">
          {#if addressPreview}
            <p>
              {$t('automation.previewInboxMatches', { values: { count: addressPreview.count } })}
            </p>
            {#if addressPreview.backup}
              <p>
                {$t('automation.addressBackupEvery')} · {$t('automation.previewThresholdProgress', {
                  values: addressPreview.backup,
                })}
              </p>
            {/if}
            {#each addressPreview.samples as row}
              {#if row.eligibleAt}
                <p class="ui-support">
                  {Number.isFinite(row.eligibleAt)
                    ? $t('automation.previewSkippedUntil', {
                        values: { time: new Date(row.eligibleAt).toLocaleString() },
                      })
                    : $t('automation.ruleStoppedAfterRun')}
                </p>
              {/if}
              <div>
                <p class="break-words">{row.address}</p>
                <MatchExplanation checks={row.checks} />
                {#if row.tags}<p>
                    {row.tags
                      .map((tags) => tags.join(', ') || $t('automation.previewNoLabels'))
                      .join(' → ')}
                  </p>{/if}
                {#if row.actions.length}
                  <ul class="list-disc ps-4">
                    {#each row.actions as { kind, outcome, availableAt, checks, changes } (kind)}
                      <li class="break-words">
                        {#if kind === 'reviewAction'}
                          {reviewLabels.find(({ value }) => value === (row.review ?? reviewAction))
                            ?.label || $t('automation.addressRulePropose')}
                          {#if reviewAction === 'switchProvider' && reviewProvider}
                            · {providerChoices.find(({ value }) => value === reviewProvider)
                              ?.label || reviewProvider}
                          {/if}
                        {:else}
                          {addressGuardOptions.find(({ value }) => value === kind)?.label ||
                            (kind === 'tag' ? target.name : '')}
                        {/if}
                        {#if outcome === 'ready'}
                          · {$t('automation.previewReady')}
                        {:else if outcome === 'review'}
                          · {$t('automation.previewRequiresApproval')}
                          {#if availableAt && reviewDelayDays}
                            · {$t('automation.addressReviewAvailableAt', {
                              values: { time: new Date(availableAt).toLocaleString() },
                            })}{/if}
                        {:else if outcome === 'deferred' && row.eligibleAt && Number.isFinite(row.eligibleAt)}
                          · {$t('automation.previewDeferred', {
                            values: { time: new Date(row.eligibleAt).toLocaleString() },
                          })}
                        {:else}
                          · {$t('automation.runSkipped')}
                        {/if}
                        <PreviewChanges {changes} />
                        <MatchExplanation {checks} />
                      </li>
                    {/each}
                  </ul>
                {:else}<p>{$t('automation.previewNoChange')}</p>{/if}
              </div>
            {/each}
            {#if addressPreview.unmatched?.length}
              <p class="ui-label">{$t('automation.previewUnmatchedSamples')}</p>
              {#each addressPreview.unmatched as row}
                <div>
                  <p class="break-words">{row.address}</p>
                  <MatchExplanation checks={row.checks} />
                </div>
              {/each}
            {/if}
          {:else if labelPreview}
            <p>{$t('automation.previewReadyCount', { values: { count: labelPreview.ready } })}</p>
            {#each labelPreview.samples as row}
              <div>
                <p class="break-words">
                  {row.subject || row.address}{#if row.labelDiff}
                    · {row.labelDiff
                      .map((labels) => labels.join(', ') || $t('automation.previewNoLabels'))
                      .join(' → ')}{/if}
                </p>
                <p>
                  {$t(
                    row.status === 'timing' && !Number.isFinite(row.eligibleAt)
                      ? 'automation.ruleStoppedAfterRun'
                      : previewStatusKeys[row.status],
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
                <MatchExplanation checks={row.checks} />
                {#each row.actions as action (action.kind)}
                  {#if action.kind === 'label'}
                    <p>
                      {$t('automation.ruleLabelApplied', {
                        values: { label: target.kind === 'label' ? target.name : '' },
                      })} · {$t(
                        action.outcome === 'ready'
                          ? 'automation.previewReady'
                          : action.outcome === 'review'
                            ? 'automation.previewRequiresApproval'
                            : action.outcome === 'deferred'
                              ? 'automation.previewDeferred'
                              : 'automation.runSkipped',
                        {
                          values: {
                            time: action.eligibleAt ? formatFullDateTime(action.eligibleAt) : '',
                          },
                        }
                      )}
                    </p>
                    <PreviewChanges changes={action.changes} />
                    <MatchExplanation checks={action.checks} />
                  {/if}
                {/each}
              </div>
            {/each}
            {#if labelPreview.unmatched.length}
              <p class="ui-label">{$t('automation.previewUnmatchedSamples')}</p>
              {#each labelPreview.unmatched as row}
                <div>
                  <p class="break-words">{row.subject || row.address}</p>
                  <MatchExplanation checks={row.checks} />
                </div>
              {/each}
            {/if}
          {/if}
        </div>
      </fieldset>
    {/if}
    <div class="flex flex-wrap justify-end gap-2">
      {#if target.kind !== 'schedule'}<Btn
          type="button"
          variant="secondary"
          disabled={busy ||
            testing ||
            (target.kind === 'tag' && tagField === 'metric'
              ? metricCount === undefined
              : !terms.trim() && !(target.kind === 'tag' && addressConditionTree))}
          onclick={() => void testRule()}>{$t('automation.rulePreview')}</Btn
        >{/if}
      {#if target.kind === 'schedule' && due}
        <Btn variant="ghost" disabled={busy} onclick={() => void submit(true)}
          >{$t('automation.cancelAddressBatch')}</Btn
        >
      {/if}
      <Btn
        variant="primary"
        type="submit"
        disabled={busy ||
          (target.kind === 'tag' && reviewAction === 'switchProvider' && !reviewProvider)}
        >{$t('common.save')}</Btn
      >
    </div>
  </form>
{/snippet}
{#if inline}
  {@render form()}
{:else}
  <ModalDialog
    open
    managementStep
    dirty={() =>
      terms !== initialTerms ||
      provider !== initialProvider ||
      (target.kind === 'tag' && (tagOptions !== originalOptions || noteEdited)) ||
      count !== 3 ||
      minutes !== 10}
    busy={() => busy}
    title={$t('automation.ruleAdd')}
    {onClose}
    maxWidth="sm"
  >
    {@render form()}
  </ModalDialog>
{/if}
