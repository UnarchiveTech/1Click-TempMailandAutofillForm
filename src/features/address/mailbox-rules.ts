import {
  type AutomationPermit,
  executeAutomationPlan,
  withAutomationTransaction,
} from '@/features/automation/action-budget.js';
import {
  decodeRuleActions,
  leadingReceiptDelivery,
  preserveRuleActionOrder,
  ruleActionList,
} from '@/features/automation/action-format.js';
import {
  projectAllowedActions,
  runOrderedRuleActions,
  runRuleAction,
} from '@/features/automation/action-runner.js';
import {
  type MailboxReceipt,
  type ReceiptDeliveryAction,
  runLeadingReceiptDelivery,
} from '@/features/automation/effects.js';
import { inboxProfileChange } from '@/features/automation/inbox-profile.js';
import {
  type IntakeCursor,
  type IntakeRulePlan,
  type IntakeStep,
  intakeStepKey,
} from '@/features/automation/intake-cursor.js';
import { automationRuleArea } from '@/features/automation/rule-storage.js';
import { emailStarKey, isEmailStarred } from '@/utils/email/email-star-key.js';
import type { RuleMessage } from '@/utils/email/virtual-email-labels.js';
/**
 * Inbox rules engine - "when a new message matches → label · auto-archive · silence".
 *
 * A rule matches a message by case-insensitive substring on the sender
 * (from / from_name), subject, or body - optionally restricted to an
 * allowlist of senders/domains - and applies one or more actions:
 *   - recipientAllowlist:  (condition) restrict the rule to messages arriving
 *                          at listed recipient addresses/domains - so different
 *                          disposable addresses can have different rules.
 *   - label:               adds a label to the message via the shared
 *                          `emailLabels` map (mailbox-scoped email key -> string[]).
 *   - autoArchiveDays:     schedules the RECIPIENT mailbox for auto-archive
 *                          N days after the first match, reusing the site-rule
 *                          archive schedule and independent archive alarm.
 *   - silenceNotifications: suppresses OS notifications for matching messages
 *                          (OTP delivery / auto-copy still fire - a verification
 *                          code is never silenced).
 *   - autoCopyOtp:         copies the newest OTP among matching messages to the
 *                          clipboard (one write per batch), independent of the
 *                          global autoCopy setting.
 *   - forwardTo:           opens the user's mail client with a prefilled
 *                          "Fwd: …" compose for the matching message (the app
 *                          has no outbound SMTP - this mirrors the manual
 *                          forward button's mailto: handoff). Rate-limited to
 *                          one compose per rule per minute so a mail burst
 *                          cannot spawn a tab storm.
 *
 * First enabled matching rule wins per message (list order = priority).
 */

import { browser } from 'wxt/browser';
import { automationTerms, containsAutomationTerm } from '@/features/address/automation-terms.js';
import { explainActionMatch } from '@/features/automation/action-text-guards.js';
import { evaluateGroup, evaluateRules } from '@/features/automation/engine.js';
import { AUTOMATION_METRIC_KEYS } from '@/features/automation/field-labels.js';
import {
  compareNumber,
  INBOX_METRICS,
  type InboxMetric,
  inboxMetrics,
  type MessageMetric,
  type MetricValues,
  messageMetric,
  messageThreadKey,
} from '@/features/automation/fields.js';
import { verificationLinks } from '@/features/automation/incoming-mail.js';
import type { LabelExpiry } from '@/features/automation/label-expiry.js';
import { mailLanguage } from '@/features/automation/mail-language.js';
import {
  indexMailboxHistory,
  type SenderDeliveryFilter,
} from '@/features/automation/mailbox-history.js';
import { scheduledMailboxTargets } from '@/features/automation/mailbox-schedule.js';
import {
  describeNumber,
  explainMatchCondition,
  type MatchCheck,
  type MatchDescription,
  matchCheck,
} from '@/features/automation/match-conditions.js';
import { readRuleControls, ruleIsStopped } from '@/features/automation/rule-controls.js';
import { mailboxRuleModel } from '@/features/automation/rule-model.js';
import {
  intakeUndoPatch,
  recordImmediateAutomationRun,
} from '@/features/automation/run-history.js';
import {
  readSenderMatchHistory,
  senderMatchIdentity,
} from '@/features/automation/sender-match-history.js';
import { renderActivityText, renderForwardTemplate } from '@/features/automation/templates.js';
import { stageMailboxWorkflowReview } from '@/features/automation/workflow-reviews.js';
import {
  hasNotificationRuleAction,
  type MailboxNotificationOptions,
  notificationPreference,
  type RuleNotificationPreference,
} from '@/features/intelligence/notification-rule.js';
import {
  lookupRuleRegex,
  MAX_REGEX_INPUT,
  MAX_REGEX_VALUES,
} from '@/features/intelligence/rule-regex.js';
import {
  type AutomationActivityType,
  type DeferredRuleActions,
  type GuardedMailboxAction,
  hasPositiveMailboxCondition,
  isDeferredMailboxTrigger,
  isEventOnlyMailboxTrigger,
  isMailboxAgeCondition,
  isMailboxConditionGroup,
  isRecordedSenderCondition,
  isReviewOnlyMailboxTrigger,
  isUnconditionalReceiptChain,
  type MailboxActiveWindow,
  type MailboxConditionGroup,
  type MailboxConditionNode,
  type MailboxMessageType,
  type MailboxRuleTrigger,
  type MailboxSchedule,
  type MailboxTextCondition,
  type MailboxTextField,
  mailboxConditionLeaves,
  usesRecordedSenderMatches,
  validAdditionalLabels,
  validateMailboxRuleInput,
  validDeferredRuleActions,
  validMailboxCondition,
  validMailboxConditionTree,
  verificationSiteUrl,
  withinRuleRegexBudget,
} from '@/features/intelligence/rule-validation.js';
import {
  archiveRuleSignature,
  archiveScheduleSources,
  loadArchiveSchedule,
  reconcileArchiveSchedulesForRuleSet,
} from '@/features/intelligence/site-rules.js';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import { addActivityEvents } from '@/utils/activity/activity-tracker.js';
import {
  addressTagsList,
  buildTagColors,
  DEFAULT_TAG_COLOR,
} from '@/utils/address/address-tags.js';
import { copyToClipboardFromBackground } from '@/utils/clipboard/clipboard.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { firstContactKeys } from '@/utils/email/first-contact.js';
import {
  exclusiveLabelGroups,
  labelsConflict,
  resolveExclusiveLabels,
} from '@/utils/email/label-groups.js';
import { emailHasFact, mailboxRuleLabels } from '@/utils/email/virtual-email-labels.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { logError, logWarn } from '@/utils/logger.js';
import { withAddressLock, withLock } from '@/utils/mutex.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import {
  normalizeVerificationPreferences,
  verificationExpiresAt,
} from '@/utils/otp/verification-policy.js';
import { readMailboxBags } from '@/utils/storage/mailbox-record-storage.js';
import { parseBooleanRecord, parseStringList, updateStoredObject } from '@/utils/storage/rmw.js';
import {
  archivedEmailsByAddressKey,
  createEmailReadChecker,
  getAddresses,
  getArchivedEmailsForAddress,
  getEmailLabelsMap,
  getEmailMaps,
  getRawAddresses,
  getStoredEmailsForAddress,
  setAddresses,
  storedEmailsByAddressKey,
  updateEmailLabelsMap,
} from '@/utils/storage/storage-keys.js';
import { createLockedListRepository } from '@/utils/storage/storage-repository.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { UNDO_GENERATION_KEY } from '@/utils/storage/undo-generation.js';
import { toMs } from '@/utils/time/time.js';
import { formatFullDateTime } from '@/utils/time/time-format.js';
import type { Address, Email } from '@/utils/types.js';
import { normalizeDomain } from '@/utils/validation.js';

export type MailboxRuleField = MailboxTextField;

export interface MailboxRule extends MailboxNotificationOptions, DeferredRuleActions {
  id: string;
  name: string;
  enabled: boolean;
  trigger?: MailboxRuleTrigger;
  readDelayMinutes?: number;
  /** Which part of the message the rule inspects. */
  field: MailboxRuleField;
  /** Version 2 gives Sender its literal meaning. Earlier rules searched both ends. */
  matchingVersion?: 2;
  /** Case-insensitive substring to search for. */
  contains: string;
  matchAnyTerm?: boolean;
  conditions?: MailboxTextCondition[];
  conditionJoin?: 'any';
  conditionTree?: MailboxConditionGroup;
  schedule?: MailboxSchedule;
  activeWindow?: MailboxActiveWindow;
  maxPerHour?: number;
  oncePer?: 'message' | 'inbox-day' | 'sender-day' | 'sender' | 'inbox' | 'day';
  savedSearchId?: string;
  threshold?: number;
  activityType?: AutomationActivityType;
  cooldownMinutes?: number;
  labelExpiryDays?: number;
  workflowId?: string;
  addressTag?: string;
  addressTagOperation?: 'remove';
  messageType?: MailboxMessageType;
  continueMatching?: boolean;
  verificationCleanup?: 'message' | 'mailbox' | 'keep';
  /**
   * Optional sender/domain allowlist: when non-empty, the rule only matches
   * messages whose sender is listed - as a full address (`a@x.com`), a bare
   * domain (`x.com`), or `@x.com`. Empty/undefined = no sender restriction.
   */
  senderAllowlist?: string[];
  /**
   * Optional RECIPIENT inbox address/domain allowlist: when non-empty, the
   * rule only matches messages delivered to a listed address - full address
   * (`foo@bar.com`), bare domain (`bar.com`), or `@bar.com`. Empty/undefined =
   * applies to every inbox.
   */
  recipientAllowlist?: string[];
  /** Label applied to matching emails ('' / undefined = none). */
  label?: string;
  /** Omitted on existing rules, which add the label. */
  labelOperation?: 'remove';
  replacesLabel?: string;
  /** Auto-archive the recipient mailbox N days after the first match (0/null = off). */
  autoArchiveDays?: number | null;
  /** Suppress OS notifications for matching messages. */
  silenceNotifications?: boolean;
  /** Copy the newest OTP among matching messages to the clipboard. */
  autoCopyOtp?: boolean;
  /** Destination email for the prefilled mailto: forward compose (undefined = off). */
  forwardTo?: string;
  forwardTemplate?: string;
  createdAt: number;
  updatedAt: number;
}

export const MAILBOX_RULES_STORAGE_KEY = 'mailboxRules';

export interface MailboxRuleMatchStats {
  /** Number of messages matched by this rule (since stats tracking). */
  count: number;
  /** ms epoch of the most recent match. */
  lastMatchedAt: number;
  /** The rule's field at last match. */
  field: MailboxRuleField;
  /** Action failures are separate from matches; a match is not proof of success. */
  failedActions?: number;
  lastSucceeded?: MailboxRuleAction[];
  lastEffect?: {
    kind: import('@/features/automation/effects.js').RuleEffect['kind'];
    outcome: 'failed' | 'completed' | 'skipped';
    durationMs: number;
  };
}

export type MailboxRuleAction =
  'label' | 'inboxProfile' | 'archive' | 'silence' | 'copy' | 'forward' | 'notify' | 'site';

export const MAILBOX_RULES_STATS_KEY = 'mailboxRuleMatchStats';

export async function loadMailboxRuleStats(): Promise<Record<string, MailboxRuleMatchStats>> {
  try {
    const res = (await browser.storage.local.get([MAILBOX_RULES_STATS_KEY])) as Record<
      string,
      unknown
    >;
    const stats = res[MAILBOX_RULES_STATS_KEY] as Record<string, MailboxRuleMatchStats> | undefined;
    return stats && typeof stats === 'object' ? stats : {};
  } catch {
    return {};
  }
}

type MailboxMatchCounts = Map<
  string,
  {
    n: number;
    field: MailboxRuleField;
    failedActions?: number;
    succeeded?: MailboxRuleAction[];
    lastEffect?: MailboxRuleMatchStats['lastEffect'];
  }
>;

/** Advance counters with the mutations that acknowledge a deferred match. */
export async function commitMailboxRuleMatches(
  counts: MailboxMatchCounts,
  write: (patch: Record<string, unknown>) => Promise<void>
): Promise<void> {
  if (!counts.size) return write({});
  await withLock('mailbox_rule_stats_lock', async () => {
    const raw = (await browser.storage.local.get(MAILBOX_RULES_STATS_KEY))[MAILBOX_RULES_STATS_KEY];
    const stats =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? ({ ...raw } as Record<string, MailboxRuleMatchStats>)
        : {};
    const now = Date.now();
    for (const [id, { n, field, failedActions = 0, succeeded, lastEffect }] of counts) {
      const prev = stats[id];
      stats[id] = {
        count: (prev?.count ?? 0) + n,
        lastMatchedAt: n > 0 ? now : (prev?.lastMatchedAt ?? 0),
        field: n > 0 ? field : (prev?.field ?? field),
        failedActions: (prev?.failedActions ?? 0) + failedActions,
        lastSucceeded: succeeded ?? (n === 0 ? prev?.lastSucceeded : []),
        ...(lastEffect || prev?.lastEffect ? { lastEffect: lastEffect ?? prev?.lastEffect } : {}),
      };
    }
    await write({ [MAILBOX_RULES_STATS_KEY]: stats });
  });
}

/** Best-effort recording for callers that already committed their work. */
export async function recordMailboxRuleMatches(counts: MailboxMatchCounts): Promise<void> {
  if (!counts.size) return;
  try {
    await commitMailboxRuleMatches(counts, writeWithRetry);
  } catch {
    /* ignore */
  }
}

