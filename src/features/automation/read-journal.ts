import { browser } from 'wxt/browser';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import {
  type DeferredMailboxTrigger,
  hasQueuedDeliveryActions,
  type IncomingMailTrigger,
  isAutomationActivityType,
  isDeferredMailboxTrigger,
  isIncomingMailTrigger,
  isMailStateTrigger,
  isReadStateTrigger,
  isUnconditionalScheduledCleanup,
  type MailStateTrigger,
  normalizeRuleDomain,
  type ReadStateTrigger,
} from '@/features/intelligence/rule-validation.js';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import {
  addressTagsList,
  buildTagColors,
  DEFAULT_TAG_COLOR,
} from '@/utils/address/address-tags.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { emailStarKey, isEmailStarred, toggleStarInSet } from '@/utils/email/email-star-key.js';
import {
  exclusiveLabelGroups,
  labelsConflict,
  resolveExclusiveLabels,
} from '@/utils/email/label-groups.js';
import { mailboxRuleLabels } from '@/utils/email/virtual-email-labels.js';
import { logError, logWarn } from '@/utils/logger.js';
import { withAddressLock, withLock } from '@/utils/mutex.js';
import {
  normalizeVerificationPreferences,
  verificationExpiresAt,
} from '@/utils/otp/verification-policy.js';
import { parseBooleanRecord, parseStringList, updateStoredObject } from '@/utils/storage/rmw.js';
import {
  createEmailReadChecker,
  getArchivedEmailsForAddress,
  getEmailLabelsMap,
  getRawAddresses,
  getRetainedEmailsForAddress,
  getStoredEmailsForAddress,
  isEmailRead,
  prepareAddresses,
  setAddresses,
  setEmailReadState,
} from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { UNDO_GENERATION_KEY } from '@/utils/storage/undo-generation.js';
import type { ActivityEvent, Address, Email } from '@/utils/types.js';
import {
  AUTOMATION_EXECUTION_LOCK as LOCK,
  notifyAutomationBudgetLimit,
  openAutomationActionBudget,
} from './action-budget.js';
import { orderedQueuedMailboxActions } from './action-format.js';
import { runRuleAction } from './action-runner.js';
import {
  canReplayInterruptedEffect,
  claimRuleEffect,
  cleanupScheduledInbox,
  closeDigestWindow,
  isDeliveryEffect,
  MAX_RULE_EFFECTS,
  type MailboxReceipt,
  ownsRuleEffectClaim,
  pendingOrderedEffects,
  planDeliveryEffects,
  RECEIPT_DELIVERY_ACTIONS,
  RULE_EFFECTS_KEY,
  type RuleEffect,
  readClosedDigestWindows,
  readRuleEffects,
  ruleEffectCursor,
  runQueuedMailboxAction,
  scheduledEffectKinds,
} from './effects.js';
import { claimExecutionStep, mayResumeExecution, ownsExecutionStep } from './execution-cursor.js';
import {
  COUNTERS_KEY,
  automationDigest as digestOf,
  AUTOMATION_HOUR as HOUR,
  loadAutomationQuietHours,
  MAX_EXECUTION_KEYS,
  mailboxRuleTiming,
  ONCE_KEY,
  onceExecutionIsCurrent,
  onceExecutionKey,
  onceNeedsSender,
  QUIET_HOURS_KEY,
  QUOTA_KEY,
  AUTOMATION_RETENTION as TTL_MS,
} from './execution-policy.js';
import {
  FORM_PAGE_TYPES,
  type FormPageType,
  MAIL_CONTENT_CHANGES,
  type MailEventChanges,
} from './fields.js';
import { inboxProfileChange } from './inbox-profile.js';
import { verificationWarningExpiry, verificationWarningState } from './incoming-mail.js';
import {
  type IntakeCursor,
  type IntakeRulePlan,
  type IntakeStep,
  validIntakeCursor,
} from './intake-cursor.js';
import {
  LABEL_EXPIRY_KEY,
  labelExpiryPolicies,
  readLabelExpiries,
  reconcileLabelExpiries,
} from './label-expiry.js';
import {
  mailboxScheduleSlots,
  nextInMailboxWindow,
  scheduledMailboxTargets,
} from './mailbox-schedule.js';
import {
  RULE_CONTROLS_KEY,
  RULE_REPORTS_KEY,
  type RuleControl,
  readRuleControls,
  readRuleReports,
  ruleIsStopped,
} from './rule-controls.js';
import { AUTOMATION_RULES_KEY } from './rule-storage.js';
import {
  ADDRESS_UNDO_FIELDS,
  AUTOMATION_RUNS_KEY,
  type AutomationRun,
  automationRunPatch,
  type RuleRunResult,
  readAutomationRuns,
} from './run-history.js';
import { loadAutomationSearches, matchesAutomationSearch } from './saved-search.js';
import {
  MAX_WORKFLOW_REVIEWS,
  readWorkflowReviews,
  WORKFLOW_REVIEW_KEY,
  type WorkflowReview,
} from './workflow-reviews.js';

export {
  dismissAutomationWorkflowReview,
  getAutomationWorkflowReviews,
  openAutomationWorkflowReview,
  WORKFLOW_REVIEW_KEY,
} from './workflow-reviews.js';

export const READ_JOURNAL_KEY = 'automationReadJournal';
const SCHEDULE_KEY = 'automationScheduleSlots';
const VERIFICATION_WARNING = 2 * 60_000;
const USAGE_KEY = 'automationOtpUsage';
const otpUsageKey = (
  trigger: string,
  addressId: string,
  email: Pick<Email, 'id' | 'received_at'>
) => JSON.stringify([trigger, addressId, String(email.id), email.received_at]);

export async function hasUsedOtp(
  addressId: string,
  email: Pick<Email, 'id' | 'received_at' | 'local_automation_otp'>,
  source?: 'otp.copied' | 'otp.filled'
) {
  const raw = (await browser.storage.local.get(USAGE_KEY))[USAGE_KEY];
  if (!Array.isArray(raw)) return false;
  const copied = otpUsageKey('otp.copied', addressId, email);
  const filled = otpUsageKey('otp.filled', addressId, email);
  const cutoff = Date.now() - TTL_MS;
  return raw.some(
    (entry) =>
      Array.isArray(entry) &&
      entry[1] > cutoff &&
      ((source !== 'otp.filled' && entry[0] === copied) ||
        (source !== 'otp.copied' && entry[0] === filled)) &&
      (entry[2] === email.local_automation_otp || (!source && entry[2] === undefined))
  );
}
const ALARM = 'automationReadRecovery';
const MAX_PENDING = MAX_EXECUTION_KEYS;

/** A full journal drops the newest events; it must never block the user's own change. */
function fitPending<T>(events: T[], pendingCount: number): T[] {
  const room = Math.max(0, MAX_PENDING - pendingCount);
  if (events.length > room) logWarn('The mailbox automation journal reached its pending limit');
  return events.slice(0, room);
}
const BATCH_SIZE = 32;

type ReadOperation = { emailId: string; casings: Array<string | undefined>; read: boolean };
const RECEIPT_HANDOFF_TIMEOUT = 5 * 60_000;
const INTAKE_LOCK = 'automation_incoming_receipt_lock';
function isJournalIncoming(value: unknown): value is IncomingMailTrigger | 'mail.received' {
  return value === 'mail.received' || isIncomingMailTrigger(value);
}

type ReadEvent = {
  id: string;
  addressId: string;
  emailId: string;
  revision: string;
  trigger: DeferredMailboxTrigger | 'mail.received';
  ruleId?: string;
  filterRevision?: string;
  crossed?: string[];
  policyWake?: boolean;
  stateAt?: string;
  changes?: MailEventChanges;
  verificationSite?: string;
  verificationFormType?: FormPageType;
  time: number;
  wakeAt?: number;
  applied?: string[];
  chain?: string[];
  awaitingReceipt?: true;
  intake?: {
    group: string;
    ruleRevision: string;
    contentRevision?: string;
    addressCreatedAt?: number;
    claimed?: true;
    cursor?: IntakeCursor;
  };
  receipt?: MailboxReceipt[];
  receiptTarget?: { createdAt: number; contentRevision?: string };
};

function parseJournal(raw: unknown): ReadEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (event): event is ReadEvent =>
      !!event &&
      typeof event.id === 'string' &&
      typeof event.addressId === 'string' &&
      typeof event.emailId === 'string' &&
      typeof event.revision === 'string' &&
      (isDeferredMailboxTrigger(event.trigger) || event.trigger === 'mail.received') &&
      (!['schedule.cron', 'rule.chained'].includes(event.trigger) ||
        typeof event.ruleId === 'string') &&
      (event.trigger !== 'rule.chained' ||
        (Array.isArray(event.chain) &&
          event.chain.length > 0 &&
          event.chain.length <= 4 &&
          event.chain.every((id: unknown) => typeof id === 'string') &&
          !event.chain.includes(event.ruleId))) &&
      (!(
        isMailStateTrigger(event.trigger) ||
        isJournalIncoming(event.trigger) ||
        event.trigger === 'mail.labelChanged'
      ) ||
        typeof event.stateAt === 'string') &&
      (event.crossed === undefined ||
        (Array.isArray(event.crossed) &&
          event.crossed.every((id: unknown) => typeof id === 'string'))) &&
      Number.isFinite(event.time) &&
      (event.changes === undefined || validMailEventChanges(event.trigger, event.changes)) &&
      (event.verificationSite === undefined ||
        ((event.trigger === 'otp.filled' ||
          event.trigger === 'otp.copied' ||
          event.trigger === 'verification.linkOpened' ||
          event.trigger === 'verification.completed') &&
          typeof event.verificationSite === 'string' &&
          !event.verificationSite.startsWith('*.') &&
          normalizeRuleDomain(event.verificationSite) === event.verificationSite)) &&
      (event.verificationFormType === undefined ||
        (event.trigger === 'otp.filled' &&
          FORM_PAGE_TYPES.some(
            (type) => type !== 'unknown' && type === event.verificationFormType
          ))) &&
      ((event.trigger !== 'verification.linkOpened' &&
        event.trigger !== 'verification.completed') ||
        (typeof event.stateAt === 'string' && !!event.receiptTarget && !!event.verificationSite)) &&
      (event.wakeAt === undefined || Number.isFinite(event.wakeAt)) &&
      (event.receiptTarget === undefined ||
        ((event.trigger === 'mail.received' ||
          event.trigger === 'rule.chained' ||
          event.trigger === 'verification.linkOpened' ||
          event.trigger === 'verification.completed') &&
          Number.isFinite(event.receiptTarget?.createdAt) &&
          (event.receiptTarget.contentRevision === undefined ||
            typeof event.receiptTarget.contentRevision === 'string'))) &&
      (event.awaitingReceipt === undefined ||
        (event.awaitingReceipt === true &&
          event.trigger === 'mail.received' &&
          Number.isFinite(event.wakeAt))) &&
      (event.intake === undefined ||
        (event.awaitingReceipt === true &&
          typeof event.intake?.group === 'string' &&
          typeof event.intake.ruleRevision === 'string' &&
          (event.intake.contentRevision === undefined ||
            typeof event.intake.contentRevision === 'string') &&
          (event.intake.claimed === undefined || event.intake.claimed === true) &&
          (event.intake.cursor === undefined || validIntakeCursor(event.intake.cursor)))) &&
      (event.receipt === undefined ||
        (event.trigger === 'mail.received' &&
          Array.isArray(event.receipt) &&
          event.receipt.every(
            (entry: MailboxReceipt) =>
              entry &&
              typeof entry.id === 'string' &&
              Number.isFinite(entry.revision) &&
              (entry.chain === undefined || entry.chain === true) &&
              Array.isArray(entry.delivery) &&
              entry.delivery.every((kind) => RECEIPT_DELIVERY_ACTIONS.includes(kind))
          ))) &&
      (event.applied === undefined ||
        (Array.isArray(event.applied) &&
          event.applied.every((id: unknown) => typeof id === 'string')))
  );
}

function validMailEventChanges(trigger: unknown, changes: MailEventChanges): boolean {
  if (!changes) return false;
  if (trigger === 'mail.updated')
    return (
      Array.isArray(changes.fields) &&
      changes.fields.length <= MAIL_CONTENT_CHANGES.length &&
      changes.fields.every((field) => MAIL_CONTENT_CHANGES.includes(field)) &&
      changes.labels === undefined
    );
  if (trigger !== 'mail.labelChanged' || changes.fields !== undefined || !changes.labels)
    return false;
  return [changes.labels.added, changes.labels.removed].every(
    (labels) =>
      Array.isArray(labels) &&
      labels.length <= 100 &&
      labels.every((label) => typeof label === 'string' && label.length <= 128)
  );
}

function parseEntries<T>(value: unknown, valid: (entry: unknown) => boolean): [string, T][] {
  return Array.isArray(value)
    ? value
        .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && valid(entry[1]))
        .slice(0, MAX_PENDING)
    : [];
}

async function readJournal() {
  return parseJournal((await browser.storage.local.get(READ_JOURNAL_KEY))[READ_JOURNAL_KEY]);
}

function isReceiptRule(rule: MailboxRule): boolean {
  return (rule.trigger ?? 'mail.received') === 'mail.received';
}

function deferredRules(rules: MailboxRule[]) {
  const receiptJobs = rules.some(
    (rule) => isReceiptRule(rule) && (hasQueuedDeliveryActions(rule) || rule.nextRuleId)
  );
  return rules.filter(
    (rule) => isDeferredMailboxTrigger(rule.trigger) || (receiptJobs && isReceiptRule(rule))
  );
}

async function loadDeferredRules() {
  return deferredRules(await loadJournalRules());
}

async function loadJournalRules() {
  const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
  return (await loadMailboxRules()).filter((rule) => rule.enabled);
}

