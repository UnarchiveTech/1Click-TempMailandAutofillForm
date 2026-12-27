import { browser } from 'wxt/browser';
import { generateSingleEMLContent } from '@/features/address/inbox-export.js';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import {
  isPromotionalEmail,
  isProtectedFromPromoPurge,
  NOT_SPAM_SENDERS_KEY,
  readNotSpamSenders,
} from '@/features/address/promotional-email-detector.js';
import { notificationPreference } from '@/features/intelligence/notification-rule.js';
import {
  isDeferredMailboxTrigger,
  isUnconditionalScheduledCleanup,
  verificationSiteUrl,
} from '@/features/intelligence/rule-validation.js';
import { addActivityEvents } from '@/utils/activity/activity-tracker.js';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { cleanupEmail, parseMailCleanupSettings } from '@/utils/email/mail-cleanup.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { logError } from '@/utils/logger.js';
import { withAddressLock, withLock } from '@/utils/mutex.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import {
  normalizeVerificationPreferences,
  verificationExpiresAt,
} from '@/utils/otp/verification-policy.js';
import { parseStringList } from '@/utils/storage/rmw.js';
import {
  getArchivedEmailsForAddress,
  getEmailMaps,
  getRawAddresses,
  getStoredEmailsForAddress,
  parseNotificationSettings,
  resolveBagKey,
  setLogicalEmailMapsUnlockedForLockedCaller,
} from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { toMs } from '@/utils/time/time.js';
import type { Address, Email } from '@/utils/types.js';
import { AUTOMATION_EXECUTION_LOCK } from './action-budget.js';
import { orderedQueuedMailboxActions } from './action-format.js';
import { claimExecutionStep, type ExecutionCursor, ownsExecutionStep } from './execution-cursor.js';
import { automationDigest } from './execution-policy.js';
import { inboxMeetsInactivity } from './inbox-inactivity.js';
import { mailboxScheduleSlots } from './mailbox-schedule.js';
import { AUTOMATION_SEARCH_PARAM, loadAutomationSearches } from './saved-search.js';
import { renderActivityText, renderForwardTemplate } from './templates.js';

export const RULE_EFFECTS_KEY = 'automationRuleEffects';
export const RULE_EFFECT_LEASE_MS = 5 * 60_000;
export const MAX_RULE_EFFECTS = 4096;
export const RECEIPT_DELIVERY_ACTIONS = ['digest', 'export', 'search'] as const;
export type ReceiptDeliveryAction = (typeof RECEIPT_DELIVERY_ACTIONS)[number];
export type MailboxReceipt = {
  id: string;
  revision: number;
  delivery: ReceiptDeliveryAction[];
  chain?: true;
};
export const RULE_EFFECT_KINDS = [
  'summary',
  'backup',
  'cleanup',
  'binCleanup',
  'message',
  'digest',
  'export',
  'forward',
  'search',
  'site',
  'copy',
  'archive',
  'notification',
  'workspaceNote',
  'activityText',
  'toastText',
] as const;
const RECORD_EFFECTS = ['workspaceNote', 'activityText', 'toastText'] as const;
const OTP_EFFECTS = ['site', 'copy', 'archive', 'notification'] as const;
type RecordEffect = (typeof RECORD_EFFECTS)[number];
type RuleEffectKind = (typeof RULE_EFFECT_KINDS)[number];

export type RuleEffect = {
  id: string;
  kind: RuleEffectKind;
  sequence?: string;
  receiptLead?: true;
  attemptState?: 'claimed' | 'retry';
  cursor?: ExecutionCursor;
  ruleId: string;
  revision: number;
  addressId: string;
  address: string;
  addressCreatedAt?: number;
  time: number;
  retryAt?: number;
  attempts?: number;
  matched?: number;
  windowClosesAt?: number;
  emailId?: string;
  filterRevision?: string;
  contentRevision?: string;
  messageAt?: number;
  otpRevision?: string;
  dismissNotification?: true;
  messageState?: MailboxRule['messageState'];
  readState?: MailboxRule['readState'];
  starred?: MailboxRule['starred'];
};