/** Drop a rule's match stats (keeps the stats map bounded to live rules). */
export async function clearMailboxRuleStats(ruleIds?: Iterable<string>): Promise<void> {
  try {
    await withLock('mailbox_rule_stats_lock', async () => {
      const stats = await loadMailboxRuleStats();
      if (!ruleIds) {
        if (Object.keys(stats).length > 0) {
          await writeWithRetry({ [MAILBOX_RULES_STATS_KEY]: {} });
        }
        return;
      }
      let changed = false;
      for (const id of ruleIds) {
        if (id in stats) {
          delete stats[id];
          changed = true;
        }
      }
      if (changed) await writeWithRetry({ [MAILBOX_RULES_STATS_KEY]: stats });
    });
  } catch {
    /* ignore */
  }
}
const MAX_MAILBOX_RULES = 40;

const mailboxRulesRepository = () =>
  createLockedListRepository<MailboxRule>(automationRuleArea(), MAILBOX_RULES_STORAGE_KEY, {
    maxItems: MAX_MAILBOX_RULES,
    overflow: 'reject',
    preserveUnparsed: true,
    lockName: 'mailbox_rules_lock',
    onSaved: async (previous, next) => {
      await reconcileArchiveSchedulesForRuleSet(previous, next, 'mailbox');
      const liveIds = new Set(next.map((rule) => rule.id));
      await clearMailboxRuleStats(
        previous.filter((rule) => !liveIds.has(rule.id)).map((rule) => rule.id)
      );
    },
    parse: (value) =>
      Array.isArray(value)
        ? value
            .filter(
              (rule): rule is MailboxRule =>
                !!rule &&
                typeof rule === 'object' &&
                typeof (rule as MailboxRule).id === 'string' &&
                typeof (rule as MailboxRule).contains === 'string' &&
                validDeferredRuleActions(rule as MailboxRule) &&
                validAdditionalLabels(
                  (rule as MailboxRule).additionalLabels,
                  (rule as MailboxRule).label
                ) &&
                ((rule as MailboxRule).trigger === undefined ||
                  (rule as MailboxRule).trigger === 'mail.received' ||
                  ((isDeferredMailboxTrigger((rule as MailboxRule).trigger) ||
                    isReviewOnlyMailboxTrigger((rule as MailboxRule).trigger)) &&
                    !validateMailboxRuleInput(rule as MailboxRule))) &&
                ((rule as MailboxRule).conditionTree === undefined ||
                  validMailboxConditionTree((rule as MailboxRule).conditionTree)) &&
                ((rule as MailboxRule).labelOperation === undefined ||
                  (rule as MailboxRule).labelOperation === 'remove') &&
                ((rule as MailboxRule).conditions === undefined ||
                  (Array.isArray((rule as MailboxRule).conditions) &&
                    ((rule as MailboxRule).conditions?.length ?? 0) <= 8 &&
                    (rule as MailboxRule).conditions?.every(validMailboxCondition) === true)) &&
                withinRuleRegexBudget(rule as MailboxRule)
            )
            .map((rule) =>
              rule.field === 'sender' && rule.matchingVersion !== 2
                ? preserveRuleActionOrder(rule, { ...rule, field: 'senderOrRecipient' as const })
                : rule
            )
        : [],
  });

export async function loadMailboxRules(strict = false): Promise<MailboxRule[]> {
  try {
    return await mailboxRulesRepository().load();
  } catch (error) {
    if (strict) throw error;
    /* ignore */
    return [];
  }
}

export async function saveMailboxRules(rules: MailboxRule[]): Promise<void> {
  await mailboxRulesRepository().save(rules);
}

export async function upsertMailboxRule(
  partial: Partial<MailboxRule> & { contains: string }
): Promise<MailboxRule> {
  const validation = validateMailboxRuleInput(partial);
  if (validation) throw new Error(validation);
  let result: MailboxRule | undefined;
  await mailboxRulesRepository().update((rules) => {
    const now = Date.now();
    if (partial.id) {
      const idx = rules.findIndex((r) => r.id === partial.id);
      if (idx >= 0) {
        result = {
          ...rules[idx],
          ...partial,
          contains: partial.contains.trim(),
          updatedAt: now,
          matchingVersion: 2,
        };
        if (!('effectOrder' in partial)) preserveRuleActionOrder(rules[idx], result);
        const next = [...rules];
        next[idx] = result;
        return next;
      }
    }
    result = {
      id: `inbox-rule_${now}_${Math.random().toString(36).slice(2, 8)}`,
      name: partial.name || partial.contains,
      enabled: partial.enabled !== false,
      trigger: partial.trigger,
      readDelayMinutes: partial.readDelayMinutes,
      field: partial.field ?? 'sender',
      matchingVersion: 2,
      contains: partial.contains.trim(),
      matchAnyTerm: partial.matchAnyTerm,
      conditions: partial.conditions,
      conditionJoin: partial.conditionJoin,
      conditionTree: partial.conditionTree,
      schedule: partial.schedule,
      activeWindow: partial.activeWindow,
      maxPerHour: partial.maxPerHour,
      oncePer: partial.oncePer,
      disableAfterRun: partial.disableAfterRun,
      snoozeAfterMinutes: partial.snoozeAfterMinutes,
      nextRuleId: partial.nextRuleId,
      scheduledReport: partial.scheduledReport,
      scheduledBackup: partial.scheduledBackup,
      scheduledCleanup: partial.scheduledCleanup,
      scheduledPromoCleanup: partial.scheduledPromoCleanup,
      scheduledBinCleanup: partial.scheduledBinCleanup,
      inboxProfile: partial.inboxProfile,
      scheduledSummary: partial.scheduledSummary,
      messageState: partial.messageState,
      readState: partial.readState,
      starred: partial.starred,
      digestMinutes: partial.digestMinutes,
      digestWeekly: partial.digestWeekly,
      exportFolder: partial.exportFolder,
      openSavedSearchId: partial.openSavedSearchId,
      workspaceNote: partial.workspaceNote,
      activityText: partial.activityText,
      toastText: partial.toastText,
      toastMode: partial.toastMode,
      effectOrder: partial.effectOrder?.length ? [...partial.effectOrder] : undefined,
      stopOnError: partial.stopOnError,
      actionGuards: partial.actionGuards,
      savedSearchId: partial.savedSearchId,
      threshold: partial.threshold,
      activityType: partial.activityType,
      cooldownMinutes: partial.cooldownMinutes,
      labelExpiryDays: partial.labelExpiryDays,
      workflowId: partial.workflowId,
      addressTag: partial.addressTag?.trim(),
      addressTagOperation: partial.addressTagOperation,
      messageType: partial.messageType,
      continueMatching: partial.continueMatching,
      verificationCleanup: partial.verificationCleanup,
      senderAllowlist: partial.senderAllowlist?.length ? [...partial.senderAllowlist] : undefined,
      recipientAllowlist: partial.recipientAllowlist?.length
        ? [...partial.recipientAllowlist]
        : undefined,
      label: partial.label || undefined,
      labelOperation: partial.labelOperation,
      additionalLabels: partial.additionalLabels,
      replacesLabel: partial.replacesLabel,
      autoArchiveDays: partial.autoArchiveDays ?? null,
      silenceNotifications: partial.silenceNotifications === true,
      notificationMode: partial.notificationMode,
      notificationSound: partial.notificationSound,
      notificationGrouping: partial.notificationGrouping,
      autoCopyOtp: partial.autoCopyOtp === true,
      openVerificationSite: partial.openVerificationSite,
      forwardTo: partial.forwardTo || undefined,
      forwardTemplate: partial.forwardTemplate,
      createdAt: now,
      updatedAt: now,
    };
    return [result, ...rules];
  });
  return result as MailboxRule;
}

export async function deleteMailboxRule(id: string): Promise<void> {
  await mailboxRulesRepository().removeWhere((rule) => rule.id === id);
  await clearMailboxRuleStats([id]);
}

/**
 * Move a rule up (-1) or down (+1) in the list. List order IS priority
 * (first enabled match wins), so this reorders which rule fires first.
 * Out-of-range moves and unknown ids are no-ops.
 */
export async function moveMailboxRule(id: string, delta: -1 | 1): Promise<void> {
  await mailboxRulesRepository().update((rules) => {
    const idx = rules.findIndex((r) => r.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= rules.length) return rules;
    const next = [...rules];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    return next;
  });
}

function messageField(field: MailboxRuleField, msg: RuleMessage, recipient?: string): string {
  const sender = [msg.from, msg.from_name].join(' ');
  const delivery = msg.original_inbox || recipient || '';
  const body = msg.body_plain || msg.body || '';
  switch (field) {
    case 'sender':
      return sender;
    case 'senderLocalPart':
      return parseSenderAddress(msg.from)?.split('@')[0] ?? '';
    case 'messageLabel':
      return (msg.ruleLabels ?? []).join(' ');
    case 'couponCode':
      return [msg.couponCode, ...(msg.couponCodes ?? [])].filter(Boolean).join(' ');
    case 'otpFormat':
      return isRealOtp(msg.otp) ? (/^\d+$/.test(msg.otp) ? 'digits' : 'alphanumeric') : '';
    case 'verificationKind':
      return verificationKinds(msg).join(' ');
    case 'verificationSite':
      return msg.ruleVerificationSite ?? '';
    case 'verificationFormType':
      return msg.ruleVerificationFormType ?? '';
    case 'messageLanguage':
      return mailLanguage(msg);
    case 'recipientDomain':
      return senderDomain(parseSenderAddress(delivery)) || '';
    case 'subjectPrefixTag':
      return /^\s*\[([^\]\r\n]+)\]/.exec(msg.subject || '')?.[1] ?? '';
    case 'bodyHtml':
      // `[^<>]` keeps this linear on hostile bodies with many unmatched `<`.
      return (msg.body_html || '').replace(/<[^<>]*>/g, ' ');
    case 'headers':
      return (msg.raw_source || '').split(/\r?\n\r?\n/, 1)[0].slice(0, 16_384);
    case 'recipient':
      return delivery;
    case 'senderOrRecipient':
      return [sender, msg.original_inbox, recipient].join(' ');
    case 'subject':
      return msg.subject || '';
    case 'anywhere':
      return [sender, msg.original_inbox, recipient, msg.subject, body].join(' ');
    default:
      return body;
  }
}

function matchesMessageType(type: MailboxMessageType, msg: Email): boolean {
  switch (type) {
    case 'otp':
      return isRealOtp(msg.otp);
    case 'magicLink':
      return Boolean(msg.hasMagicLink || msg.magicLinks?.length);
    case 'coupon':
      return Boolean(msg.couponCodes?.length || msg.couponCode);
    case 'attachment':
      return Boolean(msg.hasAttachment || msg.attachments?.length);
    default:
      return false;
  }
}

/** Address identity and MIME comparisons use exact values, not substring matches. */
function matchesMailboxField(
  field: MailboxRuleField,
  terms: string[],
  msg: Email,
  recipient?: string
) {
  switch (field) {
    case 'verificationFormType': {
      const form = messageField(field, msg);
      return !!form && terms.includes(form);
    }
    case 'senderEmail':
    case 'senderDomain': {
      const sender = parseSenderAddress(msg.from);
      const value = field === 'senderEmail' ? sender : senderDomain(sender);
      return !!value && terms.includes(value);
    }
    case 'attachmentName':
      return !!msg.attachments?.some(
        ({ filename }) => !!filename && containsAutomationTerm(filename, terms)
      );
    case 'attachmentType':
      return !!msg.attachments?.some(({ mimeType }) => {
        const type = mimeType?.split(';', 1)[0].trim().toLowerCase();
        return !!type && terms.includes(type);
      });
    default:
      return containsAutomationTerm(messageField(field, msg, recipient), terms);
  }
}

/** All positive conditions must match and every matching exception vetoes the rule. */
export function ruleMatchesMessage(
  rule: MailboxRule,
  msg: RuleMessage,
  recipient?: string,
  firstContact?: boolean,
  metrics?: MetricValues,
  allowEmpty = false
): boolean {
  if (!rule.enabled) return false;
  if (
    firstContact === undefined &&
    mailboxConditionLeaves(rule.conditionTree).some(
      (node) => 'kind' in node && node.kind === 'fact' && node.fact === 'firstContact'
    )
  )
    return false;
  const conditions = rule.conditions ?? [];
  if (
    !allowEmpty &&
    !isUnconditionalReceiptChain(rule.trigger, rule.nextRuleId) &&
    !rule.contains &&
    !rule.messageType &&
    !rule.savedSearchId &&
    !(rule.conditionTree && hasPositiveMailboxCondition(rule.conditionTree)) &&
    !conditions.some((condition) => !condition.exclude)
  )
    return false;
  if (rule.messageType && !matchesMessageType(rule.messageType, msg)) return false;
  if (rule.contains) {
    const terms = rule.matchAnyTerm
      ? automationTerms(rule.contains)
      : [rule.contains.toLowerCase()];
    if (!matchesMailboxField(rule.field, terms, msg, recipient)) return false;
  }
  return (
    (!rule.conditionTree ||
      matchesConditionTree(
        rule.conditionTree,
        msg,
        recipient,
        firstContact,
        metrics,
        msg.ruleSenderCount ? senderWindowFilter(rule) : undefined,
        (minutes) => msg.recordedSenderMatches?.(rule.id, rule.updatedAt, minutes)
      ) === true) &&
    matchesAdditionalConditions(rule, conditions, msg, recipient)
  );
}

/** Asterisk-only globs have no backtracking or user-supplied regular expressions. */
function matchesMailboxGlob(value: string, pattern: string): boolean {
  const [head, ...rest] = pattern.split('*');
  if (!rest.length) return value === head;
  const tail = rest.pop() ?? '';
  const end = value.length - tail.length;
  if (head.length > end || !value.startsWith(head) || !value.endsWith(tail)) return false;
  let offset = head.length;
  for (const part of rest) {
    if (!part) continue;
    const start = value.indexOf(part, offset);
    if (start === -1 || start + part.length > end) return false;
    offset = start + part.length;
  }
  return true;
}

function verificationKinds(message: Email): string[] {
  return [
    ...(isRealOtp(message.otp) ? ['otp'] : []),
    ...(message.hasMagicLink || verificationLinks(message).length ? ['link'] : []),
  ];
}

