import type { DeferredRuleTiming, RuleTiming } from '@/features/automation/engine.js';
import {
  INBOX_METRICS,
  type InboxMetric,
  MAIL_CONTENT_CHANGES,
  type MailContentChange,
  MESSAGE_METRICS,
  type MessageMetric,
  NUMERIC_COMPARISONS,
  type NumericComparison,
  VERIFICATION_STATUSES,
  type VerificationStatus,
  WORKSPACE_CHANGE_STATUSES,
  type WorkspaceChangeStatus,
} from '@/features/automation/fields.js';
import { MESSAGE_FACTS, type MessageFact } from '@/utils/email/virtual-email-labels.js';
import { isPublicSuffix, normalizeDomain, validateEmail } from '@/utils/validation.js';
import { hasNotificationRuleAction, type MailboxNotificationOptions } from './notification-rule.js';
import { lookupRuleRegex } from './rule-regex.js';

export type RuleValidationCode =
  | 'rule-invalid-domain'
  | 'rule-invalid-days'
  | 'rule-invalid-match'
  | 'rule-invalid-forward'
  | 'rule-no-action';

export const MAILBOX_TEXT_FIELDS = [
  'sender',
  'senderEmail',
  'senderDomain',
  'senderLocalPart',
  'recipientDomain',
  'subjectPrefixTag',
  'bodyHtml',
  'headers',
  'attachmentName',
  'attachmentType',
  'couponCode',
  'messageLabel',
  'otpFormat',
  'messageLanguage',
  'verificationKind',
  'verificationSite',
  'verificationFormType',
  'senderOrRecipient',
  'recipient',
  'subject',
  'body',
  'anywhere',
] as const;
export type ReadStateTrigger = 'mail.read' | 'mail.unread';
export type MailStateTrigger = 'mail.archived' | 'mail.restored' | 'mail.deleted';
export type IncomingMailTrigger =
  | 'mail.updated'
  | 'otp.detected'
  | 'verification.expiring'
  | 'savedSearch.matched'
  | 'counter.threshold';
export function isIncomingMailTrigger(value: unknown): value is IncomingMailTrigger {
  return (
    value === 'mail.updated' ||
    value === 'otp.detected' ||
    value === 'verification.expiring' ||
    value === 'savedSearch.matched' ||
    value === 'counter.threshold'
  );
}
export type DeferredMailboxTrigger =
  | IncomingMailTrigger
  | 'mail.labelChanged'
  | ReadStateTrigger
  | MailStateTrigger
  | 'mail.starred'
  | 'otp.copied'
  | 'otp.filled'
  | 'verification.linkOpened'
  | 'verification.completed'
  | 'schedule.cron'
  | 'rule.chained';
export type ReviewOnlyMailboxTrigger = 'mail.purged' | 'address.deleted' | 'activity.threshold';
export type MailboxRuleTrigger =
  | 'mail.received'
  | ReviewOnlyMailboxTrigger
  | DeferredMailboxTrigger;
export const AUTOMATION_ACTIVITY_TYPES = [
  'email_received',
  'otp_detected',
  'address_created',
  'auto_extend',
] as const;
export type AutomationActivityType = (typeof AUTOMATION_ACTIVITY_TYPES)[number];
export function isAutomationActivityType(value: unknown): value is AutomationActivityType {
  return AUTOMATION_ACTIVITY_TYPES.some((type) => type === value);
}
export function isReviewOnlyMailboxTrigger(value: unknown): value is ReviewOnlyMailboxTrigger {
  return value === 'mail.purged' || value === 'address.deleted' || value === 'activity.threshold';
}
export function isMailStateTrigger(value: unknown): value is MailStateTrigger {
  return value === 'mail.archived' || value === 'mail.restored' || value === 'mail.deleted';
}
export function isDeferredMailboxTrigger(value: unknown): value is DeferredMailboxTrigger {
  return (
    isReadStateTrigger(value) ||
    isMailStateTrigger(value) ||
    isIncomingMailTrigger(value) ||
    value === 'mail.starred' ||
    value === 'otp.copied' ||
    value === 'otp.filled' ||
    value === 'verification.linkOpened' ||
    value === 'verification.completed' ||
    value === 'mail.labelChanged' ||
    value === 'schedule.cron' ||
    value === 'rule.chained'
  );
}

export function isEventOnlyMailboxTrigger(value: unknown): boolean {
  return (
    isReviewOnlyMailboxTrigger(value) ||
    value === 'savedSearch.matched' ||
    value === 'counter.threshold' ||
    value === 'rule.chained'
  );
}

export interface MailboxSchedule {
  inactivity?: { days: number; tag?: string; allTagged?: true };
  failuresOnly?: true;
  retireAfterDays?: number;
  utcMonthDay?: number;
  addressId: string;
  utcTime: string;
  utcWeekday?: number;
}

export const ORDERABLE_MAILBOX_EFFECTS = [
  'addressTag',
  'inboxProfile',
  'workspaceNote',
  'activityText',
  'toastText',
  'notification',
  'label',
  'copy',
  'site',
  'archive',
  'message',
  'workflow',
  'forward',
  'export',
  'search',
  'summary',
  'backup',
  'cleanup',
  'binCleanup',
] as const;
export type OrderableMailboxEffect = (typeof ORDERABLE_MAILBOX_EFFECTS)[number];

export type WeeklyMailboxDigest = { utcWeekday: number; utcTime: string };

