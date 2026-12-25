import { browser } from 'wxt/browser';
import { automationTerms, containsAutomationTerm } from '@/features/address/automation-terms.js';
import type { MailboxRuleMatchStats } from '@/features/address/mailbox-rules.js';
import {
  type AutomationPermit,
  executeAutomationPlan,
  readImmediateRuleTiming,
  withAutomationTransaction,
} from '@/features/automation/action-budget.js';
import { ruleActionList, validRuleActionOrder } from '@/features/automation/action-format.js';
import { visitRuleActions } from '@/features/automation/action-runner.js';
import {
  type ActionMatchGuards,
  ADDRESS_GUARD_ACTIONS,
  actionMatchAllowed,
  actionMatchLeaves,
  explainActionMatch,
  validActionMatchGuards,
} from '@/features/automation/action-text-guards.js';
import {
  type CreationTarget,
  getAddressCreationReceipt,
  matchesAddressCreation,
} from '@/features/automation/address-creation-receipts.js';
import { type DeferredRuleTiming, evaluateRules } from '@/features/automation/engine.js';
import {
  claimExecutionStep,
  type ExecutionCursor,
  mayResumeExecution,
  ownsExecutionStep,
} from '@/features/automation/execution-cursor.js';
import { isAutomationQuietNow } from '@/features/automation/execution-policy.js';
import { AUTOMATION_METRIC_KEYS } from '@/features/automation/field-labels.js';
import {
  ADDRESS_EVENT_METRICS,
  type AddressEventFacts,
  type AddressRuleMetric,
  compareNumber,
  FORM_PAGE_TYPES,
  INBOX_METRICS,
  inboxMetrics,
  isAddressEventMetric,
  isAddressSnapshotMetric,
  type MetricValues,
  NUMERIC_COMPARISONS,
  type NumericComparison,
  WORKSPACE_CHANGE_STATUSES,
} from '@/features/automation/fields.js';
import { mailboxScheduleSlots } from '@/features/automation/mailbox-schedule.js';
import {
  describeNumber,
  explainMatchCondition,
  type MatchCheck,
  type MatchConditionGroup,
  matchCheck,
  matchConditionLeaves,
  matchesConditionGroup,
  validMatchConditionTree,
} from '@/features/automation/match-conditions.js';
import {
  type PreviewChange,
  previewAddressLabel,
  previewChange,
} from '@/features/automation/preview-changes.js';
import {
  type RuleControl,
  readRuleControls,
  ruleIsStopped,
} from '@/features/automation/rule-controls.js';
import { addressRuleModel } from '@/features/automation/rule-model.js';
import { automationRuleArea } from '@/features/automation/rule-storage.js';
import {
  ADDRESS_UNDO_FIELDS,
  type AddressUndoField,
  type AddressUndoFields,
  type AutomationRun,
  type RuleRunResult,
  recordImmediateAutomationRun,
} from '@/features/automation/run-history.js';
import { encodeAddressNoteTemplate } from '@/features/automation/templates.js';
import { validRuleTiming } from '@/features/intelligence/rule-validation.js';
import type { SiteWorkflowTrigger } from '@/features/intelligence/site-rules.js';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import { sameAddressLabel, validAddressLabel } from '@/utils/address/address-label.js';
import { isLive } from '@/utils/address/address-status.js';
import { addressTagsList } from '@/utils/address/address-tags.js';
import { loadProviderConfig } from '@/utils/email/email-service.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { logError } from '@/utils/logger.js';
import { withAddressLock, withLock } from '@/utils/mutex.js';
import { getRootDomain } from '@/utils/security/root-domain.js';
import { parseNumberRecord } from '@/utils/storage/rmw.js';
import {
  getRawAddresses,
  parseNotificationSettings,
  setAddresses,
} from '@/utils/storage/storage-keys.js';
import {
  createLockedListRepository,
  createStorageRepository,
} from '@/utils/storage/storage-repository.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { markAddressMutation, UNDO_GENERATION_KEY } from '@/utils/storage/undo-generation.js';
import { toMs } from '@/utils/time/time.js';
import type { Address } from '@/utils/types.js';
import { hostMatchesDomainScope } from '@/utils/validation.js';

export const ADDRESS_BATCH_ALARM = 'scheduledAddressBatch';
const BATCH_LOCK = 'scheduled_address_batch_lock';

type AddressBatch = {
  count: number;
  due: number;
  monthly?: {
    utcMonthDay: number;
    utcTime: string;
    zeroMatches?: { ruleId: string; revision: number; count: number };
  };
  cursor?: { key: string; targets: CreationTarget[] } & (ExecutionCursor | { pending?: true });
};
export const ADDRESS_RULE_TRIGGERS = [
  'address.created',
  'address.archived',
  'address.restored',
  'address.renewed',
  'address.expiring',
  'address.tagChanged',
  'provider.pollFailed',
  'poll.completed',
  'signup.completed',
  'verification.completed',
  'verification.linkOpened',
  'otp.filled',
  'batch.completed',
  'site.visited',
  'autofill.completed',
  'workspace.changed',
] as const;
export type AddressRuleTrigger = (typeof ADDRESS_RULE_TRIGGERS)[number];

export function canRequestSoonerPoll(trigger: AddressRuleTrigger): boolean {
  return (
    trigger !== 'poll.completed' &&
    trigger !== 'provider.pollFailed' &&
    trigger !== 'address.archived'
  );
}
export const ADDRESS_BACKUPS_KEY = 'automationAddressBackups_v1';
export const DELAYED_ADDRESS_RULES_KEY = 'automationDelayedAddressRules';
const DELAYED_ADDRESS_RULE_LIMIT = 256;
const DELAYED_ADDRESS_RULE_TTL = 7 * 86_400_000;

type DelayedAddressRule = {
  key: string;
  ruleId: string;
  revision: number;
  due: number;
  addressId: string;
  createdAt: number;
  expiresAt: number;
  trigger: AddressRuleTrigger;
  website?: string;
  facts?: AddressEventFacts;
};

const ADDRESS_MATCH_FIELDS = [
  'address',
  'domain',
  'website',
  'siteRoot',
  'signupIdentity',
  'instance',
  'status',
  'tag',
  'nickname',
  'addressLabel',
  'pollStatus',
  'pollError',
  'formType',
  'workspaceStatus',
  'tagAdded',
  'tagRemoved',
  'provider',
] as const;
export type AddressMatchField = (typeof ADDRESS_MATCH_FIELDS)[number];

type AddressMetricMatch = {
  field: AddressRuleMetric;
  compare: NumericComparison;
  count: number;
  maxCount?: number;
};

export type AddressMatchCondition =
  | { kind: 'text'; field: AddressMatchField; text: string }
  | { kind: 'metric'; metric: AddressMetricMatch };
export type AddressActionCondition = AddressMatchCondition | string;

export function addressMatchFieldAvailable(field: AddressMatchField, trigger: AddressRuleTrigger) {
  switch (field) {
    case 'website':
    case 'siteRoot':
      return (
        trigger === 'site.visited' ||
        trigger === 'signup.completed' ||
        trigger === 'verification.completed' ||
        trigger === 'verification.linkOpened' ||
        trigger === 'autofill.completed' ||
        trigger === 'otp.filled' ||
        trigger === 'workspace.changed'
      );
    case 'formType':
      return (
        trigger === 'site.visited' || trigger === 'autofill.completed' || trigger === 'otp.filled'
      );
    case 'workspaceStatus':
      return trigger === 'workspace.changed' || trigger === 'otp.filled';
    case 'signupIdentity':
      return (
        trigger === 'address.created' ||
        trigger === 'signup.completed' ||
        trigger === 'verification.completed'
      );
    case 'tagAdded':
    case 'tagRemoved':
      return trigger === 'address.tagChanged';
    default:
      return true;
  }
}

function validAddressMetric(
  value: unknown,
  trigger: AddressRuleTrigger
): value is AddressMetricMatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { field, compare, count, maxCount } = value as AddressMetricMatch;
  return (
    typeof field === 'string' &&
    (isAddressEventMetric(field)
      ? ADDRESS_EVENT_METRICS[field] === trigger
      : INBOX_METRICS.includes(field)) &&
    NUMERIC_COMPARISONS.includes(compare) &&
    typeof count === 'number' &&
    Number.isInteger(count) &&
    Math.abs(count) <= 1_000_000 &&
    (compare !== 'between' ||
      (typeof maxCount === 'number' &&
        Number.isInteger(maxCount) &&
        maxCount >= count &&
        maxCount <= 1_000_000))
  );
}

function validAddressMatchLeaf(
  node: unknown,
  trigger: AddressRuleTrigger
): node is AddressMatchCondition {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  const leaf = node as AddressMatchCondition;
  if (leaf.kind === 'metric')
    return (
      Object.keys(leaf).every((key) => key === 'kind' || key === 'metric') &&
      validAddressMetric(leaf.metric, trigger)
    );
  if (
    leaf.kind !== 'text' ||
    !ADDRESS_MATCH_FIELDS.includes(leaf.field) ||
    !Object.keys(leaf).every((key) => key === 'kind' || key === 'field' || key === 'text') ||
    !addressMatchFieldAvailable(leaf.field, trigger) ||
    typeof leaf.text !== 'string' ||
    leaf.text.length > 200 ||
    !automationTerms(leaf.text).length
  )
    return false;
  if (leaf.field === 'formType')
    return FORM_PAGE_TYPES.some(
      (type) => type === leaf.text && (trigger !== 'otp.filled' || type !== 'unknown')
    );
  if (leaf.field === 'workspaceStatus')
    return WORKSPACE_CHANGE_STATUSES.some((status) => status === leaf.text);
  return leaf.field !== 'signupIdentity' || leaf.text.length <= 128;
}

export function validAddressMatchConditions(
  value: unknown,
  trigger: AddressRuleTrigger
): value is AddressTagRule['conditionTree'] {
  return (
    value === undefined ||
    validMatchConditionTree(value, (leaf): leaf is AddressMatchCondition =>
      validAddressMatchLeaf(leaf, trigger)
    )
  );
}

