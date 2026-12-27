import { browser } from 'wxt/browser';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import {
  type MailboxActiveWindow,
  validAutomationQuietHours,
} from '@/features/intelligence/rule-validation.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { RuleExecution } from './engine.js';
import { nextInMailboxWindow } from './mailbox-schedule.js';
import { mailboxExecution } from './rule-model.js';

export const QUIET_HOURS_KEY = 'automationQuietHours';
export const ONCE_KEY = 'automationOnceExecutions';
export const COUNTERS_KEY = 'automationThresholdCounters';
export const QUOTA_KEY = 'automationRuleQuota';
export const AUTOMATION_HOUR = 60 * 60_000;
export const AUTOMATION_RETENTION = 7 * 24 * AUTOMATION_HOUR;
export const MAX_EXECUTION_KEYS = 4096;

export async function automationDigest(value: unknown) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value))
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function onceNeedsSender(oncePer: MailboxRule['oncePer']): boolean {
  return oncePer === 'sender-day' || oncePer === 'sender';
}

export function onceExecutionIsCurrent(
  key: string,
  time: number,
  now: number,
  rules: MailboxRule[]
) {
  if (time > now - AUTOMATION_RETENTION) return true;
  try {
    const [id, revision, , window] = JSON.parse(key) as [string, number, unknown, unknown];
    return (
      window === null &&
      rules.some(
        (rule) =>
          rule.id === id &&
          rule.updatedAt === revision &&
          (rule.oncePer === 'sender' || rule.oncePer === 'inbox')
      )
    );
  } catch {
    return false;
  }
}

export async function onceExecutionKey(
  rule: MailboxRule,
  addressId: string,
  emailId: string,
  sender: string | null,
  now: number
) {
  return (
    rule.oncePer &&
    JSON.stringify([
      rule.id,
      rule.updatedAt,
      rule.oncePer === 'day' ? null : sender ? await automationDigest(sender) : addressId,
      rule.oncePer === 'message'
        ? emailId
        : rule.oncePer === 'sender' || rule.oncePer === 'inbox'
          ? null
          : Math.floor(now / (24 * AUTOMATION_HOUR)),
    ])
  );
}

export async function loadAutomationQuietHours(): Promise<MailboxActiveWindow | undefined> {
  const { [QUIET_HOURS_KEY]: value } = await browser.storage.local.get([QUIET_HOURS_KEY]);
  return validAutomationQuietHours(value) ? value : undefined;
}

export async function saveAutomationQuietHours(value?: MailboxActiveWindow): Promise<boolean> {
  if (value !== undefined && !validAutomationQuietHours(value)) return false;
  await writeWithRetry({ [QUIET_HOURS_KEY]: value ?? null });
  return true;
}

export async function isAutomationQuietNow(now = Date.now()): Promise<boolean> {
  const quiet = await loadAutomationQuietHours();
  return !!quiet && nextInMailboxWindow(quiet, now) === now;
}

export function deferredEligibleAt(
  now: number,
  active?: MailboxActiveWindow,
  quiet?: MailboxActiveWindow
): number {
  let candidate = now;
  // A quiet-hours delay can move the candidate outside the active window.
  for (let attempt = 0; attempt < 8; attempt++) {
    candidate = active ? nextInMailboxWindow(active, candidate) : candidate;
    if (!quiet || !Number.isFinite(candidate)) return candidate;
    const next = nextInMailboxWindow({ from: quiet.until, until: quiet.from }, candidate);
    if (next === candidate) return candidate;
    candidate = next;
  }
  return Infinity;
}

export function mailboxRuleTiming(
  rule: MailboxRule,
  now: number,
  eventTime: number,
  timestamps: number[],
  snoozedUntil: number | null | undefined,
  quietHours?: MailboxActiveWindow
) {
  return automationRuleTiming(
    mailboxExecution(rule),
    now,
    eventTime,
    timestamps,
    snoozedUntil,
    quietHours
  );
}

/** One timing decision for both immediately eligible and deferred work. */
export function automationRuleTiming(
  execution: Pick<
    RuleExecution,
    'activeWindow' | 'maxPerHour' | 'cooldownMinutes' | 'delayMinutes'
  >,
  now: number,
  eventTime: number,
  timestamps: number[],
  snoozedUntil: number | null | undefined,
  quietHours?: MailboxActiveWindow
) {
  const recent = timestamps.filter((time) => now - time < AUTOMATION_HOUR);
  const quotaUntil =
    execution.maxPerHour && recent.length >= execution.maxPerHour
      ? recent[recent.length - execution.maxPerHour] + AUTOMATION_HOUR
      : 0;
  const last = timestamps[timestamps.length - 1];
  const cooldownUntil =
    execution.cooldownMinutes && last !== undefined ? last + execution.cooldownMinutes * 60_000 : 0;
  const delayUntil = eventTime + (execution.delayMinutes ?? 0) * 60_000;
  const candidateAt = Math.max(quotaUntil, cooldownUntil, snoozedUntil ?? 0, delayUntil, now);
  const eligibleAt = deferredEligibleAt(candidateAt, execution.activeWindow, quietHours);
  return { eligibleAt, recent, delayUntil, quotaUntil, cooldownUntil, candidateAt };
}