function matchesTextCondition(
  condition: MailboxTextCondition,
  message: RuleMessage,
  recipient?: string
): boolean | undefined {
  const { field, operator } = condition;
  const term = condition.text.trim().toLowerCase();
  if (field === 'messageLabel' && message.ruleLabels === undefined) return undefined;
  if (field === 'verificationSite' && message.ruleVerificationSite === undefined) return undefined;
  if (field === 'verificationFormType' && message.ruleVerificationFormType === undefined)
    return undefined;
  if (field === 'headers' && !message.raw_source) return undefined;
  if (
    (field === 'attachmentName' || field === 'attachmentType') &&
    ((!message.attachments && message.hasAttachment !== false) ||
      (message.hasAttachment === true && !message.attachments?.length))
  )
    return undefined;
  const language = field === 'messageLanguage' ? mailLanguage(message) : undefined;
  if (field === 'messageLanguage' && !language) return undefined;
  if (!operator && language) return containsAutomationTerm(language, [term]);
  if (!operator) return matchesMailboxField(field, [term], message, recipient);
  const sender = parseSenderAddress(message.from);
  const values = (() => {
    switch (field) {
      case 'messageLabel':
        return message.ruleLabels ?? [];
      case 'verificationKind':
        return verificationKinds(message);
      case 'messageLanguage':
        return [language];
      case 'couponCode':
        return [message.couponCode, ...(message.couponCodes ?? [])];
      case 'senderEmail':
        return [sender];
      case 'senderDomain':
        return [senderDomain(sender)];
      case 'attachmentName':
        return message.attachments?.map(({ filename }) => filename) ?? [];
      case 'attachmentType':
        return message.attachments?.map(({ mimeType }) => mimeType?.split(';', 1)[0]) ?? [];
      default:
        return [messageField(field, message, recipient)];
    }
  })();
  if (operator === 'regex') {
    const pattern = lookupRuleRegex(condition);
    if (!pattern) return undefined;
    let incomplete = values.length > MAX_REGEX_VALUES;
    for (const value of values.slice(0, MAX_REGEX_VALUES)) {
      if (!value) continue;
      if (value.length > MAX_REGEX_INPUT) incomplete = true;
      else if (pattern.test(value)) return true;
    }
    return incomplete ? undefined : false;
  }
  const normalized = values.flatMap((raw) => {
    const value = raw?.trim().toLowerCase();
    return value ? [value] : [];
  });
  if (operator === 'exists') return normalized.length > 0;
  if (operator === 'missing') return normalized.length === 0;
  if (operator === 'notContains')
    return normalized.length > 0 && !normalized.some((value) => value.includes(term));
  if (operator === 'notEquals') return normalized.length > 0 && !normalized.includes(term);
  if (operator === 'in' || operator === 'notIn') {
    const allowed = new Set(automationTerms(term));
    const matches = normalized.some((value) => allowed.has(value));
    return operator === 'in' ? matches : normalized.length > 0 && !matches;
  }
  return normalized.some((value) => {
    switch (operator) {
      case 'contains':
        return value.includes(term);
      case 'equals':
        return value === term;
      case 'startsWith':
        return value.startsWith(term);
      case 'endsWith':
        return value.endsWith(term);
      case 'glob':
        return matchesMailboxGlob(value, term);
      default:
        return false;
    }
  });
}

function isSenderWindow(node: MailboxConditionNode): boolean {
  return 'kind' in node && node.kind === 'metric' && node.field === 'senderMessagesHour';
}

function withoutSenderWindow(node: MailboxConditionNode): MailboxConditionNode | undefined {
  if (isSenderWindow(node)) return undefined;
  if (!isMailboxConditionGroup(node)) return node;
  const children = node.children.flatMap((child) => {
    const filtered = withoutSenderWindow(child);
    return filtered ? [filtered] : [];
  });
  return children.length ? { ...node, children } : undefined;
}

function senderWindowFilter(rule: MailboxRule): SenderDeliveryFilter | undefined {
  if (!rule.conditionTree || !mailboxConditionLeaves(rule.conditionTree).some(isSenderWindow))
    return undefined;
  const conditions = rule.conditions ?? [];
  const tree = withoutSenderWindow(rule.conditionTree);
  if (
    !tree &&
    !rule.contains &&
    !rule.messageType &&
    !conditions.length &&
    !rule.senderAllowlist?.length &&
    !rule.recipientAllowlist?.length
  )
    return undefined;
  const terms =
    rule.contains &&
    (rule.matchAnyTerm ? automationTerms(rule.contains) : [rule.contains.toLowerCase()]);
  return (message, inbox) =>
    rulePassesRecipientAllowlist(rule, inbox) &&
    rulePassesAllowlist(rule, message) &&
    (!rule.messageType || matchesMessageType(rule.messageType, message)) &&
    (!terms || matchesMailboxField(rule.field, terms, message, inbox)) &&
    matchesAdditionalConditions(rule, conditions, message, inbox) &&
    (!tree || matchesConditionTree(tree, message, inbox) === true);
}

function matchesConditionTree(
  node: MailboxConditionNode,
  message: RuleMessage,
  recipient?: string,
  firstContact?: boolean,
  metrics?: MetricValues,
  senderFilter?: SenderDeliveryFilter,
  recordedCount?: (minutes: number) => number | undefined
): boolean | undefined {
  if (isMailboxAgeCondition(node)) {
    const received = toMs(message.received_at);
    const age = Date.now() - received;
    if (!Number.isFinite(age) || !received || age < 0) return undefined;
    return node.compare === 'atLeast' ? age >= node.minutes * 60_000 : age <= node.minutes * 60_000;
  }
  if ('kind' in node) {
    if (node.kind === 'mailChange') {
      const changes = message.ruleEventChanges;
      if (node.change === 'labelAdded' || node.change === 'labelRemoved')
        return changes?.labels?.[node.change === 'labelAdded' ? 'added' : 'removed'].includes(
          node.label?.trim().toLowerCase() ?? ''
        );
      return changes?.fields?.includes(node.change);
    }
    if (node.kind === 'workspaceStatus')
      return message.ruleWorkspaceStatus === undefined
        ? undefined
        : message.ruleWorkspaceStatus === node.status;
    if (node.kind === 'verificationStatus')
      return message.ruleVerificationStatuses?.includes(node.status);
    if (node.kind === 'fact') {
      if (node.fact === 'duplicate') return message.ruleDuplicate;
      if (node.fact === 'notSpam') return message.ruleSenderNotSpam;
      if (node.fact === 'firstContact' && firstContact === undefined) return undefined;
      if (node.fact === 'starred' && message.ruleStarred === undefined) return undefined;
      return emailHasFact(message, node.fact, Date.now(), firstContact);
    }
    if (node.kind === 'metric') {
      const value =
        node.field === 'senderMessagesHour'
          ? node.recordedMatches
            ? recordedCount?.(node.windowMinutes ?? 60)
            : message.ruleSenderCount?.(node.windowMinutes ?? 60, senderFilter)
          : (INBOX_METRICS as readonly string[]).includes(node.field)
            ? metrics?.[node.field as InboxMetric]
            : messageMetric(message, node.field as MessageMetric, Date.now());
      const key = node.field === 'threadSize' ? messageThreadKey(message) : undefined;
      const observed = key && metrics?.threadSizes ? (metrics.threadSizes.get(key) ?? 1) : value;
      return compareNumber(observed, node.compare, node.count, node.maxCount);
    }
    if (node.kind === 'attachmentCount') {
      const count =
        message.attachments?.length ?? (message.hasAttachment === false ? 0 : undefined);
      if (count === undefined || (count === 0 && message.hasAttachment)) return undefined;
      if (node.compare === 'equals') return count === node.count;
      if (node.compare === 'between') return count >= node.count && count <= (node.maxCount ?? -1);
      return node.compare === 'atLeast' ? count >= node.count : count <= node.count;
    }
    const received = toMs(message.received_at);
    if (!Number.isFinite(received) || received <= 0 || received > 8.64e15) return undefined;
    const day = new Date(received).toISOString().slice(0, 10);
    if (node.compare === 'today') {
      const eventAt = message.ruleEventAt ?? Date.now();
      return received <= eventAt && day === new Date(eventAt).toISOString().slice(0, 10);
    }
    if (node.compare === 'on') return day === node.date;
    if (node.compare === 'between') return day >= node.date && day <= (node.untilDate ?? '');
    return node.compare === 'before' ? day < node.date : day > node.date;
  }
  if (!isMailboxConditionGroup(node)) {
    const matched = matchesTextCondition(node, message, recipient);
    return node.exclude && matched !== undefined ? !matched : matched;
  }
  return evaluateGroup(node.join, node.children, (child) =>
    matchesConditionTree(
      child,
      message,
      recipient,
      firstContact,
      metrics,
      senderFilter,
      recordedCount
    )
  );
}

function matchesAdditionalConditions(
  rule: MailboxRule,
  conditions: readonly MailboxTextCondition[],
  msg: Email,
  recipient?: string
): boolean {
  let positiveMatched = false;
  let hasPositive = false;
  for (const condition of conditions) {
    const match = matchesTextCondition(condition, msg, recipient);
    if (condition.exclude) {
      if (match !== false) return false;
      continue;
    }
    hasPositive = true;
    positiveMatched ||= match === true;
    if (!match && rule.conditionJoin !== 'any') return false;
  }
  return !hasPositive || positiveMatched;
}

type MailboxConditionLeaf = Exclude<MailboxConditionNode, MailboxConditionGroup>;

export const MAILBOX_MATCH_FIELD_KEYS = {
  sender: 'automation.ruleFieldSender',
  senderEmail: 'automation.ruleFieldSenderEmail',
  senderDomain: 'automation.ruleFieldSenderDomain',
  senderLocalPart: 'automation.fieldSenderLocalPart',
  recipientDomain: 'automation.fieldRecipientDomain',
  subjectPrefixTag: 'automation.fieldSubjectPrefix',
  bodyHtml: 'automation.fieldHtmlText',
  headers: 'automation.fieldHeaders',
  attachmentName: 'automation.ruleFieldAttachmentName',
  attachmentType: 'automation.ruleFieldAttachmentType',
  couponCode: 'automation.fieldCouponCode',
  messageLabel: 'automation.fieldMessageLabel',
  otpFormat: 'automation.fieldOtpFormat',
  messageLanguage: 'automation.fieldLanguage',
  verificationKind: 'automation.fieldVerificationKind',
  verificationSite: 'automation.verificationSite',
  verificationFormType: 'automation.fieldFormType',
  senderOrRecipient: 'automation.ruleFieldSenderOrRecipient',
  recipient: 'automation.ruleFieldRecipient',
  subject: 'automation.ruleFieldSubject',
  body: 'automation.ruleFieldBody',
  anywhere: 'automation.ruleFieldAnywhere',
} as const satisfies Record<MailboxRuleField, string>;

const MAILBOX_MESSAGE_TYPE_KEYS = {
  otp: 'automation.ruleTypeOtp',
  magicLink: 'automation.ruleTypeMagicLink',
  coupon: 'automation.ruleTypeCoupon',
  attachment: 'automation.ruleTypeAttachment',
} as const satisfies Record<MailboxMessageType, string>;

const MAILBOX_OPERATOR_KEYS = {
  contains: 'automation.operatorContains',
  equals: 'automation.operatorEquals',
  startsWith: 'automation.operatorStarts',
  endsWith: 'automation.operatorEnds',
  glob: 'automation.operatorGlob',
  regex: 'automation.operatorRegex',
  exists: 'automation.operatorExists',
  missing: 'automation.operatorMissing',
  notContains: 'automation.operatorNotContains',
  notEquals: 'automation.operatorNotEquals',
  in: 'automation.operatorIn',
  notIn: 'automation.operatorNotIn',
} as const satisfies Record<NonNullable<MailboxTextCondition['operator']>, string>;

const MAILBOX_DATE_KEYS = {
  today: 'time.today',
  before: 'automation.dateBefore',
  on: 'automation.dateOn',
  after: 'automation.dateAfter',
  between: 'automation.operatorBetween',
} as const;

function describeMailboxCondition(leaf: MailboxConditionLeaf): MatchDescription {
  if (!('kind' in leaf))
    return {
      labelKey: MAILBOX_MATCH_FIELD_KEYS[leaf.field],
      qualifierKey: leaf.exclude
        ? 'automation.groupNone'
        : leaf.operator
          ? MAILBOX_OPERATOR_KEYS[leaf.operator]
          : undefined,
      expected: leaf.text,
    };
  switch (leaf.kind) {
    case 'age':
      return {
        labelKey: 'automation.ageCondition',
        expected: describeNumber(leaf.compare, leaf.minutes),
      };
    case 'attachmentCount':
      return {
        labelKey: 'automation.attachmentCount',
        expected: describeNumber(leaf.compare, leaf.count, leaf.maxCount),
      };
    case 'metric':
      return {
        labelKey: AUTOMATION_METRIC_KEYS[leaf.field],
        expected: describeNumber(leaf.compare, leaf.count, leaf.maxCount),
      };
    case 'workspaceStatus':
      return { labelKey: 'automation.fieldWorkspaceStatus', expected: leaf.status };
    case 'verificationStatus':
      return { labelKey: 'automation.verificationStatus', expected: leaf.status };
    case 'fact':
      return { labelKey: 'automation.messageFact', expected: leaf.fact };
    case 'mailChange':
      return {
        labelKey: 'automation.mailChange',
        expected: [leaf.change, leaf.label].filter(Boolean).join(' · '),
      };
    case 'receivedDate':
      return {
        labelKey: 'automation.receivedDateUtc',
        qualifierKey: MAILBOX_DATE_KEYS[leaf.compare],
        expected: [leaf.date, leaf.untilDate].filter(Boolean).join('–'),
      };
  }
}