export function validAddressActionGuards(value: unknown, trigger: AddressRuleTrigger) {
  return validActionMatchGuards<AddressActionCondition>(value, ADDRESS_GUARD_ACTIONS, (leaf) =>
    typeof leaf === 'string'
      ? leaf.length <= 200 && automationTerms(leaf).length > 0
      : validAddressMatchLeaf(leaf, trigger)
  );
}

export type AddressTagRule = {
  tag: string;
  enabled?: boolean;
  updatedAt?: number;
  terms: string;
  conditionTree?: MatchConditionGroup<AddressMatchCondition>;
  actionOrder?: string[];
  executionTiming?: DeferredRuleTiming;
  color: string;
  provider?: string;
  trigger?: AddressRuleTrigger;
  field?: Exclude<AddressMatchField, 'address' | 'provider'>;
  metric?: AddressMetricMatch;
  operation?: 'remove' | 'keep';
  nickname?: string;
  addressLabel?: Address['addressLabel'];
  autoRenew?: 'enable' | 'disable';
  pinned?: boolean;
  pollBackoffMinutes?: number;
  pollSoonMinutes?: number;
  reviewAction?: NonNullable<Address['automationAddressReview']>['action'];
  reviewDelayDays?: number;
  noteCipher?: string;
  reviewBatch?: { count: number; minutes: number };
  backupEvery?: number;
  fleetStop?: true;
  reviewProvider?: string;
  notifyOnProviderReview?: true;
  reviewEmptyOnly?: true;
  workflowId?: string;
  actionGuards?: ActionMatchGuards<AddressActionCondition>;
};

function batches() {
  return createStorageRepository<AddressBatch | null>(
    browser.storage.local,
    ADDRESS_BATCH_ALARM,
    null
  );
}

export function loadAddressBatch() {
  return batches().load();
}

function validBatch(count: number, minutes: number, minimumDelay = 1): boolean {
  return (
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 10 &&
    Number.isInteger(minutes) &&
    minutes >= minimumDelay &&
    minutes <= 10080
  );
}

async function readBatchMatchCount(ruleId: string) {
  const { loadMailboxRules, MAILBOX_RULES_STATS_KEY } = await import(
    '@/features/address/mailbox-rules.js'
  );
  const rule = (await loadMailboxRules(true)).find(({ id, enabled }) => enabled && id === ruleId);
  if (!rule) return undefined;
  const stats = (await browser.storage.local.get(MAILBOX_RULES_STATS_KEY))[
    MAILBOX_RULES_STATS_KEY
  ] as Record<string, MailboxRuleMatchStats> | undefined;
  const count = stats?.[ruleId]?.count ?? 0;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('invalid-address-batch-count');
  return { ruleId, count, revision: rule.updatedAt };
}

export function scheduleAddressBatch(
  count: number,
  minutes: number,
  repeatMonthly = false,
  zeroMatchRuleId?: string
) {
  if (!validBatch(count, minutes, 0)) throw new Error('invalid-address-batch');
  return withLock(BATCH_LOCK, async () => {
    const zeroMatches =
      repeatMonthly && zeroMatchRuleId ? await readBatchMatchCount(zeroMatchRuleId) : undefined;
    if (repeatMonthly && zeroMatchRuleId && !zeroMatches)
      throw new Error('invalid-address-batch-rule');
    const due = Date.now() + Math.max(1_000, minutes * 60_000);
    const first = new Date(due);
    const job: AddressBatch = {
      count,
      due,
      ...(repeatMonthly
        ? {
            monthly: {
              utcMonthDay: first.getUTCDate(),
              utcTime: first.toISOString().slice(11, 16),
              ...(zeroMatches ? { zeroMatches } : {}),
            },
          }
        : {}),
    };
    const repository = batches();
    const previous = await repository.load();
    if (previous?.cursor) throw new Error('address-batch-already-scheduled');
    await repository.save(job);
    try {
      await browser.alarms.create(ADDRESS_BATCH_ALARM, { when: job.due });
    } catch (error) {
      if (previous) await repository.save(previous);
      else await repository.remove();
      throw error;
    }
    return job;
  });
}

export function cancelAddressBatch() {
  return withLock(BATCH_LOCK, async () => {
    await batches().remove();
    await browser.alarms.clear(ADDRESS_BATCH_ALARM);
  });
}

export function restoreAddressBatch(delay = 1000) {
  return withLock(BATCH_LOCK, async () => {
    if (!(await isFeatureEnabled('automation'))) {
      await browser.alarms.clear(ADDRESS_BATCH_ALARM);
      return;
    }
    const job = await loadAddressBatch();
    if (job)
      await browser.alarms.create(ADDRESS_BATCH_ALARM, {
        when: Math.max(Date.now() + delay, job.due),
      });
  });
}

export function runAddressBatch(create: (operationKey: string) => Promise<CreationTarget>) {
  return withLock('scheduled_address_batch_runner_lock', async () => {
    let job = await withLock(BATCH_LOCK, async () => {
      if (!(await isFeatureEnabled('automation'))) return null;
      const current = await loadAddressBatch();
      if (!current || current.due > Date.now()) return null;
      if (current.cursor) return current;
      const filter = current.monthly?.zeroMatches;
      if (filter && current.monthly) {
        const observed = await readBatchMatchCount(filter.ruleId);
        if (!observed || observed.revision !== filter.revision || observed.count !== filter.count) {
          const next = observed
            ? {
                count: current.count,
                due: mailboxScheduleSlots(current.monthly, Date.now()).next,
                monthly: { ...current.monthly, zeroMatches: observed },
              }
            : null;
          await writeWithRetry({
            [ADDRESS_BATCH_ALARM]: next,
            scheduledAddressBatchResult: { created: 0, requested: current.count, skipped: true },
          });
          if (next) await browser.alarms.create(ADDRESS_BATCH_ALARM, { when: next.due });
          return null;
        }
      }
      const started: AddressBatch = {
        ...current,
        cursor: { key: crypto.randomUUID(), targets: [] },
      };
      await batches().save(started);
      return started;
    });
    if (!job?.cursor) return;
    const key = job.cursor.key;
    let interrupted = false;
    for (let index = job.cursor.targets.length; index < job.count; index++) {
      if (!(await isFeatureEnabled('automation'))) return;
      const operationKey = JSON.stringify(['batch', key, index]);
      let result: CreationTarget | undefined;
      const cursor = { pending: job.cursor?.pending === true ? operationKey : job.cursor?.pending };
      if (mayResumeExecution(cursor, false)) {
        const claimed = await withLock(BATCH_LOCK, async () => {
          const current = await loadAddressBatch();
          if (current?.cursor?.key !== key) return false;
          if (current.cursor.pending || current.cursor.targets.length !== index) return false;
          await batches().save({
            ...current,
            cursor: { ...current.cursor, ...claimExecutionStep({}, operationKey) },
          });
          return true;
        });
        if (!claimed) return;
        try {
          result = await create(operationKey);
        } catch (error) {
          logError('Scheduled address creation did not return a result', error);
        }
      }
      const receipt = await getAddressCreationReceipt(operationKey);
      const target = receipt?.target ?? result;
      if (!target) {
        interrupted = true;
        break;
      }
      job = await withLock(BATCH_LOCK, async () => {
        const current = await loadAddressBatch();
        if (current?.cursor?.key !== key) return null;
        const pending = current.cursor.pending === true ? operationKey : current.cursor.pending;
        if (
          !ownsExecutionStep({ pending }, operationKey) ||
          current.cursor.targets.length !== index
        )
          return null;
        const next = {
          ...current,
          cursor: {
            key,
            targets: [
              ...current.cursor.targets,
              {
                id: target.id,
                address: target.address,
                createdAt: target.createdAt,
                provider: target.provider,
              },
            ],
          },
        };
        await batches().save(next);
        return next;
      });
      if (!job) return;
    }
    const finalized = await withAddressLock(() =>
      withLock(BATCH_LOCK, async () => {
        const current = await loadAddressBatch();
        if (current?.cursor?.key !== key) return false;
        const { targets } = current.cursor;
        const created = targets.length;
        const addresses = await getRawAddresses();
        const recipients = new Set(
          addresses
            .filter((address) => targets.some((target) => matchesAddressCreation(address, target)))
            .map(({ id }) => id)
        );
        const next: AddressBatch | null =
          !interrupted && current.monthly
            ? {
                count: current.count,
                monthly: current.monthly,
                due: mailboxScheduleSlots(current.monthly, Date.now()).next,
              }
            : null;
        await applyAddressAutomationEventUnlocked(
          'batch.completed',
          recipients,
          undefined,
          {
            [ADDRESS_BATCH_ALARM]: next,
            scheduledAddressBatchResult: {
              created,
              requested: current.count,
              ...(interrupted ? { interrupted } : {}),
            },
          },
          undefined,
          { batchCreated: created, batchRequested: current.count }
        );
        return true;
      })
    );
    if (finalized && !interrupted && job.monthly) await restoreAddressBatch();
    if (finalized && interrupted)
      await recordImmediateAutomationRun({
        triggers: ['batch.completed'],
        plannedActions: job.count,
        completedActions: job.cursor?.targets.length ?? 0,
        failedActions: 1,
      });
  });
}

function validFallbackProvider(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value === 'demo') return false;
  try {
    return loadProviderConfig(value)?.id === value;
  } catch {
    return false;
  }
}