/** Only the explicit read-state writer emits this trigger. Label storage writes never emit it. */
export async function commitReadOperations(operations: ReadOperation[]): Promise<void> {
  const writeReadState = () =>
    updateStoredObject(
      'readEmails',
      (current) => {
        for (const op of operations) setEmailReadState(current, op.emailId, op.casings, op.read);
        return current;
      },
      parseBooleanRecord
    );

  if (!(await isFeatureEnabled('automation'))) {
    await writeReadState();
    return;
  }
  const rules = await loadDeferredRules();
  if (!rules.some((rule) => isReadStateTrigger(rule.trigger))) {
    await writeReadState();
    return;
  }
  const revision = await digestOf(rules);

  await withLock(LOCK, async () => {
    const addresses = new Map(
      (await getRawAddresses())
        .filter((item) => item.accountStatus !== 'deleted')
        .map((item) => [item.address.toLowerCase(), item.id])
    );
    const journal = await readJournal();
    const before = new Map<
      string,
      { address: string; addressId: string; emailId: string; read: boolean }
    >();
    const time = Date.now();
    await updateStoredObject(
      'readEmails',
      (current) => {
        const wasRead = createEmailReadChecker(current);
        for (const op of operations) {
          for (const alias of op.casings) {
            const address = alias?.trim().toLowerCase();
            const addressId = address && addresses.get(address);
            if (!address || !addressId) continue;
            const key = JSON.stringify([addressId, op.emailId]);
            if (!before.has(key))
              before.set(key, {
                address,
                addressId,
                emailId: op.emailId,
                read: wasRead(op.emailId, address),
              });
            break; // The other spellings are read-state aliases, not separate event targets.
          }
          setEmailReadState(current, op.emailId, op.casings, op.read);
        }
        return current;
      },
      parseBooleanRecord,
      {
        write: async (current) => {
          const read = createEmailReadChecker(current);
          const events = [...before.values()].flatMap((target) => {
            const next = read(target.emailId, target.address);
            if (next === target.read) return [];
            const trigger: ReadStateTrigger = next ? 'mail.read' : 'mail.unread';
            return rules.some((rule) => rule.trigger === trigger) ? [{ ...target, trigger }] : [];
          });
          const pending = journal.filter((event) => {
            const touched = before.get(JSON.stringify([event.addressId, event.emailId]));
            return (
              time - event.time < TTL_MS &&
              (!isReadStateTrigger(event.trigger) ||
                !touched ||
                read(event.emailId, touched.address) === (event.trigger === 'mail.read'))
            );
          });
          if (!events.length && pending.length === journal.length) {
            await writeWithRetry({ readEmails: current });
            return;
          }
          await writeWithRetry({
            readEmails: current,
            [READ_JOURNAL_KEY]: [
              ...pending,
              ...fitPending(events, pending.length).map(({ addressId, emailId, trigger }) => ({
                id: crypto.randomUUID(),
                addressId,
                emailId,
                trigger,
                revision,
                time,
              })),
            ],
          });
        },
      }
    );
  });
}

type StarOperation = { address: string; emailId: string; starred?: boolean };

export async function commitStarOperations(operations: StarOperation[]): Promise<string[]> {
  return withAddressLock(() =>
    withLock(LOCK, async () => {
      const { starredEmails } = await browser.storage.local.get('starredEmails');
      const before = new Set(parseStringList(starredEmails));
      let next = new Set(before);
      for (const { emailId, address, starred } of operations) {
        if (starred === undefined) {
          next = toggleStarInSet(next, emailId, address);
          continue;
        }
        const key = emailStarKey(emailId, address);
        if (!key) continue;
        next.delete(emailId);
        if (starred) next.add(key);
        else next.delete(key);
      }
      const stars = [...next];
      const rules = (await isFeatureEnabled('automation')) ? await loadDeferredRules() : [];
      if (!rules.some((rule) => rule.trigger === 'mail.starred')) {
        await writeWithRetry({ starredEmails: stars });
        return stars;
      }
      const addresses = new Map(
        (await getRawAddresses())
          .filter((item) => item.accountStatus !== 'deleted')
          .map(({ id, address }) => [address.toLowerCase(), id])
      );
      const liveTargets = new Map<string, StarOperation>();
      for (const op of operations) {
        if (op.address && op.emailId) liveTargets.set(emailStarKey(op.emailId, op.address), op);
      }
      const time = Date.now();
      const revision = await digestOf(rules);
      const newEvents = [...liveTargets].flatMap(([key, { address, emailId }]) => {
        const addressId = addresses.get(address.trim().toLowerCase());
        if (!addressId || before.has(key) || !next.has(key)) return [];
        return [
          { id: crypto.randomUUID(), addressId, emailId, revision, time, trigger: 'mail.starred' },
        ];
      });
      const canonical = new Map([...addresses].map(([address, id]) => [id, address]));
      const pending = (await readJournal()).filter((event) => {
        if (time - event.time >= TTL_MS) return false;
        if (event.trigger !== 'mail.starred') return true;
        const address = canonical.get(event.addressId);
        return address !== undefined && next.has(emailStarKey(event.emailId, address));
      });
      await writeWithRetry({
        starredEmails: stars,
        [READ_JOURNAL_KEY]: [...pending, ...fitPending(newEvents, pending.length)],
      });
      return stars;
    })
  );
}

/** Runs before acquiring the email lock. The lifecycle state and its event share one commit. */
export async function withMailStateJournal<T>(
  change: (
    journalPatch: (
      changes: { address: string; emailId: string; trigger: MailStateTrigger; stateAt: string }[]
    ) => Record<string, unknown>
  ) => Promise<T>
): Promise<T> {
  return withLock(LOCK, async () => {
    if (!(await isFeatureEnabled('automation'))) return change(() => ({}));
    const rules = await loadDeferredRules();
    if (!rules.some((rule) => isMailStateTrigger(rule.trigger))) return change(() => ({}));
    const revision = await digestOf(rules);
    const pending = await readJournal();
    const addresses = new Map(
      (await getRawAddresses())
        .filter((item) => item.accountStatus !== 'deleted')
        .map((item) => [item.address.toLowerCase(), item.id])
    );
    return change((changes) => {
      const time = Date.now();
      const events = changes.flatMap(({ address, emailId, trigger, stateAt }) => {
        const addressId = addresses.get(address.toLowerCase());
        if (!addressId || !rules.some((rule) => rule.trigger === trigger)) return [];
        return [{ id: crypto.randomUUID(), addressId, emailId, trigger, revision, time, stateAt }];
      });
      if (!events.length) return {};
      const live = pending.filter((event) => time - event.time < TTL_MS);
      return { [READ_JOURNAL_KEY]: [...live, ...fitPending(events, live.length)] };
    });
  });
}

export type UserLabelTarget = { key: string; address: string; emailId: string };

export async function withManualLabelJournal<T>(
  targets: readonly UserLabelTarget[],
  apply: (
    journalPatch: (
      changes: { key: string; before: string[]; after: string[] }[]
    ) => Promise<Record<string, unknown>>
  ) => Promise<T>
): Promise<T> {
  if (!targets.length || !(await isFeatureEnabled('automation'))) return apply(async () => ({}));
  const rules = await loadDeferredRules();
  if (!rules.some((rule) => rule.trigger === 'mail.labelChanged')) return apply(async () => ({}));
  return withLock(LOCK, async () => {
    const addresses = new Map(
      (await getRawAddresses())
        .filter((item) => item.accountStatus !== 'deleted')
        .map(({ address, id }) => [address.toLowerCase(), id])
    );
    const time = Date.now();
    const revision = await digestOf(rules);
    const journal = await readJournal();
    const byKey = new Map(targets.map((target) => [target.key, target]));
    return apply(async (changes) => {
      const events: ReadEvent[] = [];
      for (const change of changes) {
        const target = byKey.get(change.key);
        const addressId = target && addresses.get(target.address.toLowerCase());
        const before = [...change.before].sort();
        const after = [...change.after].sort();
        if (!target || !addressId || JSON.stringify(before) === JSON.stringify(after)) continue;
        const previousLabels = new Set(before.map((label) => label.toLowerCase()));
        const nextLabels = new Set(after.map((label) => label.toLowerCase()));
        const changes = {
          labels: {
            added: [...nextLabels].filter((label) => !previousLabels.has(label)),
            removed: [...previousLabels].filter((label) => !nextLabels.has(label)),
          },
        };
        events.push({
          id: crypto.randomUUID(),
          addressId,
          emailId: target.emailId,
          revision,
          time,
          trigger: 'mail.labelChanged',
          stateAt: await digestOf(after),
          ...(validMailEventChanges('mail.labelChanged', changes) ? { changes } : {}),
        });
      }
      if (!events.length) return {};
      const touched = new Set(
        events.map(({ addressId, emailId }) => JSON.stringify([addressId, emailId]))
      );
      const retained = journal.filter(
        (event) =>
          time - event.time < TTL_MS &&
          (event.trigger !== 'mail.labelChanged' ||
            !touched.has(JSON.stringify([event.addressId, event.emailId])))
      );
      return { [READ_JOURNAL_KEY]: [...retained, ...fitPending(events, retained.length)] };
    });
  });
}

export type IncomingMailEvent = {
  emailId: string;
  trigger: IncomingMailTrigger | 'mail.received';
  stateAt: string;
  receivedAt?: number;
  detectedExpiry?: number | null;
  verificationExpiries?: (number | undefined)[];
  contentRevision?: string;
  changes?: MailEventChanges;
};

export async function withIncomingMailJournal<T>(
  apply: (
    subscribed: ReadonlySet<IncomingMailTrigger | 'mail.received'>,
    journalPatch: (addressId: string, events: IncomingMailEvent[]) => Record<string, unknown>
  ) => Promise<T>,
  holdReceipt = false
): Promise<T> {
  if (!(await isFeatureEnabled('automation'))) return apply(new Set(), () => ({}));
  const journalRules = await loadJournalRules();
  const rules = deferredRules(journalRules);
  const intakeRules = holdReceipt ? journalRules.filter(isReceiptRule) : [];
  const subscribed = new Set(
    rules.map(({ trigger }) => trigger ?? 'mail.received').filter(isJournalIncoming)
  );
  if (intakeRules.length) subscribed.add('mail.received');
  if (!subscribed.size) return apply(subscribed, () => ({}));
  return withLock(LOCK, async () => {
    const revision = await digestOf(rules);
    const ruleRevision = intakeRules.length ? await digestOf(intakeRules) : undefined;
    const inboxIncarnations = ruleRevision
      ? new Map((await getRawAddresses()).map(({ id, createdAt }) => [id, createdAt]))
      : undefined;
    const time = Date.now();
    const pending = (await readJournal()).filter((event) => time - event.time < TTL_MS);
    const searches = subscribed.has('savedSearch.matched') ? await loadAutomationSearches() : [];
    const searchRevisions = new Map(
      await Promise.all(
        searches.map(async (search) => [search.id, await digestOf(search.options)] as const)
      )
    );
    const maxAge = subscribed.has('verification.expiring') ? await loadVerificationAge() : 0;
    return apply(subscribed, (addressId, events) => {
      const group = ruleRevision ? crypto.randomUUID() : undefined;
      const entries = events.flatMap(
        ({
          receivedAt,
          detectedExpiry,
          verificationExpiries,
          ...event
        }): (IncomingMailEvent & {
          wakeAt?: number;
          ruleId?: string;
          filterRevision?: string;
        })[] => {
          if (event.trigger === 'savedSearch.matched') {
            return rules.flatMap((rule) => {
              const filterRevision = rule.savedSearchId && searchRevisions.get(rule.savedSearchId);
              return rule.trigger === event.trigger && filterRevision
                ? [{ ...event, ruleId: rule.id, filterRevision }]
                : [];
            });
          }
          const expires =
            receivedAt &&
            (verificationExpiries ?? [detectedExpiry]).reduce<number>((first, detected) => {
              const expiry = verificationExpiresAt(receivedAt, detected, maxAge, time);
              return expiry > time && (!first || expiry < first) ? expiry : first;
            }, 0);
          if (event.trigger === 'verification.expiring' && (!expires || expires <= time)) return [];
          return event.trigger === 'verification.expiring' && expires
            ? [{ ...event, wakeAt: Math.max(time, expires - VERIFICATION_WARNING) }]
            : [event];
        }
      );
      if (!events.length) return {};
      const scoped = new Set(
        events.map(({ emailId, trigger }) => JSON.stringify([emailId, trigger]))
      );
      const retained = pending.filter(
        (event) =>
          event.addressId !== addressId ||
          !scoped.has(JSON.stringify([event.emailId, event.trigger]))
      );
      const count = Math.max(0, MAX_PENDING - retained.length);
      if (entries.length > count)
        logWarn('The mailbox automation journal reached its pending limit');
      return {
        [READ_JOURNAL_KEY]: [
          ...retained,
          ...entries.slice(0, count).map(({ contentRevision, ...event }) => ({
            ...event,
            ...(holdReceipt && event.trigger === 'mail.received'
              ? { awaitingReceipt: true as const, wakeAt: time + RECEIPT_HANDOFF_TIMEOUT }
              : {}),
            ...(group && ruleRevision && event.trigger === 'mail.received'
              ? {
                  intake: {
                    group,
                    ruleRevision,
                    contentRevision,
                    addressCreatedAt: inboxIncarnations?.get(addressId),
                  },
                }
              : {}),
            addressId,
            revision,
            time,
            id: JSON.stringify([
              addressId,
              event.emailId,
              event.trigger,
              event.stateAt,
              event.ruleId,
            ]),
          })),
        ],
      };
    });
  });
}

/** Release only the exact deliveries approved by the rule run that processed this mail. */
export async function completeIncomingMailboxRules(
  addressId: string,
  messages: readonly Email[],
  receipts: ReadonlyMap<string, MailboxReceipt[]> | undefined,
  group?: string
): Promise<void> {
  const received = new Map(
    messages.map((message) => [String(message.id), String(message.received_at)])
  );
  await withLock(LOCK, async () => {
    const pending = await readJournal();
    let changed = false;
    const next = pending.flatMap((event) => {
      if (
        !event.awaitingReceipt ||
        (group !== undefined && (event.intake?.group !== group || !event.intake.claimed)) ||
        event.addressId !== addressId ||
        received.get(event.emailId) !== event.stateAt
      )
        return [event];
      if (!event.intake && Date.now() >= (event.wakeAt ?? 0)) return [event];
      changed = true;
      const receipt = receipts?.get(event.emailId);
      if (!receipt?.length) return [];
      const { awaitingReceipt: _awaiting, wakeAt: _wake, intake: _intake, ...ready } = event;
      const createdAt = event.intake?.addressCreatedAt;
      return [
        {
          ...ready,
          receipt,
          ...(createdAt !== undefined
            ? { receiptTarget: { createdAt, contentRevision: event.intake?.contentRevision } }
            : {}),
        },
      ];
    });
    if (changed) await writeWithRetry({ [READ_JOURNAL_KEY]: next });
  });
}

function intakeMatches(event: ReadEvent, message: Email): boolean {
  return (
    !!event.intake &&
    !message.local_deleted &&
    event.emailId === String(message.id) &&
    event.stateAt === String(message.received_at) &&
    event.intake.contentRevision === message.local_automation_content
  );
}