export interface DeferredRuleActions {
  additionalLabels?: string[];
  inboxProfile?: { nickname?: string; pinned?: boolean; addressLabel?: AddressLabel };
  workspaceNote?: { host: string; template: string };
  activityText?: string;
  toastText?: string;
  toastMode?: 'warning';
  effectOrder?: OrderableMailboxEffect[];
  stopOnError?: true;
  disableAfterRun?: true;
  snoozeAfterMinutes?: number;
  nextRuleId?: string;
  scheduledReport?: true;
  scheduledBackup?: true;
  scheduledCleanup?: number;
  scheduledPromoCleanup?: number;
  scheduledBinCleanup?: number;
  scheduledSummary?: true;
  messageState?: 'archive' | 'delete';
  readState?: 'read' | 'unread';
  starred?: 'star' | 'unstar';
  digestMinutes?: number;
  digestWeekly?: WeeklyMailboxDigest;
  exportFolder?: string;
  openSavedSearchId?: string;
  openVerificationSite?: string;
  actionGuards?: MailboxActionGuards;
}

export const GUARDED_MAILBOX_ACTIONS = [
  'workspaceNote',
  'activityText',
  'toastText',
  'label',
  'autoArchiveDays',
  'notificationMode',
  'autoCopyOtp',
  'openVerificationSite',
  'forwardTo',
  'verificationCleanup',
  'addressTag',
  'inboxProfile',
  'workflowId',
  'disableAfterRun',
  'snoozeAfterMinutes',
  'nextRuleId',
  'scheduledReport',
  'scheduledSummary',
  'scheduledBackup',
  'scheduledCleanup',
  'messageState',
  'readState',
  'starred',
  'digestMinutes',
  'exportFolder',
  'openSavedSearchId',
] as const;
export type GuardedMailboxAction = (typeof GUARDED_MAILBOX_ACTIONS)[number];
export type MailboxActionGuards = Partial<
  Record<GuardedMailboxAction, { if?: MailboxConditionGroup; unless?: MailboxConditionGroup }>
>;

export function validMailboxActionGuards(value: unknown): value is MailboxActionGuards {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([action, guard]) =>
      GUARDED_MAILBOX_ACTIONS.some((key) => key === action) &&
      guard &&
      typeof guard === 'object' &&
      !Array.isArray(guard) &&
      Object.keys(guard).every((key) => key === 'if' || key === 'unless') &&
      (guard.if !== undefined || guard.unless !== undefined) &&
      (guard.if === undefined || validMailboxConditionTree(guard.if)) &&
      (guard.unless === undefined || validMailboxConditionTree(guard.unless))
  );
}

export function hasQueuedDeliveryActions(rule: DeferredRuleActions): boolean {
  return Boolean(
    rule.digestMinutes || rule.digestWeekly || rule.exportFolder || rule.openSavedSearchId
  );
}

export function hasQueuedRecordActions(rule: DeferredRuleActions): boolean {
  return Boolean(rule.workspaceNote || rule.activityText || rule.toastText);
}

function validExportFolder(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    /^[a-zA-Z0-9_-]{1,48}$/.test(value) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(value)
  );
}

export function hasScheduledEffects(rule: DeferredRuleActions): boolean {
  return Boolean(
    rule.scheduledBackup ||
      rule.scheduledCleanup ||
      rule.scheduledPromoCleanup ||
      rule.scheduledBinCleanup ||
      rule.scheduledSummary
  );
}

export function isUnconditionalScheduledCleanup(rule: {
  trigger?: unknown;
  scheduledCleanup?: unknown;
  scheduledPromoCleanup?: unknown;
  contains?: unknown;
  conditions?: unknown;
  conditionTree?: unknown;
  messageType?: unknown;
  senderAllowlist?: unknown;
  actionGuards?: MailboxActionGuards;
}): boolean {
  return (
    rule.trigger === 'schedule.cron' &&
    Boolean(rule.scheduledCleanup || rule.scheduledPromoCleanup) &&
    typeof rule.contains === 'string' &&
    !rule.contains.trim() &&
    !rule.conditionTree &&
    !rule.messageType &&
    (rule.conditions === undefined ||
      (Array.isArray(rule.conditions) && !rule.conditions.length)) &&
    (rule.senderAllowlist === undefined ||
      (Array.isArray(rule.senderAllowlist) && !rule.senderAllowlist.length)) &&
    !rule.actionGuards?.scheduledCleanup
  );
}

export function hasMessageStateActions(rule: DeferredRuleActions): boolean {
  return Boolean(rule.messageState || rule.readState || rule.starred);
}

export function validAdditionalLabels(
  value: unknown,
  primary: unknown
): value is string[] | undefined {
  if (value === undefined) return true;
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 7 ||
    typeof primary !== 'string' ||
    !primary.trim()
  )
    return false;
  const names = new Set([primary.trim().toLowerCase()]);
  for (const label of value) {
    if (typeof label !== 'string' || !label.trim() || label.trim() !== label || label.length > 64)
      return false;
    const name = label.toLowerCase();
    if (names.has(name)) return false;
    names.add(name);
  }
  return true;
}