export function isAddressTagRule(value: unknown): value is AddressTagRule {
  if (!value || typeof value !== 'object') return false;
  const rule = value as Partial<AddressTagRule>;
  if (
    !validRuleActionOrder('addressTagRules', rule.actionOrder) ||
    !validRuleTiming(rule.executionTiming, true)
  )
    return false;
  return (
    typeof rule.tag === 'string' &&
    rule.tag.trim().length > 0 &&
    (rule.enabled === undefined || typeof rule.enabled === 'boolean') &&
    (rule.updatedAt === undefined || Number.isSafeInteger(rule.updatedAt)) &&
    typeof rule.terms === 'string' &&
    rule.terms.length <= 200 &&
    typeof rule.color === 'string' &&
    validAddressActionGuards(rule.actionGuards, rule.trigger ?? 'address.created') &&
    (rule.provider === undefined || typeof rule.provider === 'string') &&
    (rule.trigger === undefined || ADDRESS_RULE_TRIGGERS.includes(rule.trigger)) &&
    validAddressMatchConditions(rule.conditionTree, rule.trigger ?? 'address.created') &&
    (rule.field === undefined ||
      [
        'domain',
        'website',
        'siteRoot',
        'signupIdentity',
        'instance',
        'status',
        'tag',
        'nickname',
        'addressLabel',
        'pollStatus',
        'pollError',
        'formType',
        'workspaceStatus',
        'tagAdded',
        'tagRemoved',
      ].includes(rule.field)) &&
    (rule.field !== 'formType' ||
      ((rule.trigger === 'autofill.completed' ||
        rule.trigger === 'site.visited' ||
        (rule.trigger === 'otp.filled' && rule.terms !== 'unknown')) &&
        FORM_PAGE_TYPES.some((type) => type === rule.terms))) &&
    (rule.field !== 'workspaceStatus' ||
      ((rule.trigger === 'workspace.changed' || rule.trigger === 'otp.filled') &&
        WORKSPACE_CHANGE_STATUSES.some((status) => status === rule.terms))) &&
    (rule.field !== 'signupIdentity' ||
      (((rule.trigger ?? 'address.created') === 'address.created' ||
        rule.trigger === 'signup.completed' ||
        rule.trigger === 'verification.completed') &&
        !!rule.terms.trim() &&
        rule.terms.length <= 128)) &&
    (!['tagAdded', 'tagRemoved'].includes(rule.field ?? '') ||
      rule.trigger === 'address.tagChanged') &&
    (rule.metric === undefined ||
      validAddressMetric(rule.metric, rule.trigger ?? 'address.created')) &&
    (rule.operation === undefined || rule.operation === 'remove' || rule.operation === 'keep') &&
    (rule.nickname === undefined ||
      (typeof rule.nickname === 'string' &&
        !!rule.nickname.trim() &&
        rule.nickname.length <= 64)) &&
    (rule.addressLabel === undefined || validAddressLabel(rule.addressLabel)) &&
    (rule.autoRenew === undefined || rule.autoRenew === 'enable' || rule.autoRenew === 'disable') &&
    (rule.pinned === undefined || typeof rule.pinned === 'boolean') &&
    (rule.pollBackoffMinutes === undefined ||
      (rule.trigger === 'provider.pollFailed' &&
        Number.isInteger(rule.pollBackoffMinutes) &&
        rule.pollBackoffMinutes >= 1 &&
        rule.pollBackoffMinutes <= 120)) &&
    (rule.pollSoonMinutes === undefined ||
      (canRequestSoonerPoll(rule.trigger ?? 'address.created') &&
        Number.isInteger(rule.pollSoonMinutes) &&
        rule.pollSoonMinutes >= 1 &&
        rule.pollSoonMinutes <= 60)) &&
    (rule.reviewAction === undefined ||
      ['archive', 'delete', 'renew', 'batch', 'copy', 'share', 'switchProvider'].includes(
        rule.reviewAction
      )) &&
    (rule.reviewAction === 'switchProvider'
      ? validFallbackProvider(rule.reviewProvider)
      : rule.reviewProvider === undefined) &&
    (rule.notifyOnProviderReview === undefined ||
      (rule.notifyOnProviderReview === true &&
        rule.trigger === 'provider.pollFailed' &&
        rule.reviewAction === 'switchProvider')) &&
    (rule.reviewDelayDays === undefined ||
      (rule.reviewAction === 'archive' &&
        Number.isInteger(rule.reviewDelayDays) &&
        rule.reviewDelayDays >= 1 &&
        rule.reviewDelayDays <= 365)) &&
    (rule.reviewEmptyOnly === undefined ||
      (rule.reviewEmptyOnly === true && rule.reviewAction === 'delete')) &&
    (rule.workflowId === undefined ||
      (typeof rule.workflowId === 'string' &&
        !!rule.workflowId.trim() &&
        rule.workflowId.length <= 128)) &&
    (rule.noteCipher === undefined ||
      (typeof rule.noteCipher === 'string' &&
        rule.noteCipher.startsWith('_enc_:') &&
        rule.noteCipher.length <= 4096)) &&
    (rule.backupEvery === undefined ||
      ((rule.trigger ?? 'address.created') === 'address.created' &&
        Number.isInteger(rule.backupEvery) &&
        rule.backupEvery >= 1 &&
        rule.backupEvery <= 100)) &&
    (rule.fleetStop === undefined ||
      (rule.fleetStop === true &&
        (rule.trigger ?? 'address.created') === 'address.created' &&
        rule.metric?.field === 'addressCount')) &&
    (rule.reviewAction === 'batch'
      ? !!rule.reviewBatch && validBatch(rule.reviewBatch.count, rule.reviewBatch.minutes)
      : rule.reviewBatch === undefined) &&
    (rule.operation !== 'keep' ||
      !!rule.nickname ||
      !!rule.addressLabel ||
      !!rule.noteCipher ||
      !!rule.autoRenew ||
      rule.pinned !== undefined ||
      !!rule.reviewAction ||
      !!rule.workflowId ||
      !!rule.backupEvery ||
      !!rule.fleetStop ||
      !!rule.pollBackoffMinutes ||
      !!rule.pollSoonMinutes)
  );
}

export function addressRuleIdentity({ tag, trigger }: AddressTagRule): string {
  return JSON.stringify([trigger ?? 'address.created', tag.trim().toLowerCase()]);
}

export function addressRuleUsesField(rule: AddressTagRule, field: AddressMatchField): boolean {
  return (
    rule.field === field ||
    [...matchConditionLeaves(rule.conditionTree), ...actionMatchLeaves(rule.actionGuards)].some(
      (leaf) => typeof leaf !== 'string' && leaf.kind === 'text' && leaf.field === field
    )
  );
}

export function parseAddressTagRules(value: unknown): AddressTagRule[] {
  return Array.isArray(value) ? value.filter(isAddressTagRule) : [];
}

function tagRules() {
  return createLockedListRepository<AddressTagRule>(automationRuleArea(), 'addressTagRules', {
    lockName: 'address_tag_rules_lock',
    parse: parseAddressTagRules,
    maxItems: 40,
    overflow: 'reject',
    preserveUnparsed: true,
  });
}

/** Throws on a read failure, for callers that would discard work on an empty list. */
async function loadAddressTagRulesStrict() {
  const rules = (await isFeatureEnabled('automation')) ? await tagRules().load() : [];
  await attachInboxMetrics(rules);
  return rules;
}

export async function loadAddressTagRules() {
  try {
    return await loadAddressTagRulesStrict();
  } catch (error) {
    logError('Could not read address automation rules', error);
    return [];
  }
}

const inboxesForAddressRules = new WeakMap<AddressTagRule, Map<string, MetricValues>>();
async function attachInboxMetrics(rules: AddressTagRule[]) {
  const needsMetric = (field: AddressRuleMetric) =>
    !isAddressEventMetric(field) && !isAddressSnapshotMetric(field);
  const needsMail = ({ metric, reviewEmptyOnly, conditionTree, actionGuards }: AddressTagRule) =>
    reviewEmptyOnly ||
    (metric && needsMetric(metric.field)) ||
    [...matchConditionLeaves(conditionTree), ...actionMatchLeaves(actionGuards)].some(
      (leaf) => typeof leaf !== 'string' && leaf.kind === 'metric' && needsMetric(leaf.metric.field)
    );
  if (!rules.some(needsMail)) return;
  const { readInboxMetrics } = await import('@/features/address/mailbox-rules.js');
  const addresses = await getRawAddresses();
  const now = Date.now();
  const [values, { lastMessageTimestamps }] = await Promise.all([
    readInboxMetrics(addresses, now),
    browser.storage.local.get('lastMessageTimestamps'),
  ]);
  const timestamps = parseNumberRecord(lastMessageTimestamps);
  const seen = new Set<string>();
  for (const address of addresses) {
    const key = address.address.toLowerCase();
    if (seen.has(key)) {
      values.delete(key);
      continue;
    }
    seen.add(key);
    const metrics = values.get(key);
    const lastMessageAt = Math.max(
      Number.isFinite(address.createdAt) ? address.createdAt : 0,
      toMs(timestamps[address.id] ?? 0)
    );
    if (metrics && lastMessageAt > 0 && lastMessageAt <= now) {
      metrics.lastMessageAgeDays = Math.min(
        metrics.lastMessageAgeDays ?? Infinity,
        Math.floor((now - lastMessageAt) / 86_400_000)
      );
    }
  }
  for (const rule of rules) {
    if (needsMail(rule)) inboxesForAddressRules.set(rule, values);
  }
}