export function explainMailboxMatch(
  rule: MailboxRule,
  message: RuleMessage,
  recipient: string | undefined,
  firstContact: boolean | undefined,
  metrics: MetricValues | undefined
): MatchCheck[] {
  const checks: MatchCheck[] = [];
  if (rule.senderAllowlist?.length)
    checks.push(matchCheck('automation.ruleAllowedSenders', rulePassesAllowlist(rule, message)));
  if (rule.recipientAllowlist?.length)
    checks.push(
      matchCheck('automation.ruleRecipients', rulePassesRecipientAllowlist(rule, recipient))
    );
  if (rule.messageType)
    checks.push(
      matchCheck(
        MAILBOX_MESSAGE_TYPE_KEYS[rule.messageType],
        matchesMessageType(rule.messageType, message)
      )
    );
  if (rule.contains) {
    const terms = rule.matchAnyTerm
      ? automationTerms(rule.contains)
      : [rule.contains.toLowerCase()];
    checks.push(
      matchCheck(
        MAILBOX_MATCH_FIELD_KEYS[rule.field],
        matchesMailboxField(rule.field, terms, message, recipient),
        rule.contains
      )
    );
  }
  const match = (leaf: MailboxConditionLeaf) =>
    matchesConditionTree(
      leaf,
      message,
      recipient,
      firstContact,
      metrics,
      message.ruleSenderCount ? senderWindowFilter(rule) : undefined,
      (minutes) => message.recordedSenderMatches?.(rule.id, rule.updatedAt, minutes)
    );
  if (rule.conditionTree)
    checks.push(
      ...explainMatchCondition<MailboxConditionLeaf>(
        rule.conditionTree,
        match,
        describeMailboxCondition
      )
    );
  const conditions = rule.conditions ?? [];
  const positives = conditions.filter((condition) => !condition.exclude);
  if (positives.length)
    checks.push(
      ...explainMatchCondition<MailboxConditionLeaf>(
        { join: rule.conditionJoin === 'any' ? 'any' : 'all', children: positives },
        match,
        describeMailboxCondition
      )
    );
  for (const condition of conditions) {
    if (condition.exclude)
      checks.push(...explainMatchCondition(condition, match, describeMailboxCondition));
  }
  return checks;
}

export function explainMailboxActionMatch(
  rule: MailboxRule,
  kind: string,
  message: RuleMessage,
  recipient: string | undefined,
  firstContact: boolean | undefined,
  metrics: MetricValues | undefined
): MatchCheck[] {
  return explainActionMatch<MailboxConditionLeaf>(
    rule.actionGuards?.[kind as GuardedMailboxAction],
    (leaf) => matchesConditionTree(leaf, message, recipient, firstContact, metrics),
    describeMailboxCondition
  );
}

/**
 * Extract the bare sender address from a From header, which may be
 * `user@x.com` or `"Name <user@x.com>"`. Returns null when unparsable.
 */
export function parseSenderAddress(raw: string | undefined): string | null {
  const angle = /<([^<>]+)>/.exec(raw || '');
  const addr = (angle ? angle[1] : raw || '').trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+$/.test(addr) ? addr : null;
}

/** Domain part of a parsed sender address ('' for invalid). */
export function senderDomain(addr: string | null): string {
  if (!addr) return '';
  const at = addr.lastIndexOf('@');
  return at >= 0 ? addr.slice(at + 1) : '';
}

/**
 * Sender/domain allowlist condition: true when the rule has no allowlist, or
 * the message sender matches an entry as a full address, a bare domain, or an
 * `@domain` suffix (all case-insensitive).
 */
export function rulePassesAllowlist(rule: MailboxRule, msg: Email): boolean {
  const list = rule.senderAllowlist;
  if (!list || list.length === 0) return true;
  const addr = parseSenderAddress(msg.from);
  if (!addr) return false;
  return allowlistMatches(list, addr);
}

/**
 * Recipient inbox address/domain condition: true when the rule has no
 * recipient allowlist, or the delivery address matches an entry as a full
 * address, a bare domain, or an `@domain` suffix (all case-insensitive).
 */
export function rulePassesRecipientAllowlist(
  rule: MailboxRule,
  recipient: string | undefined
): boolean {
  const list = rule.recipientAllowlist;
  if (!list || list.length === 0) return true;
  const addr = parseSenderAddress(recipient);
  if (!addr) return false;
  return allowlistMatches(list, addr);
}

/** Shared entry matching for sender/recipient allowlists. */
export function ruleUsesFirstContact(rule: MailboxRule): boolean {
  return ruleConditionLeaves(rule).some(
    (node) => 'kind' in node && node.kind === 'fact' && node.fact === 'firstContact'
  );
}

export async function firstContactsForRules(
  rules: MailboxRule[]
): Promise<Set<string> | undefined> {
  if (!rules.some((rule) => rule.enabled && ruleUsesFirstContact(rule))) return undefined;
  try {
    const { storedEmails, archivedEmails } = await getEmailMaps();
    return firstContactKeys(storedEmails, archivedEmails);
  } catch (error) {
    logError('First-contact history unavailable for mailbox rules', error);
    return undefined;
  }
}

function allowlistMatches(list: string[], addr: string): boolean {
  const domain = senderDomain(addr);
  for (const raw of list) {
    const entry = (raw || '').trim().toLowerCase();
    if (!entry) continue;
    if (entry === addr) return true;
    if (entry.startsWith('@') && addr.endsWith(entry)) return true;
    if (domain && entry === domain) return true;
  }
  return false;
}

/**
 * First enabled matching rule for a message (list order = priority).
 * `recipient` is the delivery address the message arrived at (inbox address
 * or the message's `original_inbox`); undefined = no recipient condition.
 */
export function matchMailboxRule(
  msg: Email,
  rules: MailboxRule[],
  recipient?: string,
  trigger: MailboxRuleTrigger = 'mail.received',
  firstContact?: boolean
): MailboxRule | null {
  return matchingMailboxRules(msg, rules, recipient, trigger, firstContact).next().value ?? null;
}

export function* matchingMailboxRules(
  msg: RuleMessage,
  rules: MailboxRule[],
  recipient?: string,
  trigger: MailboxRuleTrigger = 'mail.received',
  firstContact?: boolean,
  metrics?: MetricValues,
  accepts?: (rule: MailboxRule) => boolean
) {
  let selected: MailboxRule | undefined;
  for (const { rule } of evaluateRules(
    rules,
    trigger,
    mailboxRuleModel,
    (candidate) =>
      rulePassesRecipientAllowlist(candidate, recipient) &&
      ruleMatchesMessage(candidate, msg, recipient, firstContact, metrics) &&
      rulePassesAllowlist(candidate, msg),
    undefined,
    accepts
      ? ({ source }) => {
          selected = mailboxActionsForMessage(source, msg, recipient, firstContact, metrics);
          return accepts(selected);
        }
      : undefined
  ))
    yield selected ?? mailboxActionsForMessage(rule.source, msg, recipient, firstContact, metrics);
}

export function mailboxActionsForMessage(
  rule: MailboxRule,
  message: Email,
  recipient?: string,
  firstContact?: boolean,
  metrics?: MetricValues
): MailboxRule {
  if (!rule.actionGuards) return rule;
  return projectAllowedActions(
    'mailboxRules',
    rule,
    ({ kind }) => {
      const guard = rule.actionGuards?.[kind as GuardedMailboxAction];
      return (
        (!guard?.if ||
          matchesConditionTree(guard.if, message, recipient, firstContact, metrics) === true) &&
        (!guard?.unless ||
          matchesConditionTree(guard.unless, message, recipient, firstContact, metrics) === false)
      );
    },
    (selected, kind) => {
      if (kind === 'verificationCleanup' && rule.verificationCleanup === 'mailbox')
        delete selected.autoArchiveDays;
    }
  );
}

function ruleConditionLeaves(rule: MailboxRule) {
  return [
    ...mailboxConditionLeaves(rule.conditionTree),
    ...Object.values(rule.actionGuards ?? {}).flatMap((guard) => [
      ...mailboxConditionLeaves(guard.if),
      ...mailboxConditionLeaves(guard.unless),
    ]),
  ];
}

export async function readMailboxHistory(rules: readonly MailboxRule[]) {
  const leaves = rules.filter(({ enabled }) => enabled).flatMap(ruleConditionLeaves);
  const wantsHistory = leaves.some(
    (node) =>
      'kind' in node &&
      ((node.kind === 'fact' && node.fact === 'duplicate') ||
        (node.kind === 'metric' && node.field === 'senderMessagesHour' && !node.recordedMatches))
  );
  const wantsAllowlist = leaves.some(
    (node) => 'kind' in node && node.kind === 'fact' && node.fact === 'notSpam'
  );
  if (!wantsHistory && !wantsAllowlist) return undefined;
  try {
    const [mail, allowlist] = await Promise.all([
      wantsHistory ? getEmailMaps() : undefined,
      wantsAllowlist
        ? import('@/features/address/promotional-email-detector.js').then(
            async ({ readNotSpamSenders, NOT_SPAM_SENDERS_KEY }) =>
              readNotSpamSenders(
                (await browser.storage.local.get(NOT_SPAM_SENDERS_KEY))[NOT_SPAM_SENDERS_KEY]
              )
          )
        : undefined,
    ]);
    const history = mail ? indexMailboxHistory(mail.storedEmails, mail.archivedEmails) : undefined;
    return (message: Email) => {
      const sender = parseSenderAddress(message.from);
      return {
        ...history?.(message),
        ruleSenderNotSpam: allowlist && sender ? allowlist.has(sender) : undefined,
      };
    };
  } catch (error) {
    logWarn('Could not load the mailbox rule sender history', error);
    return undefined;
  }
}

export async function readMailboxWorkspaceStatus(
  rules: readonly MailboxRule[],
  addresses?: readonly Address[]
) {
  if (
    !rules.some(
      (rule) =>
        rule.enabled &&
        ruleConditionLeaves(rule).some((node) => 'kind' in node && node.kind === 'workspaceStatus')
    )
  )
    return undefined;
  return readVerificationWorkspaceStatus(addresses);
}

export async function readVerificationWorkspaceStatus(addresses?: readonly Address[]) {
  try {
    const { loadAccountWorkspace } = await import('@/features/accounts/account-workspace.js');
    const [{ changes }, inboxes] = await Promise.all([
      loadAccountWorkspace(),
      addresses ?? getRawAddresses(),
    ]);
    const liveById = new Map(
      inboxes
        .filter(({ accountStatus }) => accountStatus !== 'deleted')
        .map((inbox) => [inbox.id, inbox.address.toLowerCase()])
    );
    const ambiguousAddresses = new Set<string>();
    const seenAddresses = new Set<string>();
    for (const address of liveById.values()) {
      if (seenAddresses.has(address)) ambiguousAddresses.add(address);
      seenAddresses.add(address);
    }
    const byRecipient = new Map<string, typeof changes>();
    for (const change of changes) {
      const recipient = change.toEmail.toLowerCase();
      if (liveById.get(change.toAddressId) !== recipient) continue;
      const entries = byRecipient.get(recipient) ?? [];
      entries.push(change);
      byRecipient.set(recipient, entries);
    }
    return (message: Email, address?: string, addressId?: string) => {
      if (!address) return undefined;
      const recipient = address.toLowerCase();
      if (!addressId && ambiguousAddresses.has(recipient)) return undefined;
      const entries = byRecipient.get(recipient);
      if (!entries) return undefined;
      const domain = normalizeDomain(senderDomain(parseSenderAddress(message.from)));
      const received = toMs(message.received_at);
      const matches = entries.filter(
        (change) =>
          (!addressId || change.toAddressId === addressId) &&
          change.domain === domain &&
          received >= change.updatedAt
      );
      return matches.length === 1 ? matches[0].status : undefined;
    };
  } catch (error) {
    logWarn('Could not resolve the mailbox rules workspace context', error);
    return undefined;
  }
}

export async function readMailboxRuleState(rules: MailboxRule[]) {
  const needed = rules.some(
    (rule) =>
      rule.enabled &&
      (rule.field === 'messageLabel' ||
        rule.conditions?.some((node) => node.field === 'messageLabel') ||
        ruleConditionLeaves(rule).some((node) =>
          'kind' in node
            ? node.kind === 'fact' && node.fact === 'starred'
            : node.field === 'messageLabel'
        ))
  );
  const [state, workspaceStatus, verificationStatuses, history] = await Promise.all([
    needed
      ? Promise.all([
          getEmailLabelsMap(),
          browser.storage.local.get(['starredEmails']),
          getRawAddresses(),
        ])
      : undefined,
    readMailboxWorkspaceStatus(rules),
    readMailboxVerificationStatuses(rules),
    readMailboxHistory(rules),
  ]);
  if (!state && !workspaceStatus && !verificationStatuses && !history)
    return (email: RuleMessage, _address?: string, _addressId?: string) => email;
  const stars = state && new Set(parseStringList(state[1].starredEmails));
  const addresses = new Map(state?.[2].map((inbox) => [inbox.id, inbox]));
  return (email: RuleMessage, address?: string, addressId?: string): RuleMessage => ({
    ...email,
    ...history?.(email),
    ...(state && stars
      ? {
          ruleLabels: mailboxRuleLabels(
            state[0][emailLabelKeyForEmail(email, address)] ?? [],
            addresses.get(addressId ?? '') ??
              state[2].find((inbox) => inbox.address.toLowerCase() === address?.toLowerCase())
          ),
          ruleStarred: isEmailStarred(stars, email.id, address),
        }
      : {}),
    ruleWorkspaceStatus: workspaceStatus?.(email, address, addressId),
    ruleVerificationStatuses: verificationStatuses?.(email, address),
  });
}