export function validDeferredRuleActions(rule: DeferredRuleActions): boolean {
  return (
    (rule.inboxProfile === undefined ||
      (!!rule.inboxProfile &&
        typeof rule.inboxProfile === 'object' &&
        Object.keys(rule.inboxProfile).every(
          (key) => key === 'nickname' || key === 'pinned' || key === 'addressLabel'
        ) &&
        (rule.inboxProfile.nickname !== undefined ||
          rule.inboxProfile.pinned !== undefined ||
          rule.inboxProfile.addressLabel !== undefined) &&
        (rule.inboxProfile.addressLabel === undefined ||
          validAddressLabel(rule.inboxProfile.addressLabel)) &&
        (rule.inboxProfile.nickname === undefined ||
          (typeof rule.inboxProfile.nickname === 'string' &&
            !!rule.inboxProfile.nickname.trim() &&
            rule.inboxProfile.nickname.length <= 80)) &&
        (rule.inboxProfile.pinned === undefined ||
          typeof rule.inboxProfile.pinned === 'boolean'))) &&
    (rule.workspaceNote === undefined ||
      (!!rule.workspaceNote &&
        Object.keys(rule.workspaceNote).length === 2 &&
        typeof rule.workspaceNote.host === 'string' &&
        normalizeRuleDomain(rule.workspaceNote.host) === rule.workspaceNote.host &&
        !rule.workspaceNote.host.startsWith('*.') &&
        validRuleText(rule.workspaceNote.template))) &&
    (rule.activityText === undefined || validRuleText(rule.activityText)) &&
    (rule.toastText === undefined || validRuleText(rule.toastText)) &&
    (rule.toastMode === undefined || (!!rule.toastText && rule.toastMode === 'warning')) &&
    (rule.digestMinutes === undefined || validWholeNumber(rule.digestMinutes, 1, 1440)) &&
    (rule.digestWeekly === undefined ||
      (rule.digestMinutes === undefined &&
        !!rule.digestWeekly &&
        validUtcTime(rule.digestWeekly.utcTime) &&
        validWholeNumber(rule.digestWeekly.utcWeekday, 0, 6) &&
        Object.keys(rule.digestWeekly).length === 2)) &&
    (rule.exportFolder === undefined || validExportFolder(rule.exportFolder)) &&
    (rule.openSavedSearchId === undefined ||
      (typeof rule.openSavedSearchId === 'string' &&
        rule.openSavedSearchId.trim().length > 0 &&
        rule.openSavedSearchId.length <= 128)) &&
    (rule.effectOrder === undefined ||
      (Array.isArray(rule.effectOrder) &&
        rule.effectOrder.length <= ORDERABLE_MAILBOX_EFFECTS.length &&
        Array.from(rule.effectOrder).every((kind) => ORDERABLE_MAILBOX_EFFECTS.includes(kind)) &&
        new Set(rule.effectOrder).size === rule.effectOrder.length)) &&
    (rule.stopOnError === undefined || rule.stopOnError === true) &&
    (rule.actionGuards === undefined || validMailboxActionGuards(rule.actionGuards)) &&
    (rule.scheduledReport === undefined || rule.scheduledReport === true) &&
    (rule.scheduledBackup === undefined || rule.scheduledBackup === true) &&
    (rule.scheduledSummary === undefined || rule.scheduledSummary === true) &&
    (rule.scheduledCleanup === undefined || validWholeNumber(rule.scheduledCleanup, 7, 365)) &&
    (rule.scheduledBinCleanup === undefined ||
      validWholeNumber(rule.scheduledBinCleanup, 1, 3650)) &&
    (rule.scheduledPromoCleanup === undefined ||
      validWholeNumber(rule.scheduledPromoCleanup, 1, 365)) &&
    (rule.messageState === undefined || ['archive', 'delete'].includes(rule.messageState)) &&
    (rule.readState === undefined || ['read', 'unread'].includes(rule.readState)) &&
    (rule.starred === undefined || ['star', 'unstar'].includes(rule.starred)) &&
    (rule.disableAfterRun === undefined || rule.disableAfterRun === true) &&
    (rule.snoozeAfterMinutes === undefined ||
      (!rule.disableAfterRun && validWholeNumber(rule.snoozeAfterMinutes, 1, 1440))) &&
    (rule.nextRuleId === undefined ||
      (typeof rule.nextRuleId === 'string' &&
        !!rule.nextRuleId.trim() &&
        rule.nextRuleId.length <= 128))
  );
}

function validRuleText(value: unknown): value is string {
  return (
    typeof value === 'string' && !!value.trim() && value.length <= 250 && !/[\r\n]/.test(value)
  );
}

export interface MailboxActiveWindow {
  tz?: 'local';
  days?: number[];
  startsOn?: string;
  endsOn?: string;
  from: string;
  until: string;
}

function validUtcTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validMailboxActiveWindow(value: unknown): value is MailboxActiveWindow {
  if (!value || typeof value !== 'object') return false;
  const { from, until, tz, days, startsOn, endsOn } = value as Partial<MailboxActiveWindow>;
  return (
    validUtcTime(from) &&
    validUtcTime(until) &&
    from !== until &&
    (tz === undefined || tz === 'local') &&
    (days === undefined ||
      (Array.isArray(days) &&
        days.length > 0 &&
        days.length <= 7 &&
        Array.from(days).every((day) => validWholeNumber(day, 0, 6)) &&
        new Set(days).size === days.length)) &&
    (startsOn === undefined || validUtcDate(startsOn)) &&
    (endsOn === undefined || validUtcDate(endsOn)) &&
    (!startsOn || !endsOn || startsOn <= endsOn)
  );
}

export function validAutomationQuietHours(
  value: unknown
): value is Pick<MailboxActiveWindow, 'from' | 'until'> {
  return (
    validMailboxActiveWindow(value) &&
    value.tz === undefined &&
    value.days === undefined &&
    value.startsOn === undefined &&
    value.endsOn === undefined
  );
}