export async function readRuleEffects(now = Date.now()): Promise<RuleEffect[]> {
  const { [RULE_EFFECTS_KEY]: value } = await browser.storage.local.get([RULE_EFFECTS_KEY]);
  return Array.isArray(value)
    ? value
        .filter(
          (item): item is RuleEffect =>
            item &&
            typeof item.id === 'string' &&
            RULE_EFFECT_KINDS.includes(item.kind) &&
            (item.sequence === undefined || typeof item.sequence === 'string') &&
            (item.attemptState === undefined ||
              ((item.attemptState === 'claimed' || item.attemptState === 'retry') &&
                Number.isFinite(item.retryAt) &&
                !!item.attempts)) &&
            (item.cursor === undefined ||
              (item.cursor &&
                typeof item.cursor.pending === 'string' &&
                item.attemptState === 'claimed')) &&
            typeof item.ruleId === 'string' &&
            Number.isFinite(item.revision) &&
            typeof item.addressId === 'string' &&
            typeof item.address === 'string' &&
            (item.addressCreatedAt === undefined || Number.isFinite(item.addressCreatedAt)) &&
            (item.otpRevision === undefined || typeof item.otpRevision === 'string') &&
            (item.dismissNotification === undefined ||
              (item.kind === 'notification' && item.dismissNotification === true)) &&
            Number.isFinite(item.time) &&
            (item.receiptLead === undefined ||
              (item.receiptLead === true &&
                ['export', 'search'].includes(item.kind) &&
                now - item.time < RULE_EFFECT_LEASE_MS)) &&
            item.time > 0 &&
            item.time <= now &&
            (item.windowClosesAt === undefined ||
              (item.kind === 'digest' &&
                Number.isFinite(item.windowClosesAt) &&
                item.windowClosesAt <= item.time + 7 * 86_400_000)) &&
            now - Math.max(item.time, item.windowClosesAt ?? 0) < 7 * 86_400_000 &&
            (item.retryAt === undefined || Number.isFinite(item.retryAt)) &&
            (item.matched === undefined ||
              (Number.isSafeInteger(item.matched) && item.matched >= 0)) &&
            (item.attempts === undefined ||
              (Number.isInteger(item.attempts) && item.attempts >= 0 && item.attempts <= 3)) &&
            (!['message', 'export', 'forward', ...RECORD_EFFECTS, ...OTP_EFFECTS].includes(
              item.kind
            ) ||
              typeof item.emailId === 'string') &&
            (!([...RECORD_EFFECTS, ...OTP_EFFECTS] as readonly string[]).includes(item.kind) ||
              Number.isFinite(item.messageAt))
        )
        .slice(0, MAX_RULE_EFFECTS)
    : [];
}

export function claimRuleEffect(job: RuleEffect, now: number): void {
  job.retryAt = now + RULE_EFFECT_LEASE_MS * 2 ** (job.attempts ?? 0);
  job.attempts = (job.attempts ?? 0) + 1;
  job.attemptState = 'claimed';
  job.cursor = claimExecutionStep({}, JSON.stringify([job.id, job.attempts, job.retryAt]));
}

export function ruleEffectCursor(job: RuleEffect): ExecutionCursor {
  return job.cursor ?? (job.attemptState === 'claimed' ? { pending: job.id } : {});
}

export function ownsRuleEffectClaim(current: RuleEffect, job: RuleEffect): boolean {
  const step = ruleEffectCursor(job).pending;
  return current.id === job.id && !!step && ownsExecutionStep(ruleEffectCursor(current), step);
}

export const CLOSED_DIGEST_WINDOWS_KEY = 'automationClosedDigestWindows';

export async function readClosedDigestWindows(now = Date.now()) {
  const raw = (await browser.storage.local.get(CLOSED_DIGEST_WINDOWS_KEY))[
    CLOSED_DIGEST_WINDOWS_KEY
  ];
  return new Map<string, number>(
    Array.isArray(raw)
      ? raw
          .filter(
            (entry) =>
              Array.isArray(entry) &&
              typeof entry[0] === 'string' &&
              Number.isFinite(entry[1]) &&
              entry[1] <= now &&
              now - entry[1] < 7 * 86_400_000
          )
          .slice(-MAX_RULE_EFFECTS)
      : []
  );
}

export async function closeDigestWindow(job: RuleEffect) {
  if (job.kind !== 'digest') return {};
  const now = Date.now();
  const closed = await readClosedDigestWindows(now);
  closed.set(job.id, now);
  return { [CLOSED_DIGEST_WINDOWS_KEY]: [...closed].slice(-MAX_RULE_EFFECTS) };
}