/** The caller owns the intake runner lock, which normal delivery and recovery share. */
async function runIncomingReceipt(
  addressId: string,
  messages: Email[],
  pending: ReadEvent[],
  recovering: boolean
) {
  const addresses = await getRawAddresses();
  const inbox = addresses.find(
    ({ id, accountStatus }) => id === addressId && accountStatus !== 'deleted'
  );
  if (!(await isFeatureEnabled('automation'))) return;
  const rules = (await loadJournalRules()).filter(isReceiptRule);
  const revision = await digestOf(rules);
  const byMessage = new Map(pending.map((event) => [event.emailId, event]));
  const cursors = new Map(
    pending.flatMap((event) =>
      event.intake?.cursor ? [[event.emailId, event.intake.cursor] as const] : []
    )
  );
  const selected = messages.filter((message) => {
    const event = byMessage.get(String(message.id));
    return (
      inbox &&
      event?.intake?.ruleRevision === revision &&
      event.intake.addressCreatedAt === inbox.createdAt &&
      intakeMatches(event, message)
    );
  });
  const retained = new Set(selected.map(({ id }) => byMessage.get(String(id))?.id));
  const stale = new Set(pending.filter(({ id }) => !retained.has(id)).map(({ id }) => id));
  if (stale.size)
    await withLock(LOCK, async () => {
      const journal = await readJournal();
      await writeWithRetry({ [READ_JOURNAL_KEY]: journal.filter(({ id }) => !stale.has(id)) });
    });
  if (!inbox || !selected.length) return;
  const { applyMailboxRulesToNewMessages } = await import('@/features/address/mailbox-rules.js');
  const intakeFor = (journal: ReadEvent[], emailId: string) => {
    const expected = byMessage.get(emailId);
    return journal.find(
      (event) => event.id === expected?.id && event.intake?.group === expected?.intake?.group
    );
  };
  // The budget and frozen action order become durable together.
  const prepare = async (
    plans: ReadonlyMap<string, IntakeRulePlan[]>,
    budget: Record<string, unknown>
  ) => {
    if (!plans.size && !Object.keys(budget).length) return;
    const journal = await readJournal();
    for (const [emailId, rules] of plans) {
      const event = intakeFor(journal, emailId);
      if (!event?.intake || event.intake.claimed || event.intake.cursor)
        throw new Error('automation-intake-changed');
      const cursor: IntakeCursor = { rules, steps: {} };
      event.intake.cursor = cursor;
      cursors.set(emailId, cursor);
    }
    await writeWithRetry({ [READ_JOURNAL_KEY]: journal, ...budget });
  };
  const commitClaim = (message: Email) =>
    withLock(LOCK, async () => {
      if (
        !(await isFeatureEnabled('automation')) ||
        (await digestOf((await loadJournalRules()).filter(isReceiptRule))) !== revision
      )
        return false;
      const journal = await readJournal();
      const event = intakeFor(journal, String(message.id));
      if (
        !event?.intake?.cursor ||
        event.intake.cursor.pending ||
        (event.intake.claimed && !recovering) ||
        !intakeMatches(event, message)
      )
        return false;
      const current = (await getRawAddresses()).find(
        (entry) =>
          entry.id === inbox.id &&
          entry.address === inbox.address &&
          entry.createdAt === inbox.createdAt &&
          entry.accountStatus !== 'deleted'
      );
      if (!current) return false;
      const retained = (await readMessageBag(inbox.id)).find(
        ({ id }) => String(id) === String(message.id)
      );
      if (!retained || !intakeMatches(event, retained)) return false;
      event.intake.claimed = true;
      event.wakeAt = Date.now() + RECEIPT_HANDOFF_TIMEOUT;
      await writeWithRetry({ [READ_JOURNAL_KEY]: journal });
      return true;
    });
  const checkpoint = (message: Email, step: string, outcome?: IntakeStep) =>
    withLock(LOCK, async () => {
      const journal = await readJournal();
      const event = intakeFor(journal, String(message.id));
      const cursor = event?.intake?.cursor;
      if (
        !event?.intake?.claimed ||
        !cursor ||
        (outcome ? !ownsExecutionStep(cursor, step) : !!cursor.pending || !!cursor.steps[step])
      )
        throw new Error('automation-intake-changed');
      if (outcome) {
        cursor.steps[step] = outcome;
        delete cursor.pending;
      } else {
        if (
          !(await isFeatureEnabled('automation')) ||
          (await digestOf((await loadJournalRules()).filter(isReceiptRule))) !== revision
        )
          throw new Error('automation-intake-changed');
        Object.assign(cursor, claimExecutionStep(cursor, step));
      }
      await writeWithRetry({ [READ_JOURNAL_KEY]: journal });
      cursors.set(String(message.id), cursor);
    });
  const commitLocal = (
    message: Email,
    step: string,
    commit: (patch: Record<string, unknown>, undoId: string) => Promise<boolean>
  ) =>
    withAddressLock(() =>
      withLock(LOCK, async () => {
        if (
          !(await isFeatureEnabled('automation')) ||
          (await digestOf((await loadJournalRules()).filter(isReceiptRule))) !== revision
        )
          throw new Error('automation-intake-changed');
        const journal = await readJournal();
        const event = intakeFor(journal, String(message.id));
        const cursor = event?.intake?.cursor;
        if (!event?.intake?.claimed || !cursor || cursor.pending || cursor.steps[step])
          throw new Error('automation-intake-changed');
        const current = (await getRawAddresses()).find(({ id }) => id === inbox.id);
        const retained = (await readMessageBag(inbox.id)).find(
          ({ id }) => String(id) === String(message.id)
        );
        if (
          current?.address !== inbox.address ||
          current.createdAt !== inbox.createdAt ||
          current.accountStatus === 'deleted' ||
          !retained ||
          !intakeMatches(event, retained)
        )
          throw new Error('automation-intake-changed');
        cursor.steps[step] = 'completed';
        const patch = { [READ_JOURNAL_KEY]: journal };
        const { intakeRunId } = await import('./run-history.js');
        const applied = await commit(patch, intakeRunId(event.id));
        if (!applied) {
          cursor.steps[step] = 'skipped';
          await writeWithRetry(patch);
        }
        cursors.set(String(message.id), cursor);
        return applied;
      })
    );
  return applyMailboxRulesToNewMessages(inbox, selected, {
    rules,
    recovering,
    cursors,
    prepare,
    claim: commitClaim,
    checkpoint,
    commitLocal,
    finish: (message, receipt) =>
      completeIncomingMailboxRules(
        addressId,
        [message],
        receipt ? new Map([[String(message.id), receipt]]) : undefined,
        byMessage.get(String(message.id))?.intake?.group
      ),
  });
}

export function runDurableIncomingMailboxRules(addressId: string, messages: Email[]) {
  return withLock(INTAKE_LOCK, async () => {
    const delivered = new Set(messages.map((message) => String(message.id)));
    const pending = (await readJournal()).filter(
      (event) =>
        event.intake &&
        !event.intake.claimed &&
        event.addressId === addressId &&
        delivered.has(event.emailId)
    );
    return runIncomingReceipt(addressId, messages, pending, false);
  });
}

export function recoverIncomingMailboxRules(cutoff = Date.now() - RECEIPT_HANDOFF_TIMEOUT) {
  return withLock(INTAKE_LOCK, async () => {
    if (!(await isFeatureEnabled('automation'))) return;
    const groups = new Map<string, ReadEvent[]>();
    for (const event of await readJournal()) {
      if (
        !event.intake ||
        (event.intake.claimed &&
          (!event.intake.cursor || !mayResumeExecution(event.intake.cursor, false))) ||
        event.time > cutoff ||
        Date.now() - event.time >= TTL_MS
      )
        continue;
      const group = groups.get(event.intake.group) ?? [];
      group.push(event);
      groups.set(event.intake.group, group);
    }
    for (const events of [...groups.values()].slice(0, BATCH_SIZE)) {
      const { addressId } = events[0];
      await runIncomingReceipt(addressId, await readMessageBag(addressId), events, true);
    }
  });
}

async function loadVerificationAge() {
  const { verificationPreferences } = await browser.storage.local.get(['verificationPreferences']);
  return normalizeVerificationPreferences(verificationPreferences).maxAgeMinutes;
}

export async function queueOtpUse(
  source: Email,
  address: string,
  trigger: 'otp.copied' | 'otp.filled',
  host?: string,
  formType?: FormPageType
): Promise<void> {
  if (!(await isFeatureEnabled('automation'))) return;
  await withLock(LOCK, async () => {
    const rules = await loadDeferredRules();
    const subscribed = rules.some((rule) => rule.trigger === trigger);
    const mayNotify = rules.some(
      (rule) => rule.trigger === 'otp.detected' && rule.notificationMode === 'notify'
    );
    if (!subscribed && !mayNotify) return;
    const inboxes = (await getRawAddresses()).filter(
      (item) =>
        item.accountStatus !== 'deleted' &&
        item.address.toLowerCase() === address.trim().toLowerCase()
    );
    if (inboxes.length !== 1) return;
    const addressId = inboxes[0].id;
    const retained = (await readMessageBag(addressId)).find(
      (message) =>
        String(message.id) === String(source.id) &&
        message.received_at === source.received_at &&
        message.otp &&
        message.otp === source.otp &&
        !message.local_deleted
    );
    if (!retained) return;
    const id = otpUsageKey(trigger, addressId, source);
    const time = Date.now();
    const raw = (await browser.storage.local.get([USAGE_KEY]))[USAGE_KEY];
    const used = Array.isArray(raw)
      ? raw.filter(
          (item) =>
            Array.isArray(item) &&
            typeof item[0] === 'string' &&
            Number.isFinite(item[1]) &&
            time - item[1] < TTL_MS
        )
      : [];
    const prior = used.find(([key]) => key === id);
    if (prior && prior[2] === retained.local_automation_otp) return;
    const usage = {
      [USAGE_KEY]: [
        ...used.filter(([key]) => key !== id),
        [id, time, retained.local_automation_otp],
      ].slice(-MAX_PENDING),
    };
    const pending = subscribed
      ? (await readJournal()).filter((event) => time - event.time < TTL_MS)
      : [];
    if (prior || !subscribed || pending.length >= MAX_PENDING) {
      if (mayNotify) await writeWithRetry(usage);
      return;
    }
    const revision = await digestOf(rules);
    const site =
      trigger === 'otp.filled'
        ? host
        : await import('@/features/intelligence/signup-attempts.js')
            .then(({ pendingVerificationSite }) =>
              pendingVerificationSite(retained, inboxes[0].address)
            )
            .catch((error) => {
              logWarn('Could not determine the site for the copied OTP', error);
              return undefined;
            });
    const verificationSite = site && normalizeRuleDomain(site);
    await writeWithRetry({
      [READ_JOURNAL_KEY]: [
        ...pending,
        {
          id,
          addressId,
          emailId: String(source.id),
          revision,
          time,
          trigger,
          stateAt: String(source.received_at),
          ...(verificationSite && !verificationSite.startsWith('*.') ? { verificationSite } : {}),
          ...(trigger === 'otp.filled' && formType && formType !== 'unknown'
            ? { verificationFormType: formType }
            : {}),
        },
      ],
      ...usage,
    });
  });
}

function verificationLinkMessageState(message: Email) {
  return digestOf([message.received_at, message.magicLinks?.map(({ url }) => url) ?? []]);
}

/** The signup link handler calls this only after the verified navigation starts. */
export async function queueVerificationLinkOpened(
  address: Address,
  source: Email,
  url: string,
  host: string
): Promise<void> {
  if (!(await isFeatureEnabled('automation'))) return;
  const verificationSite = normalizeRuleDomain(host);
  if (!verificationSite || verificationSite.startsWith('*.')) return;
  await withLock(LOCK, async () => {
    const rules = await loadDeferredRules();
    if (!rules.some((rule) => rule.trigger === 'verification.linkOpened')) return;
    const target = (await getRawAddresses()).find(
      (item) =>
        item.id === address.id &&
        item.createdAt === address.createdAt &&
        item.address === address.address &&
        item.accountStatus !== 'deleted'
    );
    if (!target) return;
    const retained = (await getRetainedEmailsForAddress(target.id)).find(
      (message) =>
        String(message.id) === String(source.id) &&
        message.received_at === source.received_at &&
        message.local_automation_content === source.local_automation_content &&
        !message.local_deleted &&
        message.magicLinks?.some((link) => link.url === url)
    );
    if (!retained) return;
    const time = Date.now();
    const stateAt = await verificationLinkMessageState(retained);
    const trigger = 'verification.linkOpened';
    const id = await digestOf([
      trigger,
      target.id,
      target.createdAt,
      retained.id,
      stateAt,
      verificationSite,
    ]);
    const pending = (await readJournal()).filter((event) => time - event.time < TTL_MS);
    if (pending.some((event) => event.id === id)) return;
    if (pending.length >= MAX_PENDING) throw new Error('automation-journal-full');
    const event: ReadEvent = {
      id,
      addressId: target.id,
      emailId: String(retained.id),
      revision: await digestOf(rules),
      trigger,
      time,
      verificationSite,
      stateAt,
      receiptTarget: {
        createdAt: target.createdAt,
        contentRevision: retained.local_automation_content,
      },
    };
    await writeWithRetry({ [READ_JOURNAL_KEY]: [...pending, event] });
  });
}

/** Prepare the exact mail event in the transaction that confirms the signup. */
export async function stageVerificationCompleted(
  attemptId: string,
  recipient: string,
  host: string,
  source: import('@/features/intelligence/signup-attempts.js').VerificationMessageRef,
  time: number
): Promise<Record<string, ReadEvent[]>> {
  const trigger = 'verification.completed';
  if (!(await isFeatureEnabled('automation'))) return {};
  const verificationSite = normalizeRuleDomain(host);
  if (!verificationSite || verificationSite.startsWith('*.')) return {};
  const rules = await loadDeferredRules();
  if (!rules.some((rule) => rule.trigger === trigger)) return {};
  const address = (await getRawAddresses()).find(
    (item) =>
      item.id === source.addressId &&
      item.createdAt === source.addressCreatedAt &&
      item.address.toLowerCase() === recipient.toLowerCase() &&
      item.accountStatus !== 'deleted'
  );
  if (!address) return {};
  const retained = (await getRetainedEmailsForAddress(address.id)).find(
    (message) =>
      String(message.id) === source.emailId &&
      message.received_at === source.receivedAt &&
      message.local_automation_content === source.contentRevision &&
      (source.kind !== 'otp' ||
        (message.otp && message.local_automation_otp === source.otpRevision)) &&
      !message.local_deleted
  );
  if (!retained) return {};
  const id = await digestOf([trigger, attemptId, address.id, source.emailId, source.receivedAt]);
  const pending = (await readJournal()).filter((event) => time - event.time < TTL_MS);
  if (pending.some((event) => event.id === id)) return {};
  if (pending.length >= MAX_PENDING) throw new Error('automation-journal-full');
  return {
    [READ_JOURNAL_KEY]: [
      ...pending,
      {
        id,
        addressId: address.id,
        emailId: source.emailId,
        revision: await digestOf(rules),
        trigger,
        time,
        verificationSite,
        stateAt: String(source.receivedAt),
        receiptTarget: {
          createdAt: source.addressCreatedAt,
          contentRevision: source.contentRevision,
        },
      },
    ],
  };
}