export function validRuleTiming(
  value: unknown,
  allowDelay = false
): value is RuleTiming | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const timing = value as DeferredRuleTiming;
  return (
    Object.keys(value).every(
      (key) =>
        key === 'cooldownMinutes' ||
        key === 'maxPerHour' ||
        key === 'activeWindow' ||
        key === 'oncePerDay' ||
        key === 'onceScope' ||
        (allowDelay && key === 'delayMinutes')
    ) &&
    (timing.cooldownMinutes === undefined || validWholeNumber(timing.cooldownMinutes, 1, 1440)) &&
    (timing.maxPerHour === undefined || validWholeNumber(timing.maxPerHour, 1, 120)) &&
    (timing.oncePerDay === undefined || timing.oncePerDay === true) &&
    (timing.onceScope === undefined ||
      (!timing.oncePerDay && ['target-day', 'target', 'revision'].includes(timing.onceScope))) &&
    (timing.delayMinutes === undefined ||
      (allowDelay && validWholeNumber(timing.delayMinutes, 1, 10080))) &&
    (timing.activeWindow === undefined || validMailboxActiveWindow(timing.activeWindow))
  );
}

export function validMailboxSchedule(value: unknown): value is MailboxSchedule {
  if (!value || typeof value !== 'object') return false;
  const { addressId, utcTime, utcWeekday, utcMonthDay, inactivity, failuresOnly, retireAfterDays } =
    value as Partial<MailboxSchedule>;
  return (
    typeof addressId === 'string' &&
    (addressId.trim().length > 0 || inactivity?.allTagged === true) &&
    addressId.length <= 128 &&
    validUtcTime(utcTime) &&
    (failuresOnly === undefined || failuresOnly === true) &&
    (retireAfterDays === undefined || validWholeNumber(retireAfterDays, 1, 3650)) &&
    (utcWeekday === undefined || validWholeNumber(utcWeekday, 0, 6)) &&
    (utcMonthDay === undefined ||
      (utcWeekday === undefined && validWholeNumber(utcMonthDay, 1, 31))) &&
    (inactivity === undefined ||
      (!!inactivity &&
        validWholeNumber(inactivity.days, 1, 365) &&
        (inactivity.allTagged === undefined ||
          (inactivity.allTagged === true &&
            typeof inactivity.tag === 'string' &&
            !!inactivity.tag.trim())) &&
        (inactivity.tag === undefined ||
          (typeof inactivity.tag === 'string' &&
            !!inactivity.tag.trim() &&
            inactivity.tag.length <= 64))))
  );
}