export async function saveAddressTagRule(rule: AddressTagRule, note?: string) {
  if (note !== undefined && note.length > 500) throw new Error('invalid-address-note');
  const trigger = rule.trigger ?? 'address.created';
  const others = (item: AddressTagRule) =>
    item.tag.toLowerCase() !== rule.tag.toLowerCase() ||
    (item.trigger ?? 'address.created') !== trigger;
  return withAddressLock(async () => {
    const active =
      rule.conditionTree !== undefined ||
      !!rule.metric ||
      !!rule.backupEvery ||
      automationTerms(rule.terms).length > 0;
    const prior = (await tagRules().load()).find((item) => !others(item));
    const nextRule = {
      ...rule,
      noteCipher: prior?.noteCipher,
      updatedAt: Math.max(Date.now(), (prior?.updatedAt ?? 0) + 1),
    };
    if (note !== undefined) {
      const { encryptSecret } = await import('@/utils/security/crypto.js');
      nextRule.noteCipher =
        (await encryptSecret(encodeAddressNoteTemplate(note.trim()))) || undefined;
    }
    if (active && !isAddressTagRule(nextRule)) throw new Error('invalid-address-tag-rule');
    await tagRules().update((rules) => {
      const next = rules.filter(others);
      if (active) next.push(nextRule);
      return next;
    });
    if (
      active &&
      rule.enabled !== false &&
      (rule.trigger === undefined || rule.trigger === 'address.created')
    ) {
      await attachInboxMetrics([nextRule]);
      const addresses = await getRawAddresses();
      await commitAddressRuleChanges(
        (apply) => {
          const updated = addresses.map((address) => apply(address));
          return {
            value: undefined,
            write: async (patch) => {
              if (updated.some((address, index) => address !== addresses[index]))
                await setAddresses(updated, patch);
              else if (Object.keys(patch).length) await writeWithRetry(patch);
            },
          };
        },
        [nextRule],
        undefined,
        undefined,
        'existing'
      );
    }
    await markAddressMutation();
  });
}

function canEnableAutomatedRenewal(address: Address): boolean {
  if (
    address.accountStatus === 'archived' ||
    address.expiresAt <= Date.now() ||
    !(address.token || address.sidToken)
  )
    return false;
  try {
    const config = loadProviderConfig(address.provider);
    return Boolean(
      config.expiry?.renewalMethod &&
        (config.expiry.renewable || config.capabilities?.supportsRenew)
    );
  } catch {
    return false;
  }
}

function matchesAddressTagRule(
  address: Address,
  rule: AddressTagRule,
  trigger: AddressRuleTrigger,
  website?: string,
  now = Date.now(),
  facts?: AddressEventFacts
): boolean {
  if (
    (rule.trigger ?? 'address.created') !== trigger ||
    (trigger === 'site.visited' &&
      addressRuleUsesField(rule, 'formType') !== Boolean(facts?.formType)) ||
    (rule.provider && rule.provider !== address.provider)
  )
    return false;
  const matchLeaf = addressConditionMatcher(address, rule, now, website, facts);
  const condition = addressBaseCondition(rule);
  return (
    (!condition || matchLeaf(condition) === true) &&
    (!rule.conditionTree || matchesConditionGroup(rule.conditionTree, matchLeaf))
  );
}

function addressBaseCondition(rule: AddressTagRule): AddressMatchCondition | undefined {
  if (rule.metric) return { kind: 'metric', metric: rule.metric };
  if (!rule.terms.trim() && (rule.conditionTree || (rule.backupEvery && !rule.field)))
    return undefined;
  return { kind: 'text', field: rule.field ?? 'address', text: rule.terms };
}

export const ADDRESS_MATCH_FIELD_KEYS = {
  address: 'automation.addressRuleAddress',
  domain: 'automation.addressRuleDomain',
  instance: 'automation.addressRuleInstance',
  status: 'automation.addressRuleStatus',
  nickname: 'automation.addressNicknameField',
  addressLabel: 'automation.addressLabel',
  pollStatus: 'automation.fieldPollStatus',
  pollError: 'automation.fieldPollError',
  tag: 'automation.ruleInboxTag',
  provider: 'intelligence.ruleProviderLabel',
  website: 'automation.addressRuleWebsite',
  siteRoot: 'automation.siteRoot',
  signupIdentity: 'automation.signupIdentity',
  formType: 'automation.fieldFormType',
  workspaceStatus: 'automation.fieldWorkspaceStatus',
  tagAdded: 'automation.fieldTagAdded',
  tagRemoved: 'automation.fieldTagRemoved',
} as const satisfies Record<AddressMatchField, string>;

function describeAddressCondition(leaf: AddressActionCondition) {
  if (typeof leaf === 'string')
    return { labelKey: ADDRESS_MATCH_FIELD_KEYS.address, expected: leaf };
  if (leaf.kind === 'text')
    return { labelKey: ADDRESS_MATCH_FIELD_KEYS[leaf.field], expected: leaf.text };
  const { field, compare, count, maxCount } = leaf.metric;
  return {
    labelKey: AUTOMATION_METRIC_KEYS[field],
    expected: describeNumber(compare, count, maxCount),
  };
}

function addressConditionMatcher(
  address: Address,
  rule: AddressTagRule,
  now: number,
  website?: string,
  facts?: AddressEventFacts
) {
  return (leaf: AddressActionCondition): boolean | undefined => {
    if (typeof leaf === 'string')
      return containsAutomationTerm(address.address, automationTerms(leaf));
    if (leaf.kind === 'text')
      return matchesAddressText(address, leaf.field, leaf.text, now, website, facts);
    const { field, compare, count, maxCount } = leaf.metric;
    const value = isAddressEventMetric(field)
      ? facts?.[field]
      : isAddressSnapshotMetric(field)
        ? inboxMetrics(address, undefined, () => false, now)[field]
        : inboxesForAddressRules.get(rule)?.get(address.address.toLowerCase())?.[field];
    return compareNumber(value, compare, count, maxCount);
  };
}

function matchesAddressText(
  address: Address,
  field: AddressMatchField,
  text: string,
  now: number,
  website?: string,
  facts?: AddressEventFacts
): boolean | undefined {
  const terms = automationTerms(text);
  switch (field) {
    case 'formType':
      return facts?.formType === undefined ? undefined : facts.formType === text;
    case 'workspaceStatus':
      return facts?.workspaceStatus === undefined ? undefined : facts.workspaceStatus === text;
    case 'tagAdded':
      return facts?.addedTags?.some((tag) => terms.includes(tag));
    case 'tagRemoved':
      return facts?.removedTags?.some((tag) => terms.includes(tag));
    case 'website':
      return website ? terms.some((scope) => hostMatchesDomainScope(website, scope)) : undefined;
    case 'siteRoot':
      return website ? terms.includes(getRootDomain(website)) : undefined;
    case 'signupIdentity':
      return facts?.identityId === undefined ? undefined : facts.identityId === text;
    case 'provider':
      return terms.includes(address.provider.toLowerCase());
    case 'domain':
      return containsAutomationTerm(address.address.split('@')[1] ?? '', terms);
    case 'instance':
      return !!address.instanceUrl && containsAutomationTerm(address.instanceUrl, terms);
    case 'status': {
      const status =
        address.accountStatus === 'archived'
          ? 'archived'
          : address.expiresAt > 0 && address.expiresAt <= now
            ? 'expired'
            : 'active';
      return terms.includes(status);
    }
    case 'nickname':
      return !!address.nickname && containsAutomationTerm(address.nickname, terms);
    case 'addressLabel':
      return (
        !!address.addressLabel?.text && containsAutomationTerm(address.addressLabel.text, terms)
      );
    case 'pollStatus':
      return terms.includes(address.mailboxRefreshFailure?.kind ?? 'ok');
    case 'pollError': {
      const failure = address.mailboxRefreshFailure;
      if (!failure) return undefined;
      return (
        (typeof failure.errorKey === 'string' && terms.includes(failure.errorKey.toLowerCase())) ||
        (failure.httpStatus !== undefined && terms.includes(String(failure.httpStatus)))
      );
    }
    case 'tag':
      return addressTagsList(address).some(({ name }) => terms.includes(name.toLowerCase()));
    default:
      return containsAutomationTerm(address.address, terms);
  }
}

function addressTimingTarget(address: Address) {
  return JSON.stringify([address.id, address.createdAt]);
}