type ScheduledEffectKind = 'summary' | 'backup' | 'cleanup' | 'binCleanup';

/** Replaying a local state assignment is safe after a lost acknowledgement. */
export function canReplayInterruptedEffect(job: RuleEffect): boolean {
  return (
    job.kind === 'message' ||
    job.kind === 'cleanup' ||
    job.kind === 'binCleanup' ||
    job.dismissNotification === true
  );
}

export function pendingOrderedEffects(jobs: RuleEffect[]): RuleEffect[] {
  const sequences = new Set<string>();
  const heads = jobs.filter(({ sequence, receiptLead }) => {
    if (receiptLead) return false;
    if (sequence === undefined) return true;
    if (sequences.has(sequence)) return false;
    sequences.add(sequence);
    return true;
  });
  const retries = new Map<string, RuleEffect>();
  const keyOf = ({ ruleId, revision }: RuleEffect) => JSON.stringify([ruleId, revision]);
  for (const job of heads) {
    if (!job.attemptState) continue;
    const key = keyOf(job);
    const prior = retries.get(key);
    if (!prior || (job.retryAt ?? 0) < (prior.retryAt ?? 0)) retries.set(key, job);
  }
  return heads.filter((job) => {
    const retry = retries.get(keyOf(job));
    return !retry || retry === job;
  });
}

/** Lease an explicitly reordered delivery before executing its successors.
 * Receipt jobs are attempted once because a worker can lose the acknowledgement
 * after opening a tab or starting a download. The background retry runner leaves
 * the lease alone and it expires with the incoming receipt handoff. */
export async function runLeadingReceiptDelivery(
  kind: 'export' | 'search',
  rule: MailboxRule,
  inbox: Address,
  message: Email
): Promise<boolean> {
  return withLock('automation_rule_effect_runner_lock', async () => {
    const now = Date.now();
    const eventId = JSON.stringify([
      'receipt-prefix',
      String(message.id),
      String(message.received_at),
    ]);
    const job = planDeliveryEffects(rule, inbox, String(message.id), now, eventId, now).find(
      (effect) => effect.kind === kind
    );
    if (!job) return false;
    const id = JSON.stringify([eventId, kind, inbox.id, rule.id, rule.updatedAt]);
    const claimed = await withLock(AUTOMATION_EXECUTION_LOCK, async () => {
      const effects = await readRuleEffects(now);
      if (effects.some((entry) => entry.id === id)) return false;
      if (effects.length >= MAX_RULE_EFFECTS) throw new Error('automation-effect-queue-full');
      await writeWithRetry({ [RULE_EFFECTS_KEY]: [...effects, { ...job, id, receiptLead: true }] });
      return true;
    });
    return claimed && (await runDeliveryEffect({ ...job, id }, rule));
  });
}

export function scheduledEffectKinds(rule: MailboxRule): ScheduledEffectKind[] {
  const kinds: ScheduledEffectKind[] = [];
  if (rule.scheduledSummary) kinds.push('summary');
  if (rule.scheduledBackup) kinds.push('backup');
  if (rule.scheduledCleanup || rule.scheduledPromoCleanup) kinds.push('cleanup');
  if (rule.scheduledBinCleanup) kinds.push('binCleanup');
  return orderedQueuedMailboxActions(rule, kinds, (kind) => kind);
}

export function isDeliveryEffect(effect: RuleEffect): effect is RuleEffect & {
  kind: 'digest' | 'export' | 'search' | 'forward' | (typeof OTP_EFFECTS)[number] | RecordEffect;
} {
  return (
    effect.kind === 'digest' ||
    effect.kind === 'export' ||
    effect.kind === 'search' ||
    effect.kind === 'forward' ||
    effect.kind === 'site' ||
    effect.kind === 'copy' ||
    effect.kind === 'archive' ||
    effect.kind === 'notification' ||
    (RECORD_EFFECTS as readonly string[]).includes(effect.kind)
  );
}