function validWholeNumber(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
export function isReadStateTrigger(value: unknown): value is ReadStateTrigger {
  return value === 'mail.read' || value === 'mail.unread';
}
export type MailboxTextField = (typeof MAILBOX_TEXT_FIELDS)[number];
export const MAILBOX_MESSAGE_TYPES = ['otp', 'magicLink', 'coupon', 'attachment'] as const;
export type MailboxMessageType = (typeof MAILBOX_MESSAGE_TYPES)[number];

export const MAILBOX_TEXT_OPERATORS = [
  'contains',
  'equals',
  'startsWith',
  'endsWith',
  'glob',
  'regex',
  'exists',
  'missing',
  'notContains',
  'notEquals',
  'in',
  'notIn',
] as const;
export const mailboxOperatorNeedsText = (operator?: MailboxTextCondition['operator']) =>
  operator !== 'exists' && operator !== 'missing';
export interface MailboxTextCondition {
  field: MailboxTextField;
  text: string;
  operator?: (typeof MAILBOX_TEXT_OPERATORS)[number];
  exclude?: boolean;
}

export function validMailboxCondition(value: unknown): value is MailboxTextCondition {
  if (!value || typeof value !== 'object') return false;
  const condition = value as Partial<MailboxTextCondition>;
  return (
    MAILBOX_TEXT_FIELDS.some((field) => field === condition.field) &&
    typeof condition.text === 'string' &&
    (!mailboxOperatorNeedsText(condition.operator) || condition.text.trim().length > 0) &&
    (!['in', 'notIn'].includes(condition.operator ?? '') ||
      condition.text.split(',').some((part) => part.trim())) &&
    condition.text.length <= 200 &&
    (condition.operator === undefined || MAILBOX_TEXT_OPERATORS.includes(condition.operator)) &&
    (condition.operator !== 'regex' ||
      lookupRuleRegex(condition as MailboxTextCondition) !== null) &&
    (condition.exclude === undefined || typeof condition.exclude === 'boolean')
  );
}

export interface MailboxAgeCondition {
  kind: 'age';
  compare: 'atLeast' | 'atMost';
  minutes: number;
}
export interface MailboxCountCondition {
  kind: 'attachmentCount';
  compare: 'atLeast' | 'atMost' | 'equals' | 'between';
  count: number;
  maxCount?: number;
}
export interface MailboxDateCondition {
  kind: 'receivedDate';
  compare: 'before' | 'on' | 'after' | 'between' | 'today';
  date: string;
  untilDate?: string;
}
export interface MailboxMetricCondition {
  kind: 'metric';
  field: InboxMetric | MessageMetric;
  compare: NumericComparison;
  count: number;
  maxCount?: number;
  windowMinutes?: number;
  recordedMatches?: true;
}

export interface MailboxFactCondition {
  kind: 'fact';
  fact: MessageFact | 'duplicate' | 'notSpam';
}
export interface MailboxWorkspaceCondition {
  kind: 'workspaceStatus';
  status: WorkspaceChangeStatus;
}
export interface MailboxVerificationCondition {
  kind: 'verificationStatus';
  status: VerificationStatus;
}
export interface MailboxChangeCondition {
  kind: 'mailChange';
  change: MailContentChange | 'labelAdded' | 'labelRemoved';
  label?: string;
}
export type MailboxConditionNode =
  | MailboxTextCondition
  | MailboxAgeCondition
  | MailboxCountCondition
  | MailboxDateCondition
  | MailboxFactCondition
  | MailboxMetricCondition
  | MailboxWorkspaceCondition
  | MailboxVerificationCondition
  | MailboxChangeCondition
  | MailboxConditionGroup;
export interface MailboxConditionGroup {
  join: 'all' | 'any' | 'none';
  children: MailboxConditionNode[];
}

export const MAILBOX_GROUP_DEPTH = 3;
export const MAILBOX_TREE_NODES = 24;

export function isMailboxConditionGroup(node: MailboxConditionNode): node is MailboxConditionGroup {
  return 'children' in node;
}

export function isMailboxAgeCondition(node: MailboxConditionNode): node is MailboxAgeCondition {
  return 'kind' in node && node.kind === 'age';
}

function validUtcDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function validMailboxConditionTree(value: unknown): value is MailboxConditionGroup {
  let remaining = MAILBOX_TREE_NODES;
  function check(node: unknown, depth: number): boolean {
    if (--remaining < 0 || !node || typeof node !== 'object') return false;
    if ('children' in node) {
      const group = node as MailboxConditionGroup;
      return (
        depth < MAILBOX_GROUP_DEPTH &&
        ['all', 'any', 'none'].includes(group.join) &&
        Array.isArray(group.children) &&
        group.children.length > 0 &&
        group.children.length <= MAILBOX_TREE_NODES &&
        group.children.every((child) => check(child, depth + 1))
      );
    }
    if ('kind' in node) {
      const condition = node as
        | MailboxAgeCondition
        | MailboxCountCondition
        | MailboxDateCondition
        | MailboxMetricCondition
        | MailboxWorkspaceCondition
        | MailboxVerificationCondition
        | MailboxChangeCondition
        | MailboxFactCondition;
      switch (condition.kind) {
        case 'metric':
          return (
            ([...INBOX_METRICS, ...MESSAGE_METRICS] as readonly string[]).includes(
              condition.field
            ) &&
            NUMERIC_COMPARISONS.includes(condition.compare) &&
            (condition.windowMinutes === undefined ||
              (condition.field === 'senderMessagesHour' &&
                validWholeNumber(condition.windowMinutes, 1, 1440))) &&
            (condition.recordedMatches === undefined ||
              (condition.field === 'senderMessagesHour' && condition.recordedMatches === true)) &&
            validWholeNumber(condition.count, -1_000_000, 1_000_000) &&
            (condition.compare !== 'between' ||
              validWholeNumber(condition.maxCount, condition.count, 1_000_000))
          );
        case 'age':
          return (
            ['atLeast', 'atMost'].includes(condition.compare) &&
            validWholeNumber(condition.minutes, 0, 525_600)
          );
        case 'attachmentCount':
          return (
            ['atLeast', 'atMost', 'equals', 'between'].includes(condition.compare) &&
            validWholeNumber(condition.count, 0, 1000) &&
            (condition.compare !== 'between' ||
              validWholeNumber(condition.maxCount, condition.count, 1000))
          );
        case 'receivedDate':
          if (condition.compare === 'today')
            return condition.date === '' && condition.untilDate === undefined;
          return (
            ['before', 'on', 'after', 'between'].includes(condition.compare) &&
            validUtcDate(condition.date) &&
            (condition.compare !== 'between' ||
              (validUtcDate(condition.untilDate) && condition.untilDate >= condition.date))
          );
        case 'fact':
          return (
            condition.fact === 'duplicate' ||
            condition.fact === 'notSpam' ||
            MESSAGE_FACTS.includes(condition.fact)
          );
        case 'workspaceStatus':
          return WORKSPACE_CHANGE_STATUSES.includes(condition.status);
        case 'verificationStatus':
          return VERIFICATION_STATUSES.includes(condition.status);
        case 'mailChange':
          return condition.change === 'labelAdded' || condition.change === 'labelRemoved'
            ? typeof condition.label === 'string' &&
                condition.label.trim().length > 0 &&
                condition.label.length <= 128
            : MAIL_CONTENT_CHANGES.includes(condition.change);
        default:
          return false;
      }
    }
    return validMailboxCondition(node);
  }
  return !!value && typeof value === 'object' && 'children' in value && check(value, 0);
}

/** Require some positive selector even when a nested exclusion is present. */
export function hasPositiveMailboxCondition(node: MailboxConditionNode): boolean {
  if (isMailboxConditionGroup(node))
    return node.join !== 'none' && node.children.some(hasPositiveMailboxCondition);
  return 'kind' in node || !node.exclude;
}

export function isUnconditionalReceiptChain(trigger: unknown, nextRuleId: unknown): boolean {
  return (
    (trigger === undefined || trigger === 'mail.received') &&
    typeof nextRuleId === 'string' &&
    !!nextRuleId.trim()
  );
}

export function mailboxConditionLeaves(
  node?: MailboxConditionNode
): Exclude<MailboxConditionNode, MailboxConditionGroup>[] {
  if (!node) return [];
  return isMailboxConditionGroup(node) ? node.children.flatMap(mailboxConditionLeaves) : [node];
}

export function isRecordedSenderCondition(node: MailboxConditionNode): boolean {
  return (
    'kind' in node &&
    node.kind === 'metric' &&
    node.field === 'senderMessagesHour' &&
    node.recordedMatches === true
  );
}

export function usesRecordedSenderMatches(rule: {
  conditionTree?: MailboxConditionGroup;
}): boolean {
  return (
    rule.conditionTree?.join === 'all' &&
    rule.conditionTree.children.some(isRecordedSenderCondition)
  );
}

export function withinRuleRegexBudget(rule: {
  conditions?: MailboxTextCondition[];
  conditionTree?: MailboxConditionGroup;
  actionGuards?: MailboxActionGuards;
}): boolean {
  return (
    [
      ...(rule.conditions ?? []),
      ...mailboxConditionLeaves(rule.conditionTree),
      ...Object.values(rule.actionGuards ?? {}).flatMap(({ if: onlyIf, unless }) => [
        ...mailboxConditionLeaves(onlyIf),
        ...mailboxConditionLeaves(unless),
      ]),
    ].filter((node) => 'operator' in node && node.operator === 'regex').length <= 2
  );
}

export function validArchiveDays(days: unknown): boolean {
  return (
    days === undefined ||
    days === null ||
    (typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 365)
  );
}

export function hasMailboxRuleAction(
  rule: MailboxNotificationOptions &
    DeferredRuleActions & {
      label?: string;
      autoArchiveDays?: number | null;
      workflowId?: string;
      addressTag?: string;
      addressTagOperation?: 'remove';
      silenceNotifications?: boolean;
      autoCopyOtp?: boolean;
      forwardTo?: string;
      forwardTemplate?: string;
      verificationCleanup?: 'message' | 'mailbox' | 'keep';
    }
): boolean {
  return !!(
    rule.label?.trim() ||
    rule.workspaceNote ||
    rule.activityText ||
    rule.toastText ||
    rule.workflowId ||
    rule.addressTag?.trim() ||
    rule.inboxProfile ||
    rule.disableAfterRun ||
    rule.snoozeAfterMinutes ||
    rule.nextRuleId ||
    rule.scheduledReport ||
    hasScheduledEffects(rule) ||
    hasMessageStateActions(rule) ||
    hasQueuedDeliveryActions(rule) ||
    rule.autoArchiveDays ||
    hasNotificationRuleAction(rule) ||
    rule.autoCopyOtp ||
    rule.openVerificationSite ||
    rule.verificationCleanup ||
    rule.forwardTo?.trim()
  );
}

const SITE_IDENTITY_FIELDS = ['firstNames', 'lastNames', 'username'] as const;
export type SiteIdentityOverrides = Partial<Record<(typeof SITE_IDENTITY_FIELDS)[number], string>>;

export function validSiteIdentityOverrides(
  value: unknown
): value is SiteIdentityOverrides | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.every(
      ([key, text]) =>
        SITE_IDENTITY_FIELDS.some((field) => field === key) &&
        typeof text === 'string' &&
        text.trim().length > 0 &&
        text.length <= 100 &&
        !/[\r\n]/.test(text)
    )
  );
}