export function applyAddressTagRules(
  address: Address,
  rules: readonly AddressTagRule[],
  trigger: AddressRuleTrigger = 'address.created',
  website?: string,
  now = Date.now(),
  permit?: AutomationPermit,
  facts?: AddressEventFacts,
  prepareWorkflow?: (rule: AddressTagRule) => (() => void) | undefined,
  countBackup?: (rule: AddressTagRule) => void,
  defer?: (rule: AddressTagRule, delayMinutes: number) => boolean,
  observe?: (rule: AddressTagRule, changes: string[]) => void
): Address {
  if (address.accountStatus === 'deleted') return address;
  const originalTags = addressTagsList(address);
  let tags = originalTags;
  let next = address;
  let claimed = new Set<string>();
  for (const { rule: model } of evaluateRules(rules, trigger, addressRuleModel, (rule) =>
    matchesAddressTagRule(address, rule, trigger, website, now, facts)
  )) {
    const { source } = model;
    const { delayMinutes: delay, ...timing } = source.executionTiming ?? {};
    if (delay && (defer?.(source, delay) ?? true)) continue;
    const before = next;
    const beforeTags = tags;
    const beforeClaims = claimed;
    let enqueueWorkflow: (() => void) | undefined;
    let backup = false;
    let fleetStop = false;
    claimed = new Set(claimed);
    const matchActionCondition = addressConditionMatcher(address, source, now, website, facts);
    visitRuleActions('addressTagRules', source, ({ kind }) => {
      if (!actionMatchAllowed(source.actionGuards?.[kind], matchActionCondition)) return;
      switch (kind) {
        case 'fleetStop':
          fleetStop = !!source.fleetStop && facts?.addressCount !== undefined;
          break;
        case 'backupEvery':
          backup = trigger === 'address.created' && !!source.backupEvery && !!countBackup;
          break;
        case 'workflowId':
          if (!claimed.has('workflow') && source.workflowId) {
            enqueueWorkflow = prepareWorkflow?.(source);
            if (enqueueWorkflow) claimed.add('workflow');
          }
          break;
        case 'pollBackoffMinutes': {
          if (
            !claimed.has('backoff') &&
            source.pollBackoffMinutes &&
            trigger === 'provider.pollFailed'
          ) {
            claimed.add('backoff');
            next = {
              ...next,
              providerPollBackoffUntil: Math.max(
                next.providerPollBackoffUntil ?? 0,
                now + source.pollBackoffMinutes * 60_000
              ),
            };
          }
          break;
        }
        case 'pollSoonMinutes': {
          if (
            !claimed.has('pollSoon') &&
            source.pollSoonMinutes &&
            canRequestSoonerPoll(trigger) &&
            isLive(next, now)
          ) {
            claimed.add('pollSoon');
            const due = now + source.pollSoonMinutes * 60_000;
            if (!next.providerPollSoonAt || due < next.providerPollSoonAt)
              next = { ...next, providerPollSoonAt: due };
          }
          break;
        }
        case 'nickname': {
          if (source.nickname && !claimed.has('rename')) {
            claimed.add('rename');
            if (next.nickname !== source.nickname.trim())
              next = { ...next, nickname: source.nickname.trim() };
          }
          break;
        }
        case 'addressLabel': {
          if (source.addressLabel && !claimed.has('addressLabel')) {
            claimed.add('addressLabel');
            if (!sameAddressLabel(next.addressLabel, source.addressLabel))
              next = { ...next, addressLabel: source.addressLabel };
          }
          break;
        }
        case 'autoRenew': {
          if (source.autoRenew && !claimed.has('renewal')) {
            claimed.add('renewal');
            const enable = source.autoRenew === 'enable';
            const allowed = !enable || canEnableAutomatedRenewal(address);
            if (allowed && Boolean(next.autoExtend) !== enable)
              next = {
                ...next,
                autoExtend: enable,
                renewalFailCount: 0,
                lastFailureAt: undefined,
                nextRetryAt: undefined,
                unarchiveAfterRenewal: undefined,
              };
          }
          break;
        }
        case 'pinned': {
          if (!claimed.has('pin') && source.pinned !== undefined) {
            claimed.add('pin');
            if (Boolean(next.pinned) !== source.pinned) next = { ...next, pinned: source.pinned };
          }
          break;
        }
        case 'noteCipher': {
          if (!claimed.has('note') && source.noteCipher) {
            claimed.add('note');
            if (next.automationNote !== source.noteCipher)
              next = { ...next, automationNote: source.noteCipher };
          }
          break;
        }
        case 'reviewAction': {
          if (
            !claimed.has('review') &&
            source.reviewAction &&
            (!source.reviewEmptyOnly ||
              inboxesForAddressRules.get(source)?.get(address.address.toLowerCase())
                ?.messageCount === 0) &&
            (source.reviewAction !== 'switchProvider' || source.reviewProvider !== next.provider)
          ) {
            claimed.add('review');
            const signature = reviewSignature(source);
            if (
              (signature !== next.automationAddressReview?.signature ||
                next.address !== next.automationAddressReview?.address) &&
              (source.reviewAction !== 'archive' || next.accountStatus !== 'archived')
            ) {
              next = {
                ...next,
                automationAddressReview: {
                  action: source.reviewAction,
                  batch: source.reviewBatch,
                  ...(source.reviewProvider ? { providerId: source.reviewProvider } : {}),
                  signature,
                  address: next.address,
                  requestedAt: now,
                  ...(source.reviewDelayDays
                    ? { availableAt: now + source.reviewDelayDays * 86_400_000 }
                    : {}),
                },
              };
            }
          }
          break;
        }
        case 'tag': {
          const name = source.tag.trim().toLowerCase();
          const tagClaim = `tag:${name}`;
          if (source.operation !== 'keep' && name && !claimed.has(tagClaim)) {
            claimed.add(tagClaim);
            const present = tags.some((tag) => tag.name.toLowerCase() === name);
            if (present !== (source.operation !== 'remove'))
              tags = present
                ? tags.filter((tag) => tag.name.toLowerCase() !== name)
                : [...tags, { name: source.tag.trim(), color: source.color }];
          }
          break;
        }
      }
    });
    const changes = [
      beforeTags !== tags && 'tag',
      before.nickname !== next.nickname && 'nickname',
      !sameAddressLabel(before.addressLabel, next.addressLabel) && 'addressLabel',
      before.pinned !== next.pinned && 'pinned',
      before.autoExtend !== next.autoExtend && 'autoRenew',
      before.providerPollBackoffUntil !== next.providerPollBackoffUntil && 'pollBackoffMinutes',
      before.providerPollSoonAt !== next.providerPollSoonAt && 'pollSoonMinutes',
      before.automationNote !== next.automationNote && 'noteCipher',
      before.automationAddressReview !== next.automationAddressReview && 'reviewAction',
      !!enqueueWorkflow && 'workflowId',
      backup && 'backupEvery',
      fleetStop && 'fleetStop',
    ].filter((kind): kind is string => typeof kind === 'string');
    if (
      permit &&
      !permit(
        `address:${model.id}`,
        source.updatedAt ?? 0,
        changes.length,
        true,
        timing,
        undefined,
        addressTimingTarget(address)
      )
    ) {
      next = before;
      tags = beforeTags;
      claimed = beforeClaims;
    } else {
      observe?.(source, changes);
      enqueueWorkflow?.();
      if (backup) countBackup?.(source);
    }
  }
  return tags === originalTags ? next : { ...next, tags };
}

export function addressAutomationIsStopped(
  rule: AddressTagRule,
  controls: ReadonlyMap<string, RuleControl>
) {
  return ruleIsStopped(
    { id: `address:${addressRuleModel(rule, 0).id}`, updatedAt: rule.updatedAt ?? 0 },
    controls
  );
}

export function runAddressAutomation(
  address: Address,
  rules: readonly AddressTagRule[],
  trigger: AddressRuleTrigger = 'address.created',
  website?: string,
  now = Date.now()
): Promise<Address> {
  if (
    !rules.some((rule) => rule.enabled !== false && (rule.trigger ?? 'address.created') === trigger)
  )
    return Promise.resolve(address);
  return executeAutomationPlan(
    (permit) => applyAddressTagRules(address, rules, trigger, website, now, permit),
    address,
    now
  );
}