export async function readMailboxVerificationStatuses(
  rules: readonly MailboxRule[],
  now = Date.now()
) {
  if (
    !rules.some(
      (rule) =>
        rule.enabled &&
        ruleConditionLeaves(rule).some(
          (node) => 'kind' in node && node.kind === 'verificationStatus'
        )
    )
  )
    return undefined;
  try {
    const { collectVerificationItems } = await import('@/features/address/verification-items.js');
    const [{ storedEmails, archivedEmails }, { verificationPreferences }] = await Promise.all([
      getEmailMaps(),
      browser.storage.local.get('verificationPreferences'),
    ]);
    const key = (email: Email, address: string) =>
      JSON.stringify([address.toLowerCase(), email.id]);
    const addresses = new Map<string, { address: string; emails: Email[] }>();
    for (const [archived, map] of [
      [false, storedEmails],
      [true, archivedEmails],
    ] as const) {
      for (const [address, emails] of Object.entries(map)) {
        const normalized = address.toLowerCase();
        const entry = addresses.get(normalized) ?? { address, emails: [] };
        for (const email of emails)
          entry.emails.push(archived ? { ...email, local_archived: true } : email);
        addresses.set(normalized, entry);
      }
    }
    const { maxAgeMinutes } = normalizeVerificationPreferences(verificationPreferences);
    const statuses = new Map<string, NonNullable<RuleMessage['ruleVerificationStatuses']>>();
    for (const item of collectVerificationItems([...addresses.values()], maxAgeMinutes, now)) {
      const id = key(item.email, item.address);
      const values = statuses.get(id) ?? [];
      if (!values.includes(item.status)) values.push(item.status);
      statuses.set(id, values);
    }
    return (email: Email, address?: string) =>
      address ? (statuses.get(key(email, address)) ?? []) : undefined;
  } catch (error) {
    logWarn('Could not resolve mailbox verification status', error);
    return undefined;
  }
}

export async function readInboxMetrics(
  addresses: Address[],
  now = Date.now(),
  includeThreadSizes = false
): Promise<Map<string, MetricValues>> {
  if (!addresses.length) return new Map();
  const [bags, { readEmails }] = await Promise.all([
    readMailboxBags(
      browser.storage.local,
      addresses.flatMap(({ id }) => [storedEmailsByAddressKey(id), archivedEmailsByAddressKey(id)])
    ),
    browser.storage.local.get(['readEmails']),
  ]);
  const isRead = createEmailReadChecker(parseBooleanRecord(readEmails));
  return new Map(
    addresses.map((address) => [
      address.address.toLowerCase(),
      inboxMetrics(
        address,
        [
          ...(bags[storedEmailsByAddressKey(address.id)] ?? []),
          ...(bags[archivedEmailsByAddressKey(address.id)] ?? []),
        ],
        isRead,
        now,
        includeThreadSizes
      ),
    ])
  );
}

export function needsThreadSizes(rules: MailboxRule[]): boolean {
  return rules.some(
    (rule) =>
      rule.enabled &&
      ruleConditionLeaves(rule).some(
        (node) => 'kind' in node && node.kind === 'metric' && node.field === 'threadSize'
      )
  );
}

export function needsInboxMetrics(rules: MailboxRule[]): boolean {
  return rules.some(
    (rule) =>
      rule.enabled &&
      ruleConditionLeaves(rule).some(
        (node) =>
          'kind' in node &&
          node.kind === 'metric' &&
          (node.field === 'threadSize' || (INBOX_METRICS as readonly string[]).includes(node.field))
      )
  );
}

export function canApplyMailboxLabel(
  rule: MailboxRule,
  matches: readonly MailboxRule[],
  groups?: ReadonlyMap<string, string>
): boolean {
  return eligibleMailboxRuleLabels(rule, matches, groups).length > 0;
}

export function mailboxRuleLabelNames(
  rule: Pick<MailboxRule, 'label' | 'additionalLabels'>
): string[] {
  return rule.label ? [rule.label, ...(rule.additionalLabels ?? [])] : [];
}

export function eligibleMailboxRuleLabels(
  rule: MailboxRule,
  matches: readonly MailboxRule[],
  groups?: ReadonlyMap<string, string>
): string[] {
  const firstByName = new Map<string, MailboxRule>();
  const winning = new Set<string>();
  for (const candidate of matches) {
    for (const label of mailboxRuleLabelNames(candidate)) {
      if (firstByName.has(label)) continue;
      firstByName.set(label, candidate);
      if (
        candidate.labelOperation !== 'remove' &&
        (!groups?.size || ![...winning].some((prior) => labelsConflict(groups, prior, label)))
      )
        winning.add(label);
    }
  }
  return mailboxRuleLabelNames(rule).filter((label) => {
    const first = firstByName.get(label);
    if (
      !first ||
      first.labelOperation !== rule.labelOperation ||
      first.replacesLabel !== rule.replacesLabel
    )
      return false;
    return rule.labelOperation === 'remove' || winning.has(label);
  });
}

export interface MailboxRuleApplyResult {
  notificationPreferences: Map<string, RuleNotificationPreference>;
  /** Email ids whose rule requested notification silence. */
  silencedIds: Set<string>;
  /** Number of messages that matched a rule. */
  matchedCount: number;
  /** When a rule scheduled a mailbox auto-archive (ms epoch), if any. */
  archiveAt?: number;
  /** Number of forward composes opened (rate-limited per rule). */
  forwardedCount: number;
  /** 1 when the newest matching OTP was copied to the clipboard this batch. */
  otpCopiedCount: number;
  failedActions: number;
  receipts?: Map<string, MailboxReceipt[]>;
}

/**
 * Evaluate the inbox rules against freshly-arrived messages and apply their
 * actions: merge labels into the shared emailLabels map, schedule the recipient
 * mailbox for auto-archive via the site-rule schedule (consumed by the
 * periodic alarm sweep), and return the set of silenced message ids so the
 * caller can suppress their OS notifications.
 *
 * Storage failures can reject; callers catch them so rule failures never break
 * the mail pipeline.
 */