export function planDeliveryEffects(
  rule: MailboxRule,
  inbox: Pick<Address, 'id' | 'address'> & Partial<Pick<Address, 'createdAt'>>,
  emailId: string,
  time: number,
  eventId: string,
  occurredAt: number,
  filterRevision?: string,
  contentRevision?: string,
  original?: Pick<Email, 'received_at' | 'local_automation_content' | 'local_automation_otp'>
): RuleEffect[] {
  const scope = [rule.id, rule.updatedAt, inbox.id];
  const base = {
    ruleId: rule.id,
    revision: rule.updatedAt,
    addressId: inbox.id,
    address: inbox.address,
    time,
  };
  const jobs: RuleEffect[] = [];
  if (rule.digestMinutes || rule.digestWeekly) {
    const length = (rule.digestMinutes ?? 0) * 60_000;
    const slots = rule.digestWeekly
      ? mailboxScheduleSlots(rule.digestWeekly, occurredAt)
      : {
          latest: Math.floor(occurredAt / length) * length,
          next: (Math.floor(occurredAt / length) + 1) * length,
        };
    jobs.push({
      ...base,
      id: JSON.stringify(['digest', ...scope, slots.latest]),
      kind: 'digest',
      retryAt: slots.next,
      windowClosesAt: slots.next,
      matched: 1,
    });
  }
  if (rule.trigger === 'savedSearch.matched' && rule.forwardTo && filterRevision && contentRevision)
    jobs.push({
      ...base,
      id: JSON.stringify(['forward', ...scope, eventId]),
      kind: 'forward',
      emailId,
      filterRevision,
      contentRevision,
    });
  if (rule.exportFolder)
    jobs.push({
      ...base,
      id: JSON.stringify(['export', ...scope, eventId]),
      kind: 'export',
      emailId,
    });
  if (rule.openSavedSearchId)
    jobs.push({
      ...base,
      id: JSON.stringify(['search', ...scope, rule.openSavedSearchId]),
      kind: 'search',
    });
  if (original && isDeferredMailboxTrigger(rule.trigger)) {
    const otpActions =
      rule.trigger === 'otp.detected'
        ? OTP_EFFECTS.filter((kind) =>
            kind === 'site'
              ? rule.openVerificationSite
              : kind === 'notification'
                ? notificationPreference(rule).mode === 'notify'
                : kind === 'copy' && rule.autoCopyOtp
          )
        : [
            ...((rule.trigger === 'otp.copied' || rule.trigger === 'otp.filled') &&
            rule.autoArchiveDays
              ? ['archive' as const]
              : []),
            ...(rule.trigger === 'otp.copied' && rule.notificationMode === 'silence'
              ? ['notification' as const]
              : []),
          ];
    for (const kind of otpActions) {
      jobs.push({
        ...base,
        id: JSON.stringify([kind, ...scope, eventId]),
        kind,
        emailId,
        messageAt: original.received_at,
        contentRevision: original.local_automation_content,
        otpRevision: original.local_automation_otp,
        ...(kind === 'notification' && rule.trigger === 'otp.copied'
          ? { dismissNotification: true }
          : {}),
        addressCreatedAt: inbox.createdAt,
      });
    }
    for (const kind of RECORD_EFFECTS) {
      if (rule[kind])
        jobs.push({
          ...base,
          id: JSON.stringify([kind, ...scope, eventId]),
          kind,
          emailId,
          messageAt: original.received_at,
          contentRevision: original.local_automation_content,
        });
    }
  }
  return jobs;
}

async function otpNotificationId(email: Email, inboxId: string): Promise<string> {
  const id = `email:${email.id}:${inboxId}`;
  return id.length <= 500
    ? id
    : `otp:${await automationDigest([inboxId, email.id, email.received_at, email.local_automation_otp])}`;
}