type DeferredRules = Awaited<ReturnType<typeof loadDeferredRules>>;
type MessageBag = Awaited<ReturnType<typeof getStoredEmailsForAddress>>;

async function readMessageBag(addressId: string): Promise<MessageBag> {
  return [
    ...(await getStoredEmailsForAddress(addressId)),
    ...(await getArchivedEmailsForAddress(addressId)),
  ];
}

async function queueScheduledEvents(
  rules: DeferredRules,
  addresses: ReadonlyMap<string, Address>,
  revision: string,
  pending: ReadEvent[],
  now: number,
  controls: Map<string, RuleControl>
): Promise<ReadEvent[]> {
  const scheduled = rules.filter((rule) => rule.trigger === 'schedule.cron' && rule.schedule);
  const raw = (await browser.storage.local.get(SCHEDULE_KEY))[SCHEDULE_KEY];
  const previous = new Map<string, number>(Array.isArray(raw) ? raw : []);
  if (!scheduled.length && !previous.size) return pending;
  const next = new Map<string, number>();
  const events: ReadEvent[] = [];
  let remaining = pending;
  let scheduledEffects = scheduled.some(
    (rule) => scheduledEffectKinds(rule).length || rule.schedule?.retireAfterDays
  )
    ? await readRuleEffects(now)
    : [];
  let effectsChanged = false;
  const reportSlots: Awaited<ReturnType<typeof readRuleReports>> = [];
  const reporting = scheduled.some((rule) => rule.scheduledReport);
  const allRules =
    reporting || scheduled.some((rule) => rule.schedule?.retireAfterDays)
      ? await import('@/features/address/mailbox-rules.js')
      : undefined;
  let controlsChanged = false;
  const [stats, reportRules] = allRules
    ? await Promise.all([allRules.loadMailboxRuleStats(), allRules.loadMailboxRules()])
    : ([undefined, []] as const);
  const failures =
    reporting && stats
      ? await (await import('./rule-report.js')).collectRuleFailures(reportRules, stats, now)
      : [];
  for (const rule of scheduled) {
    if (!rule.schedule) continue;
    const { latest } = mailboxScheduleSlots(rule.schedule, now);
    const committed = previous.get(rule.id) ?? -Infinity;
    next.set(rule.id, committed);
    if (ruleIsStopped(rule, controls)) continue;
    if (latest <= committed || latest < rule.updatedAt) continue;
    const { addressId, inactivity } = rule.schedule;
    if (inactivity?.allTagged && rule.scheduledSummary) {
      const { isInactivityTarget } = await import('./inbox-inactivity.js');
      const targets = [...addresses.values()].filter((address) =>
        isInactivityTarget(address, inactivity)
      );
      if (scheduledEffects.length + targets.length > MAX_RULE_EFFECTS) continue;
      next.set(rule.id, latest);
      for (const target of targets) {
        scheduledEffects.push({
          id: JSON.stringify([rule.id, latest, 'summary', target.id]),
          kind: 'summary',
          ruleId: rule.id,
          revision: rule.updatedAt,
          addressId: target.id,
          address: target.address,
          addressCreatedAt: target.createdAt,
          time: latest,
        });
        effectsChanged = true;
      }
      continue;
    }
    const target = addresses.get(addressId);
    if (
      rule.schedule.retireAfterDays &&
      (stats?.[rule.id]?.count ?? 0) > 0 &&
      Number.isFinite(rule.createdAt) &&
      rule.createdAt > 0 &&
      latest - rule.createdAt >= rule.schedule.retireAfterDays * 86_400_000
    ) {
      controls.set(rule.id, { revision: rule.updatedAt, until: null });
      remaining = remaining.filter((event) => event.ruleId !== rule.id);
      const retained = scheduledEffects.filter(
        (effect) => effect.ruleId !== rule.id || effect.attemptState === 'claimed'
      );
      effectsChanged ||= retained.length !== scheduledEffects.length;
      scheduledEffects = retained;
      controlsChanged = true;
      next.set(rule.id, latest);
      continue;
    }
    if (!target) continue;
    const standaloneCleanup = isUnconditionalScheduledCleanup(rule);
    const ids = standaloneCleanup
      ? []
      : scheduledMailboxTargets(
          await getStoredEmailsForAddress(addressId),
          await getArchivedEmailsForAddress(addressId)
        ).map((email) => String(email.id));
    const cleanupTiming =
      rule.scheduledBinCleanup || standaloneCleanup
        ? mailboxRuleTiming(rule, now, latest, [], controls.get(rule.id)?.until ?? 0)
        : undefined;
    const kinds = scheduledEffectKinds(rule).filter((kind) => {
      if (kind === 'binCleanup' || (kind === 'cleanup' && standaloneCleanup))
        return Number.isFinite(cleanupTiming?.eligibleAt);
      return kind !== 'summary' || !rule.schedule?.failuresOnly || failures.length > 0;
    });
    if (
      remaining.length + events.length + ids.length > MAX_PENDING ||
      scheduledEffects.length + kinds.length > MAX_RULE_EFFECTS
    )
      continue;
    next.set(rule.id, latest);
    const includeReport =
      rule.scheduledReport && (!rule.schedule.failuresOnly || failures.length > 0);
    if (includeReport || kinds.length) {
      const failedActionsToDate = stats?.[rule.id]?.failedActions ?? 0;
      reportSlots.push({
        ruleId: rule.id,
        name: rule.name,
        slot: latest,
        count: 0,
        ...(failedActionsToDate > 0 ? { failedActionsToDate } : {}),
        ...(includeReport && failures.length ? { ruleFailures: failures } : {}),
      });
    }
    for (const kind of kinds) {
      scheduledEffects.push({
        id: JSON.stringify([rule.id, latest, kind]),
        sequence:
          rule.effectOrder?.length || rule.stopOnError
            ? JSON.stringify(['schedule', rule.id, rule.updatedAt, latest])
            : undefined,
        kind,
        ruleId: rule.id,
        revision: rule.updatedAt,
        addressId,
        address: target.address,
        addressCreatedAt: target.createdAt,
        time: latest,
        ...((kind === 'binCleanup' || (kind === 'cleanup' && standaloneCleanup)) &&
        cleanupTiming &&
        cleanupTiming.eligibleAt > now
          ? { retryAt: cleanupTiming.eligibleAt }
          : {}),
      });
      effectsChanged = true;
    }
    for (const emailId of ids) {
      events.push({
        id: JSON.stringify([rule.id, latest, addressId, emailId]),
        trigger: 'schedule.cron',
        time: latest,
        ruleId: rule.id,
        addressId,
        emailId,
        revision,
      });
    }
  }
  const slots = [...next].filter(([, slot]) => Number.isFinite(slot));
  if (events.length || JSON.stringify(slots) !== JSON.stringify(raw ?? [])) {
    await writeWithRetry({
      [READ_JOURNAL_KEY]: [...remaining, ...events],
      [SCHEDULE_KEY]: slots,
      ...(controlsChanged ? { [RULE_CONTROLS_KEY]: [...controls] } : {}),
      ...(effectsChanged ? { [RULE_EFFECTS_KEY]: scheduledEffects } : {}),
      ...(reportSlots.length
        ? { [RULE_REPORTS_KEY]: [...(await readRuleReports()), ...reportSlots].slice(-50) }
        : {}),
    });
  }
  return [...remaining, ...events];
}

/** Activity-based thresholds are scoped to retained, attributed Activity rows. */
export async function withActivityThresholdReviews<T>(
  types: readonly string[],
  apply: (
    reviewPatch: (before: ActivityEvent[], added: ActivityEvent[]) => Record<string, unknown>
  ) => Promise<T>
): Promise<T> {
  if (!types.some(isAutomationActivityType) || !(await isFeatureEnabled('automation')))
    return apply(() => ({}));
  const { loadMailboxRules, rulePassesRecipientAllowlist } = await import(
    '@/features/address/mailbox-rules.js'
  );
  const subscribed = (await loadMailboxRules()).some(
    (rule) =>
      rule.enabled &&
      rule.trigger === 'activity.threshold' &&
      rule.activityType &&
      types.includes(rule.activityType)
  );
  if (!subscribed) return apply(() => ({}));
  return withLock(LOCK, () =>
    withLock('mailbox_rules_lock', async () => {
      const rules = (await loadMailboxRules()).filter(
        (rule) => rule.enabled && rule.trigger === 'activity.threshold'
      );
      const addresses = (await getRawAddresses()).filter(
        (address) => address.accountStatus !== 'deleted'
      );
      const reviews = await readWorkflowReviews();
      return apply((before, added) => {
        const windowStart = Date.now() - HOUR;
        const recent = before.filter((event) => event.timestamp > windowStart);
        const generated: WorkflowReview[] = [];
        for (const event of added) {
          const recipient = event.data.address?.toLowerCase();
          if (!recipient) continue;
          const candidates = addresses.filter(
            (address) => address.address.toLowerCase() === recipient
          );
          const count = recent.filter(
            (entry) => entry.type === event.type && entry.data.address?.toLowerCase() === recipient
          ).length;
          recent.push(event);
          if (candidates.length !== 1) continue;
          const rule = rules.find(
            (rule) =>
              rule.activityType === event.type &&
              rule.threshold === count + 1 &&
              rule.workflowId &&
              rulePassesRecipientAllowlist(rule, recipient)
          );
          if (!rule?.workflowId) continue;
          generated.push({
            id: JSON.stringify([event.id, rule.id]),
            workflowId: rule.workflowId,
            ruleId: rule.id,
            ruleUpdatedAt: rule.updatedAt,
            addressId: candidates[0].id,
            emailId: event.data.emailId ?? '',
            time: Date.now(),
          });
        }
        return generated.length
          ? { [WORKFLOW_REVIEW_KEY]: [...reviews, ...generated].slice(-MAX_WORKFLOW_REVIEWS) }
          : {};
      });
    })
  );
}

/** Derive review intents while the original mail is still in storage. The
 * writer commits these alongside the physical removal, so neither half can
 * survive independently. Review rows contain identity only. */
type PurgeTarget = { address: string; emails: Email[]; deletedAddress?: boolean };

export async function withMailPurgeReviews<T>(
  apply: (reviewPatch: (targets: PurgeTarget[]) => Record<string, unknown>) => Promise<T>
): Promise<T> {
  if (!(await isFeatureEnabled('automation'))) return apply(() => ({}));
  const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
  if (!(await loadMailboxRules()).some(isPurgeTriggerRule)) return apply(() => ({}));
  return withLock(LOCK, () =>
    withLock('mailbox_rules_lock', () => mailPurgeReviewsWhileLocked(apply))
  );
}

const isPurgeTriggerRule = (rule: { enabled: boolean; trigger?: string }) =>
  rule.enabled && (rule.trigger === 'mail.purged' || rule.trigger === 'address.deleted');

/** Caller holds the automation and mailbox-rules locks. */
async function mailPurgeReviewsWhileLocked<T>(
  apply: (reviewPatch: (targets: PurgeTarget[]) => Record<string, unknown>) => Promise<T>
): Promise<T> {
  const {
    firstContactsForRules,
    loadMailboxRules,
    matchingMailboxRules,
    needsInboxMetrics,
    needsThreadSizes,
    readInboxMetrics,
    readMailboxHistory,
    rulePassesRecipientAllowlist,
  } = await import('@/features/address/mailbox-rules.js');
  const rules = (await loadMailboxRules()).filter(isPurgeTriggerRule);
  if (!rules.length) return apply(() => ({}));
  const firstContacts = await firstContactsForRules(rules);
  const history = await readMailboxHistory(rules);
  const addresses = await getRawAddresses();
  const facts = needsInboxMetrics(rules)
    ? await readInboxMetrics(addresses, Date.now(), needsThreadSizes(rules))
    : undefined;
  const reviews = await readWorkflowReviews();
  return apply((targets) => {
    const added: WorkflowReview[] = [];
    const append = (
      rule: (typeof rules)[number] | undefined,
      addressId: string,
      emailId: string
    ) => {
      if (rule?.workflowId)
        added.push({
          id: crypto.randomUUID(),
          workflowId: rule.workflowId,
          ruleId: rule.id,
          ruleUpdatedAt: rule.updatedAt,
          addressId,
          emailId,
          time: Date.now(),
        });
    };
    for (const { address, emails, deletedAddress } of targets) {
      const inboxes = addresses.filter(
        (item) => item.address.toLowerCase() === address.toLowerCase()
      );
      if (inboxes.length !== 1) continue;
      const { id } = inboxes[0];
      if (deletedAddress) {
        append(
          rules.find(
            (rule) =>
              rule.trigger === 'address.deleted' && rulePassesRecipientAllowlist(rule, address)
          ),
          id,
          ''
        );
      }
      if (!rules.some((rule) => rule.trigger === 'mail.purged')) continue;
      for (const email of emails) {
        append(
          [
            ...matchingMailboxRules(
              { ...email, ...history?.(email) },
              rules,
              address,
              'mail.purged',
              firstContacts?.has(emailLabelKeyForEmail(email, address)),
              facts?.get(address.toLowerCase())
            ),
          ].find((item) => item.workflowId),
          id,
          String(email.id)
        );
      }
    }
    return added.length
      ? { [WORKFLOW_REVIEW_KEY]: [...reviews, ...added].slice(-MAX_WORKFLOW_REVIEWS) }
      : {};
  });
}

