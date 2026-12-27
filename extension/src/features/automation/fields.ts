import { normalizeSubject } from '@/utils/email/email-threads.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import { toMs } from '@/utils/time/time.js';
import type { Address, Email } from '@/utils/types.js';
import { verificationLinks } from './incoming-mail.js';

export const INBOX_METRICS = [
  'ageDays',
  'expiresInDays',
  'messageCount',
  'unreadCount',
  'otpCount24h',
  'providerQuotaRemaining',
  'pollFailures30m',
  'lastMessageAgeDays',
  'autoRenewEnabled',
  'addressHasNote',
  'localHour',
  'localWeekday',
] as const;
export type InboxMetric = (typeof INBOX_METRICS)[number];
export const ADDRESS_EVENT_METRICS = {
  addressCount: 'address.created',
  batchCreated: 'batch.completed',
  batchRequested: 'batch.completed',
  pollMessageCount: 'poll.completed',
  pollDurationMs: 'poll.completed',
  tagsAdded: 'address.tagChanged',
  tagsRemoved: 'address.tagChanged',
} as const;
export type AddressEventMetric = keyof typeof ADDRESS_EVENT_METRICS;
export type AddressRuleMetric = InboxMetric | AddressEventMetric;
export const FORM_PAGE_TYPES = ['signup', 'login', 'checkout', 'unknown'] as const;
export type FormPageType = (typeof FORM_PAGE_TYPES)[number];
export const VERIFICATION_STATUSES = ['current', 'earlier', 'expired'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const WORKSPACE_CHANGE_STATUSES = ['prepared', 'confirmed', 'cancelled'] as const;
export type WorkspaceChangeStatus = (typeof WORKSPACE_CHANGE_STATUSES)[number];
export const MAIL_CONTENT_CHANGES = ['subject', 'sender', 'body', 'attachments'] as const;
export type MailContentChange = (typeof MAIL_CONTENT_CHANGES)[number];
export type MailEventChanges = {
  fields?: MailContentChange[];
  labels?: { added: string[]; removed: string[] };
};
export type AddressEventFacts = Partial<Record<AddressEventMetric, number>> & {
  formType?: FormPageType;
  identityId?: string;
  workspaceStatus?: WorkspaceChangeStatus;
  addedTags?: readonly string[];
  removedTags?: readonly string[];
};

export function isAddressEventMetric(field: AddressRuleMetric): field is AddressEventMetric {
  return Object.getOwnPropertyDescriptor(ADDRESS_EVENT_METRICS, field) !== undefined;
}
export const MESSAGE_METRICS = [
  'wordCount',
  'otpLength',
  'receivedHour',
  'receivedWeekday',
  'verificationMinutes',
  'verificationAgeMinutes',
  'offerExpiryMinutes',
  'dealDiscount',
  'serverExpiryMinutes',
  'threadSize',
  'senderMessagesHour',
] as const;
export type MessageMetric = (typeof MESSAGE_METRICS)[number];
export const NUMERIC_COMPARISONS = [
  'atLeast',
  'atMost',
  'greaterThan',
  'lessThan',
  'equals',
  'between',
] as const;
export type NumericComparison = (typeof NUMERIC_COMPARISONS)[number];
export type MetricValues = Partial<Record<InboxMetric, number>> & {
  threadSizes?: Map<string, number>;
};

export function messageThreadKey(message: Email): string | undefined {
  const sender = senderAddress(message.from);
  const subject = normalizeSubject(message.subject ?? '');
  return sender && subject ? JSON.stringify([sender, subject]) : undefined;
}
const DAY_MS = 86_400_000;
export const POLL_FAILURE_WINDOW_MS = 30 * 60_000;

export function recentProviderFailures(address: Address, now: number): number[] {
  return Array.isArray(address.providerPollFailures)
    ? address.providerPollFailures
        .filter((time) => time > now - POLL_FAILURE_WINDOW_MS && time <= now)
        .slice(-100)
    : [];
}

export function isAddressSnapshotMetric(field: InboxMetric): boolean {
  return (
    field === 'ageDays' ||
    field === 'expiresInDays' ||
    field === 'providerQuotaRemaining' ||
    field === 'pollFailures30m' ||
    field === 'autoRenewEnabled' ||
    field === 'addressHasNote' ||
    field === 'localHour' ||
    field === 'localWeekday'
  );
}

export function compareNumber(
  value: number | undefined,
  compare: NumericComparison,
  target: number,
  max?: number
): boolean | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  switch (compare) {
    case 'equals':
      return value === target;
    case 'atLeast':
      return value >= target;
    case 'atMost':
      return value <= target;
    case 'greaterThan':
      return value > target;
    case 'lessThan':
      return value < target;
    case 'between':
      return value >= target && max !== undefined && value <= max;
  }
}