export function hasSiteRuleAction(rule: {
  workflowId?: string;
  blocklist?: 'add' | 'remove';
  identityId?: string | null;
  providerId?: string | null;
  autoArchiveDays?: number | null;
  otpAutofill?: 'off' | 'off-checkout';
  autofill?: 'off';
  formScanning?: 'off';
  identityOverrides?: SiteIdentityOverrides;
  notifications?: 'notify' | 'silence';
  addressReuse?: 'replay' | 'generate';
  manualSubmitAfterLogin?: true;
}): boolean {
  return !!(
    rule.workflowId ||
    rule.blocklist ||
    rule.identityId ||
    rule.providerId ||
    rule.autoArchiveDays ||
    rule.otpAutofill ||
    rule.autofill ||
    rule.formScanning ||
    rule.identityOverrides ||
    rule.notifications ||
    rule.addressReuse ||
    rule.manualSubmitAfterLogin
  );
}

/** Domain patterns only; URL paths, ports and arbitrary wildcard placement are rejected. */
export function normalizeRuleDomain(pattern: string): string | null {
  const raw = pattern.trim().toLowerCase();
  const wildcard = raw.startsWith('*.');
  const host = wildcard ? raw.slice(2) : raw;
  if (!host || /[\s/@:*?#\\]/.test(host)) return null;
  try {
    const normalized = normalizeDomain(new URL(`https://${host}`).hostname).replace(/\.$/, '');
    if (
      !normalized.includes('.') ||
      isPublicSuffix(normalized) ||
      !normalized.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
    ) {
      return null;
    }
    return wildcard ? `*.${normalized}` : normalized;
  } catch {
    return null;
  }
}

export function verificationSiteUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 512 || !value.startsWith('https://')) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !url.port &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*$/.test(url.hostname)
      ? url
      : null;
  } catch {
    return null;
  }
}