/** A label mutation and its acknowledgement land in the same storage write. */
export async function drainReadJournal(retryId?: string, recheckPolicy = false): Promise<void> {
  // Address deletion and backup import take the address lock before label/rule locks.
  await withAddressLock(() =>
    withLock(LOCK, async () => {
      const enabled = await isFeatureEnabled('automation');
      const now = Date.now();
      await withLock('mailbox_rules_lock', async () => {
        const rules = enabled ? await loadDeferredRules() : [];
        const revision = await digestOf(rules);
        const rawAddresses = await getRawAddresses();
        const addresses = new Map(
          rawAddresses
            .filter((item) => item.accountStatus !== 'deleted')
            .map((item) => [item.id, item])
        );
        const journal = await readJournal();
        const controls = enabled ? await readRuleControls() : new Map<string, RuleControl>();
        const pending = enabled
          ? await queueScheduledEvents(rules, addresses, revision, journal, now, controls)
          : [];
        const closedDigests = rules.some((rule) => rule.digestMinutes || rule.digestWeekly)
          ? await readClosedDigestWindows(now)
          : new Map<string, number>();
        let effectsChanged = false;
        const runs = await readAutomationRuns(now);
        const requested = retryId
          ? runs.find(
              (run) => run.id === retryId && run.outcome === 'failed' && run.eventIds.length
            )
          : undefined;
        if (retryId && !requested) return;
        const requestedIds = requested ? new Set(requested.eventIds) : undefined;
        const batch = pending
          .filter(
            ({ id, wakeAt, time, policyWake, intake }) =>
              (!requestedIds || requestedIds.has(id)) &&
              (!intake ||
                (intake.claimed && (!intake.cursor || intake.cursor.pending)) ||
                now - time >= TTL_MS) &&
              (!wakeAt || wakeAt <= now || now - time >= TTL_MS || (recheckPolicy && policyWake))
          )
          .slice(0, BATCH_SIZE);
        const batchIds = new Set(batch.map(({ id }) => id));
        // Always load the whole queue when rules can add to it: the write replaces it.
        const effects = batch.length ? await readRuleEffects(now) : [];
        const triggers = [...new Set(batch.map(({ trigger }) => trigger))];
        const remaining = pending.filter(({ id }) => !batchIds.has(id));
        const {
          matchingMailboxRules,
          applyMailboxLabel,
          applyMailboxRuleLabels,
          mailboxRuleLabelNames,
          commitMailboxRuleMatches,
          firstContactsForRules,
          needsInboxMetrics,
          needsThreadSizes,
          parseSenderAddress,
          readInboxMetrics,
          readMailboxWorkspaceStatus,
          readMailboxVerificationStatuses,
          readMailboxHistory,
        } = await import('@/features/address/mailbox-rules.js');
        const counts: Parameters<typeof commitMailboxRuleMatches>[0] = new Map();
        try {
          const firstContacts = batch.length ? await firstContactsForRules(rules) : undefined;
          const history = batch.length ? await readMailboxHistory(rules) : undefined;
          const workspaceStatus = batch.length
            ? await readMailboxWorkspaceStatus(rules, rawAddresses)
            : undefined;
          const verificationStatuses = batch.length
            ? await readMailboxVerificationStatuses(rules, now)
            : undefined;
          const metrics =
            batch.length && needsInboxMetrics(rules)
              ? await readInboxMetrics([...addresses.values()], now, needsThreadSizes(rules))
              : undefined;
          await withLock('email_labels_lock', async () => {
            const persistedExpiries = await readLabelExpiries();
            const { emailLabelCatalog } = await browser.storage.local.get(['emailLabelCatalog']);
            const policies = await labelExpiryPolicies(emailLabelCatalog ?? []);
            const exclusiveGroups = exclusiveLabelGroups(emailLabelCatalog);
            if (!batch.length && !policies.size && !persistedExpiries.length) return;
            const labels = await getEmailLabelsMap();
            const expiries = reconcileLabelExpiries(persistedExpiries, labels, policies, now);
            let activeExpiries = expiries.filter(({ expiresAt }) => expiresAt > now);
            const reviews = batch.length ? await readWorkflowReviews() : [];
            const rawQuota = (await browser.storage.local.get(QUOTA_KEY))[QUOTA_KEY];
            const quota = new Map<string, number[]>(Array.isArray(rawQuota) ? rawQuota : []);
            const ruleIds = new Set(rules.map(({ id }) => id));
            const reports = batch.some(({ trigger }) => trigger === 'schedule.cron')
              ? await readRuleReports()
              : [];
            let reportsChanged = false;
            // The control map is shared with immediate, site and address rules, which
            // are not in `rules`. Only prune entries known to be stale.
            for (const [id, control] of controls) {
              const rule = rules.find((item) => item.id === id);
              if (
                (rule && rule.updatedAt !== control.revision) ||
                (control.until !== null && control.until <= now)
              )
                controls.delete(id);
            }
            let controlChanged = false;
            let chained = false;
            for (const [id, timestamps] of quota) {
              const recent = timestamps.filter(
                (time) => Number.isFinite(time) && now - time < 24 * HOUR
              );
              if (recent.length && ruleIds.has(id)) quota.set(id, recent);
              else quota.delete(id);
            }
            const { readEmails, starredEmails } = await browser.storage.local.get([
              'readEmails',
              'starredEmails',
            ]);
            const starred = new Set(parseStringList(starredEmails));
            const flags = parseBooleanRecord(readEmails);
            const bags = new Map<string, Awaited<ReturnType<typeof getStoredEmailsForAddress>>>();
            let changed = false;
            for (const { key, label, expiresAt } of expiries) {
              if (expiresAt > now) continue;
              const before = labels[key] ?? [];
              const after = applyMailboxLabel(before, label, true);
              if (before === after) continue;
              changed = true;
              if (after.length) labels[key] = after;
              else delete labels[key];
            }
            const expiryChanged = changed;
            const labelUndo = new Map<string, string[]>();
            const undoExpiries = activeExpiries;
            const addedReviews: string[] = [];
            const beforeTags = new Map<string, Address['tags']>();
            const registeredTags = new Map<string, { name: string; color: string }>();
            const profileUndo = new Map<
              string,
              NonNullable<ReturnType<typeof inboxProfileChange>>
            >();
            let reviewsChanged = false;
            let tagsChanged = false;
            const tagColors = rules.some(({ addressTag }) => addressTag)
              ? buildTagColors(
                  rawAddresses,
                  await import('@/utils/email/email-label-catalog.js')
                    .then(({ getAddressTagCatalog }) => getAddressTagCatalog())
                    .catch(() => [])
                )
              : {};

            const quietHours = batch.length ? await loadAutomationQuietHours() : undefined;
            const budget = batch.length ? await openAutomationActionBudget(now) : undefined;
            let hitBudget = false;
            let plannedActions = 0;
            let completedActions = 0;
            const ruleResults = new Map<string, RuleRunResult>();
            const executionStarted = Date.now();
            const state = batch.length
              ? await browser.storage.local.get([ONCE_KEY, COUNTERS_KEY])
              : {};
            const once = new Map(
              parseEntries<number>(
                state[ONCE_KEY],
                (value) => typeof value === 'number' && Number.isFinite(value)
              ).filter(([key, time]) => onceExecutionIsCurrent(key, time, now, rules))
            );
            const counters = new Map(
              parseEntries<number[]>(
                state[COUNTERS_KEY],
                (value) => Array.isArray(value) && value.every(Number.isFinite)
              )
            );
            for (const [key, times] of counters) {
              const current = times.filter((time) => time > now - HOUR);
              if (current.length) counters.set(key, current);
              else counters.delete(key);
            }
            const searches = batch.some((event) => event.trigger === 'savedSearch.matched')
              ? new Map(
                  await Promise.all(
                    (await loadAutomationSearches()).map(
                      async (search) =>
                        [
                          search.id,
                          { ...search, revision: await digestOf(search.options) },
                        ] as const
                    )
                  )
                )
              : new Map();
            const verificationAge = batch.some((event) => event.trigger === 'verification.expiring')
              ? await loadVerificationAge()
              : 0;
            const seen = new Set<string>();
            // An event queued under an older rule set still runs the rules left
            // unchanged since then. A rule added or edited later never acts on
            // it, and history records that the rule set changed.
            let droppedForRuleChange = false;
            for (const event of batch) {
              // A lost handoff may have partially performed external effects.
              // Never guess that it completed or replay it after its deadline.
              if (event.awaitingReceipt || seen.has(event.id)) continue;
              seen.add(event.id);
              const unchanged =
                event.revision === revision
                  ? rules
                  : rules.filter((rule) => rule.updatedAt < event.time);
              if (unchanged.length < rules.length || !unchanged.length) droppedForRuleChange = true;
              const target = addresses.get(event.addressId);
              const address = target?.address;
              if (!target || !address || !unchanged.length || Date.now() - event.time >= TTL_MS)
                continue;
              if (
                isReadStateTrigger(event.trigger) &&
                isEmailRead(flags, event.emailId, address) !== (event.trigger === 'mail.read')
              )
                continue;
              if (
                event.trigger === 'mail.starred' &&
                !isEmailStarred(starred, event.emailId, address)
              )
                continue;
              let bag = bags.get(event.addressId);
              if (!bag) {
                bag = await readMessageBag(event.addressId);
                bags.set(event.addressId, bag);
              }
              const message = bag.find(
                (item) =>
                  String(item.id) === event.emailId &&
                  Boolean(item.local_deleted) === (event.trigger === 'mail.deleted')
              );
              if (!message) continue;
              if (
                event.receiptTarget &&
                (target.createdAt !== event.receiptTarget.createdAt ||
                  message.local_automation_content !== event.receiptTarget.contentRevision)
              )
                continue;
              if (event.trigger === 'verification.expiring') {
                if (verificationWarningState(message) !== event.stateAt) continue;
                const expires = verificationWarningExpiry(message, verificationAge, now);
                if (expires <= now) continue;
                if (expires - VERIFICATION_WARNING > now) {
                  remaining.push({ ...event, wakeAt: expires - VERIFICATION_WARNING });
                  continue;
                }
              }
              if (
                (event.trigger === 'otp.copied' || event.trigger === 'otp.filled') &&
                (!message.otp || String(message.received_at) !== event.stateAt)
              )
                continue;
              if (
                event.trigger === 'verification.linkOpened' &&
                (await verificationLinkMessageState(message)) !== event.stateAt
              )
                continue;
              if (
                event.trigger === 'verification.completed' &&
                String(message.received_at) !== event.stateAt
              )
                continue;
              if (
                event.trigger === 'mail.updated' &&
                message.local_automation_content !== event.stateAt
              )
                continue;
              if (
                event.trigger === 'otp.detected' &&
                (!message.otp || message.local_automation_otp !== event.stateAt)
              )
                continue;
              if (
                event.trigger === 'mail.deleted' &&
                message.local_automation_state !== event.stateAt
              )
                continue;
              if (
                event.trigger === 'mail.archived' &&
                (!message.local_archived || message.local_automation_state !== event.stateAt)
              )
                continue;
              if (
                event.trigger === 'mail.restored' &&
                (message.local_archived || message.local_automation_state !== event.stateAt)
              )
                continue;
              const key = emailLabelKeyForEmail(message, address);
              if (
                event.trigger === 'mail.labelChanged' &&
                (await digestOf([...(labels[key] ?? [])].sort())) !== event.stateAt
              )
                continue;
              const claimed = new Set<string>();
              const claimedLabelAdds = new Set<string>();
              const claimedTags = new Set<string>();
              let claimedProfile = false;
              let claimedMessageState = false;
              let claimedReadState = false;
              let claimedStar = false;
              let claimedNotification = false;
              if (
                (event.trigger === 'savedSearch.matched' ||
                  event.trigger === 'counter.threshold') &&
                message.local_automation_content !== event.stateAt
              )
                continue;
              if (
                event.trigger === 'mail.received' &&
                (message.local_deleted || String(message.received_at) !== event.stateAt)
              )
                continue;
              const applied = new Set(event.applied);
              const crossed = new Set(event.crossed);
              let wakeAt = Infinity;
              let policyWake = false;
              const receiptByRule =
                event.receipt && new Map(event.receipt.map((receipt) => [receipt.id, receipt]));
              const candidates = unchanged.filter(
                (rule) =>
                  (!event.ruleId || rule.id === event.ruleId) && !ruleIsStopped(rule, controls)
              );
              const matching = receiptByRule
                ? candidates.filter(
                    (rule) => receiptByRule.get(rule.id)?.revision === rule.updatedAt
                  )
                : matchingMailboxRules(
                    {
                      ...message,
                      ...history?.(message),
                      ruleLabels: mailboxRuleLabels(labels[key] ?? [], target),
                      ruleStarred: isEmailStarred(starred, event.emailId, address),
                      ruleWorkspaceStatus: workspaceStatus?.(message, address, event.addressId),
                      ruleVerificationSite: event.verificationSite,
                      ruleVerificationFormType: event.verificationFormType,
                      ruleVerificationStatuses: verificationStatuses?.(message, address),
                      ruleEventChanges: event.changes,
                      ruleEventAt: event.time,
                      unread:
                        event.trigger === 'mail.received' ||
                        !isEmailRead(flags, event.emailId, address),
                    },
                    candidates,
                    event.trigger === 'mail.received' ? message.original_inbox || address : address,
                    event.trigger,
                    firstContacts?.has(key),
                    metrics?.get(address.toLowerCase())
                  );
              for (const rule of matching) {
                const receiptOnly = event.trigger === 'mail.received';
                const handlesNotification =
                  (event.trigger === 'otp.detected' &&
                    (rule.notificationMode === 'notify' || rule.notificationMode === 'silence')) ||
                  (event.trigger === 'otp.copied' && rule.notificationMode === 'silence');
                const wantsNotification = handlesNotification && !claimedNotification;
                claimedNotification ||= handlesNotification;
                const delivery = planDeliveryEffects(
                  rule,
                  target,
                  event.emailId,
                  now,
                  event.id,
                  event.time,
                  event.filterRevision,
                  event.stateAt,
                  message
                )
                  .filter(({ kind }) => {
                    if (!receiptByRule) return true;
                    return receiptByRule.get(rule.id)?.delivery.some((action) => action === kind);
                  })
                  .filter(
                    (effect) =>
                      (effect.kind !== 'notification' || wantsNotification) &&
                      (effect.kind !== 'digest' || !closedDigests.has(effect.id))
                  );
                const ruleLabels = receiptOnly
                  ? []
                  : mailboxRuleLabelNames(rule).filter((label) => {
                      if (claimed.has(label)) return false;
                      if (rule.labelOperation !== 'remove') {
                        if (
                          exclusiveGroups.size &&
                          [...claimedLabelAdds].some((prior) =>
                            labelsConflict(exclusiveGroups, prior, label)
                          )
                        )
                          return false;
                        claimedLabelAdds.add(label);
                      }
                      claimed.add(label);
                      return true;
                    });
                const workflowId =
                  !receiptOnly && rule.workflowId && !claimed.has('\0workflow')
                    ? rule.workflowId
                    : undefined;
                if (workflowId) claimed.add('\0workflow');
                const tagName = receiptOnly ? undefined : rule.addressTag?.trim();
                const tagKey = tagName?.toLowerCase();
                const tag = tagKey && !claimedTags.has(tagKey) ? tagName : undefined;
                if (tag && tagKey) claimedTags.add(tagKey);
                const profile: MailboxRule['inboxProfile'] =
                  !receiptOnly && !claimedProfile && !message.local_deleted
                    ? rule.inboxProfile
                    : undefined;
                claimedProfile ||= !!profile;
                const lineage = [...(event.chain ?? []), rule.id];
                const nextRule =
                  rule.nextRuleId &&
                  (!receiptOnly || receiptByRule?.get(rule.id)?.chain) &&
                  lineage.length <= 4 &&
                  !lineage.includes(rule.nextRuleId) &&
                  rules.find(
                    ({ id, trigger }) => id === rule.nextRuleId && trigger === 'rule.chained'
                  );
                const canChain =
                  nextRule && !message.local_deleted && remaining.length < MAX_PENDING;
                if (receiptOnly && !delivery.length && !canChain) continue;
                const hasControl = rule.disableAfterRun || rule.snoozeAfterMinutes;
                const report =
                  (rule.scheduledReport || scheduledEffectKinds(rule).length > 0) &&
                  event.trigger === 'schedule.cron' &&
                  reports.find(({ ruleId, slot }) => ruleId === rule.id && slot === event.time);
                const scheduledEffects =
                  event.trigger === 'schedule.cron' && scheduledEffectKinds(rule).length
                    ? effects.filter(
                        (job) =>
                          !isDeliveryEffect(job) &&
                          job.kind !== 'message' &&
                          scheduledEffectKinds(rule).some((kind) => kind === job.kind) &&
                          job.ruleId === rule.id &&
                          job.time === event.time
                      )
                    : [];
                const messageState: RuleEffect['messageState'] =
                  !receiptOnly &&
                  !claimedMessageState &&
                  !message.local_deleted &&
                  (rule.messageState !== 'archive' || !message.local_archived)
                    ? rule.messageState
                    : undefined;
                const readState: RuleEffect['readState'] =
                  !receiptOnly &&
                  !claimedReadState &&
                  rule.readState &&
                  isEmailRead(flags, event.emailId, address) !== (rule.readState === 'read')
                    ? rule.readState
                    : undefined;
                const starredState: RuleEffect['starred'] =
                  !receiptOnly &&
                  !claimedStar &&
                  rule.starred &&
                  isEmailStarred(starred, event.emailId, address) !== (rule.starred === 'star')
                    ? rule.starred
                    : undefined;
                const queueEffect = messageState || readState || starredState;
                if (
                  !ruleLabels.length &&
                  !workflowId &&
                  !tag &&
                  !profile &&
                  !hasControl &&
                  !canChain &&
                  !report &&
                  !queueEffect &&
                  !scheduledEffects.length &&
                  !delivery.length
                )
                  continue;
                if (applied.has(rule.id)) continue;
                if (event.trigger === 'savedSearch.matched') {
                  const search = rule.savedSearchId && searches.get(rule.savedSearchId);
                  if (
                    !search ||
                    event.filterRevision !== search.revision ||
                    !matchesAutomationSearch(
                      message,
                      address,
                      !isEmailRead(flags, event.emailId, address),
                      labels[key] ?? [],
                      search.options,
                      target
                    )
                  )
                    continue;
                }
                if (rule.threshold && !crossed.has(rule.id)) {
                  const counterKey = JSON.stringify([rule.id, rule.updatedAt, event.addressId]);
                  const timestamps = counters.get(counterKey) ?? [];
                  if (
                    event.time <= now - HOUR ||
                    (!timestamps.length && counters.size >= MAX_PENDING)
                  )
                    continue;
                  counters.set(counterKey, [...timestamps, event.time].slice(-100));
                  if (timestamps.length !== rule.threshold - 1) {
                    applied.add(rule.id);
                    continue;
                  }
                  crossed.add(rule.id);
                }
                const sender = onceNeedsSender(rule.oncePer)
                  ? parseSenderAddress(message.from)
                  : null;
                if (onceNeedsSender(rule.oncePer) && !sender) continue;
                const onceKey = await onceExecutionKey(
                  rule,
                  event.addressId,
                  event.emailId,
                  sender,
                  now
                );
                if (onceKey && (once.has(onceKey) || once.size >= MAX_PENDING)) continue;
                const due = event.time + (rule.readDelayMinutes ?? 0) * 60_000;
                if (due > now) {
                  wakeAt = Math.min(wakeAt, due);
                  continue;
                }
                const before = labels[key] ?? [];
                const next = ruleLabels.length
                  ? resolveExclusiveLabels(
                      before,
                      applyMailboxRuleLabels(before, ruleLabels, rule),
                      exclusiveGroups
                    )
                  : before;
                const reviewId = JSON.stringify([event.id, rule.id]);
                const addReview = workflowId && !reviews.some(({ id }) => id === reviewId);
                const tags = tag ? addressTagsList(target) : [];
                const hasTag = tags.some(({ name }) => name.toLowerCase() === tagKey);
                const changeTag =
                  tag && tagKey && hasTag === (rule.addressTagOperation === 'remove');
                const changeProfile = inboxProfileChange(target, profile);
                const noChanges =
                  next === before &&
                  !addReview &&
                  !changeTag &&
                  !changeProfile &&
                  !hasControl &&
                  !canChain &&
                  !report &&
                  !queueEffect &&
                  !scheduledEffects.length &&
                  !delivery.length;
                const { eligibleAt, recent } = mailboxRuleTiming(
                  rule,
                  now,
                  event.time,
                  quota.get(rule.id) ?? [],
                  controls.get(rule.id)?.until ?? 0,
                  receiptOnly ||
                    (delivery.length > 0 &&
                      delivery.every(({ dismissNotification }) => dismissNotification))
                    ? undefined
                    : quietHours
                );
                if (!Number.isFinite(eligibleAt)) {
                  applied.add(rule.id);
                  continue;
                }
                if (eligibleAt > now) {
                  policyWake = Boolean(quietHours) || policyWake;
                  wakeAt = Math.min(wakeAt, eligibleAt);
                  continue;
                }
                const recordMatch = (completed: number) => {
                  if (receiptOnly && !completed) return;
                  const summary = ruleResults.get(rule.id) ?? {
                    scope: 'mailbox',
                    id: rule.id,
                    name: rule.name,
                    revision: rule.updatedAt,
                    matches: 0,
                    completed: 0,
                    failed: 0,
                  };
                  summary.matches = (summary.matches ?? 0) + Number(!receiptOnly);
                  summary.completed += completed;
                  ruleResults.set(rule.id, summary);
                  if (!receiptOnly) {
                    const count = counts.get(rule.id) ?? { n: 0, field: rule.field, succeeded: [] };
                    count.n++;
                    if (next !== before && !count.succeeded?.includes('label'))
                      count.succeeded?.push('label');
                    if (changeProfile && !count.succeeded?.includes('inboxProfile'))
                      count.succeeded?.push('inboxProfile');
                    counts.set(rule.id, count);
                  }
                };
                if (noChanges) {
                  recordMatch(0);
                  applied.add(rule.id);
                  continue;
                }
                if (
                  effects.length +
                    Number(!!queueEffect) +
                    delivery.filter((item) => !effects.some(({ id }) => id === item.id)).length >
                  MAX_RULE_EFFECTS
                ) {
                  wakeAt = Math.min(wakeAt, now + 60_000);
                  continue;
                }
                const actionCount =
                  Number(next !== before) +
                  Number(Boolean(addReview)) +
                  Number(Boolean(changeTag)) +
                  Number(Boolean(changeProfile)) +
                  Number(Boolean(hasControl)) +
                  Number(Boolean(canChain)) +
                  Number(Boolean(report)) +
                  Number(Boolean(messageState)) +
                  Number(Boolean(readState)) +
                  Number(Boolean(starredState)) +
                  delivery.filter(
                    (item) => item.kind === 'digest' || !effects.some(({ id }) => id === item.id)
                  ).length;
                if (
                  ruleIsStopped(rule, controls) ||
                  !budget?.reserve(rule.id, actionCount, Boolean(changeTag || changeProfile))
                ) {
                  if (!ruleIsStopped(rule, controls)) {
                    controls.set(rule.id, {
                      revision: rule.updatedAt,
                      until: null,
                      reason: 'budget',
                    });
                    hitBudget = true;
                    controlChanged = true;
                  }
                  applied.add(rule.id);
                  continue;
                }
                plannedActions += actionCount;
                const appliedLocally =
                  Number(next !== before) +
                  Number(!!addReview) +
                  Number(!!changeTag) +
                  Number(!!changeProfile) +
                  Number(!!hasControl) +
                  Number(!!canChain) +
                  Number(!!report);
                completedActions += appliedLocally;
                recordMatch(appliedLocally);
                applied.add(rule.id);
                const messageEffects = delivery.filter(({ emailId }) => !!emailId);
                for (const item of delivery) {
                  if (messageEffects.includes(item)) continue;
                  const existing = effects.find((job) => job.id === item.id);
                  if (!existing) effects.push(item);
                  else if (item.kind === 'digest' && !existing.attempts)
                    existing.matched = (existing.matched ?? 0) + 1;
                  effectsChanged = true;
                }
                if (queueEffect) {
                  messageEffects.push({
                    id: JSON.stringify([event.id, rule.id, 'message']),
                    kind: 'message',
                    ruleId: rule.id,
                    revision: rule.updatedAt,
                    addressId: target.id,
                    address,
                    addressCreatedAt: target.createdAt,
                    time: now,
                    emailId: event.emailId,
                    messageAt: message.received_at,
                    contentRevision: message.local_automation_content,
                    messageState,
                    readState: readState || undefined,
                    starred: starredState || undefined,
                  });
                  claimedMessageState ||= !!messageState;
                  claimedReadState ||= !!readState;
                  claimedStar ||= !!starredState;
                  effectsChanged = true;
                }
                const sequence =
                  rule.effectOrder?.length || rule.stopOnError
                    ? JSON.stringify(['message', rule.id, rule.updatedAt, event.id])
                    : undefined;
                for (const item of orderedQueuedMailboxActions(
                  rule,
                  messageEffects,
                  ({ kind }) => kind
                )) {
                  if (!effects.some(({ id }) => id === item.id)) {
                    effects.push(sequence === undefined ? item : { ...item, sequence });
                    effectsChanged = true;
                  }
                }
                if (onceKey) once.set(onceKey, now);
                if (rule.maxPerHour || rule.cooldownMinutes) quota.set(rule.id, [...recent, now]);
                if (report) {
                  report.count++;
                  reportsChanged = true;
                }
                for (const job of scheduledEffects) {
                  job.matched = (job.matched ?? 0) + 1;
                  effectsChanged = true;
                }
                if (hasControl) {
                  controls.set(rule.id, {
                    revision: rule.updatedAt,
                    until: rule.disableAfterRun
                      ? null
                      : now + (rule.snoozeAfterMinutes ?? 0) * 60_000,
                  });
                  controlChanged = true;
                }
                if (canChain && nextRule) {
                  const childId = await digestOf([event.id, nextRule.id]);
                  if (!remaining.some(({ id }) => id === childId)) {
                    remaining.push({
                      id: childId,
                      addressId: target.id,
                      emailId: event.emailId,
                      revision,
                      trigger: 'rule.chained',
                      ruleId: nextRule.id,
                      time: now,
                      chain: lineage,
                      receiptTarget: event.receiptTarget,
                    });
                    chained = true;
                  }
                }
                if (addReview) {
                  reviews.push({
                    id: reviewId,
                    workflowId,
                    ruleId: rule.id,
                    ruleUpdatedAt: rule.updatedAt,
                    addressId: event.addressId,
                    emailId: event.emailId,
                    time: now,
                  });
                  addedReviews.push(reviewId);
                  reviewsChanged = true;
                }
                if (changeTag && tag && tagKey) {
                  if (!beforeTags.has(target.id)) beforeTags.set(target.id, target.tags);
                  const entry = { name: tag, color: tagColors[tagKey] ?? DEFAULT_TAG_COLOR };
                  target.tags =
                    rule.addressTagOperation === 'remove'
                      ? tags.filter(({ name }) => name.toLowerCase() !== tagKey)
                      : [...tags, entry];
                  if (rule.addressTagOperation !== 'remove') registeredTags.set(tagKey, entry);
                  tagsChanged = true;
                }
                if (changeProfile) {
                  const earlier = profileUndo.get(target.id);
                  if (earlier) {
                    for (const field of changeProfile.fields) {
                      if (!earlier.fields.includes(field)) {
                        earlier.fields.push(field);
                        Object.assign(earlier.before, { [field]: changeProfile.before[field] });
                      }
                      Object.assign(earlier.after, { [field]: changeProfile.after[field] });
                    }
                  } else {
                    profileUndo.set(target.id, changeProfile);
                  }
                  Object.assign(target, changeProfile.after);
                }
                if (!ruleLabels.length || next === before) continue;
                if (!labelUndo.has(key)) labelUndo.set(key, before);
                activeExpiries = activeExpiries.filter(
                  (entry) => entry.key !== key || next.includes(entry.label)
                );
                if (rule.labelExpiryDays) {
                  const expiresAt = now + rule.labelExpiryDays * 24 * HOUR;
                  for (const label of ruleLabels) {
                    if (next.includes(label) && !before.includes(label))
                      activeExpiries.push({ key, label, expiresAt });
                  }
                }
                changed = true;
                if (next.length) labels[key] = next;
                else delete labels[key];
              }
              if (Number.isFinite(wakeAt))
                remaining.push({
                  ...event,
                  wakeAt,
                  applied: [...applied],
                  crossed: [...crossed],
                  policyWake,
                });
            }
            activeExpiries = reconcileLabelExpiries(activeExpiries, labels, policies, now);
            const labelsRevision = changed ? crypto.randomUUID() : undefined;
            const anyEffects =
              labelUndo.size > 0 ||
              tagsChanged ||
              profileUndo.size > 0 ||
              reviewsChanged ||
              controlChanged ||
              chained ||
              reportsChanged ||
              effectsChanged;
            const interruptedReceipts = batch.filter(({ awaitingReceipt }) => awaitingReceipt);
            const interruptedIds = new Set(interruptedReceipts.map(({ id }) => id));
            const completedBatchIds = [...batchIds].filter((id) => !interruptedIds.has(id));
            const historyBefore = interruptedReceipts.length
              ? automationRunPatch(runs, {
                  id: crypto.randomUUID(),
                  outcome: 'failed',
                  time: now,
                  // The immediate path may have touched a browser API.
                  // A retry would not know which steps already ran.
                  eventIds: [],
                  triggers: ['mail.received'],
                  failedActions: interruptedReceipts.length,
                })[AUTOMATION_RUNS_KEY]
              : runs;
            const hadFailure = runs.some(
              (run) => run.outcome === 'failed' && run.eventIds.some((id) => batchIds.has(id))
            );
            const generation = tagsChanged || profileUndo.size ? crypto.randomUUID() : undefined;
            const nextReviews = reviews.slice(-MAX_WORKFLOW_REVIEWS);
            const canUndoReviews = addedReviews.every((id) =>
              nextReviews.some((review) => review.id === id)
            );
            const mixedRun =
              effectsChanged ||
              chained ||
              controlChanged ||
              reportsChanged ||
              batch.some(({ chain }) => chain);
            const reversibleReviews = !mixedRun && canUndoReviews ? addedReviews : [];
            const undoCandidate =
              !expiryChanged && (labelUndo.size || generation || reversibleReviews.length)
                ? {
                    ...(mixedRun ? { localOnly: true as const } : {}),
                    revision: labelUndo.size ? labelsRevision : undefined,
                    labels: [...labelUndo],
                    expiries: undoExpiries.filter(({ key }) => labelUndo.has(key)),
                    addresses: generation
                      ? {
                          generation,
                          tags: rawAddresses
                            .filter((address) => beforeTags.has(address.id))
                            .map((address) => ({
                              id: address.id,
                              address: address.address,
                              before: beforeTags.get(address.id),
                              after: address.tags,
                            })),
                        }
                      : undefined,
                    reviews: reversibleReviews.length ? reversibleReviews : undefined,
                    addressFields: profileUndo.size ? [...profileUndo.values()] : undefined,
                  }
                : undefined;
            const undo =
              undoCandidate && JSON.stringify(undoCandidate).length <= 8192
                ? undoCandidate
                : undefined;
            const patch = {
              ...(registeredTags.size
                ? await import('@/utils/email/email-label-catalog.js').then(
                    ({ registerAddressTagsPatch }) =>
                      registerAddressTagsPatch([...registeredTags.values()])
                  )
                : {}),
              ...(anyEffects ||
              ruleResults.size ||
              droppedForRuleChange ||
              (hadFailure && completedBatchIds.length)
                ? automationRunPatch(historyBefore, {
                    id: crypto.randomUUID(),
                    outcome: anyEffects ? 'applied' : 'skipped',
                    time: now,
                    eventIds: completedBatchIds,
                    triggers,
                    plannedActions,
                    completedActions,
                    ruleResults: [...ruleResults.values()].map((result) => ({
                      ...result,
                      durationMs: Math.max(0, Date.now() - executionStarted),
                    })),
                    undo,
                  })
                : interruptedReceipts.length
                  ? { [AUTOMATION_RUNS_KEY]: historyBefore }
                  : {}),
              ...(batch.length
                ? {
                    [READ_JOURNAL_KEY]: remaining,
                    [QUOTA_KEY]: [...quota],
                    [ONCE_KEY]: [...once],
                    [COUNTERS_KEY]: [...counters],
                    [RULE_CONTROLS_KEY]: [...controls],
                    ...budget?.patch(),
                  }
                : {}),
              ...(reviewsChanged ? { [WORKFLOW_REVIEW_KEY]: nextReviews } : {}),
              ...(reportsChanged ? { [RULE_REPORTS_KEY]: reports } : {}),
              ...(effectsChanged ? { [RULE_EFFECTS_KEY]: effects } : {}),
              ...(JSON.stringify(activeExpiries) !== JSON.stringify(persistedExpiries)
                ? { [LABEL_EXPIRY_KEY]: activeExpiries }
                : {}),
              ...(labelsRevision
                ? { emailLabels: labels, emailLabelsRevision: labelsRevision }
                : {}),
            };
            await commitMailboxRuleMatches(counts, (statsPatch) =>
              generation
                ? setAddresses(rawAddresses, {
                    ...patch,
                    ...statsPatch,
                    [UNDO_GENERATION_KEY]: generation,
                  })
                : writeWithRetry({ ...patch, ...statsPatch })
            );
            if (hitBudget) await notifyAutomationBudgetLimit(now);
          });
        } catch (error) {
          if (batchIds.size) {
            try {
              await writeWithRetry(
                automationRunPatch(runs, {
                  id: crypto.randomUUID(),
                  outcome: 'failed',
                  time: now,
                  eventIds: [...batchIds],
                  triggers,
                })
              );
            } catch (historyError) {
              logError('Could not record an automation failure', historyError);
            }
          }
          throw error;
        }
      });
    })
  );
}