export async function applyMailboxRulesToNewMessages(
  record: Address | undefined,
  messages: Email[],
  intake?: {
    rules: MailboxRule[];
    recovering: boolean;
    cursors: ReadonlyMap<string, IntakeCursor>;
    prepare: (
      plans: ReadonlyMap<string, IntakeRulePlan[]>,
      budget: Record<string, unknown>
    ) => Promise<void>;
    claim: (message: Email) => Promise<boolean>;
    checkpoint: (message: Email, step: string, outcome?: IntakeStep) => Promise<void>;
    commitLocal: (
      message: Email,
      step: string,
      commit: (patch: Record<string, unknown>, undoId: string) => Promise<boolean>
    ) => Promise<boolean>;
    finish: (message: Email, receipt?: MailboxReceipt[]) => Promise<void>;
  }
): Promise<MailboxRuleApplyResult> {
  const result: MailboxRuleApplyResult = {
    notificationPreferences: new Map(),
    silencedIds: new Set(),
    matchedCount: 0,
    forwardedCount: 0,
    otpCopiedCount: 0,
    failedActions: 0,
  };
  if (!messages.length) return result;

  let rules: MailboxRule[] = [];
  let firstContacts: Set<string> | undefined;
  try {
    if (!(await isFeatureEnabled('automation'))) return result;
    rules = intake?.rules ?? (await loadMailboxRules());
    firstContacts = await firstContactsForRules(
      rules.filter((rule) => !rule.trigger || rule.trigger === 'mail.received')
    );
  } catch {
    return result;
  }
  if (!rules.some((r) => r.enabled)) return result;

  const now = Date.now();
  const inboxFacts =
    record && needsInboxMetrics(rules)
      ? await readInboxMetrics([record], now, needsThreadSizes(rules))
      : undefined;
  const withRuleState = await readMailboxRuleState(rules);
  let maxAgeMinutes = 0;
  try {
    maxAgeMinutes = normalizeVerificationPreferences(
      (await browser.storage.local.get('verificationPreferences')).verificationPreferences
    ).maxAgeMinutes;
  } catch (error) {
    logError(
      'Mailbox rule could not read OTP expiry preferences; skipping automatic verification actions',
      error
    );
  }
  /** Newest OTP among messages matched by an autoCopyOtp rule (one copy per batch). */
  const liveOtp = (msg: Email) =>
    maxAgeMinutes > 0 &&
    isRealOtp(msg.otp) &&
    verificationExpiresAt(msg.received_at, msg.otpExpiresAt, maxAgeMinutes, now) > now;
  const usableOtp = (msg: Email) => !intake?.recovering && liveOtp(msg);
  let plannedActions = 0;
  /** Per-rule match counts for this batch (aggregated → one stats write). */
  const ruleMatchCounts = new Map<
    string,
    { n: number; field: MailboxRuleField; failedActions?: number; succeeded?: MailboxRuleAction[] }
  >();
  const samples = new Map<string, { name: string; emailId: string }>();
  const ruleResults = new Map<
    string,
    {
      scope: 'mailbox';
      id: string;
      name: string;
      revision: number;
      completed: number;
      failed: number;
      matches: number;
      durationMs: number;
      error?: 'action-failed';
    }
  >();
  const markFailed = (ruleId: string) => {
    result.failedActions++;
    const entry = ruleMatchCounts.get(ruleId);
    if (entry) entry.failedActions = (entry.failedActions ?? 0) + 1;
  };
  const markSucceeded = (ruleId: string, action: MailboxRuleAction) => {
    const entry = ruleMatchCounts.get(ruleId);
    if (!entry) return;
    entry.succeeded ??= [];
    if (!entry.succeeded.includes(action)) entry.succeeded.push(action);
  };

  const existingArchives =
    record?.id && rules.some(({ autoArchiveDays }) => autoArchiveDays)
      ? archiveScheduleSources((await loadArchiveSchedule())[record.id])
      : [];
  const leadingByRule = new WeakMap<MailboxRule, ReturnType<typeof leadingReceiptDelivery>>();
  const recording = record?.id
    ? rules.filter(
        (rule) =>
          rule.enabled &&
          (!rule.trigger || rule.trigger === 'mail.received') &&
          usesRecordedSenderMatches(rule)
      )
    : [];
  const identities =
    recording.length && record
      ? new Map(
          await Promise.all(
            messages.map(
              async (message) =>
                [message, await senderMatchIdentity(message, record.id, now)] as const
            )
          )
        )
      : undefined;
  const intakeState = (msg: Email) =>
    withRuleState({ ...msg, unread: true }, record?.address, record?.id);
  const plan = (
    permit: AutomationPermit,
    history?: Awaited<ReturnType<typeof readSenderMatchHistory>>
  ) => {
    const archives = new Set<string>();
    const forwarding = new Set<string>();
    const metrics = record && inboxFacts?.get(record.address.toLowerCase());
    if (history && identities) {
      for (const [msg, identity] of identities) {
        if (!identity || intake?.cursors.has(String(msg.id))) continue;
        const message = intakeState(msg);
        const recipient = msg.original_inbox || record?.address;
        const contact = firstContacts?.has(emailLabelKeyForEmail(msg, record?.address));
        for (const rule of recording) {
          const tree = rule.conditionTree;
          if (
            !tree ||
            !permit(rule.id, rule.updatedAt, 0) ||
            !rulePassesRecipientAllowlist(rule, recipient) ||
            !rulePassesAllowlist(rule, message)
          )
            continue;
          const children = tree.children.filter((child) => !isRecordedSenderCondition(child));
          const base = {
            ...rule,
            conditionTree: children.length ? { ...tree, children } : undefined,
          };
          if (ruleMatchesMessage(base, message, recipient, contact, metrics, true))
            history.observe(rule.id, rule.updatedAt, identity);
        }
      }
    }
    return messages.map((msg) => {
      const cursor = intake?.cursors.get(String(msg.id));
      if (cursor) {
        const matchedRules = cursor.rules.flatMap(({ id, actions }) => {
          const rule = rules.find((item) => item.id === id);
          if (!rule) return [];
          const byKind = new Map(
            ruleActionList('mailboxRules', rule).map((item) => [item.kind, item])
          );
          const projected = decodeRuleActions('mailboxRules', {
            ...rule,
            actions: actions.flatMap((kind) => {
              const action = byKind.get(kind);
              return action ? [action] : [];
            }),
          }) as MailboxRule | null;
          if (!projected) return [];
          leadingByRule.set(projected, leadingReceiptDelivery(projected));
          if (projected.autoArchiveDays) archives.add(projected.id);
          if (projected.forwardTo) forwarding.add(projected.id);
          return [projected];
        });
        return { msg, matchedRules };
      }
      let forwardingClaimed = false;
      const identity = identities?.get(msg);
      const state = intakeState(msg);
      if (history && identity)
        state.recordedSenderMatches = (id, revision, minutes) =>
          history.count(id, revision, identity, minutes);
      const matchedRules = [
        ...matchingMailboxRules(
          state,
          rules,
          msg.original_inbox || record?.address,
          'mail.received',
          firstContacts?.has(emailLabelKeyForEmail(msg, record?.address)),
          metrics,
          (rule) => {
            const archive = Boolean(
              record?.id &&
                rule.autoArchiveDays &&
                rule.verificationCleanup !== 'mailbox' &&
                !archives.has(rule.id) &&
                !existingArchives.some(
                  (source) => source.ruleId === rule.id && source.ruleKind === 'mailbox'
                )
            );
            const forward = Boolean(
              rule.forwardTo &&
                !forwardingClaimed &&
                !forwarding.has(rule.id) &&
                now - (lastForwardAt.get(rule.id) ?? 0) >= FORWARD_COOLDOWN_MS
            );
            const copy = Boolean(rule.autoCopyOtp && usableOtp(msg));
            const leading = leadingReceiptDelivery(rule);
            leadingByRule.set(rule, leading);
            const actions =
              (record?.id ? leading.size : 0) +
              Number(Boolean(rule.label)) +
              Number(Boolean(record && rule.addressTag)) +
              Number(Boolean(record && rule.inboxProfile)) +
              Number(Boolean(record && rule.messageState === 'archive')) +
              Number(Boolean(record && rule.starred)) +
              Number(Boolean(record && rule.workflowId)) +
              Number(Boolean(rule.workspaceNote)) +
              Number(Boolean(rule.activityText)) +
              Number(Boolean(rule.toastText)) +
              Number(
                hasNotificationRuleAction(rule) || !!rule.digestMinutes || !!rule.digestWeekly
              ) +
              Number(archive) +
              Number(forward) +
              Number(copy) +
              Number(!!rule.openVerificationSite && liveOtp(msg));
            if (
              !permit(
                rule.id,
                rule.updatedAt,
                actions,
                archive || Boolean(record && (rule.addressTag || rule.inboxProfile)),
                { ...rule, oncePerDay: rule.oncePer === 'day' ? true : undefined }
              )
            )
              return false;
            plannedActions += actions;
            if (archive) archives.add(rule.id);
            if (forward) forwarding.add(rule.id);
            forwardingClaimed ||= Boolean(rule.forwardTo);
            return true;
          }
        ),
      ];
      return { msg, matchedRules };
    });
  };
  const plans =
    intake || identities
      ? await withAutomationTransaction(async (permit, commit) => {
          const history = identities ? await readSenderMatchHistory(now) : undefined;
          const result = plan(permit, history);
          const frozen = new Map(
            result.flatMap(({ msg, matchedRules }) =>
              intake?.cursors.has(String(msg.id))
                ? []
                : [
                    [
                      String(msg.id),
                      matchedRules.map((rule) => ({
                        id: rule.id,
                        actions: ruleActionList('mailboxRules', rule)
                          .filter(({ values }) => Object.keys(values).length > 0)
                          .map(({ kind }) => kind),
                      })),
                    ],
                  ]
            )
          );
          await commit(async (budget) => {
            const patch = { ...budget, ...history?.patch() };
            if (intake) await intake.prepare(frozen, patch);
            else if (Object.keys(patch).length) await writeWithRetry(patch);
          });
          return result;
        }, now)
      : await executeAutomationPlan(plan, [], now);

  const trustedSite = async (rule: MailboxRule, msg: Email): Promise<URL | null> => {
    const url = verificationSiteUrl(rule.openVerificationSite);
    if (!record || !url) return null;
    const { hasPendingVerificationSite } = await import(
      '@/features/intelligence/signup-attempts.js'
    );
    return (await hasPendingVerificationSite(msg, record.address, url.hostname)) ? url : null;
  };
  let newestOtp: { message: Email; rule: MailboxRule } | undefined;
  for (const { msg, matchedRules } of plans) {
    if (
      !usableOtp(msg) ||
      (newestOtp && toMs(msg.received_at) <= toMs(newestOtp.message.received_at))
    )
      continue;
    for (const rule of matchedRules) {
      if (!rule.autoCopyOtp || (rule.openVerificationSite && !(await trustedSite(rule, msg))))
        continue;
      newestOtp = { message: msg, rule };
      break;
    }
  }
  const archiveHandled = new Set<string>();
  const labelGroups = intake?.recovering
    ? exclusiveLabelGroups((await browser.storage.local.get('emailLabelCatalog')).emailLabelCatalog)
    : new Map<string, string>();
  let completedActions = 0;
  const receipts = new Map<string, MailboxReceipt[]>();
  let copiedMessage: Email | undefined;
  for (const { msg, matchedRules } of plans) {
    if (intake && !(await intake.claim(msg))) continue;
    if (!matchedRules.length) {
      await intake?.finish(msg);
      continue;
    }
    result.matchedCount++;
    let forwardClaimed = false;
    const claimedLabelAdds = new Set<string>();
    const claimedAddressTags = new Set<string>();
    const claimedMessageActions = new Set<string>();
    for (const rule of matchedRules) {
      const ruleStartedAt = Date.now();
      const delivery: ReceiptDeliveryAction[] = [];
      let localCursorPatch: Record<string, unknown> | undefined;
      let localUndoId: string | undefined;
      const leading = leadingByRule.get(rule);
      samples.set(rule.id, { name: rule.name || rule.contains, emailId: msg.id });
      const matchEntry = ruleMatchCounts.get(rule.id);
      if (matchEntry) matchEntry.n++;
      else ruleMatchCounts.set(rule.id, { n: 1, field: rule.field });

      const canForward = !forwardClaimed;
      forwardClaimed ||= !!rule.forwardTo;
      const actions = await runOrderedRuleActions(
        'mailboxRules',
        rule,
        rule.stopOnError,
        async ({ kind }) => {
          switch (kind) {
            case 'messageState': {
              if (!record || rule.messageState !== 'archive' || claimedMessageActions.has(kind))
                return false;
              claimedMessageActions.add(kind);
              const { updateEmailLocalState } = await import(
                '@/features/address/email-local-action.js'
              );
              const undoId = localUndoId;
              return (
                (
                  await updateEmailLocalState(
                    [{ ...msg, original_inbox: record.address }],
                    'archive',
                    true,
                    false,
                    localCursorPatch,
                    true,
                    undoId
                      ? {
                          prepare: (before, after) =>
                            !before.local_archived &&
                            !before.local_deleted &&
                            after.local_automation_state
                              ? intakeUndoPatch(undoId, {
                                  labels: [],
                                  expiries: [],
                                  messageFlags: {
                                    inboxId: record.id,
                                    inbox: record.address,
                                    inboxCreatedAt: record.createdAt,
                                    emailId: String(msg.id),
                                    receivedAt: msg.received_at,
                                    contentRevision: before.local_automation_content,
                                    archivedState: after.local_automation_state,
                                  },
                                })
                              : Promise.resolve({}),
                        }
                      : undefined
                  )
                ).updated > 0
              );
            }
            case 'starred': {
              if (!record || !rule.starred || claimedMessageActions.has(kind)) return false;
              claimedMessageActions.add(kind);
              const patch = async () => {
                const key = emailStarKey(msg.id, record.address);
                let changed = false;
                let before = false;
                let stableStar = false;
                await updateStoredObject(
                  'starredEmails',
                  (current) => {
                    const stars = new Set(current);
                    before = stars.has(key);
                    stableStar = !stars.has(String(msg.id));
                    if (stars.has(key) === (rule.starred === 'star')) return current;
                    if (rule.starred === 'star') stars.add(key);
                    else stars.delete(key);
                    changed = true;
                    return [...stars];
                  },
                  parseStringList,
                  {
                    write: async (stars) => {
                      if (changed)
                        await writeWithRetry({
                          ...localCursorPatch,
                          starredEmails: stars,
                          ...(localUndoId && stableStar
                            ? await intakeUndoPatch(localUndoId, {
                                labels: [],
                                expiries: [],
                                messageFlags: {
                                  inboxId: record.id,
                                  inbox: record.address,
                                  inboxCreatedAt: record.createdAt,
                                  emailId: String(msg.id),
                                  receivedAt: msg.received_at,
                                  contentRevision: msg.local_automation_content,
                                  starred: { before, after: rule.starred === 'star' },
                                },
                              })
                            : {}),
                        });
                    },
                  }
                );
                return changed;
              };
              return localCursorPatch
                ? patch()
                : withAddressLock(() => withAutomationTransaction(() => patch()));
            }
            case 'workflowId': {
              if (!record || !rule.workflowId || claimedMessageActions.has(kind)) return false;
              claimedMessageActions.add(kind);
              const undoId = localUndoId;
              const enqueue = () =>
                stageMailboxWorkflowReview(
                  record,
                  msg,
                  rule,
                  localCursorPatch,
                  undoId
                    ? (id) => intakeUndoPatch(undoId, { labels: [], expiries: [], reviews: [id] })
                    : undefined
                );
              return localCursorPatch
                ? enqueue()
                : withAddressLock(() => withAutomationTransaction(() => enqueue()));
            }
            case 'addressTag': {
              const name = rule.addressTag?.trim();
              if (!record || !name) return false;
              const normalized = name.toLowerCase();
              if (claimedAddressTags.has(normalized)) return false;
              claimedAddressTags.add(normalized);
              const applyTag = () =>
                withLock('email_labels_lock', async () => {
                  const addresses = await getRawAddresses();
                  const current = addresses.find(
                    (address) =>
                      address.id === record.id &&
                      address.address === record.address &&
                      address.createdAt === record.createdAt &&
                      address.accountStatus !== 'deleted'
                  );
                  if (!current) return false;
                  const tags = addressTagsList(current);
                  const removing = rule.addressTagOperation === 'remove';
                  if (tags.some((tag) => tag.name.toLowerCase() === normalized) !== removing)
                    return false;
                  const registered = removing
                    ? []
                    : await import('@/utils/email/email-label-catalog.js')
                        .then(({ getAddressTagCatalog }) => getAddressTagCatalog())
                        .catch(() => []);
                  const nextTags = removing
                    ? tags.filter((tag) => tag.name.toLowerCase() !== normalized)
                    : [
                        ...tags,
                        {
                          name,
                          color:
                            buildTagColors(addresses, registered)[normalized] ?? DEFAULT_TAG_COLOR,
                        },
                      ];
                  const generation = crypto.randomUUID();
                  const undo = localUndoId
                    ? await intakeUndoPatch(
                        localUndoId,
                        {
                          labels: [],
                          expiries: [],
                          addresses: {
                            generation,
                            tags: [
                              {
                                id: current.id,
                                address: current.address,
                                before: current.tags,
                                after: nextTags,
                              },
                            ],
                          },
                        },
                        {
                          addressGeneration: (await browser.storage.local.get(UNDO_GENERATION_KEY))[
                            UNDO_GENERATION_KEY
                          ],
                        }
                      )
                    : {};
                  const registry = removing
                    ? {}
                    : await import('@/utils/email/email-label-catalog.js').then(
                        ({ registerAddressTagsPatch }) =>
                          registerAddressTagsPatch(nextTags.slice(-1))
                      );
                  await setAddresses(
                    addresses.map((address) =>
                      address === current ? { ...address, tags: nextTags } : address
                    ),
                    { ...localCursorPatch, ...registry, ...undo, [UNDO_GENERATION_KEY]: generation }
                  );
                  return true;
                });
              return localCursorPatch ? applyTag() : withAddressLock(applyTag);
            }
            case 'inboxProfile': {
              if (!record || !rule.inboxProfile || claimedMessageActions.has(kind)) return false;
              claimedMessageActions.add(kind);
              const applyProfile = async () => {
                const addresses = await getRawAddresses();
                const current = addresses.find(
                  (address) =>
                    address.id === record.id &&
                    address.address === record.address &&
                    address.createdAt === record.createdAt
                );
                if (!current) return false;
                const change = inboxProfileChange(current, rule.inboxProfile);
                if (!change) return false;
                const generation = crypto.randomUUID();
                const undo = localUndoId
                  ? await intakeUndoPatch(
                      localUndoId,
                      {
                        labels: [],
                        expiries: [],
                        addressFields: [change],
                        addresses: { generation, tags: [] },
                      },
                      {
                        addressGeneration: (await browser.storage.local.get(UNDO_GENERATION_KEY))[
                          UNDO_GENERATION_KEY
                        ],
                      }
                    )
                  : {};
                await setAddresses(
                  addresses.map((address) =>
                    address === current ? { ...address, ...change.after } : address
                  ),
                  { ...localCursorPatch, ...undo, [UNDO_GENERATION_KEY]: generation }
                );
                markSucceeded(rule.id, 'inboxProfile');
                return true;
              };
              return localCursorPatch ? applyProfile() : withAddressLock(applyProfile);
            }
            case 'label': {
              if (!rule.label) return false;
              const key = emailLabelKeyForEmail(msg, record?.address);
              const undoId = localUndoId;
              let applied = false;
              let previous: string[] = [];
              let expiries: LabelExpiry[] = [];
              await updateEmailLabelsMap(
                (map, groups) => {
                  const planned = eligibleMailboxRuleLabels(rule, matchedRules, groups).filter(
                    (label) => {
                      if (rule.labelOperation === 'remove') return true;
                      if (
                        groups.size &&
                        [...claimedLabelAdds].some((prior) => labelsConflict(groups, prior, label))
                      )
                        return false;
                      claimedLabelAdds.add(label);
                      return true;
                    }
                  );
                  if (!planned.length) return map;
                  const labels = map[key] ?? [];
                  previous = labels;
                  const updated = applyMailboxRuleLabels(labels, planned, rule);
                  if (
                    labels.length === updated.length &&
                    labels.every((value, i) => value === updated[i])
                  )
                    return map;
                  const next = { ...map };
                  if (updated.length) next[key] = updated;
                  else delete next[key];
                  applied = true;
                  return next;
                },
                undefined,
                undefined,
                localCursorPatch
                  ? {
                      capture: (entries) => {
                        expiries = entries.filter((entry) => entry.key === key);
                      },
                    }
                  : undefined,
                undoId
                  ? async (revision) => ({
                      ...localCursorPatch,
                      ...(await intakeUndoPatch(
                        undoId,
                        { revision, labels: [[key, previous]], expiries },
                        {
                          labelRevision: (
                            await browser.storage.local.get('emailLabelsRevision')
                          ).emailLabelsRevision,
                        }
                      )),
                    })
                  : undefined
              );
              if (applied) markSucceeded(rule.id, 'label');
              return applied;
            }
            case 'notificationMode':
            case 'digestMinutes': {
              const digest = rule.digestMinutes || rule.digestWeekly;
              if (kind === 'digestMinutes' && digest) delivery.push('digest');
              if (kind === 'digestMinutes' && hasNotificationRuleAction(rule)) return false;
              if (!hasNotificationRuleAction(rule) && !digest) return false;
              const notification = notificationPreference(rule);
              if (digest && notification.mode === 'inherit') notification.mode = 'silence';
              const previous = result.notificationPreferences.get(msg.id);
              const claimsMode = !previous || previous.mode === 'inherit';
              result.notificationPreferences.set(msg.id, {
                mode: claimsMode ? notification.mode : previous.mode,
                silent: !!previous?.silent || notification.silent,
                separate: !!previous?.separate || notification.separate,
              });
              if (claimsMode && notification.mode === 'silence') {
                result.silencedIds.add(msg.id);
                markSucceeded(rule.id, 'silence');
              } else if (claimsMode && notification.mode === 'notify') {
                markSucceeded(rule.id, 'notify');
              }
              return (
                (claimsMode && notification.mode !== 'inherit') ||
                (notification.silent && !previous?.silent) ||
                (notification.separate && !previous?.separate)
              );
            }
            case 'openVerificationSite': {
              if (!record || !liveOtp(msg)) return false;
              const url = await trustedSite(rule, msg);
              if (!url) return false;
              if (!(await browser.tabs.query({})).some((tab) => tab.url === url.href)) {
                await browser.tabs.create({ url: url.href });
              }
              markSucceeded(rule.id, 'site');
              return true;
            }
            case 'autoCopyOtp': {
              if (newestOtp?.message !== msg || newestOtp.rule !== rule || !isRealOtp(msg.otp))
                return false;
              if (rule.openVerificationSite && !(await trustedSite(rule, msg))) return false;
              if (!(await copyToClipboardFromBackground(msg.otp)))
                throw new Error('automation-clipboard-failed');
              result.otpCopiedCount = 1;
              copiedMessage = msg;
              markSucceeded(rule.id, 'copy');
              return true;
            }
            case 'autoArchiveDays': {
              if (
                !record?.id ||
                !rule.autoArchiveDays ||
                rule.verificationCleanup === 'mailbox' ||
                archiveHandled.has(rule.id)
              )
                return false;
              archiveHandled.add(rule.id);
              const { scheduleAddressArchiveInDays } = await import(
                '@/features/intelligence/site-rules.js'
              );
              const signature = archiveRuleSignature(rule, 'mailbox');
              const deadline = await withLock('mailbox_rules_lock', async () => {
                const current = (await loadMailboxRules()).find(
                  (candidate) =>
                    candidate.id === rule.id &&
                    candidate.enabled &&
                    candidate.verificationCleanup !== 'mailbox' &&
                    archiveRuleSignature(candidate, 'mailbox') === signature
                );
                if (!current?.autoArchiveDays) return null;
                return scheduleAddressArchiveInDays(
                  record.id,
                  current.autoArchiveDays,
                  {
                    ruleId: rule.id,
                    ruleKind: 'mailbox',
                    ruleSignature: signature,
                    domain: record.address,
                  },
                  { preserveFirstDeadline: true }
                );
              });
              if (deadline === null) return false;
              result.archiveAt = Math.min(result.archiveAt ?? deadline, deadline);
              const alreadyScheduled = existingArchives.some(
                (entry) => entry.ruleId === rule.id && entry.ruleKind === 'mailbox'
              );
              if (!alreadyScheduled) markSucceeded(rule.id, 'archive');
              return !alreadyScheduled;
            }
            case 'forwardTo': {
              if (
                !rule.forwardTo ||
                !canForward ||
                now - (lastForwardAt.get(rule.id) || 0) < FORWARD_COOLDOWN_MS
              )
                return false;
              lastForwardAt.set(rule.id, now);
              await browser.tabs.create({
                url: buildForwardMailtoUrl(msg, rule.forwardTo, rule.forwardTemplate),
              });
              result.forwardedCount++;
              markSucceeded(rule.id, 'forward');
              return true;
            }
            case 'exportFolder':
            case 'openSavedSearchId': {
              const action = kind === 'exportFolder' ? 'export' : 'search';
              if (!(kind === 'exportFolder' ? rule.exportFolder : rule.openSavedSearchId))
                return false;
              if (record?.id && leading?.has(action))
                return runLeadingReceiptDelivery(action, rule, record, msg);
              delivery.push(action);
              return false;
            }
            case 'workspaceNote': {
              if (!rule.workspaceNote) return false;
              const entry = renderForwardTemplate(rule.workspaceNote.template, msg)
                .trim()
                .slice(0, 500);
              if (!entry) return false;
              const { appendAccountNote } = await import(
                '@/features/accounts/account-workspace.js'
              );
              return appendAccountNote(rule.workspaceNote.host, entry);
            }
            case 'activityText': {
              if (!rule.activityText) return false;
              const message = renderActivityText(rule.activityText, msg);
              if (!message) return false;
              await addActivityEvents([
                {
                  type: 'automation_rule',
                  data: { message, emailId: msg.id, address: record?.address, outcome: 'success' },
                },
              ]);
              return true;
            }
            case 'toastText': {
              if (!rule.toastText) return false;
              const text = renderActivityText(rule.toastText, msg);
              if (!text) return false;
              // Popup, panel, and app views can all be closed during ingestion.
              const delivered = await browser.runtime
                .sendMessage({
                  type: 'automationToast',
                  text,
                  warning: rule.toastMode === 'warning',
                })
                .catch(() => false);
              return delivered === true;
            }
            default:
              return false;
          }
        },
        (error) => {
          markFailed(rule.id);
          logError('Immediate mailbox rule action failed', error);
        },
        intake
          ? async ({ kind }, invoke) => {
              const saved = intake.cursors.get(String(msg.id));
              const key = intakeStepKey(rule.id, kind);
              const previous = saved?.steps[key];
              if (previous === 'failed')
                return {
                  outcome: 'failed',
                  error: new Error('automation-step-failed'),
                  durationMs: 0,
                };
              if (previous) {
                if (
                  kind === 'label' &&
                  rule.label &&
                  rule.labelOperation !== 'remove' &&
                  canApplyMailboxLabel(rule, matchedRules)
                ) {
                  for (const label of eligibleMailboxRuleLabels(rule, matchedRules, labelGroups)) {
                    claimedLabelAdds.add(label);
                  }
                }
                if (kind === 'addressTag' && rule.addressTag)
                  claimedAddressTags.add(rule.addressTag.toLowerCase());
                if (kind === 'autoArchiveDays') archiveHandled.add(rule.id);
                if (
                  kind === 'messageState' ||
                  kind === 'starred' ||
                  kind === 'workflowId' ||
                  kind === 'inboxProfile'
                )
                  claimedMessageActions.add(kind);
                return { outcome: 'completed', value: false, durationMs: 0 };
              }
              const plan = saved?.rules.find(({ id }) => id === rule.id);
              if (!plan?.actions.includes(kind))
                return { outcome: 'completed', value: false, durationMs: 0 };
              // Receipt policies and deferred delivery selections have no side effects here.
              if (
                kind === 'notificationMode' ||
                kind === 'digestMinutes' ||
                (kind === 'exportFolder' && !leading?.has('export')) ||
                (kind === 'openSavedSearchId' && !leading?.has('search'))
              )
                return runRuleAction(invoke);
              if (
                kind === 'label' ||
                kind === 'addressTag' ||
                kind === 'inboxProfile' ||
                kind === 'messageState' ||
                kind === 'starred' ||
                kind === 'workflowId'
              ) {
                const applied = await intake.commitLocal(msg, key, async (patch, undoId) => {
                  localCursorPatch = patch;
                  localUndoId = undoId;
                  try {
                    return await invoke();
                  } finally {
                    localCursorPatch = undefined;
                    localUndoId = undefined;
                  }
                });
                return { outcome: 'completed', value: applied, durationMs: 0 };
              }
              await intake.checkpoint(msg, key);
              const outcome = await runRuleAction(invoke);
              await intake.checkpoint(
                msg,
                key,
                outcome.outcome === 'failed' ? 'failed' : outcome.value ? 'completed' : 'skipped'
              );
              return outcome;
            }
          : undefined
      );
      completedActions += actions.completed;
      const summary = ruleResults.get(rule.id) ?? {
        scope: 'mailbox' as const,
        id: rule.id,
        name: rule.name,
        revision: rule.updatedAt,
        matches: 0,
        completed: 0,
        failed: 0,
        durationMs: 0,
      };
      summary.matches++;
      summary.completed += actions.completed;
      summary.failed += actions.failed;
      summary.durationMs += Math.max(0, Date.now() - ruleStartedAt);
      if (actions.failed) summary.error = 'action-failed';
      ruleResults.set(rule.id, summary);
      if ((delivery.length || rule.nextRuleId) && !(rule.stopOnError && actions.failed)) {
        const key = String(msg.id);
        const current = receipts.get(key) ?? [];
        current.push({
          id: rule.id,
          revision: rule.updatedAt,
          delivery,
          ...(rule.nextRuleId ? { chain: true } : {}),
        });
        receipts.set(key, current);
      }
    }
    await intake?.finish(msg, receipts.get(String(msg.id)));
  }

  if (copiedMessage && record?.address) {
    try {
      await completeMailboxVerification(copiedMessage, record.address, 'otp.copied');
    } catch (error) {
      logError('Failed verification cleanup after automatic copy', error);
    }
  }

  result.receipts = receipts;
  await recordImmediateAutomationRun({
    triggers: ['mail.received'],
    plannedActions,
    completedActions,
    failedActions: result.failedActions,
    ruleResults: [...ruleResults.values()],
  }).catch((error) => logError('Failed to record immediate mailbox run', error));
  await recordMailboxRuleMatches(ruleMatchCounts);
  try {
    await addActivityEvents(
      [...ruleMatchCounts].flatMap(([id, match]) => {
        const sample = samples.get(id);
        if (!sample) return [];
        return [
          {
            type: 'automation_rule',
            data: {
              message: sample.name,
              emailId: sample.emailId,
              address: record?.address,
              ruleActions: match.succeeded,
              outcome: match.failedActions ? 'failure' : 'success',
            },
          },
        ];
      })
    );
  } catch (error) {
    logError('Failed to record automation activity', error);
  }
  return result;
}