export async function runDeliveryEffect(effect: RuleEffect, rule: MailboxRule): Promise<boolean> {
  if (effect.kind === 'digest' && (rule.digestMinutes || rule.digestWeekly)) {
    return showRuleSummary(effect, rule.name, effect.matched ?? 0);
  } else if (effect.kind === 'search' && rule.openSavedSearchId) {
    const search = (await loadAutomationSearches()).find(({ id }) => id === rule.openSavedSearchId);
    if (!search) return false;
    const runtime = browser.runtime as unknown as { getURL(path: string): string };
    const url = new URL(runtime.getURL('/app.html'));
    url.searchParams.set(AUTOMATION_SEARCH_PARAM, search.id);
    const tabs = await browser.tabs.query({});
    if (tabs.some((tab) => tab.url === url.href)) return false;
    await browser.tabs.create({ url: url.href, active: false });
    return true;
  } else if (effect.emailId && isDeliveryEffect(effect)) {
    const inbox = (await getRawAddresses()).find(({ id }) => id === effect.addressId);
    if (
      !inbox ||
      inbox.address !== effect.address ||
      inbox.accountStatus === 'deleted' ||
      (effect.addressCreatedAt !== undefined && inbox.createdAt !== effect.addressCreatedAt)
    )
      return false;
    const kept = [
      ...(await getStoredEmailsForAddress(inbox.id)),
      ...(await getArchivedEmailsForAddress(inbox.id)),
    ];
    const email = kept.find((item) => String(item.id) === effect.emailId && !item.local_deleted);
    if (!email) return false;
    if (effect.dismissNotification) {
      if (
        rule.trigger !== 'otp.copied' ||
        rule.notificationMode !== 'silence' ||
        email.received_at !== effect.messageAt ||
        email.local_automation_content !== effect.contentRevision ||
        email.local_automation_otp !== effect.otpRevision ||
        !isRealOtp(email.otp) ||
        !browser.notifications?.clear
      )
        return false;
      const { hasUsedOtp } = await import('./read-journal.js');
      if (!(await hasUsedOtp(inbox.id, email, 'otp.copied'))) return false;
      return browser.notifications.clear(await otpNotificationId(email, inbox.id));
    }
    if (effect.kind === 'archive') {
      if (
        (rule.trigger !== 'otp.copied' && rule.trigger !== 'otp.filled') ||
        !rule.autoArchiveDays ||
        email.received_at !== effect.messageAt ||
        email.local_automation_content !== effect.contentRevision ||
        email.local_automation_otp !== effect.otpRevision ||
        !isRealOtp(email.otp)
      )
        return false;
      const { archiveRuleSignature, scheduleAddressArchiveInDays } = await import(
        '@/features/intelligence/site-rules.js'
      );
      const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
      return withAddressLock(() =>
        withLock('mailbox_rules_lock', async () => {
          const target = (await getRawAddresses()).find(({ id }) => id === inbox.id);
          if (
            !target ||
            target.address !== inbox.address ||
            target.createdAt !== inbox.createdAt ||
            (target.accountStatus !== undefined && target.accountStatus !== 'active')
          )
            return false;
          const current = (await loadMailboxRules()).find(
            ({ id, enabled, updatedAt }) =>
              enabled && id === rule.id && updatedAt === rule.updatedAt
          );
          if (!current?.autoArchiveDays) return false;
          return (
            (await scheduleAddressArchiveInDays(
              inbox.id,
              current.autoArchiveDays,
              {
                ruleId: rule.id,
                ruleKind: 'mailbox',
                ruleSignature: archiveRuleSignature(current, 'mailbox'),
                domain: inbox.address,
              },
              { preserveFirstDeadline: true }
            )) !== null
          );
        })
      );
    }
    if (effect.kind === 'site' || effect.kind === 'copy' || effect.kind === 'notification') {
      if (
        rule.trigger !== 'otp.detected' ||
        email.received_at !== effect.messageAt ||
        email.local_automation_content !== effect.contentRevision ||
        email.local_automation_otp !== effect.otpRevision ||
        !isRealOtp(email.otp)
      )
        return false;
      const { verificationPreferences } =
        await browser.storage.local.get('verificationPreferences');
      const { maxAgeMinutes } = normalizeVerificationPreferences(verificationPreferences);
      const now = Date.now();
      if (
        maxAgeMinutes <= 0 ||
        verificationExpiresAt(email.received_at, email.otpExpiresAt, maxAgeMinutes, now) <= now
      )
        return false;
      if (effect.kind === 'notification') {
        const preference = notificationPreference(rule);
        const { notificationSettings } = await browser.storage.local.get('notificationSettings');
        const settings = parseNotificationSettings(notificationSettings);
        if (preference.mode !== 'notify' || !settings.enabled || !browser.notifications?.create)
          return false;
        const { hasUsedOtp } = await import('./read-journal.js');
        if (await hasUsedOtp(inbox.id, email)) return false;
        const { providerQuotaSilencesMail } = await import('./quota-protection.js');
        if (await providerQuotaSilencesMail(inbox.id)) return false;
        const id = await otpNotificationId(email, inbox.id);
        const visible = await browser.notifications.getAll?.().catch(() => undefined);
        if (visible && Object.getOwnPropertyDescriptor(visible, id)) return false;
        await browser.notifications.create(id, {
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: tSync('automation.ruleTriggerOtpDetected'),
          message: tSync('notifications.newEmailTitle', { address: inbox.address }),
          contextMessage: tSync('notifications.clickToViewEmail'),
          silent: preference.silent || !settings.soundEnabled,
        });
        return true;
      }
      const url = verificationSiteUrl(rule.openVerificationSite);
      if (rule.openVerificationSite) {
        if (!url) return false;
        const { hasPendingVerificationSite } = await import(
          '@/features/intelligence/signup-attempts.js'
        );
        if (!(await hasPendingVerificationSite(email, inbox.address, url.hostname))) return false;
      }
      if (effect.kind === 'site') {
        if (!url || (await browser.tabs.query({})).some((tab) => tab.url === url.href))
          return false;
        await browser.tabs.create({ url: url.href });
        return true;
      }
      if (!rule.autoCopyOtp) return false;
      const { copyToClipboardFromBackground } = await import('@/utils/clipboard/clipboard.js');
      if (!(await copyToClipboardFromBackground(email.otp)))
        throw new Error('automation-clipboard-failed');
      await import('./read-journal.js')
        .then(({ queueOtpUse }) => queueOtpUse(email, inbox.address, 'otp.copied'))
        .catch((error) => logError('Could not record successful rule OTP copy', error));
      return true;
    }
    if ((RECORD_EFFECTS as readonly string[]).includes(effect.kind)) {
      if (
        email.received_at !== effect.messageAt ||
        email.local_automation_content !== effect.contentRevision
      )
        return false;
      switch (effect.kind) {
        case 'workspaceNote': {
          if (!rule.workspaceNote) return false;
          const text = renderForwardTemplate(rule.workspaceNote.template, email)
            .slice(0, 500)
            .trim();
          const { appendAccountNote } = await import('@/features/accounts/account-workspace.js');
          return !!text && (await appendAccountNote(rule.workspaceNote.host, text));
        }
        case 'activityText': {
          const text = rule.activityText && renderActivityText(rule.activityText, email);
          if (!text) return false;
          await addActivityEvents([
            {
              type: 'automation_rule',
              data: {
                message: text,
                emailId: email.id,
                address: inbox.address,
                outcome: 'success',
              },
            },
          ]);
          return true;
        }
        case 'toastText': {
          const text = rule.toastText && renderActivityText(rule.toastText, email);
          return (
            !!text &&
            (await browser.runtime.sendMessage({
              type: 'automationToast',
              text,
              warning: rule.toastMode === 'warning',
            })) === true
          );
        }
      }
    }
    if (effect.kind === 'forward') {
      if (
        !rule.forwardTo ||
        rule.trigger !== 'savedSearch.matched' ||
        !effect.contentRevision ||
        email.local_automation_content !== effect.contentRevision
      )
        return false;
      const search = (await loadAutomationSearches()).find(({ id }) => id === rule.savedSearchId);
      if (!search || (await automationDigest(search.options)) !== effect.filterRevision)
        return false;
      const { buildForwardMailtoUrl } = await import('@/features/address/mailbox-rules.js');
      await browser.tabs.create({
        url: buildForwardMailtoUrl(email, rule.forwardTo, rule.forwardTemplate),
        active: false,
      });
      return true;
    }
    if (effect.kind !== 'export' || !rule.exportFolder) return false;
    const body = generateSingleEMLContent(inbox, email);
    const file = new TextEncoder().encode(body);
    const chunks: string[] = [];
    for (let offset = 0; offset < file.length; offset += 24_576)
      chunks.push(btoa(String.fromCharCode(...file.subarray(offset, offset + 24_576))));
    const encoded = chunks.join('');
    const key = await automationDigest(effect.id);
    await browser.downloads.download({
      url: `data:message/rfc822;base64,${encoded}`,
      filename: `1Click/${rule.exportFolder}/${key}.eml`,
      conflictAction: 'overwrite',
      saveAs: false,
    });
    return true;
  }
  return false;
}