export function validateMailboxRuleInput(
  rule: MailboxNotificationOptions &
    DeferredRuleActions & {
      contains: string;
      trigger?: MailboxRuleTrigger;
      readDelayMinutes?: number;
      label?: string;
      autoCopyOtp?: boolean;
      matchAnyTerm?: boolean;
      conditions?: MailboxTextCondition[];
      senderAllowlist?: string[];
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
      field?: string;
      labelOperation?: 'remove';
      replacesLabel?: string;
      autoArchiveDays?: number | null;
      forwardTo?: string;
      forwardTemplate?: string;
      verificationCleanup?: 'message' | 'mailbox' | 'keep';
    }
): RuleValidationCode | null {
  const recorded = mailboxConditionLeaves(rule.conditionTree).filter(isRecordedSenderCondition);
  if (
    !validDeferredRuleActions(rule) ||
    !validAdditionalLabels(rule.additionalLabels, rule.label) ||
    (recorded.length > 0 &&
      (recorded.length !== 1 ||
        !usesRecordedSenderMatches(rule) ||
        (rule.trigger !== undefined && rule.trigger !== 'mail.received'))) ||
    Object.values(rule.actionGuards ?? {}).some(({ if: onlyIf, unless }) =>
      [...mailboxConditionLeaves(onlyIf), ...mailboxConditionLeaves(unless)].some(
        isRecordedSenderCondition
      )
    ) ||
    (rule.openVerificationSite !== undefined &&
      ((rule.trigger !== undefined &&
        rule.trigger !== 'mail.received' &&
        rule.trigger !== 'otp.detected') ||
        !verificationSiteUrl(rule.openVerificationSite))) ||
    (rule.schedule?.inactivity !== undefined && !rule.scheduledSummary) ||
    (rule.schedule?.inactivity?.allTagged &&
      (rule.contains.trim() ||
        rule.messageType ||
        rule.conditionTree ||
        rule.conditions?.length ||
        rule.label ||
        rule.workflowId ||
        rule.addressTag ||
        rule.inboxProfile ||
        rule.disableAfterRun ||
        rule.snoozeAfterMinutes ||
        rule.nextRuleId ||
        rule.scheduledReport ||
        rule.scheduledBackup ||
        rule.scheduledCleanup ||
        rule.scheduledPromoCleanup ||
        rule.scheduledBinCleanup ||
        rule.schedule.retireAfterDays ||
        hasMessageStateActions(rule) ||
        hasQueuedDeliveryActions(rule) ||
        hasQueuedRecordActions(rule) ||
        rule.actionGuards?.scheduledSummary)) ||
    (rule.schedule?.failuresOnly && (!rule.scheduledReport || rule.schedule.inactivity)) ||
    (!isDeferredMailboxTrigger(rule.trigger) &&
      (rule.disableAfterRun ||
        rule.snoozeAfterMinutes ||
        (rule.nextRuleId && rule.trigger !== undefined && rule.trigger !== 'mail.received') ||
        (hasMessageStateActions(rule) &&
          (isReviewOnlyMailboxTrigger(rule.trigger) ||
            rule.messageState === 'delete' ||
            rule.readState)))) ||
    ((rule.scheduledReport || hasScheduledEffects(rule)) && rule.trigger !== 'schedule.cron') ||
    (rule.scheduledBinCleanup !== undefined &&
      (rule.contains.trim() ||
        rule.messageType ||
        rule.conditionTree ||
        rule.conditions?.length)) ||
    ((rule.trigger === 'mail.deleted' || isReviewOnlyMailboxTrigger(rule.trigger)) &&
      (rule.inboxProfile ||
        hasMessageStateActions(rule) ||
        hasQueuedDeliveryActions(rule) ||
        hasQueuedRecordActions(rule)))
  )
    return 'rule-invalid-match';
  if (
    rule.readDelayMinutes !== undefined &&
    (!isDeferredMailboxTrigger(rule.trigger) ||
      !Number.isInteger(rule.readDelayMinutes) ||
      rule.readDelayMinutes < 0 ||
      rule.readDelayMinutes > 1440)
  )
    return 'rule-invalid-match';
  if (
    rule.trigger !== undefined &&
    rule.trigger !== 'mail.received' &&
    !isReviewOnlyMailboxTrigger(rule.trigger) &&
    !isDeferredMailboxTrigger(rule.trigger)
  )
    return 'rule-invalid-match';
  if (
    (isDeferredMailboxTrigger(rule.trigger) || isReviewOnlyMailboxTrigger(rule.trigger)) &&
    ((!rule.label?.trim() &&
      !rule.workflowId &&
      !rule.addressTag?.trim() &&
      !rule.inboxProfile &&
      !rule.disableAfterRun &&
      !rule.snoozeAfterMinutes &&
      !rule.nextRuleId &&
      !rule.scheduledReport &&
      !hasScheduledEffects(rule) &&
      !hasMessageStateActions(rule) &&
      !hasQueuedDeliveryActions(rule) &&
      !hasQueuedRecordActions(rule) &&
      !(
        rule.trigger === 'otp.detected' &&
        (rule.openVerificationSite ||
          rule.autoCopyOtp ||
          rule.notificationMode === 'notify' ||
          rule.notificationMode === 'silence')
      ) &&
      !(rule.trigger === 'otp.copied' && rule.notificationMode === 'silence') &&
      !((rule.trigger === 'otp.copied' || rule.trigger === 'otp.filled') && rule.autoArchiveDays) &&
      !(rule.trigger === 'savedSearch.matched' && rule.forwardTo?.trim())) ||
      (rule.autoArchiveDays && rule.trigger !== 'otp.copied' && rule.trigger !== 'otp.filled') ||
      (rule.autoCopyOtp && rule.trigger !== 'otp.detected') ||
      (rule.forwardTo && rule.trigger !== 'savedSearch.matched') ||
      rule.verificationCleanup ||
      (hasNotificationRuleAction(rule) &&
        rule.trigger !== 'otp.detected' &&
        !(rule.trigger === 'otp.copied' && rule.notificationMode === 'silence')))
  )
    return 'rule-no-action';
  if (
    (isReviewOnlyMailboxTrigger(rule.trigger) &&
      (!rule.workflowId || rule.label || rule.addressTag)) ||
    (rule.trigger === 'savedSearch.matched'
      ? typeof rule.savedSearchId !== 'string' ||
        !rule.savedSearchId.trim() ||
        rule.savedSearchId.length > 128
      : rule.savedSearchId !== undefined) ||
    (rule.trigger === 'counter.threshold' || rule.trigger === 'activity.threshold'
      ? !validWholeNumber(rule.threshold, 2, 100)
      : rule.threshold !== undefined) ||
    (rule.trigger === 'activity.threshold'
      ? !isAutomationActivityType(rule.activityType)
      : rule.activityType !== undefined) ||
    ((rule.trigger === 'activity.threshold' || rule.trigger === 'address.deleted') &&
      (rule.contains.trim() ||
        rule.messageType ||
        rule.conditionTree ||
        rule.conditions?.length)) ||
    (rule.oncePer !== undefined &&
      (rule.trigger === undefined || rule.trigger === 'mail.received'
        ? rule.oncePer !== 'day'
        : !isDeferredMailboxTrigger(rule.trigger) ||
          !['message', 'inbox-day', 'sender-day', 'sender', 'inbox', 'day'].includes(
            rule.oncePer
          ))) ||
    (rule.trigger === 'schedule.cron'
      ? !validMailboxSchedule(rule.schedule)
      : rule.schedule !== undefined) ||
    !validRuleTiming({
      activeWindow: rule.activeWindow,
      cooldownMinutes: rule.cooldownMinutes,
      maxPerHour: rule.maxPerHour,
    }) ||
    (rule.trigger === 'mail.deleted' && rule.label?.trim() && rule.labelOperation !== 'remove') ||
    (rule.labelExpiryDays !== undefined &&
      (!isDeferredMailboxTrigger(rule.trigger) ||
        !rule.label?.trim() ||
        rule.labelOperation === 'remove' ||
        !validWholeNumber(rule.labelExpiryDays, 1, 365))) ||
    (rule.addressTag !== undefined &&
      (isReviewOnlyMailboxTrigger(rule.trigger) ||
        typeof rule.addressTag !== 'string' ||
        !rule.addressTag.trim() ||
        rule.addressTag.length > 64)) ||
    (rule.addressTagOperation !== undefined &&
      (!rule.addressTag || rule.addressTagOperation !== 'remove')) ||
    (rule.workflowId !== undefined &&
      (typeof rule.workflowId !== 'string' ||
        !rule.workflowId.trim() ||
        rule.workflowId.length > 128)) ||
    (rule.conditionTree !== undefined && !validMailboxConditionTree(rule.conditionTree)) ||
    (rule.conditionJoin !== undefined && rule.conditionJoin !== 'any') ||
    (rule.conditions !== undefined &&
      (!Array.isArray(rule.conditions) ||
        rule.conditions.length > 8 ||
        !rule.conditions.every(validMailboxCondition))) ||
    !withinRuleRegexBudget(rule) ||
    (!rule.contains.trim() &&
      !isUnconditionalReceiptChain(rule.trigger, rule.nextRuleId) &&
      !rule.schedule?.inactivity &&
      !rule.schedule?.failuresOnly &&
      !rule.scheduledBinCleanup &&
      !isUnconditionalScheduledCleanup(rule) &&
      !rule.messageType &&
      !rule.savedSearchId &&
      rule.trigger !== 'activity.threshold' &&
      rule.trigger !== 'address.deleted' &&
      !(rule.conditionTree && hasPositiveMailboxCondition(rule.conditionTree)) &&
      !rule.conditions?.some((condition) => !condition.exclude)) ||
    (rule.matchAnyTerm && !rule.contains.split(',').some((term) => term.trim())) ||
    rule.contains.length > 200 ||
    (rule.labelOperation !== undefined && rule.labelOperation !== 'remove') ||
    (rule.replacesLabel !== undefined &&
      (typeof rule.replacesLabel !== 'string' ||
        !rule.replacesLabel.trim() ||
        rule.replacesLabel.length > 64 ||
        !rule.label?.trim() ||
        rule.labelOperation === 'remove' ||
        rule.replacesLabel.trim().toLowerCase() === rule.label.trim().toLowerCase())) ||
    (rule.field !== undefined && !MAILBOX_TEXT_FIELDS.some((field) => field === rule.field)) ||
    (rule.messageType !== undefined &&
      !MAILBOX_MESSAGE_TYPES.some((type) => type === rule.messageType))
  ) {
    return 'rule-invalid-match';
  }
  if (
    !validArchiveDays(rule.autoArchiveDays) ||
    (rule.verificationCleanup === 'mailbox' && !rule.autoArchiveDays)
  )
    return 'rule-invalid-days';
  if (
    rule.verificationCleanup !== undefined &&
    !['message', 'mailbox', 'keep'].includes(rule.verificationCleanup)
  )
    return 'rule-invalid-match';
  if (
    (rule.notificationMode !== undefined &&
      !['inherit', 'notify', 'silence'].includes(rule.notificationMode)) ||
    (rule.notificationSound !== undefined &&
      !['inherit', 'silent'].includes(rule.notificationSound)) ||
    (rule.notificationGrouping !== undefined &&
      !['inherit', 'separate'].includes(rule.notificationGrouping))
  )
    return 'rule-invalid-match';
  if (rule.forwardTo && (!validateEmail(rule.forwardTo) || /[\r\n,;]/.test(rule.forwardTo))) {
    return 'rule-invalid-forward';
  }
  if (
    rule.forwardTemplate !== undefined &&
    (!rule.forwardTo ||
      typeof rule.forwardTemplate !== 'string' ||
      rule.forwardTemplate.length > 500)
  )
    return 'rule-invalid-forward';
  return null;
}

import { validAddressLabel } from '@/utils/address/address-label.js';
import type { AddressLabel } from '@/utils/types.js';