export async function clearAutomationRuns(): Promise<void> {
  await withLock(LOCK, () => writeWithRetry({ [AUTOMATION_RUNS_KEY]: [] }));
}

async function queuedEffectRunPatch(
  job: RuleEffect,
  rule: MailboxRule | undefined,
  result: {
    completed?: number;
    error?: RuleRunResult['error'];
    durationMs?: number;
    undo?: AutomationRun['undo'];
  } = {}
) {
  const { completed = 0, error, durationMs, undo } = result;
  const failed = Number(!!error);
  const time = Date.now();
  const runs = await readAutomationRuns(time);
  const id = `effect:${job.id}`;
  const previous = runs.find((run) => run.id === id);
  return automationRunPatch(runs, {
    id,
    time,
    eventIds: [],
    triggers: rule ? [rule.trigger ?? 'mail.received'] : previous?.triggers,
    outcome: failed ? 'failed' : completed ? 'applied' : 'skipped',
    plannedActions: Math.max(1, completed),
    completedActions: completed,
    failedActions: failed,
    ruleResults: [
      {
        scope: 'mailbox',
        id: job.ruleId,
        revision: job.revision,
        name: rule?.name ?? previous?.ruleResults?.[0]?.name,
        completed,
        failed,
        durationMs: durationMs ?? previous?.ruleResults?.[0]?.durationMs,
        error,
      },
    ],
    undo,
  });
}