/** The queue retains retry policy; the action dispatcher owns scope and action eligibility. */
export async function runQueuedMailboxAction(
  job: RuleEffect,
  rule: MailboxRule,
  applyLocalEffect: (job: RuleEffect, rule: MailboxRule) => Promise<boolean>
): Promise<boolean> {
  if (job.kind === 'message') return applyLocalEffect(job, rule);
  if (isDeliveryEffect(job)) return runDeliveryEffect(job, rule);
  if (
    rule.trigger !== 'schedule.cron' ||
    !rule.schedule ||
    (rule.schedule.addressId !== job.addressId &&
      !(job.kind === 'summary' && rule.schedule.inactivity?.allTagged))
  )
    return false;
  switch (job.kind) {
    case 'summary':
      if (!rule.scheduledSummary || (rule.actionGuards?.scheduledSummary && !job.matched))
        return false;
      if (rule.schedule.failuresOnly) {
        const { readRuleReports } = await import('./rule-controls.js');
        const report = (await readRuleReports()).find(
          ({ ruleId, slot }) => ruleId === job.ruleId && slot === job.time
        );
        if (!report?.ruleFailures?.length) return false;
        const { notificationSettings } = await browser.storage.local.get('notificationSettings');
        if (
          !parseNotificationSettings(notificationSettings).enabled ||
          !browser.notifications?.create
        )
          return false;
        await browser.notifications.create(job.id, {
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: tSync('automation.summaryTitle'),
          message: report.ruleFailures
            .slice(0, 3)
            .map(
              ({ name, failedActions }) =>
                `${name} · ${tSync('automation.runActionsFailed')} ${failedActions}`
            )
            .join('\n'),
        });
        return true;
      }
      if (rule.schedule.inactivity) {
        const inbox = (await getRawAddresses()).find(
          (item) =>
            item.id === job.addressId &&
            item.address === job.address &&
            item.createdAt === job.addressCreatedAt
        );
        if (!inbox || !(await inboxMeetsInactivity(inbox, rule.schedule.inactivity))) return false;
        const { notificationSettings } = await browser.storage.local.get('notificationSettings');
        if (
          !parseNotificationSettings(notificationSettings).enabled ||
          !browser.notifications?.create
        )
          return false;
        await browser.notifications.create(job.id, {
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: tSync('automation.summaryTitle'),
          message: tSync('automation.inactiveInboxNotice', { address: inbox.address }),
        });
        return true;
      }
      return showRuleSummary(job, rule.name, job.matched ?? 0);
    case 'cleanup':
      return job.matched || isUnconditionalScheduledCleanup(rule)
        ? applyLocalEffect(job, rule)
        : false;
    case 'binCleanup':
      return rule.scheduledBinCleanup ? applyLocalEffect(job, rule) : false;
    case 'backup': {
      if (!job.matched || !rule.scheduledBackup) return false;
      const { runAutoWebDAVBackup } = await import('@/features/backup/webdav-sync.js');
      if (!(await runAutoWebDAVBackup()).success) throw new Error('automation-backup-failed');
      return true;
    }
    default:
      return false;
  }
}