/** Commit address changes and their Activity receipt together while holding the address lock. */
export function commitAddressRuleChanges<T>(
  run: (
    apply: (
      address: Address,
      trigger?: AddressRuleTrigger,
      website?: string,
      facts?: AddressEventFacts
    ) => Address
  ) => {
    value: T;
    write: (patch: Record<string, unknown>) => Promise<void>;
  },
  rules: readonly AddressTagRule[],
  now = Date.now(),
  siteEvent?: {
    host: string;
    triggers: readonly Extract<SiteWorkflowTrigger, AddressRuleTrigger>[];
  },
  source: 'event' | 'existing' | 'deferred' = 'event'
): Promise<T> {
  if (!rules.length && !siteEvent) {
    const { value, write } = run((address) => address);
    return write({}).then(() => value);
  }
  return withAutomationTransaction(async (permit, commit, stopRule) => {
    const triggers = new Set<AddressRuleTrigger>();
    const ruleResults = new Map<string, RuleRunResult>();
    const undoRows = new Map<
      string,
      NonNullable<NonNullable<AutomationRun['undo']>['addressFields']>[number]
    >();
    let undoSafe = !siteEvent;
    let queuedProviderReview = false;
    let completedActions = 0;
    let fleetStopped = false;
    const providerAlerts = new Map<string, string>();
    const delayed =
      source === 'event' &&
      rules.some((rule) => rule.enabled !== false && rule.executionTiming?.delayMinutes)
        ? await readDelayedAddressRules(now)
        : undefined;
    let delayedChanged = false;
    const backups =
      source !== 'existing' && rules.some((rule) => rule.enabled !== false && rule.backupEvery)
        ? await readAddressBackups()
        : undefined;
    let backupsChanged = false;
    const workflowState = rules.some((rule) => rule.enabled !== false && rule.workflowId)
      ? await loadAddressWorkflowReviews()
      : undefined;
    const { value, write } = run((address, trigger = 'address.created', website, facts) => {
      const updated = applyAddressTagRules(
        address,
        rules,
        trigger,
        website,
        now,
        (...args) => {
          if (!permit(...args)) return false;
          if (args[2]) triggers.add(trigger);
          completedActions += args[2];
          if (args[2]) {
            const [key, revision, actions] = args;
            const prior = ruleResults.get(key);
            ruleResults.set(key, {
              scope: 'address',
              id: key.slice('address:'.length),
              revision,
              matches: (prior?.matches ?? 0) + 1,
              completed: (prior?.completed ?? 0) + actions,
              failed: 0,
            });
          }
          return true;
        },
        facts,
        workflowState ? (rule) => workflowState.prepare(address, rule, website) : undefined,
        backups
          ? (rule) => {
              const id = addressRuleIdentity(rule);
              const revision = rule.updatedAt ?? 0;
              const current = backups.get(id);
              const previous = current?.revision === revision ? current : undefined;
              const count = (previous?.count ?? 0) + 1;
              const reached = count >= (rule.backupEvery ?? Infinity);
              backups.delete(id);
              backups.set(id, {
                revision,
                count: reached ? 0 : count,
                pending: !!previous?.pending || reached,
              });
              backupsChanged = true;
            }
          : undefined,
        (rule, delay) => {
          if (source === 'deferred') return false;
          if (!delayed) return true;
          const ruleId = addressRuleIdentity(rule);
          const revision = rule.updatedAt ?? 0;
          const key = JSON.stringify([
            ruleId,
            revision,
            address.id,
            address.createdAt,
            website,
            facts,
          ]);
          if (!delayed.has(key) && delayed.size < DELAYED_ADDRESS_RULE_LIMIT) {
            delayed.set(key, {
              key,
              ruleId,
              revision,
              due: now + delay * 60_000,
              addressId: address.id,
              createdAt: address.createdAt,
              expiresAt: address.expiresAt,
              trigger,
              website,
              facts,
            });
            delayedChanged = true;
          }
          return true;
        },
        (rule, changes) => {
          const receipt = ruleResults.get(`address:${addressRuleModel(rule, 0).id}`);
          if (receipt) receipt.name = rule.tag;
          if (rule.notifyOnProviderReview && changes.includes('reviewAction'))
            providerAlerts.set(address.id, address.address);
          if (!changes.includes('fleetStop')) return;
          stopRule(`address:${addressRuleModel(rule, 0).id}`, rule.updatedAt ?? 0);
          fleetStopped = true;
        }
      );
      if (address !== updated && address.id && Number.isFinite(address.createdAt)) {
        const equals = (before: unknown, after: unknown) =>
          JSON.stringify(before) === JSON.stringify(after);
        const previous = undoRows.get(address.id);
        const tracked: AddressUndoField[] = [...ADDRESS_UNDO_FIELDS, 'automationNote'];
        const fields = tracked.filter(
          (field) => previous?.fields?.includes(field) || !equals(address[field], updated[field])
        );
        queuedProviderReview ||=
          address.automationAddressReview !== updated.automationAddressReview;
        if (previous?.fields?.some((field) => !equals(previous.after[field], address[field])))
          undoSafe = false;
        if (fields.length) {
          const before: AddressUndoFields = Object.fromEntries(
            fields.map((field) => [
              field,
              previous?.fields?.includes(field) ? previous.before[field] : address[field],
            ])
          );
          const after: AddressUndoFields = Object.fromEntries(
            fields.map((field) => [field, updated[field]])
          );
          const changed = fields.filter((field) => !equals(before[field], after[field]));
          if (!changed.length) undoRows.delete(address.id);
          else
            undoRows.set(address.id, {
              id: address.id,
              address: address.address,
              createdAt: address.createdAt,
              fields: changed,
              before,
              after,
            });
        }
      }
      return updated;
    });
    let reviews: Record<string, unknown> | undefined;
    let siteResults: RuleRunResult[] | undefined;
    if (siteEvent) {
      const { planSiteWorkflowReviews, stageSiteSignupPreference } = await import(
        '@/features/intelligence/site-rules.js'
      );
      const planned = await planSiteWorkflowReviews(
        siteEvent.host,
        siteEvent.triggers,
        permit,
        workflowState?.reviews
      );
      for (const trigger of planned.triggers) triggers.add(trigger);
      completedActions += planned.triggers.length;
      reviews = planned.patch;
      siteResults = planned.ruleResults;
      if (siteEvent.triggers.includes('signup.completed')) {
        const staged = await stageSiteSignupPreference(siteEvent.host, permit);
        if (staged) {
          triggers.add('signup.completed');
          completedActions++;
          reviews = { ...reviews, ...staged.patch };
          siteResults = [
            ...(siteResults ?? []),
            {
              scope: 'site',
              id: staged.rule.id,
              name: staged.rule.name,
              revision: staged.rule.updatedAt,
              completed: 1,
              failed: 0,
            },
          ];
        }
      }
    }
    const workflowPatch = workflowState?.patch();
    const mixedRun =
      queuedProviderReview || backupsChanged || workflowPatch || fleetStopped || delayedChanged;
    const undo =
      undoSafe && undoRows.size
        ? {
            ...(mixedRun ? { localOnly: true as const } : {}),
            addressFields: [...undoRows.values()],
            labels: [],
            expiries: [],
          }
        : undefined;
    await commit(
      (patch) =>
        write({
          ...patch,
          ...workflowPatch,
          ...reviews,
          ...(delayedChanged && delayed
            ? { [DELAYED_ADDRESS_RULES_KEY]: [...delayed.values()] }
            : {}),
          ...(backupsChanged && backups ? { [ADDRESS_BACKUPS_KEY]: [...backups].slice(-100) } : {}),
        }),
      {
        triggers: [...triggers],
        plannedActions: completedActions,
        completedActions,
        failedActions: 0,
        ruleResults: [...ruleResults.values(), ...(siteResults ?? [])],
        undo: undo && JSON.stringify(undo).length <= 8192 ? undo : undefined,
      }
    );
    if (fleetStopped) {
      void browser.runtime
        .sendMessage({
          type: 'automationToast',
          text: tSync('automation.fleetStopToast'),
          warning: true,
        })
        .catch(() => {});
    }
    if (providerAlerts.size) {
      await notifyProviderReviews(providerAlerts).catch((error) =>
        logError('Could not send provider review notifications', error)
      );
    }
    return value;
  }, now);
}

async function notifyProviderReviews(alerts: ReadonlyMap<string, string>) {
  if (!browser.notifications?.create || (await isAutomationQuietNow())) return;
  const { notificationSettings } = await browser.storage.local.get('notificationSettings');
  const settings = parseNotificationSettings(notificationSettings);
  if (!settings.enabled) return;
  for (const [id, address] of alerts) {
    await browser.notifications.create(`automation-provider-review:${id}`, {
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: tSync('automation.switchProvider'),
      message: address,
      silent: !settings.soundEnabled,
    });
  }
}

async function readDelayedAddressRules(now = Date.now()) {
  const raw = (await browser.storage.local.get(DELAYED_ADDRESS_RULES_KEY))[
    DELAYED_ADDRESS_RULES_KEY
  ];
  const jobs = new Map<string, DelayedAddressRule>();
  if (!Array.isArray(raw)) return jobs;
  for (const job of raw.slice(0, DELAYED_ADDRESS_RULE_LIMIT)) {
    if (
      job &&
      typeof job.key === 'string' &&
      typeof job.ruleId === 'string' &&
      Number.isFinite(job.revision) &&
      Number.isFinite(job.due) &&
      job.due > now - DELAYED_ADDRESS_RULE_TTL &&
      typeof job.addressId === 'string' &&
      Number.isFinite(job.createdAt) &&
      ADDRESS_RULE_TRIGGERS.includes(job.trigger)
    )
      jobs.set(job.key, job);
  }
  return jobs;
}

export async function nextDelayedAddressRuleAt(now: number) {
  return Math.min(
    Infinity,
    ...Array.from((await readDelayedAddressRules(now)).values(), ({ due }) => due)
  );
}

/** Local changes and job removal commit together after validating the current target. */
export async function drainDelayedAddressRules(now = Date.now()) {
  await withAddressLock(async () => {
    if (!(await isFeatureEnabled('automation'))) return;
    const pending = await readDelayedAddressRules(now);
    const due = [...pending.values()].filter((job) => job.due <= now).sort((a, b) => a.due - b.due);
    if (!due.length) return;
    let rules: AddressTagRule[];
    try {
      rules = await loadAddressTagRulesStrict();
    } catch (error) {
      // Every job would look orphaned against an empty list; keep them for the next drain.
      logError('Could not read address automation rules; delayed actions kept', error);
      return;
    }
    for (const job of due) {
      pending.delete(job.key);
      const rule = rules.find(
        (candidate) =>
          candidate.enabled !== false &&
          (candidate.updatedAt ?? 0) === job.revision &&
          addressRuleIdentity(candidate) === job.ruleId &&
          candidate.executionTiming?.delayMinutes
      );
      const addresses = await getRawAddresses();
      const target = addresses.find(
        (address) =>
          address.id === job.addressId &&
          address.createdAt === job.createdAt &&
          address.accountStatus !== 'deleted' &&
          (job.trigger !== 'address.archived' || address.accountStatus === 'archived') &&
          (job.trigger !== 'address.restored' || address.accountStatus === 'active') &&
          (job.trigger !== 'address.expiring' || address.expiresAt === job.expiresAt)
      );
      const remaining = { [DELAYED_ADDRESS_RULES_KEY]: [...pending.values()] };
      if (!rule || !target) {
        await writeWithRetry(remaining);
        continue;
      }
      await commitAddressRuleChanges(
        (apply) => {
          const updated = apply(target, job.trigger, job.website, job.facts);
          return {
            value: undefined,
            write: (patch) =>
              updated === target
                ? writeWithRetry({ ...patch, ...remaining })
                : setAddresses(
                    addresses.map((address) =>
                      address === target
                        ? job.trigger === 'address.expiring'
                          ? { ...updated, automationExpiryAt: target.expiresAt }
                          : updated
                        : address
                    ),
                    { ...patch, ...remaining, [UNDO_GENERATION_KEY]: crypto.randomUUID() }
                  ),
          };
        },
        [rule],
        now,
        undefined,
        'deferred'
      );
    }
  });
}

type AddressBackupProgress = { revision: number; count: number; pending: boolean };

async function readAddressBackups(): Promise<Map<string, AddressBackupProgress>> {
  const raw = (await browser.storage.local.get(ADDRESS_BACKUPS_KEY))[ADDRESS_BACKUPS_KEY];
  const progress = new Map<string, AddressBackupProgress>();
  if (!Array.isArray(raw)) return progress;
  for (const entry of raw.slice(-100)) {
    if (!Array.isArray(entry)) continue;
    const [id, value] = entry;
    if (
      typeof id === 'string' &&
      Number.isFinite(value?.revision) &&
      Number.isInteger(value.count) &&
      value.count >= 0 &&
      value.count < 100 &&
      typeof value.pending === 'boolean'
    )
      progress.set(id, value);
  }
  return progress;
}

export async function hasPendingAddressBackup(): Promise<boolean> {
  return [...(await readAddressBackups()).values()].some(({ pending }) => pending);
}