const effectAttemptsExhausted = (job: RuleEffect) =>
  (job.attempts ?? 0) >= (job.kind === 'forward' ? 1 : 3);

async function applyLocalEffect(
  job: RuleEffect,
  rule: Awaited<ReturnType<typeof loadDeferredRules>>[number]
): Promise<boolean> {
  const started = Date.now();
  return withAddressLock(() =>
    withLock(LOCK, () =>
      withLock('mailbox_rules_lock', async () => {
        if (
          !(await isFeatureEnabled('automation')) ||
          !(await loadDeferredRules()).some(
            (current) => current.id === rule.id && current.updatedAt === rule.updatedAt
          )
        )
          return false;
        const jobs = await readRuleEffects();
        if (!jobs.some((item) => ownsRuleEffectClaim(item, job))) return false;
        const patch: Record<string, unknown> = {
          [RULE_EFFECTS_KEY]: jobs.filter(({ id }) => id !== job.id),
        };
        const acknowledgeCleanup = async () => ({
          ...patch,
          ...(await queuedEffectRunPatch(job, rule, {
            completed: 1,
            durationMs: Date.now() - started,
          })),
        });
        if (job.kind === 'cleanup' && (rule.scheduledCleanup || rule.scheduledPromoCleanup)) {
          const { rulePassesRecipientAllowlist } = await import(
            '@/features/address/mailbox-rules.js'
          );
          if (!rulePassesRecipientAllowlist(rule, job.address)) return false;
          return mailPurgeReviewsWhileLocked((reviewPatch) =>
            cleanupScheduledInbox(
              job,
              rule.scheduledCleanup,
              acknowledgeCleanup,
              rule.scheduledPromoCleanup,
              reviewPatch
            )
          );
        }
        if (job.kind === 'binCleanup' && rule.scheduledBinCleanup) {
          const { rulePassesRecipientAllowlist } = await import(
            '@/features/address/mailbox-rules.js'
          );
          if (
            rule.contains.trim() ||
            rule.conditions?.length ||
            rule.conditionTree ||
            rule.messageType ||
            rule.senderAllowlist?.length ||
            !rulePassesRecipientAllowlist(rule, job.address)
          )
            return false;
          return mailPurgeReviewsWhileLocked((reviewPatch) =>
            cleanupScheduledInbox(
              job,
              rule.scheduledBinCleanup,
              acknowledgeCleanup,
              undefined,
              reviewPatch
            )
          );
        }
        const emailId = job.emailId;
        if (!emailId) return false;
        const target = (await getRawAddresses()).find(
          (item) =>
            item.id === job.addressId &&
            item.address === job.address &&
            (job.addressCreatedAt === undefined || item.createdAt === job.addressCreatedAt) &&
            item.accountStatus !== 'deleted'
        );
        if (!target) return false;
        const message = (await readMessageBag(target.id)).find(
          (item) =>
            String(item.id) === emailId &&
            !item.local_deleted &&
            (job.messageAt === undefined ||
              (item.received_at === job.messageAt &&
                item.local_automation_content === job.contentRevision))
        );
        if (!message) return false;
        let starChange: { before: boolean; after: boolean } | undefined;
        let readChange: { before: boolean; after: boolean } | undefined;
        let starsChanged = false;
        if (job.starred && job.starred === rule.starred) {
          const { starredEmails } = await browser.storage.local.get(['starredEmails']);
          const flags = new Set(parseStringList(starredEmails));
          const key = emailStarKey(emailId, target.address);
          const before = flags.has(key);
          const after = job.starred === 'star';
          if (before !== after) {
            if (after) flags.add(key);
            else flags.delete(key);
            patch.starredEmails = [...flags];
            starsChanged = true;
            if (!flags.has(emailId)) starChange = { before, after };
          }
        }
        let applied = starsChanged;
        const acknowledgeMessage = (messageChanged = false, archivedState?: string) => {
          const completed = Number(starsChanged) + Number(!!readChange) + Number(messageChanged);
          const reversible =
            (!messageChanged || !!archivedState) && (!starsChanged || !!starChange);
          return queuedEffectRunPatch(job, rule, {
            completed,
            durationMs: Date.now() - started,
            undo:
              completed && reversible
                ? {
                    labels: [],
                    expiries: [],
                    messageFlags: {
                      inboxId: target.id,
                      inbox: target.address,
                      inboxCreatedAt: target.createdAt,
                      emailId,
                      receivedAt: message.received_at,
                      archivedState,
                      read: readChange,
                      starred: starChange,
                    },
                  }
                : undefined,
          });
        };
        const commit = async () => {
          if (
            job.messageState &&
            job.messageState === rule.messageState &&
            (job.messageState !== 'archive' || !message.local_archived)
          ) {
            const { updateEmailLocalState } = await import(
              '@/features/address/email-local-action.js'
            );
            const result = await updateEmailLocalState(
              [{ ...message, original_inbox: target.address }],
              job.messageState,
              false,
              false,
              patch,
              true,
              {
                deletionReason: 'automation',
                prepare: (before, after) =>
                  acknowledgeMessage(
                    true,
                    job.messageState === 'archive' &&
                      !before.local_archived &&
                      !before.local_deleted
                      ? after.local_automation_state
                      : undefined
                  ),
              }
            );
            if (result.updated > 0) {
              applied = true;
              return;
            }
          }
          await writeWithRetry({ ...patch, ...(await acknowledgeMessage()) });
        };
        if (job.readState && job.readState === rule.readState) {
          await updateStoredObject(
            'readEmails',
            (flags) => {
              const before = isEmailRead(flags, emailId, target.address);
              const after = job.readState === 'read';
              if (before !== after) {
                readChange = { before, after };
                setEmailReadState(flags, emailId, [target.address], after);
              }
              return flags;
            },
            parseBooleanRecord,
            {
              write: async (flags) => {
                patch.readEmails = flags;
                await commit();
                applied ||= !!readChange;
              },
            }
          );
        } else {
          await commit();
        }
        return applied;
      })
    )
  );
}

/** Each effect is acknowledged separately. Retry never changes the target, cutoff or notification ID. */
export async function drainRuleEffects(): Promise<void> {
  await withLock('automation_rule_effect_runner_lock', async () => {
    for (let processed = 0; processed < BATCH_SIZE; processed++) {
      const job = await withLock(LOCK, async () => {
        if (!(await isFeatureEnabled('automation'))) return undefined;
        const now = Date.now();
        const [jobs, pending, quiet] = await Promise.all([
          readRuleEffects(now),
          readJournal(),
          loadAutomationQuietHours(),
        ]);
        const next = pendingOrderedEffects(jobs).find(
          (item) =>
            (item.retryAt ?? 0) <= now &&
            (item.kind === 'message' ||
              isDeliveryEffect(item) ||
              !pending.some(
                (event) =>
                  event.trigger === 'schedule.cron' &&
                  event.ruleId === item.ruleId &&
                  event.time === item.time
              ))
        );
        if (!next) return undefined;
        if (!mayResumeExecution(ruleEffectCursor(next), canReplayInterruptedEffect(next))) {
          // The worker disappeared after claiming this action. It may already
          // have reached the browser or service, so don't replay it or release
          // its ordered successors without an acknowledged result.
          const rule = (await loadDeferredRules()).find(
            ({ id, updatedAt }) => id === next.ruleId && updatedAt === next.revision
          );
          const history = await queuedEffectRunPatch(next, rule, { error: 'interrupted' });
          await writeWithRetry({
            ...history,
            ...(await closeDigestWindow(next)),
            [RULE_EFFECTS_KEY]: jobs.filter(
              (item) => item.id !== next.id && (!next.sequence || item.sequence !== next.sequence)
            ),
          });
          return null;
        }
        if (
          (next.kind === 'summary' || next.kind === 'digest' || next.kind === 'notification') &&
          !next.dismissNotification &&
          quiet &&
          nextInMailboxWindow(quiet, now) === now
        ) {
          next.retryAt = nextInMailboxWindow({ from: quiet.until, until: quiet.from }, now);
          await writeWithRetry({ [RULE_EFFECTS_KEY]: jobs });
          return null;
        }
        if (effectAttemptsExhausted(next)) {
          const rule = (await loadDeferredRules()).find(
            ({ id, updatedAt }) => id === next.ruleId && updatedAt === next.revision
          );
          await writeWithRetry({
            ...(await queuedEffectRunPatch(next, rule, {
              error: next.attemptState === 'claimed' ? 'interrupted' : 'retry-exhausted',
            })),
            ...(await closeDigestWindow(next)),
            [RULE_EFFECTS_KEY]: jobs.filter(
              (item) =>
                item.id !== next.id &&
                !(next.sequence && rule?.stopOnError && item.sequence === next.sequence)
            ),
          });
          return null;
        }
        if (!next.attempts && next.kind !== 'message' && !isDeliveryEffect(next)) {
          const controls = await readRuleControls();
          const budget = await openAutomationActionBudget(now);
          const control = controls.get(next.ruleId);
          if (
            (control?.revision === next.revision && control.reason === 'budget') ||
            !budget.reserve(next.ruleId, 1)
          ) {
            const rule = (await loadDeferredRules()).find(
              ({ id, updatedAt }) => id === next.ruleId && updatedAt === next.revision
            );
            if (rule)
              controls.set(rule.id, { revision: rule.updatedAt, until: null, reason: 'budget' });
            await writeWithRetry({
              [RULE_CONTROLS_KEY]: [...controls],
              [RULE_EFFECTS_KEY]: jobs.filter(
                ({ ruleId, revision }) => ruleId !== next.ruleId || revision !== next.revision
              ),
            });
            if (rule && control?.reason !== 'budget') await notifyAutomationBudgetLimit(now);
            return null;
          }
          claimRuleEffect(next, now);
          await writeWithRetry({ [RULE_EFFECTS_KEY]: jobs, ...budget.patch() });
          return next;
        }
        claimRuleEffect(next, now);
        await writeWithRetry({ [RULE_EFFECTS_KEY]: jobs });
        return next;
      });
      if (job === undefined) break;
      if (job === null) continue;
      let stopOnError = false;
      let appliedRule: MailboxRule | undefined;
      let durationMs = 0;
      let applied = false;
      try {
        const rule = (await loadDeferredRules()).find(
          (item) => item.id === job.ruleId && item.updatedAt === job.revision
        );
        stopOnError = rule?.stopOnError === true;
        const live = (await getRawAddresses()).some(
          (item) =>
            item.id === job.addressId &&
            item.address === job.address &&
            item.accountStatus !== 'deleted'
        );
        appliedRule = rule;
        if (live && rule && (await isFeatureEnabled('automation'))) {
          const outcome = await runRuleAction(() =>
            runQueuedMailboxAction(job, rule, applyLocalEffect)
          );
          durationMs = outcome.durationMs;
          if (outcome.outcome === 'failed') throw outcome.error;
          applied = outcome.value;
        }
      } catch (error) {
        const exhausted = effectAttemptsExhausted(job);
        const recorded = await withLock(LOCK, async () => {
          const jobs = await readRuleEffects();
          if (!jobs.some((item) => ownsRuleEffectClaim(item, job))) return false;
          await writeWithRetry({
            ...(await queuedEffectRunPatch(job, appliedRule, {
              error: exhausted ? 'retry-exhausted' : 'action-failed',
              durationMs,
            })),
            ...(exhausted ? await closeDigestWindow(job) : {}),
            [RULE_EFFECTS_KEY]: jobs.flatMap((item) =>
              item.id === job.id
                ? exhausted
                  ? []
                  : [{ ...item, cursor: undefined, attemptState: 'retry' as const }]
                : job.sequence && stopOnError && item.sequence === job.sequence
                  ? []
                  : [item]
            ),
          });
          return true;
        });
        if (!recorded) continue;
        const { recordMailboxRuleMatches } = await import('@/features/address/mailbox-rules.js');
        await recordMailboxRuleMatches(
          new Map([
            [
              job.ruleId,
              {
                n: 0,
                field: appliedRule?.field ?? 'anywhere',
                failedActions: 1,
                lastEffect: {
                  kind: job.kind,
                  outcome: 'failed',
                  durationMs,
                },
              },
            ],
          ])
        );
        logWarn(
          exhausted
            ? 'An automation effect exhausted its attempts'
            : 'An automation effect will retry',
          error
        );
        continue;
      }
      await withLock(LOCK, async () => {
        const jobs = await readRuleEffects();
        if (jobs.some((item) => ownsRuleEffectClaim(item, job)))
          await writeWithRetry({
            ...(await queuedEffectRunPatch(job, appliedRule, {
              completed: Number(applied),
              durationMs,
            })),
            ...(await closeDigestWindow(job)),
            [RULE_EFFECTS_KEY]: jobs.filter((item) => !ownsRuleEffectClaim(item, job)),
          });
      });
      if (appliedRule) {
        const { recordMailboxRuleMatches } = await import('@/features/address/mailbox-rules.js');
        await recordMailboxRuleMatches(
          new Map([
            [
              job.ruleId,
              {
                n: 0,
                field: appliedRule.field,
                lastEffect: {
                  kind: job.kind,
                  outcome: applied ? 'completed' : 'skipped',
                  durationMs,
                },
              },
            ],
          ])
        );
      }
    }
  });
}