export function inboxMetrics(
  address: Address,
  mail: readonly Email[] | undefined,
  isRead: (id: string, address: string) => boolean,
  now: number,
  includeThreadSizes = false
): MetricValues {
  const quota = address.providerQuota;
  const clock = new Date(now);
  const values: MetricValues = {
    providerQuotaRemaining:
      quota &&
      quota.observedAt <= now &&
      now - quota.observedAt < 5 * 60_000 &&
      Number.isSafeInteger(quota.remaining) &&
      quota.remaining >= 0
        ? quota.remaining
        : undefined,
    pollFailures30m: recentProviderFailures(address, now).length,
    autoRenewEnabled: address.autoExtend ? 1 : 0,
    addressHasNote: address.automationNote ? 1 : 0,
    localHour: clock.getHours(),
    localWeekday: clock.getDay(),
    ageDays:
      address.createdAt > 0 && address.createdAt <= now
        ? Math.floor((now - address.createdAt) / DAY_MS)
        : undefined,
    expiresInDays:
      address.expiresAt > 0 ? Math.ceil((address.expiresAt - now) / DAY_MS) : undefined,
  };
  if (!mail) return values;
  const unique = new Set<string>();
  let unread = 0;
  let otp = 0;
  let lastReceived = 0;
  const threadSizes = includeThreadSizes ? new Map<string, number>() : undefined;
  for (const email of mail) {
    const id = String(email.id);
    if (email.local_deleted || unique.has(id)) continue;
    unique.add(id);
    if (threadSizes) {
      const key = messageThreadKey(email);
      if (key) threadSizes.set(key, (threadSizes.get(key) ?? 0) + 1);
    }
    if (!isRead(id, address.address)) unread++;
    const received = toMs(email.received_at);
    if (received <= now) lastReceived = Math.max(lastReceived, received || 0);
    if (received > now - DAY_MS && received <= now && isRealOtp(email.otp)) otp++;
  }
  return {
    ...values,
    messageCount: unique.size,
    unreadCount: unread,
    otpCount24h: otp,
    ...(threadSizes ? { threadSizes } : {}),
    lastMessageAgeDays: lastReceived ? Math.floor((now - lastReceived) / DAY_MS) : undefined,
  };
}

export function messageMetric(
  message: Email,
  field: MessageMetric,
  now: number
): number | undefined {
  if (field === 'wordCount') {
    const body = message.body_plain ?? message.body;
    return typeof body === 'string' ? (body.match(/\S+/g) ?? []).length : undefined;
  }
  if (field === 'otpLength') return isRealOtp(message.otp) ? message.otp.length : undefined;
  if (field === 'dealDiscount')
    return message.dealSummary?.kind === 'percentage' ? message.dealSummary.max : undefined;
  if (field === 'offerExpiryMinutes') {
    const expiry = toMs(message.offerExpiresAt ?? 0);
    return Number.isFinite(expiry) && expiry > 0 ? Math.ceil((expiry - now) / 60_000) : undefined;
  }
  if (field === 'serverExpiryMinutes')
    return message.messageExpiresAt && message.messageExpiresAt > 0
      ? Math.ceil((toMs(message.messageExpiresAt) - now) / 60_000)
      : undefined;
  if (field === 'verificationMinutes') {
    const candidates = verificationLinks(message).map(({ expiresAt }) => expiresAt);
    if (isRealOtp(message.otp)) candidates.push(message.otpExpiresAt);
    const expires = candidates.reduce<number>((earliest, value) => {
      const at = toMs(value ?? 0);
      return Number.isFinite(at) && at > 0 ? Math.min(earliest, at) : earliest;
    }, Infinity);
    return Number.isFinite(expires) ? Math.ceil((expires - now) / 60_000) : undefined;
  }
  if (field === 'threadSize') return undefined;
  const received = toMs(message.received_at);
  if (!Number.isFinite(received) || received <= 0 || received > 8.64e15) return undefined;
  if (field === 'verificationAgeMinutes')
    return received <= now && (isRealOtp(message.otp) || verificationLinks(message).length > 0)
      ? Math.floor((now - received) / 60_000)
      : undefined;
  const date = new Date(received);
  return field === 'receivedHour' ? date.getUTCHours() : date.getUTCDay();
}