export async function drainAddressBackups(): Promise<void> {
  await withLock('address_automation_backup_lock', async () => {
    const claimed = await withAutomationTransaction(async (_permit, commit) => {
      const progress = await readAddressBackups();
      if (![...progress.values()].some(({ pending }) => pending)) return [];
      const [rules, controls] = await Promise.all([tagRules().load(), readRuleControls()]);
      const active = new Map(
        rules
          .filter(
            (rule) =>
              rule.backupEvery &&
              rule.enabled !== false &&
              !addressAutomationIsStopped(rule, controls)
          )
          .map((rule) => [addressRuleIdentity(rule), rule.updatedAt ?? 0])
      );
      const due: { id: string; revision: number }[] = [];
      for (const [id, entry] of progress) {
        if (active.get(id) !== entry.revision) progress.delete(id);
        else if (entry.pending) {
          due.push({ id, revision: entry.revision });
          progress.set(id, { ...entry, pending: false });
        }
      }
      // Commit the claim before upload. An interrupted upload has an unknown outcome.
      await commit((budget) => writeWithRetry({ ...budget, [ADDRESS_BACKUPS_KEY]: [...progress] }));
      return due;
    });
    if (!claimed.length) return;
    let success = false;
    const started = Date.now();
    try {
      const { runAutoWebDAVBackup } = await import('@/features/backup/webdav-sync.js');
      success = (await runAutoWebDAVBackup()).success;
    } finally {
      await withAutomationTransaction(async (_permit, commit) => {
        await commit((patch) => writeWithRetry(patch), {
          triggers: ['address.created'],
          plannedActions: 1,
          completedActions: Number(success),
          failedActions: Number(!success),
          ruleResults: claimed.map(({ id, revision }) => ({
            scope: 'address',
            id,
            revision,
            completed: Number(success),
            failed: Number(!success),
            durationMs: Math.max(0, Date.now() - started),
          })),
        });
      });
    }
  });
}

async function loadAddressWorkflowReviews() {
  const { loadAccountWorkspace } = await import('@/features/accounts/account-workspace.js');
  const { readWorkflowReviews, WORKFLOW_REVIEW_KEY, MAX_WORKFLOW_REVIEWS } = await import(
    '@/features/automation/workflow-reviews.js'
  );
  const [{ workflows }, reviews] = await Promise.all([
    loadAccountWorkspace(),
    readWorkflowReviews(),
  ]);
  let changed = false;
  return {
    reviews,
    prepare(address: Address, rule: AddressTagRule, website?: string) {
      const workflow = workflows.find(
        (item) => item.id === rule.workflowId && (!website || item.domain === website)
      );
      if (!workflow) return undefined;
      const ruleId = addressRuleIdentity(rule);
      const revision = rule.updatedAt ?? 0;
      const id = JSON.stringify([
        'address',
        address.id,
        address.address,
        address.createdAt,
        ruleId,
        revision,
        workflow.id,
        workflow.updatedAt,
      ]);
      if (reviews.some((item) => item.id === id)) return undefined;
      return () => {
        changed = true;
        reviews.push({
          id,
          workflowId: workflow.id,
          ruleId,
          ruleUpdatedAt: revision,
          addressId: address.id,
          emailId: '',
          time: Date.now(),
          addressRule: {
            address: address.address,
            createdAt: address.createdAt,
            workflowRevision: workflow.updatedAt,
          },
        });
      };
    },
    patch: () => (changed ? { [WORKFLOW_REVIEW_KEY]: reviews.slice(-MAX_WORKFLOW_REVIEWS) } : {}),
  };
}

export async function previewAddressTagRule(
  rule: AddressTagRule,
  noteEdited: boolean,
  hasNote: boolean,
  website?: string,
  facts?: AddressEventFacts,
  includeChecks = false
) {
  const [addresses, rules] = await Promise.all([getRawAddresses(), loadAddressTagRules()]);
  const trigger = rule.trigger ?? 'address.created';
  const others = (candidate: AddressTagRule) =>
    candidate.tag.toLowerCase() !== rule.tag.toLowerCase() ||
    (candidate.trigger ?? 'address.created') !== trigger;
  const prior = rules.find((candidate) => !others(candidate));
  // Compare note presence without encrypting, decrypting or exposing note text.
  const draft = {
    ...rule,
    enabled: true,
    updatedAt: prior?.updatedAt,
    noteCipher: noteEdited ? (hasNote ? '_enc_:preview' : undefined) : prior?.noteCipher,
  };
  if (!isAddressTagRule(draft)) throw new Error('invalid-address-tag-rule');
  const earlier = rules.filter(others);
  const all = prior
    ? rules.map((candidate) => (candidate === prior ? draft : candidate))
    : [...rules, draft];
  const previewAt = Date.now();
  const [timing, workflows] = await Promise.all([
    readImmediateRuleTiming(previewAt),
    all.some((candidate) => candidate.workflowId) ? loadAddressWorkflowReviews() : undefined,
  ]);
  const permit: AutomationPermit = (id, revision, actions, _mutates, policy, channel, target) =>
    !actions || timing(id, revision, policy, channel, target) <= previewAt;
  await attachInboxMetrics([draft]);
  const base = addressBaseCondition(draft);
  const explain = (address: Address): MatchCheck[] => {
    const match = addressConditionMatcher(address, draft, previewAt, website, facts);
    return [
      ...(draft.provider
        ? [
            matchCheck(
              ADDRESS_MATCH_FIELD_KEYS.provider,
              draft.provider === address.provider,
              draft.provider
            ),
          ]
        : []),
      ...(trigger === 'site.visited' && addressRuleUsesField(draft, 'formType') && !facts?.formType
        ? [matchCheck('automation.fieldFormContext', undefined)]
        : []),
      ...(base ? explainMatchCondition(base, match, describeAddressCondition) : []),
      ...(draft.conditionTree
        ? explainMatchCondition(draft.conditionTree, match, describeAddressCondition)
        : []),
    ];
  };
  const matches: Address[] = [];
  const unmatched: { address: string; checks: MatchCheck[] }[] = [];
  for (const address of addresses) {
    if (address.accountStatus === 'deleted') continue;
    if (matchesAddressTagRule(address, draft, trigger, website, previewAt, facts))
      matches.push(address);
    else if (includeChecks && unmatched.length < 3)
      unmatched.push({ address: address.address, checks: explain(address) });
  }
  const samples = matches.slice(0, 5).map((address) => {
    const due = previewAt + (draft.executionTiming?.delayMinutes ?? 0) * 60_000;
    const baseline =
      due > previewAt
        ? address
        : applyAddressTagRules(address, earlier, trigger, website, previewAt, permit, facts);
    const changes = new Set<string>();
    const result = applyAddressTagRules(
      address,
      due > previewAt ? [draft] : all,
      trigger,
      website,
      due,
      (id, revision, actions, _mutates, policy, channel, target) =>
        !actions || timing(id, revision, policy, channel, target, due) <= due,
      facts,
      workflows ? (rule) => workflows.prepare(address, rule, website) && (() => {}) : undefined,
      () => {},
      (rule) => rule !== draft,
      (rule, kinds) => {
        if (rule === draft) for (const kind of kinds) changes.add(kind);
      }
    );
    const before = addressTagsList(baseline).map(({ name }) => name);
    const after = addressTagsList(result).map(({ name }) => name);
    const actionChanges: Record<string, PreviewChange[]> = includeChecks
      ? {
          nickname: previewChange(
            'automation.addressNicknameField',
            baseline.nickname,
            result.nickname
          ),
          addressLabel: previewAddressLabel(baseline.addressLabel, result.addressLabel),
          autoRenew: previewChange(
            'automation.addressRuleRenewal',
            !!baseline.autoExtend,
            !!result.autoExtend
          ),
          pinned: previewChange('automation.addressRulePin', !!baseline.pinned, !!result.pinned),
          pollSoonMinutes: previewChange(
            'automation.pollSoonMinutes',
            baseline.providerPollSoonAt,
            result.providerPollSoonAt
          ),
          pollBackoffMinutes: previewChange(
            'automation.pollBackoffMinutes',
            baseline.providerPollBackoffUntil,
            result.providerPollBackoffUntil
          ),
        }
      : {};
    const eligibleAt = Math.max(
      due,
      timing(
        `address:${addressRuleModel(draft, 0).id}`,
        draft.updatedAt ?? 0,
        draft.executionTiming,
        undefined,
        addressTimingTarget(address),
        due
      )
    );
    return {
      address: address.address,
      ...(includeChecks ? { checks: explain(address) } : {}),
      actions: ruleActionList('addressTagRules', draft)
        .filter(({ kind, values }) =>
          kind === 'tag' ? draft.operation !== 'keep' : Object.keys(values).length > 0
        )
        .map(({ kind }) => ({
          kind,
          ...(includeChecks
            ? {
                checks: explainActionMatch(
                  draft.actionGuards?.[kind],
                  addressConditionMatcher(address, draft, due, website, facts),
                  describeAddressCondition
                ),
              }
            : {}),
          outcome: !changes.has(kind)
            ? ('skipped' as const)
            : kind === 'workflowId' || kind === 'reviewAction'
              ? ('review' as const)
              : due > previewAt
                ? ('deferred' as const)
                : ('ready' as const),
          ...(kind === 'reviewAction' && changes.has(kind) && result.automationAddressReview
            ? { availableAt: result.automationAddressReview.availableAt ?? due }
            : {}),
          ...(changes.has(kind) && actionChanges[kind]?.length
            ? { changes: actionChanges[kind] }
            : {}),
        })),
      ...(eligibleAt > previewAt ? { eligibleAt } : {}),
      tags: before.join('\0') === after.join('\0') ? undefined : [before, after],
      nickname: baseline.nickname !== result.nickname ? result.nickname : undefined,
      ...(!sameAddressLabel(baseline.addressLabel, result.addressLabel) && result.addressLabel
        ? { addressLabel: result.addressLabel }
        : {}),
      autoRenew:
        Boolean(baseline.autoExtend) !== Boolean(result.autoExtend)
          ? Boolean(result.autoExtend)
          : undefined,
      pinned:
        Boolean(baseline.pinned) !== Boolean(result.pinned) ? Boolean(result.pinned) : undefined,
      note: baseline.automationNote !== result.automationNote,
      pollSoonAt:
        baseline.providerPollSoonAt !== result.providerPollSoonAt
          ? result.providerPollSoonAt
          : undefined,
      pollBackoffUntil:
        baseline.providerPollBackoffUntil !== result.providerPollBackoffUntil
          ? result.providerPollBackoffUntil
          : undefined,
      review:
        baseline.automationAddressReview?.signature !== result.automationAddressReview?.signature
          ? result.automationAddressReview?.action
          : undefined,
    };
  });
  let backup: { count: number; target: number } | undefined;
  if (draft.backupEvery) {
    const progress = (await readAddressBackups()).get(addressRuleIdentity(draft));
    const draftFilter = (item: AddressTagRule) =>
      JSON.stringify([
        item.terms,
        item.provider,
        item.field,
        item.metric,
        item.conditionTree,
        item.actionGuards?.backupEvery,
      ]);
    const sameRule =
      prior && prior.backupEvery === draft.backupEvery && draftFilter(prior) === draftFilter(draft);
    backup = {
      count:
        sameRule && progress && progress.revision === (prior.updatedAt ?? 0) ? progress.count : 0,
      target: draft.backupEvery,
    };
  }
  return {
    count: matches.length,
    samples,
    ...(includeChecks ? { unmatched } : {}),
    ...(backup ? { backup } : {}),
  };
}