/** Validate every affected entity before committing any part of the undo. */
export async function undoAutomationRun(id: string): Promise<boolean> {
  let blocklistChanged = false;
  const undone = await withAddressLock(() =>
    withLock(LOCK, () =>
      withLock('email_labels_lock', async () => {
        const runs = await readAutomationRuns();
        const run = runs.find((item) => item.id === id && item.outcome === 'applied');
        const undo = run?.undo;
        if (!run || !undo) return false;
        if (
          id.startsWith('intake:') &&
          (await readJournal()).some((event) => event.id === id.slice('intake:'.length))
        )
          return false;
        const state = await browser.storage.local.get(['emailLabelsRevision', UNDO_GENERATION_KEY]);
        if (undo.revision && state.emailLabelsRevision !== undo.revision) return false;
        if (undo.expiries.some(({ expiresAt }) => expiresAt <= Date.now())) return false;
        let addresses: Address[] | undefined;
        if (undo.addresses) {
          if (state[UNDO_GENERATION_KEY] !== undo.addresses.generation) return false;
          addresses = await getRawAddresses();
          for (const change of undo.addresses.tags) {
            const address = addresses.find((item) => item.id === change.id);
            if (
              !address ||
              address.address !== change.address ||
              address.accountStatus === 'deleted' ||
              JSON.stringify(address.tags) !== JSON.stringify(change.after)
            )
              return false;
            address.tags = change.before;
          }
        }
        if (undo.addressFields?.length) {
          addresses ??= await getRawAddresses();
          const seen = new Set<string>();
          for (const change of undo.addressFields) {
            const address = addresses.find(({ id }) => id === change.id);
            const fields = change.fields ?? ADDRESS_UNDO_FIELDS;
            if (
              !address ||
              seen.has(change.id) ||
              address.address !== change.address ||
              address.createdAt !== change.createdAt ||
              address.accountStatus === 'deleted' ||
              !change.before ||
              !change.after ||
              !fields.length ||
              fields.some(
                (field) =>
                  (field !== 'automationNote' && !ADDRESS_UNDO_FIELDS.includes(field)) ||
                  JSON.stringify(address[field]) !== JSON.stringify(change.after[field])
              )
            )
              return false;
            seen.add(change.id);
            for (const field of fields) Object.assign(address, { [field]: change.before[field] });
          }
        }
        const patch: Record<string, unknown> = automationRunPatch(runs, {
          ...run,
          outcome: 'undone',
          ...(undo.localOnly ? { localChangesUndone: true } : {}),
          undo: undefined,
        });
        if (undo.reviews?.length) {
          const reviews = await readWorkflowReviews();
          if (
            undo.reviews.some(
              (id) =>
                !reviews.some(
                  (review) => review.id === id && !review.openedAt && !review.dismissedAt
                )
            )
          )
            return false;
          const withdrawn = new Set(undo.reviews);
          patch[WORKFLOW_REVIEW_KEY] = reviews.filter((review) => !withdrawn.has(review.id));
        }
        if (undo.revision) {
          const labels = await getEmailLabelsMap();
          const keys = new Set(undo.labels.map(([key]) => key));
          for (const [key, previous] of undo.labels) {
            if (previous.length) labels[key] = previous;
            else delete labels[key];
          }
          const expiries = (await readLabelExpiries()).filter(({ key }) => !keys.has(key));
          Object.assign(patch, {
            emailLabels: labels,
            emailLabelsRevision: crypto.randomUUID(),
            [LABEL_EXPIRY_KEY]: reconcileLabelExpiries(
              [...expiries, ...undo.expiries],
              labels,
              await labelExpiryPolicies(),
              Date.now()
            ),
          });
        }
        if (undo.blocklist) {
          const blocklist = undo.blocklist;
          if (addresses || undo.revision || undo.reviews?.length) return false;
          const { getAutofillBlocklist } = await import('@/utils/content/autofill-blocklist.js');
          return withLock('autofill_blocklist_lock', async () => {
            const current = await getAutofillBlocklist();
            if (
              !Array.isArray(blocklist.before) ||
              !blocklist.before.every((item) => typeof item === 'string') ||
              JSON.stringify(current) !== JSON.stringify(blocklist.after)
            )
              return false;
            await writeWithRetry({ ...patch, autofillBlocklist: blocklist.before });
            blocklistChanged = true;
            return true;
          });
        }
        if (undo.messageFlags) {
          const flags = undo.messageFlags;
          if (!flags.read && !flags.starred && !flags.archivedState) return false;
          const target = (await getRawAddresses()).find(({ id }) => id === flags.inboxId);
          if (
            !target ||
            target.address !== flags.inbox ||
            target.createdAt !== flags.inboxCreatedAt ||
            target.accountStatus === 'deleted'
          )
            return false;
          const message = (await readMessageBag(target.id)).find(
            (message) =>
              !message.local_deleted &&
              String(message.id) === flags.emailId &&
              message.received_at === flags.receivedAt &&
              (flags.contentRevision === undefined ||
                message.local_automation_content === flags.contentRevision)
          );
          if (!message) return false;
          const { starredEmails, readEmails } = await browser.storage.local.get([
            'starredEmails',
            'readEmails',
          ]);
          const stars = new Set(parseStringList(starredEmails));
          const reads = parseBooleanRecord(readEmails);
          const key = emailStarKey(flags.emailId, flags.inbox);
          if (flags.starred) {
            if (!key || stars.has(flags.emailId) || stars.has(key) !== flags.starred.after)
              return false;
            if (flags.starred.before) stars.add(key);
            else stars.delete(key);
            patch.starredEmails = [...stars];
          }
          if (flags.read) {
            if (isEmailRead(reads, flags.emailId, flags.inbox) !== flags.read.after) return false;
            setEmailReadState(reads, flags.emailId, [flags.inbox], flags.read.before);
            patch.readEmails = reads;
          }
          if (flags.archivedState) {
            if (!message.local_archived || message.local_automation_state !== flags.archivedState)
              return false;
            const { updateEmailLocalState } = await import(
              '@/features/address/email-local-action.js'
            );
            if (addresses) {
              patch.addresses = await prepareAddresses(addresses);
              patch[UNDO_GENERATION_KEY] = crypto.randomUUID();
            }
            const restored = await updateEmailLocalState(
              [{ ...message, original_inbox: flags.inbox }],
              'restore',
              false,
              false,
              patch,
              true,
              { expectedState: flags.archivedState }
            );
            return restored.updated === 1;
          }
        }
        if (addresses)
          await setAddresses(addresses, { ...patch, [UNDO_GENERATION_KEY]: crypto.randomUUID() });
        else await writeWithRetry(patch);
        return true;
      })
    )
  );
  if (blocklistChanged) {
    const { notifyAutofillBlocklistChanged } = await import(
      '@/utils/content/autofill-blocklist.js'
    );
    await notifyAutofillBlocklistChanged();
  }
  return undone;
}

async function scheduleReadRecovery(): Promise<void> {
  await withLock(LOCK, async () => {
    const pending = await readJournal();
    const enabled = await isFeatureEnabled('automation');
    const now = Date.now();
    const retryAt = now + 60_000;
    let when = (enabled ? pending : []).reduce((earliest, event) => {
      return Math.min(earliest, event.wakeAt && event.wakeAt > now ? event.wakeAt : retryAt);
    }, Infinity);
    const expiries = await readLabelExpiries();
    for (const { expiresAt } of expiries)
      when = Math.min(when, expiresAt > now ? expiresAt : retryAt);
    if (enabled) {
      const { hasPendingAddressBackup, nextDelayedAddressRuleAt } = await import(
        '@/features/address/address-automation.js'
      );
      if (await hasPendingAddressBackup()) when = Math.min(when, retryAt);
      const delayedAddressRuleAt = await nextDelayedAddressRuleAt(now);
      when = Math.min(when, delayedAddressRuleAt > now ? delayedAddressRuleAt : retryAt);
      const { nextDelayedSiteWorkflowAt } = await import('@/features/intelligence/site-rules.js');
      const delayedSiteWorkflowAt = await nextDelayedSiteWorkflowAt(now);
      when = Math.min(when, delayedSiteWorkflowAt > now ? delayedSiteWorkflowAt : retryAt);
      for (const job of pendingOrderedEffects(await readRuleEffects(now))) {
        if (
          job.kind !== 'message' &&
          !isDeliveryEffect(job) &&
          pending.some(
            (event) =>
              event.trigger === 'schedule.cron' &&
              event.ruleId === job.ruleId &&
              event.time === job.time
          )
        )
          continue;
        when = Math.min(when, job.retryAt && job.retryAt > now ? job.retryAt : retryAt);
      }
      const controls = await readRuleControls();
      const rules = (await loadDeferredRules()).filter(
        (rule) => rule.schedule && !ruleIsStopped(rule, controls)
      );
      if (rules.length) {
        const raw = (await browser.storage.local.get(SCHEDULE_KEY))[SCHEDULE_KEY];
        const previous = new Map<string, number>(Array.isArray(raw) ? raw : []);
        const addresses = new Set(
          (await getRawAddresses())
            .filter((address) => address.accountStatus !== 'deleted')
            .map(({ id }) => id)
        );
        for (const rule of rules) {
          if (
            !rule.schedule ||
            (!rule.schedule.inactivity?.allTagged &&
              !rule.schedule.retireAfterDays &&
              !addresses.has(rule.schedule.addressId))
          )
            continue;
          const { latest, next } = mailboxScheduleSlots(rule.schedule, now);
          const missed = latest >= rule.updatedAt && latest > (previous.get(rule.id) ?? -Infinity);
          when = Math.min(when, missed ? retryAt : next);
        }
      }
    }
    if (!Number.isFinite(when)) {
      await browser.alarms.clear(ALARM);
      return;
    }
    const scheduled = await browser.alarms.get(ALARM);
    if (!scheduled || scheduled.scheduledTime > when) await browser.alarms.create(ALARM, { when });
  });
}

export function setupReadAutomation(): void {
  const startedAt = Date.now();
  const drain = (recheckPolicy = false, startup = false) => {
    void (async () => {
      try {
        await recoverIncomingMailboxRules(startup ? startedAt : undefined);
        await drainReadJournal(undefined, recheckPolicy);
        await drainRuleEffects();
        if (await isFeatureEnabled('automation')) {
          const { drainAddressBackups, drainDelayedAddressRules } = await import(
            '@/features/address/address-automation.js'
          );
          await drainDelayedAddressRules();
          const { drainDelayedSiteWorkflows } = await import(
            '@/features/intelligence/site-rules.js'
          );
          await drainDelayedSiteWorkflows();
          await drainAddressBackups();
        }
      } catch (error) {
        logError('Failed to process durable read rules; recovery will retry', error);
      } finally {
        await scheduleReadRecovery();
      }
    })().catch((error) => logWarn('Could not schedule durable read rule recovery', error));
  };
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) drain();
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (
      area === 'local' &&
      (READ_JOURNAL_KEY in changes ||
        'automationDelayedAddressRules' in changes ||
        'automationDelayedSiteWorkflows' in changes ||
        LABEL_EXPIRY_KEY in changes ||
        'emailLabelCatalog' in changes ||
        QUIET_HOURS_KEY in changes ||
        'featureMode' in changes ||
        'mailboxRules' in changes ||
        AUTOMATION_RULES_KEY in changes ||
        'addresses' in changes)
    )
      drain(QUIET_HOURS_KEY in changes);
  });
  drain(true, true);
}