/** Explicit inbox rules cannot shorten the account-wide Bin retention period. */
export function scheduledBinRetention(days: number, rawSettings: unknown) {
  const settings = parseMailCleanupSettings(rawSettings);
  if (!Number.isInteger(days) || days < 1 || days > 3650 || settings.binDays === 0)
    return undefined;
  return { ...settings, binDays: Math.max(days, settings.binDays) };
}

export function scheduledBinMessageIsEligible(
  email: Email,
  time: number,
  settings: ReturnType<typeof scheduledBinRetention>
) {
  return !!settings && !!email.local_deleted && cleanupEmail(email, null, settings, time) === null;
}

/** Caller holds the address and automation locks. */
export function scheduledCleanupMessageIsEligible(
  email: Email,
  archived: boolean,
  at: number,
  days: number | undefined,
  promotionalDays: number | undefined,
  protectedSenders: ReadonlySet<string>,
  stars: ReadonlySet<string>,
  mailboxAddress: string
): boolean {
  if (email.local_deleted) return false;
  // Starred mail is kept; bare ids are legacy stars.
  if (stars.has(email.id) || isEmailStarred(stars as Set<string>, email.id, mailboxAddress))
    return false;
  const archivedAt = toMs(email.local_archived_at || email.archived_at || email.received_at);
  if (
    days !== undefined &&
    (archived || email.local_archived) &&
    archivedAt > 0 &&
    archivedAt <= at - days * 86_400_000
  )
    return true;
  const received = toMs(email.received_at || email.stored_at || 0);
  return (
    promotionalDays !== undefined &&
    !archived &&
    !isProtectedFromPromoPurge(email, stars, mailboxAddress) &&
    received > 0 &&
    received <= at - promotionalDays * 86_400_000 &&
    !protectedSenders.has(senderAddress(email.from)) &&
    isPromotionalEmail(email)
  );
}