function reviewSignature(rule: AddressTagRule): string {
  return JSON.stringify([
    rule.tag,
    rule.terms,
    rule.provider,
    rule.trigger,
    rule.field,
    rule.reviewAction,
    rule.reviewBatch,
    ...(rule.reviewAction === 'switchProvider' ? [rule.reviewProvider] : []),
    ...(rule.notifyOnProviderReview ? [{ notify: true }] : []),
    ...(rule.reviewEmptyOnly ? [true] : []),
    ...(rule.reviewDelayDays ? [{ delayDays: rule.reviewDelayDays }] : []),
    ...(rule.metric ? [rule.metric] : []),
    ...(rule.conditionTree ? [{ conditions: rule.conditionTree }] : []),
    ...(rule.actionGuards?.reviewAction ? [rule.actionGuards.reviewAction] : []),
  ]);
}

export async function claimAddressAutomationReview(
  target: Address,
  review: NonNullable<Address['automationAddressReview']>
): Promise<Address | null> {
  return withAddressLock(async () => {
    const addresses = await getRawAddresses();
    const current = addresses.find((address) => address.id === target.id);
    const pending = current?.automationAddressReview;
    const now = Date.now();
    if (
      !current ||
      current.accountStatus === 'deleted' ||
      current.address !== target.address ||
      !pending ||
      pending.handled ||
      pending.address !== current.address ||
      pending.signature !== review.signature ||
      pending.action !== review.action ||
      pending.requestedAt !== review.requestedAt ||
      !isAddressAutomationReviewAvailable(pending, now)
    )
      return null;
    const rules = await loadAddressTagRules();
    const rule = rules.find(
      (rule) => rule.enabled !== false && reviewSignature(rule) === pending.signature
    );
    if (
      !rule ||
      (rule.reviewEmptyOnly &&
        inboxesForAddressRules.get(rule)?.get(current.address.toLowerCase())?.messageCount !== 0)
    )
      return null;
    if (pending.action === 'batch' && !pending.batch) return null;
    const claimed = { ...current, automationAddressReview: { ...pending, handled: true } };
    const updated = addresses.map((address) => (address.id === claimed.id ? claimed : address));
    if (pending.action === 'switchProvider') {
      const provider = pending.providerId;
      if (
        !provider ||
        provider === current.provider ||
        !rules.some(
          (rule) =>
            rule.enabled !== false &&
            reviewSignature(rule) === pending.signature &&
            rule.reviewProvider === provider
        ) ||
        review.providerId !== provider ||
        !validFallbackProvider(provider)
      )
        return null;
      await withLock('background_storage_write_lock', () =>
        setAddresses(updated, { selectedProvider: provider })
      );
    } else if (pending.action === 'batch' && pending.batch) {
      const { count, minutes } = pending.batch;
      if (!validBatch(count, minutes)) return null;
      await withLock(BATCH_LOCK, async () => {
        if (await batches().load()) throw new Error('address-batch-already-scheduled');
        const job = { count, due: Date.now() + minutes * 60_000 };
        await setAddresses(updated, { [ADDRESS_BATCH_ALARM]: job });
        try {
          await browser.alarms.create(ADDRESS_BATCH_ALARM, { when: job.due });
        } catch (error) {
          logError('The confirmed batch will need alarm recovery', error);
        }
      });
    } else await setAddresses(updated);
    return claimed;
  });
}

export function isAddressAutomationReviewAvailable(
  review: NonNullable<Address['automationAddressReview']>,
  now: number
): boolean {
  const availableAt = review.availableAt ?? review.requestedAt;
  return !review.handled && now >= availableAt && now - availableAt < 7 * 86_400_000;
}

/** Applies only to IDs resolved by the initiating operation. */
export function applyManualAddressTagRules(
  before: Address,
  next: Address,
  rules: readonly AddressTagRule[]
): Promise<Address> {
  return hasManualTagMembershipChange(before, next)
    ? runAddressAutomation(next, rules, 'address.tagChanged')
    : Promise.resolve(next);
}

export function hasManualTagMembershipChange(before: Address, next: Address): boolean {
  const facts = manualTagChangeFacts(before, next);
  return Boolean(facts.tagsAdded || facts.tagsRemoved);
}

export function manualTagChangeFacts(before: Address, next: Address) {
  const names = (address: Address) =>
    new Set(addressTagsList(address).map(({ name }) => name.toLowerCase()));
  const previous = names(before);
  const current = names(next);
  const addedTags = [...current].filter((name) => !previous.has(name));
  const removedTags = [...previous].filter((name) => !current.has(name));
  return { addedTags, removedTags, tagsAdded: addedTags.length, tagsRemoved: removedTags.length };
}

export async function applyAddressAutomationEvent(
  trigger: AddressRuleTrigger,
  ids: ReadonlySet<string>,
  website?: string,
  extra?: Record<string, unknown>,
  expectedAddress?: string,
  facts?: AddressEventFacts,
  expectedCreatedAt?: number
): Promise<void> {
  await withAddressLock(() =>
    applyAddressAutomationEventUnlocked(
      trigger,
      ids,
      website,
      extra,
      expectedAddress,
      facts,
      expectedCreatedAt
    )
  );
}

async function applyAddressAutomationEventUnlocked(
  trigger: AddressRuleTrigger,
  ids: ReadonlySet<string>,
  website?: string,
  extra?: Record<string, unknown>,
  expectedAddress?: string,
  facts?: AddressEventFacts,
  expectedCreatedAt?: number
): Promise<void> {
  const rules = ids.size
    ? (await loadAddressTagRules()).filter(
        (rule) => (rule.trigger ?? 'address.created') === trigger
      )
    : [];
  if (rules.length) {
    const current = await getRawAddresses();
    const now = Date.now();
    await commitAddressRuleChanges(
      (apply) => {
        const next = current.map((address) =>
          ids.has(address.id) &&
          (expectedCreatedAt === undefined || address.createdAt === expectedCreatedAt) &&
          address.accountStatus !== 'deleted' &&
          (trigger !== 'address.archived' || address.accountStatus === 'archived') &&
          (!expectedAddress || address.address.toLowerCase() === expectedAddress.toLowerCase())
            ? apply(address, trigger, website, facts)
            : address
        );
        const changed = next.some((address, index) => address !== current[index]);
        return {
          value: undefined,
          write: async (automation) => {
            const patch = { ...extra, ...automation };
            if (changed) {
              await setAddresses(next, { ...patch, [UNDO_GENERATION_KEY]: crypto.randomUUID() });
            } else if (Object.keys(patch).length) {
              await writeWithRetry(patch);
            }
          },
        };
      },
      rules,
      now
    );
  } else if (extra) await writeWithRetry(extra);
}

export async function applySiteAddressAutomation(
  trigger: 'site.visited' | 'autofill.completed',
  host: string,
  context?: { addressId?: string; email?: string; facts?: AddressEventFacts }
): Promise<void> {
  if (!(await loadAddressTagRules()).some((rule) => rule.trigger === trigger)) return;
  if (context?.addressId && context.email) {
    await applyAddressAutomationEvent(
      trigger,
      new Set([context.addressId]),
      host,
      undefined,
      context.email,
      context.facts
    );
    return;
  }
  const { getSiteProfile } = await import('@/features/intelligence/storage.js');
  const profile = await getSiteProfile(host);
  if (
    profile?.lastAddressId &&
    profile.lastEmail &&
    (!context?.addressId || context.addressId === profile.lastAddressId) &&
    (!context?.email || context.email.toLowerCase() === profile.lastEmail.toLowerCase())
  )
    await applyAddressAutomationEvent(
      trigger,
      new Set([profile.lastAddressId]),
      host,
      undefined,
      profile.lastEmail,
      context?.facts
    );
}

export function applyAddressExpiryRules(
  address: Address,
  rules: readonly AddressTagRule[],
  now: number,
  warningWindow: number,
  permit?: AutomationPermit
): Address {
  if (!addressExpiryRuleIsDue(address, now, warningWindow)) return address;
  const next = applyAddressTagRules(address, rules, 'address.expiring', undefined, now, permit);
  return next === address ? address : { ...next, automationExpiryAt: address.expiresAt };
}

export function addressExpiryRuleIsDue(
  address: Address,
  now: number,
  warningWindow: number
): boolean {
  return (
    address.accountStatus !== 'deleted' &&
    address.accountStatus !== 'archived' &&
    address.automationExpiryAt !== address.expiresAt &&
    address.expiresAt > now &&
    address.expiresAt <= now + warningWindow
  );
}

/** Called under the address lock by the tag editor and deletion flow. */
export function retargetAddressTagRule(name: string, replacement?: { tag: string; color: string }) {
  return tagRules().update((rules) =>
    rules.flatMap((rule) =>
      rule.tag.toLowerCase() !== name.toLowerCase()
        ? [rule]
        : replacement
          ? [{ ...rule, ...replacement }]
          : []
    )
  );
}