/** Apply the highest-priority explicit cleanup once a code was copied or filled. */
export async function completeMailboxVerification(
  email: Email,
  address: string,
  source?: 'otp.copied' | 'otp.filled',
  host?: string,
  formType?: import('@/features/automation/fields.js').FormPageType
): Promise<'inherit' | 'handled'> {
  if (!address || !isRealOtp(email.otp) || email.local_deleted) return 'inherit';
  if (!(await isFeatureEnabled('automation'))) return 'inherit';
  if (source) {
    try {
      const { queueOtpUse } = await import('@/features/automation/read-journal.js');
      await queueOtpUse(email, address, source, host, formType);
    } catch (error) {
      logError('Failed to enqueue an OTP use event', error);
    }
  }
  const rules = await loadMailboxRules();
  const firstContacts = await firstContactsForRules(rules);
  const metrics = needsInboxMetrics(rules)
    ? (
        await readInboxMetrics(
          (
            await getRawAddresses()
          ).filter((item) => item.address.toLowerCase() === address.toLowerCase()),
          Date.now(),
          needsThreadSizes(rules)
        )
      ).get(address.toLowerCase())
    : undefined;
  const withRuleState = await readMailboxRuleState(rules);
  const state = withRuleState(
    {
      ...email,
      ...(source === 'otp.filled'
        ? {
            ruleVerificationSite: host,
            ruleVerificationFormType: formType,
          }
        : {}),
    },
    address
  );
  const rule = await executeAutomationPlan((permit) => {
    let selected = false;
    return [
      ...matchingMailboxRules(
        state,
        rules,
        address,
        'mail.received',
        firstContacts?.has(emailLabelKeyForEmail(email, address)),
        metrics,
        (candidate) => {
          if (selected) return true;
          if (candidate.verificationCleanup === 'keep') {
            selected = true;
            return true;
          }
          const applies =
            candidate.verificationCleanup === 'mailbox' ||
            (candidate.verificationCleanup === 'message' && !email.local_archived);
          if (
            !permit(
              candidate.id,
              candidate.updatedAt,
              Number(applies),
              candidate.verificationCleanup === 'mailbox'
            )
          )
            return false;
          selected = Boolean(candidate.verificationCleanup);
          return true;
        }
      ),
    ].find((candidate) => candidate.verificationCleanup);
  }, undefined);
  if (!rule) return 'inherit';
  const stillCurrent = async () =>
    (await loadMailboxRules()).some(
      (candidate) =>
        candidate.enabled && candidate.id === rule.id && candidate.updatedAt === rule.updatedAt
    );
  let action: 'archiveMessage' | 'archive' | undefined;
  const days = rule.autoArchiveDays;
  if (rule.verificationCleanup === 'message' && !email.local_archived) {
    const { updateEmailLocalState } = await import('@/features/address/email-local-action.js');
    if (!(await stillCurrent())) return 'inherit';
    const result = await updateEmailLocalState(
      [{ ...email, original_inbox: address }],
      'archive',
      true
    );
    if (result.updated) action = 'archiveMessage';
  } else if (rule.verificationCleanup === 'mailbox' && days) {
    const account = (await getAddresses()).find(
      (item) =>
        item.accountStatus === 'active' && item.address.toLowerCase() === address.toLowerCase()
    );
    if (account) {
      const { scheduleAddressArchiveInDays } = await import(
        '@/features/intelligence/site-rules.js'
      );
      const deadline = await withLock('mailbox_rules_lock', async () => {
        if (!(await stillCurrent())) return null;
        return scheduleAddressArchiveInDays(
          account.id,
          days,
          {
            ruleId: rule.id,
            ruleKind: 'mailbox',
            ruleSignature: archiveRuleSignature(rule, 'mailbox'),
            domain: account.address,
          },
          { preserveFirstDeadline: true }
        );
      });
      if (deadline !== null) action = 'archive';
    }
  }
  if (action) {
    await recordImmediateAutomationRun({
      triggers: [source ?? 'otp.copied'],
      plannedActions: 1,
      completedActions: 1,
      failedActions: 0,
      ruleResults: [
        {
          scope: 'mailbox',
          id: rule.id,
          name: rule.name,
          revision: rule.updatedAt,
          completed: 1,
          failed: 0,
        },
      ],
    }).catch((error) => logError('Failed to record verification cleanup run', error));
    await addActivityEvents([
      {
        type: 'automation_rule',
        data: { message: rule.name, emailId: email.id, address, ruleActions: [action] },
      },
    ]).catch((error) => logError('Failed to record verification cleanup', error));
  }
  return 'handled';
}

// ── Forward-to-email action ─────────────────────────────────────────────────