export async function cleanupScheduledInbox(
  effect: RuleEffect,
  days: number | undefined,
  acknowledge: () => Promise<Record<string, unknown>>,
  promotionalDays?: number,
  reviewPatch: (
    targets: { address: string; emails: Email[] }[]
  ) => Record<string, unknown> = () => ({})
): Promise<boolean> {
  const binOnly = effect.kind === 'binCleanup';
  if (days !== undefined && !binOnly && (!Number.isInteger(days) || days < 7 || days > 365))
    return false;
  return withLock('emails_storage_lock', async () => {
    const addresses = await getRawAddresses();
    if (
      !addresses.some(
        (row) =>
          row.id === effect.addressId &&
          row.address === effect.address &&
          (effect.addressCreatedAt === undefined || row.createdAt === effect.addressCreatedAt) &&
          row.accountStatus !== 'deleted'
      ) ||
      addresses.filter(({ address }) => address.toLowerCase() === effect.address.toLowerCase())
        .length !== 1
    )
      return false;
    const binSettings =
      binOnly && days !== undefined
        ? scheduledBinRetention(
            days,
            (await browser.storage.local.get('mailCleanupSettings')).mailCleanupSettings
          )
        : undefined;
    if (binOnly && !binSettings) return false;
    const { storedEmails, archivedEmails } = await getEmailMaps();
    const promotional = binOnly
      ? undefined
      : await browser.storage.local.get(['automationRules', 'starredEmails', NOT_SPAM_SENDERS_KEY]);
    const stars = new Set(parseStringList(promotional?.starredEmails));
    const promoSettings = promotional?.automationRules as
      | { autoDeletePromo24h?: unknown }
      | undefined;
    const promoEnabled =
      promoSettings?.autoDeletePromo24h === true &&
      Number.isInteger(promotionalDays) &&
      (promotionalDays ?? 0) >= 1 &&
      (promotionalDays ?? Infinity) <= 365;
    const protectedSenders = readNotSpamSenders(promotional?.[NOT_SPAM_SENDERS_KEY]);
    let changed = false;
    const purged: Email[] = [];
    for (const [map, archived] of [
      [storedEmails, false],
      [archivedEmails, true],
    ] as const) {
      const key = resolveBagKey(map, effect.address);
      const bag = map[key];
      if (!bag?.length) continue;
      const kept = bag.filter((email) => {
        if (binOnly) return !scheduledBinMessageIsEligible(email, effect.time, binSettings);
        return !scheduledCleanupMessageIsEligible(
          email,
          archived,
          effect.time,
          days,
          promoEnabled ? promotionalDays : undefined,
          protectedSenders,
          stars,
          effect.address
        );
      });
      if (bag.length === kept.length) continue;
      changed = true;
      purged.push(...bag.filter((email) => !kept.includes(email)));
      if (kept.length) map[key] = kept;
      else delete map[key];
    }
    if (changed)
      await setLogicalEmailMapsUnlockedForLockedCaller(storedEmails, archivedEmails, undefined, {
        ...(await acknowledge()),
        ...reviewPatch([{ address: effect.address, emails: purged }]),
      });
    return changed;
  });
}

export async function showRuleSummary(
  effect: RuleEffect,
  name: string,
  count: number
): Promise<boolean> {
  const { notificationSettings } = await browser.storage.local.get(['notificationSettings']);
  if (!parseNotificationSettings(notificationSettings).enabled || !browser.notifications?.create)
    return false;
  await browser.notifications.create(effect.id, {
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title: tSync('automation.summaryTitle'),
    message: tSync('automation.summaryMessage', { name, count }),
  });
  return true;
}