/**
 * One forwarded compose per rule per window - prevents a mail burst from
 * spawning a tab storm while still forwarding each new burst.
 */
export const FORWARD_COOLDOWN_MS = 60_000;

/** ruleId → last forward time (module state; reset by tests via resetForwardCooldowns). */
const lastForwardAt = new Map<string, number>();

/** Reset the per-rule forward cooldowns (used by tests). */
export function resetForwardCooldowns(): void {
  lastForwardAt.clear();
}

/**
 * Build a prefilled `mailto:` compose URL for a forwarded message - the same
 * handoff the manual forward button uses (the app has no outbound SMTP).
 */
/**
 * Copy text to the clipboard from the background with durable background purge.
 * Delegates to copyToClipboardFromBackground in clipboard.ts.
 */
export async function copyOtpToClipboard(otp: string): Promise<boolean> {
  return await copyToClipboardFromBackground(otp);
}

export function buildForwardMailtoUrl(msg: Email, destination: string, template?: string): string {
  // The forwarded body is user-facing mail content, so every stand-in comes
  // from the SAME keys the manual forward button uses (MailView) - an English
  // default here would silently win over those keys for the rule-driven path.
  const noSubject = tSync('notifications.noSubject');
  const subject = encodeURIComponent(
    `${tSync('inbox.emailActions.forwardSubjectPrefix')} ${msg.subject || noSubject}`
  );
  const body = encodeURIComponent(
    `${template ? renderForwardTemplate(template, msg) : ''}\n\n${tSync('inbox.emailActions.forwardHeader')}\n` +
      `${tSync('inbox.emailActions.forwardFromLabel')} ${msg.from || tSync('notifications.unknownSender')}\n` +
      `${tSync('inbox.emailActions.forwardDateLabel')} ${msg.received_at ? formatFullDateTime(msg.received_at) : tSync('common.unknown')}\n` +
      `${tSync('inbox.emailActions.forwardSubjectLabel')} ${msg.subject || noSubject}\n\n` +
      `${msg.body_plain || msg.body || tSync('inbox.emailActions.forwardNoContent')}`
  );
  // `@` must stay literal in the mailto To: field - some clients render an
  // encoded %40 as the literal recipient text instead of decoding it.
  const to = encodeURIComponent(destination).replace(/%40/gi, '@');
  return `mailto:${to}?subject=${subject}&body=${body}`;
}

export function applyMailboxLabel(labels: string[], label: string, remove: boolean): string[] {
  if (labels.includes(label)) return remove ? labels.filter((item) => item !== label) : labels;
  return remove ? labels : [...labels, label];
}

export function applyMailboxRuleLabel(
  labels: string[],
  label: string,
  rule: Pick<MailboxRule, 'labelOperation' | 'replacesLabel'>
): string[] {
  if (!rule.replacesLabel)
    return applyMailboxLabel(labels, label, rule.labelOperation === 'remove');
  const prior = rule.replacesLabel.toLowerCase();
  if (!labels.some((item) => item.toLowerCase() === prior)) return labels;
  return applyMailboxLabel(
    labels.filter((item) => item.toLowerCase() !== prior),
    label,
    false
  );
}

export function applyMailboxRuleLabels(
  labels: string[],
  names: readonly string[],
  rule: Pick<MailboxRule, 'labelOperation' | 'replacesLabel'>
): string[] {
  const [first, ...rest] = names;
  if (!first) return labels;
  const next = applyMailboxRuleLabel(labels, first, rule);
  if (rule.replacesLabel && next === labels) return labels;
  return rest.reduce(
    (current, label) => applyMailboxLabel(current, label, rule.labelOperation === 'remove'),
    next
  );
}
/** Apply the selected rule's label action to locally retained messages. */
export async function runMailboxLabelRule(id: string): Promise<number> {
  const rule = (await loadMailboxRules()).find((item) => item.id === id && item.enabled);
  const label = rule?.label;
  if (!rule || !label) return 0;
  const { storedEmails, archivedEmails } = await getEmailMaps();
  const matches = new Set<string>();
  const withRuleState = await readMailboxRuleState([rule]);
  const metrics = needsInboxMetrics([rule])
    ? await readInboxMetrics(await getRawAddresses(), Date.now(), needsThreadSizes([rule]))
    : undefined;
  const firstContacts = ruleUsesFirstContact(rule)
    ? firstContactKeys(storedEmails, archivedEmails)
    : undefined;
  for (const map of [storedEmails, archivedEmails]) {
    for (const [address, emails] of Object.entries(map)) {
      for (const email of emails) {
        if (
          matchingMailboxRules(
            withRuleState(email, address),
            [rule],
            email.original_inbox || address,
            'mail.received',
            firstContacts?.has(emailLabelKeyForEmail(email, address)),
            metrics?.get(address.toLowerCase())
          ).next().value?.label
        ) {
          matches.add(emailLabelKeyForEmail(email, address));
        }
      }
    }
  }
  if (!matches.size) return 0;
  await updateEmailLabelsMap((current, groups) => {
    const next = { ...current };
    for (const key of matches) {
      const labels = current[key] ?? [];
      const updated = applyMailboxRuleLabels(
        labels,
        eligibleMailboxRuleLabels(rule, [rule], groups),
        rule
      );
      if (updated.length) next[key] = updated;
      else delete next[key];
    }
    return next;
  });
  return matches.size;
}

export async function previewStoredMailboxRule(id: string) {
  const [allRules, controls, { readEmails }] = await Promise.all([
    loadMailboxRules(),
    readRuleControls(),
    browser.storage.local.get(['readEmails']),
  ]);
  const rules = allRules.filter((item) => !ruleIsStopped(item, controls));
  const rule = rules.find((item) => item.id === id && item.enabled);
  if (!rule || isEventOnlyMailboxTrigger(rule.trigger)) return null;
  const isRead = createEmailReadChecker(parseBooleanRecord(readEmails));
  const withRuleState = await readMailboxRuleState(rules);
  const metrics = needsInboxMetrics(rules)
    ? await readInboxMetrics(await getRawAddresses(), Date.now(), needsThreadSizes(rules))
    : undefined;
  let maps: Record<string, Email[]>[];
  let firstContacts: Set<string> | undefined;
  if (rule.schedule) {
    const address = (await getRawAddresses()).find(
      (item) => item.id === rule.schedule?.addressId && item.accountStatus !== 'deleted'
    );
    if (!address) return null;
    firstContacts = await firstContactsForRules([rule]);
    maps = [
      {
        [address.address]: scheduledMailboxTargets(
          await getStoredEmailsForAddress(address.id),
          await getArchivedEmailsForAddress(address.id)
        ),
      },
    ];
  } else {
    const { storedEmails, archivedEmails } = await getEmailMaps();
    maps = [storedEmails, archivedEmails];
    if (rules.some(ruleUsesFirstContact)) firstContacts = firstContactKeys(...maps);
  }
  const matches = new Map<
    string,
    {
      address: string;
      subject: string;
      labelEligible: boolean;
      labelNames: string[];
      archiveEligible: boolean;
    }
  >();
  const groups = rule.label
    ? exclusiveLabelGroups(
        (await browser.storage.local.get(['emailLabelCatalog'])).emailLabelCatalog
      )
    : new Map<string, string>();
  for (const map of maps) {
    for (const [address, emails] of Object.entries(map)) {
      for (const email of emails) {
        if (Boolean(email.local_deleted) !== (rule.trigger === 'mail.deleted')) continue;
        const recipient = rule.schedule ? address : email.original_inbox || address;
        const matchedRules = [
          ...matchingMailboxRules(
            withRuleState({ ...email, unread: !isRead(email.id, address) }, address),
            rule.schedule ? [rule] : rules,
            recipient,
            rule.trigger,
            firstContacts?.has(emailLabelKeyForEmail(email, address)),
            metrics?.get(address.toLowerCase())
          ),
        ];
        for (const candidate of matchedRules) {
          if (candidate.id !== id) continue;
          const labelNames = eligibleMailboxRuleLabels(candidate, matchedRules, groups);
          matches.set(emailLabelKeyForEmail(email, address), {
            address,
            subject: email.subject || '',
            labelEligible: labelNames.length > 0,
            labelNames,
            archiveEligible: !!candidate.autoArchiveDays,
          });
        }
      }
    }
  }
  const label = rule.label;
  const labelChanges = new Set<string>();
  const labelDiff = new Map<string, { before: string[]; after: string[] }>();
  if (label && matches.size) {
    const labels = await getEmailLabelsMap();
    for (const [key, match] of matches) {
      if (!match.labelEligible) continue;
      const existing = labels[key] ?? [];
      const after = resolveExclusiveLabels(
        existing,
        applyMailboxRuleLabels(existing, match.labelNames, rule),
        groups
      );
      if (after !== existing) {
        labelChanges.add(key);
        labelDiff.set(key, { before: existing, after });
      }
    }
  }
  const matchedAddresses = new Set(
    [...matches.values()]
      .filter(({ archiveEligible }) => archiveEligible)
      .map(({ address }) => address.toLowerCase())
  );
  const archiveTargets: { id: string; address: string; deadline: number }[] = [];
  if (rule.autoArchiveDays && matchedAddresses.size) {
    const [addresses, schedules] = await Promise.all([getRawAddresses(), loadArchiveSchedule()]);
    const deadline = Date.now() + rule.autoArchiveDays * 86_400_000;
    for (const { id, address, accountStatus } of addresses) {
      if (accountStatus !== 'active' || !matchedAddresses.has(address.toLowerCase())) continue;
      if (
        archiveScheduleSources(schedules[id]).some(
          (source) => source.ruleKind === 'mailbox' && source.ruleId === rule.id
        )
      )
        continue;
      archiveTargets.push({
        id,
        address,
        deadline: Math.min(deadline, schedules[id]?.archiveAt ?? Infinity),
      });
    }
  }
  return { rule, matches, labelChanges, labelDiff, archiveTargets, groups };
}

export async function applyStoredMailboxRule(
  preview: NonNullable<Awaited<ReturnType<typeof previewStoredMailboxRule>>>,
  actions: { label: boolean; archive: boolean },
  onLabelUndo?: (undo: () => Promise<boolean>) => void
): Promise<number> {
  return withLock('mailbox_rules_lock', async () => {
    const current = await previewStoredMailboxRule(preview.rule.id);
    if (!current || JSON.stringify(current.rule) !== JSON.stringify(preview.rule))
      throw new Error('rule-preview-stale');
    const selected = [...current.matches].filter(([key]) => preview.matches.has(key));
    if (!selected.length) return 0;
    const label = current.rule.label;
    if (actions.label && label) {
      const previous = new Map<string, string[]>();
      let previousExpiries: LabelExpiry[] = [];
      const revision = await updateEmailLabelsMap(
        (map, groups) => {
          if (JSON.stringify([...groups]) !== JSON.stringify([...current.groups]))
            throw new Error('rule-preview-stale');
          const next = { ...map };
          for (const [key, match] of selected) {
            const existing = map[key] ?? [];
            const updated = match.labelEligible
              ? resolveExclusiveLabels(
                  existing,
                  applyMailboxRuleLabels(existing, match.labelNames, current.rule),
                  groups
                )
              : existing;
            const canChange = updated !== existing;
            const diff = preview.labelDiff.get(key);
            if (
              canChange !== Boolean(diff) ||
              (diff &&
                (JSON.stringify(diff.before) !== JSON.stringify(existing) ||
                  JSON.stringify(diff.after) !== JSON.stringify(updated)))
            )
              throw new Error('rule-preview-stale');
            if (!canChange) continue;
            previous.set(key, existing);
            if (updated.length) next[key] = updated;
            else delete next[key];
          }
          return previous.size ? next : map;
        },
        undefined,
        undefined,
        {
          capture: (entries) => {
            previousExpiries = entries.filter(({ key }) => previous.has(key));
          },
        }
      );
      if (revision && !actions.archive) {
        onLabelUndo?.(async () => {
          const { storedEmails, archivedEmails } = await getEmailMaps();
          const retained = new Set(
            [storedEmails, archivedEmails].flatMap((map) =>
              Object.entries(map).flatMap(([address, emails]) =>
                emails
                  .filter(
                    (email) =>
                      Boolean(email.local_deleted) === (current.rule.trigger === 'mail.deleted')
                  )
                  .map((email) => emailLabelKeyForEmail(email, address))
              )
            )
          );
          if ([...previous.keys()].some((key) => !retained.has(key))) return false;
          const now = Date.now();
          return !!(await updateEmailLabelsMap(
            (map) => {
              const next = { ...map };
              for (const [key, labels] of previous) {
                const live = labels.filter(
                  (label) =>
                    !previousExpiries.some(
                      (entry) =>
                        entry.key === key && entry.label === label && entry.expiresAt <= now
                    )
                );
                if (live.length) next[key] = live;
                else delete next[key];
              }
              return next;
            },
            revision,
            undefined,
            {
              restore: { keys: new Set(previous.keys()), entries: previousExpiries },
            }
          ));
        });
      }
    }
    const days = current.rule.autoArchiveDays;
    if (actions.archive && days) {
      const { scheduleAddressArchiveInDays } = await import(
        '@/features/intelligence/site-rules.js'
      );
      const matched = new Set(selected.map(([, item]) => item.address.toLowerCase()));
      const previewed = new Map(preview.archiveTargets.map(({ id, address }) => [id, address]));
      const applicable = new Set(current.archiveTargets.map(({ id }) => id));
      for (const address of await getRawAddresses()) {
        if (
          address.accountStatus !== 'active' ||
          previewed.get(address.id) !== address.address ||
          !applicable.has(address.id) ||
          !matched.has(address.address.toLowerCase())
        )
          continue;
        await scheduleAddressArchiveInDays(
          address.id,
          days,
          {
            ruleId: current.rule.id,
            ruleKind: 'mailbox',
            ruleSignature: archiveRuleSignature(current.rule, 'mailbox'),
            domain: address.address,
          },
          { preserveFirstDeadline: true }
        );
      }
    }
    return selected.length;
  });
}
