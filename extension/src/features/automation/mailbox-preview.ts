import { browser } from 'wxt/browser';
import {
  applyMailboxRuleLabels,
  eligibleMailboxRuleLabels,
  explainMailboxActionMatch,
  explainMailboxMatch,
  loadMailboxRuleStats,
  type MailboxRule,
  matchingMailboxRules,
  needsThreadSizes,
  parseSenderAddress,
  readMailboxHistory,
  readMailboxVerificationStatuses,
  readMailboxWorkspaceStatus,
  rulePassesRecipientAllowlist,
  ruleUsesFirstContact,
} from '@/features/address/mailbox-rules.js';
import {
  NOT_SPAM_SENDERS_KEY,
  readNotSpamSenders,
} from '@/features/address/promotional-email-detector.js';
import type { MatchCheck } from '@/features/automation/match-conditions.js';
import {
  hasNotificationRuleAction,
  notificationPreference,
} from '@/features/intelligence/notification-rule.js';
import {
  isDeferredMailboxTrigger,
  isUnconditionalScheduledCleanup,
  usesRecordedSenderMatches,
} from '@/features/intelligence/rule-validation.js';
import {
  type ArchiveScheduleEntry,
  archiveScheduleSources,
  loadArchiveSchedule,
} from '@/features/intelligence/site-rules.js';
import { parseActivityEvents } from '@/utils/activity/activity-history.js';
import { addressTagsList } from '@/utils/address/address-tags.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { firstContactKeys } from '@/utils/email/first-contact.js';
import { exclusiveLabelGroups, resolveExclusiveLabels } from '@/utils/email/label-groups.js';
import { mailboxRuleLabels } from '@/utils/email/virtual-email-labels.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import {
  normalizeVerificationPreferences,
  verificationExpiresAt,
} from '@/utils/otp/verification-policy.js';
import { readMailboxBags } from '@/utils/storage/mailbox-record-storage.js';
import { parseBooleanRecord } from '@/utils/storage/rmw.js';
import {
  archivedEmailsByAddressKey,
  asEmailBag,
  createEmailReadChecker,
  getEmailLabelsMap,
  getEmailMaps,
  getRawAddresses,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';
import { readImmediateRuleTiming } from './action-budget.js';
import { ruleActionList } from './action-format.js';
import {
  scheduledBinMessageIsEligible,
  scheduledBinRetention,
  scheduledCleanupMessageIsEligible,
} from './effects.js';
import {
  AUTOMATION_HOUR,
  COUNTERS_KEY,
  loadAutomationQuietHours,
  MAX_EXECUTION_KEYS,
  mailboxRuleTiming,
  ONCE_KEY,
  onceExecutionIsCurrent,
  onceExecutionKey,
  onceNeedsSender,
  QUOTA_KEY,
} from './execution-policy.js';
import { inboxMetrics, type MailEventChanges } from './fields.js';
import { inboxMeetsInactivity } from './inbox-inactivity.js';
import { inboxProfileChange } from './inbox-profile.js';
import { verificationWarningExpiry } from './incoming-mail.js';
import {
  mailboxScheduleSlots,
  nextInMailboxWindow,
  scheduledMailboxTargets,
} from './mailbox-schedule.js';
import { type PreviewChange, previewAddressLabel } from './preview-changes.js';
import { readRuleControls, ruleIsStopped } from './rule-controls.js';
import { collectRuleFailures } from './rule-report.js';
import { loadAutomationSearches, matchesAutomationSearch } from './saved-search.js';
import { readSenderMatchHistory, senderMatchIdentity } from './sender-match-history.js';

export type PreviewStatus =
  | 'ready'
  | 'deferred'
  | 'timing'
  | 'closed'
  | 'stopped'
  | 'once'
  | 'capacity'
  | 'sender'
  | 'threshold'
  | 'unlinked'
  | 'priority'
  | 'unchanged';
export type PreviewLimit =
  'delay' | 'quota' | 'cooldown' | 'snooze' | 'window' | 'quiet' | 'schedule' | 'verification';
export type PreviewReceipt =
  | 'workspaceNote'
  | 'activityText'
  | 'toastText'
  | 'archive'
  | 'copy'
  | 'site'
  | 'forward'
  | 'notification'
  | 'quiet'
  | 'verification'
  | 'digest'
  | 'export'
  | 'search';
export type PreviewAction = {
  kind: string;
  outcome: 'ready' | 'deferred' | 'skipped' | 'review';
  eligibleAt?: number;
  checks?: MatchCheck[];
  changes?: PreviewChange[];
};

function configuredMailboxActions(rule: MailboxRule) {
  return ruleActionList('mailboxRules', rule).filter(({ kind, values }) =>
    kind === 'notificationMode'
      ? hasNotificationRuleAction(rule)
      : Object.values(values).some(Boolean)
  );
}

type PreviewRow = {
  subject: string;
  address: string;
  status: PreviewStatus;
  eligibleAt?: number;
  conflict?: string;
  labelDiff?: string[][];
  tagChange?: 'add' | 'remove';
  threshold?: { count: number; target: number };
  workflow?: boolean;
  limits?: PreviewLimit[];
  receipt?: PreviewReceipt[];
  actionKinds?: string[];
  maintenanceCount?: number;
  actions: PreviewAction[];
  archiveAt?: number;
  checks?: MatchCheck[];
};

type UnmatchedSample = Pick<PreviewRow, 'subject' | 'address' | 'checks'>;

function timestampsByKey(value: unknown): Map<string, number[]> {
  return new Map(
    Array.isArray(value)
      ? value.filter(
          (entry): entry is [string, number[]] =>
            Array.isArray(entry) &&
            typeof entry[0] === 'string' &&
            Array.isArray(entry[1]) &&
            entry[1].every(Number.isFinite)
        )
      : []
  );
}

/** Each row is a separate hypothetical event against the current stored state. */
export async function previewMailboxDraft(
  draft: MailboxRule,
  rules: MailboxRule[],
  now = Date.now(),
  sample?: MailEventChanges & {
    verificationSite?: string;
    verificationFormType?: import('./fields.js').FormPageType;
  }
) {
  const trigger = draft.trigger ?? 'mail.received';
  const configured = configuredMailboxActions(draft).filter(
    ({ kind }) => kind !== 'scheduledBinCleanup'
  );
  const deferred = isDeferredMailboxTrigger(trigger);
  const aggregate = trigger === 'address.deleted' || trigger === 'activity.threshold';
  const [addresses, maps, labels, snapshot, controls, quietHours, searches, archiveSchedule] =
    await Promise.all([
      getRawAddresses(),
      !aggregate && rules.some(ruleUsesFirstContact) ? getEmailMaps() : undefined,
      getEmailLabelsMap(),
      browser.storage.local.get([
        'readEmails',
        'starredEmails',
        'emailLabelCatalog',
        'verificationPreferences',
        ...(draft.scheduledBinCleanup ? ['mailCleanupSettings'] : []),
        ...(draft.scheduledPromoCleanup ? ['automationRules', NOT_SPAM_SENDERS_KEY] : []),
        ...(deferred ? [ONCE_KEY, QUOTA_KEY, COUNTERS_KEY] : []),
        ...(trigger === 'activity.threshold' ? ['activityEvents'] : []),
      ]),
      readRuleControls(),
      loadAutomationQuietHours(),
      trigger === 'savedSearch.matched' ? loadAutomationSearches() : [],
      draft.autoArchiveDays ? loadArchiveSchedule() : undefined,
    ]);
  const archives: Record<string, ArchiveScheduleEntry> = archiveSchedule ?? {};
  const stars = new Set(Array.isArray(snapshot.starredEmails) ? snapshot.starredEmails : []);
  const isRead = createEmailReadChecker(parseBooleanRecord(snapshot.readEmails));
  const groups = exclusiveLabelGroups(snapshot.emailLabelCatalog);
  const contacts = maps ? firstContactKeys(maps.storedEmails, maps.archivedEmails) : undefined;
  const search = searches.find(({ id }) => id === draft.savedSearchId);
  const control = controls.get(draft.id);
  const snooze = control?.revision === draft.updatedAt ? control.until : undefined;
  const stopped = ruleIsStopped(draft, controls);
  const activeRules = rules.filter((rule) => rule === draft || !ruleIsStopped(rule, controls));
  const workspaceStatus = await readMailboxWorkspaceStatus(activeRules, addresses);
  const verificationStatuses = await readMailboxVerificationStatuses(activeRules, now);
  const history = await readMailboxHistory(activeRules);
  const immediateTiming = !deferred ? await readImmediateRuleTiming(now) : undefined;
  const recordedHistory =
    trigger === 'mail.received' && activeRules.some(usesRecordedSenderMatches)
      ? await readSenderMatchHistory(now)
      : undefined;
  const quota = timestampsByKey(snapshot[QUOTA_KEY]);
  const counters = timestampsByKey(snapshot[COUNTERS_KEY]);
  const rawOnce = snapshot[ONCE_KEY];
  const once = new Set(
    Array.isArray(rawOnce)
      ? rawOnce.flatMap((entry) =>
          Array.isArray(entry) &&
          typeof entry[0] === 'string' &&
          typeof entry[1] === 'number' &&
          onceExecutionIsCurrent(entry[0], entry[1], now, rules)
            ? [entry[0]]
            : []
        )
      : []
  );
  const activity = parseActivityEvents(snapshot.activityEvents).filter(
    ({ timestamp }) => timestamp > now - AUTOMATION_HOUR
  );
  const verificationAge = normalizeVerificationPreferences(
    snapshot.verificationPreferences
  ).maxAgeMinutes;
  const eventTime = draft.schedule ? mailboxScheduleSlots(draft.schedule, now).next : now;
  const failures = draft.schedule?.failuresOnly
    ? await collectRuleFailures(rules, await loadMailboxRuleStats(), now)
    : undefined;
  const reportSuppressed = failures?.length === 0;
  const inboxes = addresses.filter(
    (inbox) =>
      inbox.accountStatus !== 'deleted' &&
      (!draft.schedule ||
        draft.schedule.inactivity?.allTagged ||
        inbox.id === draft.schedule.addressId)
  );
  const inactivity = draft.schedule?.inactivity;
  if (
    inactivity &&
    draft.scheduledSummary &&
    !draft.contains.trim() &&
    !draft.conditionTree &&
    !draft.conditions?.length &&
    !draft.messageType
  ) {
    const samples: PreviewRow[] = [];
    for (const inbox of inboxes) {
      if (!(await inboxMeetsInactivity(inbox, inactivity, eventTime))) continue;
      samples.push({
        subject: '',
        address: inbox.address,
        status: stopped ? 'stopped' : 'deferred',
        eligibleAt: stopped ? undefined : eventTime,
        limits: stopped ? [] : ['schedule'],
        actions: configured.map(({ kind }) => ({
          kind,
          outcome: !stopped && kind === 'scheduledSummary' ? 'deferred' : 'skipped',
        })),
      });
    }
    return {
      matches: samples.length,
      ready: 0,
      samples: samples.slice(0, 5),
      unmatched: [] as UnmatchedSample[],
      aggregate: true,
      missingSearch: false,
    };
  }
  const bags: Record<string, Email[]> =
    aggregate || !inboxes.length
      ? {}
      : await readMailboxBags(
          browser.storage.local,
          inboxes.flatMap(({ id }) => [
            storedEmailsByAddressKey(id),
            archivedEmailsByAddressKey(id),
          ])
        );
  const samples: PreviewRow[] = [];
  const unmatched: UnmatchedSample[] = [];
  let matches = 0;
  let ready = 0;
  const binSettings = draft.scheduledBinCleanup
    ? scheduledBinRetention(draft.scheduledBinCleanup, snapshot.mailCleanupSettings)
    : undefined;

  const includeThreadSizes = needsThreadSizes(activeRules);
  for (const inbox of inboxes) {
    const address = inbox.address;
    const active = asEmailBag(bags[storedEmailsByAddressKey(inbox.id)]);
    const archived = asEmailBag(bags[archivedEmailsByAddressKey(inbox.id)]);
    if (isUnconditionalScheduledCleanup(draft) && rulePassesRecipientAllowlist(draft, address)) {
      const { eligibleAt } = mailboxRuleTiming(
        draft,
        now,
        eventTime,
        quota.get(draft.id) ?? [],
        snooze ?? 0
      );
      const promoEnabled =
        (snapshot.automationRules as { autoDeletePromo24h?: boolean } | undefined)
          ?.autoDeletePromo24h === true;
      const protectedSenders = readNotSpamSenders(snapshot[NOT_SPAM_SENDERS_KEY]);
      const promoDays = promoEnabled ? draft.scheduledPromoCleanup : undefined;
      const maintenanceCount =
        active.filter((email) =>
          scheduledCleanupMessageIsEligible(
            email,
            false,
            eventTime,
            draft.scheduledCleanup,
            promoDays,
            protectedSenders,
            stars as Set<string>,
            address
          )
        ).length +
        archived.filter((email) =>
          scheduledCleanupMessageIsEligible(
            email,
            true,
            eventTime,
            draft.scheduledCleanup,
            promoDays,
            protectedSenders,
            stars as Set<string>,
            address
          )
        ).length;
      const applies = !stopped && Number.isFinite(eligibleAt) && maintenanceCount > 0;
      matches += maintenanceCount;
      samples.push({
        subject: '',
        address,
        maintenanceCount,
        eligibleAt: applies ? eligibleAt : undefined,
        status: stopped ? 'stopped' : applies ? 'deferred' : 'unchanged',
        limits: applies ? ['schedule'] : undefined,
        actions: [{ kind: 'scheduledCleanup', outcome: applies ? 'deferred' : 'skipped' }],
      });
    }
    if (
      draft.schedule &&
      draft.scheduledBinCleanup &&
      rulePassesRecipientAllowlist(draft, address)
    ) {
      const { eligibleAt } = mailboxRuleTiming(
        draft,
        now,
        eventTime,
        quota.get(draft.id) ?? [],
        snooze ?? 0
      );
      const maintenanceCount = [...active, ...archived].filter((email) =>
        scheduledBinMessageIsEligible(email, eventTime, binSettings)
      ).length;
      const applies =
        !stopped &&
        Number.isFinite(eligibleAt) &&
        maintenanceCount > 0 &&
        !draft.contains.trim() &&
        !draft.messageType &&
        !draft.conditionTree &&
        !draft.conditions?.length &&
        !draft.senderAllowlist?.length;
      matches += maintenanceCount;
      samples.push({
        subject: '',
        address,
        maintenanceCount,
        eligibleAt: applies ? eligibleAt : undefined,
        status: stopped ? 'stopped' : applies ? 'deferred' : 'unchanged',
        limits: applies ? ['schedule'] : undefined,
        actions: [{ kind: 'scheduledBinCleanup', outcome: applies ? 'deferred' : 'skipped' }],
      });
    }
    const metrics = inboxMetrics(inbox, [...active, ...archived], isRead, now, includeThreadSizes);
    const candidates = aggregate
      ? [undefined]
      : draft.schedule
        ? scheduledMailboxTargets(active, archived)
        : trigger === 'mail.archived'
          ? archived
          : trigger === 'mail.restored'
            ? active
            : [...active, ...archived];
    const seen = new Set<string>();
    const count =
      trigger === 'activity.threshold'
        ? activity.filter(
            (entry) =>
              entry.type === draft.activityType &&
              entry.data.address?.toLowerCase() === address.toLowerCase()
          ).length
        : (counters.get(JSON.stringify([draft.id, draft.updatedAt, inbox.id])) ?? []).filter(
            (time) => time > now - AUTOMATION_HOUR
          ).length;

    for (const item of candidates) {
      const id = String(item?.id ?? '');
      if (seen.has(id)) continue;
      seen.add(id);
      const unread =
        trigger === 'mail.read'
          ? false
          : trigger === 'mail.received' || trigger === 'mail.unread' || !isRead(id, address);
      const email: Email | undefined = item && { ...item, unread };
      const key = email ? emailLabelKeyForEmail(email, address) : '';
      const before = labels[key] ?? [];
      let candidateAt = eventTime;
      if (email) {
        if (
          trigger !== 'mail.purged' &&
          Boolean(email.local_deleted) !== (trigger === 'mail.deleted')
        )
          continue;
        if (
          trigger === 'savedSearch.matched' &&
          (!search ||
            !matchesAutomationSearch(email, address, unread, before, search.options, inbox))
        )
          continue;
        if (trigger.startsWith('otp.') && !isRealOtp(email.otp)) continue;
        if (
          trigger === 'verification.completed' &&
          !isRealOtp(email.otp) &&
          !email.magicLinks?.length
        )
          continue;
        if (
          trigger === 'verification.linkOpened' &&
          !email.magicLinks?.some(
            ({ url, expiresAt }) =>
              url.startsWith('https://') &&
              verificationExpiresAt(email.received_at, expiresAt, verificationAge, now) > now
          )
        )
          continue;
        if (trigger === 'verification.expiring') {
          const expiresAt = verificationWarningExpiry(email, verificationAge, now);
          if (expiresAt <= now) continue;
          candidateAt = Math.max(now, expiresAt - 120_000);
        }
      }
      const recipient =
        deferred || trigger === 'mail.purged' ? address : email?.original_inbox || address;
      const recordedIdentity =
        email && recordedHistory ? await senderMatchIdentity(email, inbox.id, now) : undefined;
      const ruleMessage = email && {
        ...email,
        ...history?.(email),
        recordedSenderMatches:
          recordedHistory && recordedIdentity
            ? (id: string, revision: number, minutes: number) =>
                recordedHistory.count(id, revision, recordedIdentity, minutes)
            : undefined,
        ruleLabels: mailboxRuleLabels(before, inbox),
        ruleStarred: isEmailStarred(stars, email.id, address),
        ruleWorkspaceStatus: workspaceStatus?.(email, address, inbox.id),
        ruleVerificationStatuses: verificationStatuses?.(email, address),
        ruleVerificationSite:
          trigger === 'otp.filled' ||
          trigger === 'otp.copied' ||
          trigger === 'verification.linkOpened' ||
          trigger === 'verification.completed'
            ? sample?.verificationSite
            : undefined,
        ruleVerificationFormType:
          trigger === 'otp.filled' && sample?.verificationFormType !== 'unknown'
            ? sample?.verificationFormType
            : undefined,
        ruleEventAt: candidateAt,
        ruleEventChanges:
          trigger === 'mail.updated'
            ? { fields: sample?.fields }
            : trigger === 'mail.labelChanged'
              ? { labels: sample?.labels }
              : undefined,
      };
      const firstContact = contacts?.has(key);
      if (
        ruleMessage
          ? !matchingMailboxRules(
              ruleMessage,
              [draft],
              recipient,
              trigger,
              firstContact,
              metrics
            ).next().value
          : !rulePassesRecipientAllowlist(draft, address)
      ) {
        if (ruleMessage && unmatched.length < 3) {
          const checks = explainMailboxMatch(draft, ruleMessage, recipient, firstContact, metrics);
          if (checks.length)
            unmatched.push({ subject: ruleMessage.subject ?? '', address, checks });
        }
        continue;
      }
      matches++;
      const competing = draft.schedule || trigger === 'rule.chained' ? [draft] : activeRules;
      const matching = ruleMessage
        ? [
            ...matchingMailboxRules(
              ruleMessage,
              competing,
              recipient,
              trigger,
              firstContact,
              metrics
            ),
          ]
        : competing
            .filter(
              (rule) =>
                rule.enabled &&
                rule.trigger === trigger &&
                rule.workflowId &&
                rulePassesRecipientAllowlist(rule, address) &&
                (trigger !== 'activity.threshold' ||
                  (rule.activityType === draft.activityType && rule.threshold === count + 1))
            )
            .slice(0, 1);
      const selected = matching.find((rule) => rule.id === draft.id);
      const conflict = selected ? undefined : matching[matching.length - 1]?.name;
      const threshold = draft.threshold ? { count, target: draft.threshold } : undefined;
      const sender = onceNeedsSender(draft.oncePer) ? parseSenderAddress(email?.from) : null;
      const onceKey =
        draft.oncePer && (await onceExecutionKey(draft, inbox.id, id, sender, candidateAt));
      const timing = deferred
        ? mailboxRuleTiming(draft, now, candidateAt, quota.get(draft.id) ?? [], snooze, quietHours)
        : undefined;
      const immediateEligibleAt =
        immediateTiming?.(draft.id, draft.updatedAt, {
          ...draft,
          oncePerDay: draft.oncePer === 'day' ? true : undefined,
        }) ?? now;
      const after = selected?.label
        ? resolveExclusiveLabels(
            before,
            applyMailboxRuleLabels(
              before,
              eligibleMailboxRuleLabels(selected, matching, groups),
              selected
            ),
            groups
          )
        : before;
      const tag = selected?.addressTag;
      const tagChange =
        tag &&
        matching.find((rule) => rule.addressTag?.toLowerCase() === tag.toLowerCase()) ===
          selected &&
        addressTagsList(inbox).some(({ name }) => name.toLowerCase() === tag.toLowerCase()) ===
          (draft.addressTagOperation === 'remove')
          ? draft.addressTagOperation === 'remove'
            ? 'remove'
            : 'add'
          : undefined;
      const workflow =
        !!selected?.workflowId && matching.find((rule) => rule.workflowId) === selected;
      const chain =
        !!selected?.nextRuleId &&
        rules.some(
          (rule) =>
            rule.enabled &&
            rule.id === draft.nextRuleId &&
            rule.id !== draft.id &&
            rule.trigger === 'rule.chained' &&
            !ruleIsStopped(rule, controls)
        );
      const receipt: PreviewReceipt[] = [];
      let archiveAt: number | undefined;
      let digestAt: number | undefined;
      if (email && selected) {
        if (trigger === 'savedSearch.matched' && selected.forwardTo) receipt.push('forward');
        if (selected.digestMinutes || selected.digestWeekly) {
          receipt.push('digest');
          if (selected.digestWeekly)
            digestAt = mailboxScheduleSlots(selected.digestWeekly, candidateAt).next;
          else if (selected.digestMinutes) {
            const length = selected.digestMinutes * 60_000;
            digestAt = (Math.floor(candidateAt / length) + 1) * length;
          }
        }
        if (selected.exportFolder) receipt.push('export');
        if (selected.openSavedSearchId) receipt.push('search');
      }
      if (email && selected) {
        if (
          selected.autoArchiveDays &&
          (trigger === 'mail.received' || trigger === 'otp.copied' || trigger === 'otp.filled') &&
          selected.verificationCleanup !== 'mailbox' &&
          inbox.accountStatus === 'active' &&
          !archiveScheduleSources(archives[inbox.id]).some(
            (source) => source.ruleId === selected.id && source.ruleKind === 'mailbox'
          )
        ) {
          receipt.push('archive');
          archiveAt = Math.min(
            eventTime + selected.autoArchiveDays * 24 * AUTOMATION_HOUR,
            archives[inbox.id]?.archiveAt ?? Infinity
          );
        }
        if (
          trigger === 'mail.received' &&
          selected.forwardTo &&
          matching.find((rule) => rule.forwardTo) === selected
        )
          receipt.push('forward');
        if (
          (trigger === 'mail.received' || trigger === 'otp.detected') &&
          (selected.autoCopyOtp || selected.openVerificationSite) &&
          isRealOtp(email.otp) &&
          verificationAge > 0 &&
          verificationExpiresAt(email.received_at, email.otpExpiresAt, verificationAge, now) > now
        ) {
          let trusted = true;
          if (selected.openVerificationSite) {
            const { verificationSiteUrl } = await import(
              '@/features/intelligence/rule-validation.js'
            );
            const url = verificationSiteUrl(selected.openVerificationSite);
            const { hasPendingVerificationSite } = await import(
              '@/features/intelligence/signup-attempts.js'
            );
            trusted =
              !!url && (await hasPendingVerificationSite(email, inbox.address, url.hostname));
            if (trusted) receipt.push('site');
          }
          if (trusted && selected.autoCopyOtp) receipt.push('copy');
        }
        if (trigger === 'mail.received' && selected.verificationCleanup && isRealOtp(email.otp))
          receipt.push('verification');
        if (trigger === 'mail.received' && hasNotificationRuleAction(selected)) {
          const preference = notificationPreference(selected);
          const firstMode = matching.find(
            (rule) => notificationPreference(rule).mode !== 'inherit'
          );
          if (preference.silent || preference.separate || firstMode === selected)
            receipt.push(
              quietHours && nextInMailboxWindow(quietHours, now) === now ? 'quiet' : 'notification'
            );
        }
        if (
          trigger === 'otp.copied' &&
          selected.notificationMode === 'silence' &&
          matching.find((rule) => rule.notificationMode === 'silence') === selected &&
          isRealOtp(email.otp)
        )
          receipt.push('notification');
        if (
          trigger === 'otp.detected' &&
          matching.find((rule) => notificationPreference(rule).mode !== 'inherit') === selected
        ) {
          const mode = notificationPreference(selected).mode;
          if (
            mode === 'silence' ||
            (mode === 'notify' &&
              isRealOtp(email.otp) &&
              verificationAge > 0 &&
              verificationExpiresAt(email.received_at, email.otpExpiresAt, verificationAge, now) >
                now &&
              !(await (await import('./read-journal.js')).hasUsedOtp(inbox.id, email)))
          )
            receipt.push('notification');
        }
      }
      if (selected?.workspaceNote) receipt.push('workspaceNote');
      if (selected?.activityText) receipt.push('activityText');
      if (selected?.toastText) receipt.push('toastText');
      const profile =
        selected?.inboxProfile && matching.find(({ inboxProfile }) => inboxProfile) === selected
          ? inboxProfileChange(inbox, selected.inboxProfile)
          : undefined;
      const starred = !!email && isEmailStarred(stars, email.id, address);
      const applies: Record<string, unknown> = {
        label: after !== before,
        addressTag: tagChange,
        inboxProfile: profile,
        workflowId: workflow,
        nextRuleId: chain,
        notificationMode: receipt.includes('notification') || receipt.includes('quiet'),
        openVerificationSite: receipt.includes('site'),
        autoCopyOtp: receipt.includes('copy'),
        forwardTo: receipt.includes('forward'),
        autoArchiveDays: receipt.includes('archive'),
        verificationCleanup: receipt.includes('verification'),
        digestMinutes: receipt.includes('digest'),
        exportFolder: receipt.includes('export'),
        openSavedSearchId: receipt.includes('search'),
        workspaceNote: selected?.workspaceNote,
        activityText: selected?.activityText,
        toastText: selected?.toastText,
        disableAfterRun: selected?.disableAfterRun,
        snoozeAfterMinutes: selected?.snoozeAfterMinutes,
        scheduledReport: selected?.scheduledReport && !reportSuppressed,
        scheduledSummary: selected?.scheduledSummary && !reportSuppressed,
        scheduledBackup: selected?.scheduledBackup,
        scheduledCleanup: selected?.scheduledCleanup || selected?.scheduledPromoCleanup,
        messageState:
          email &&
          !email.local_deleted &&
          selected?.messageState &&
          (selected.messageState !== 'archive' || !email.local_archived),
        readState: email && selected?.readState && (selected.readState === 'unread') !== unread,
        starred: email && selected?.starred && starred !== (selected.starred === 'star'),
      };
      const actionKinds = selected
        ? configuredMailboxActions(selected).flatMap(({ kind }) => (applies[kind] ? [kind] : []))
        : [];
      let status: PreviewStatus = 'ready';
      if (stopped) status = 'stopped';
      else if (immediateEligibleAt > now) status = 'timing';
      else if (conflict) status = 'priority';
      else if (
        trigger === 'rule.chained' &&
        !rules.some(
          (rule) =>
            rule.enabled &&
            rule.id !== draft.id &&
            rule.nextRuleId === draft.id &&
            !ruleIsStopped(rule, controls)
        )
      )
        status = 'unlinked';
      else if (threshold && threshold.count + 1 !== threshold.target) status = 'threshold';
      else if (onceNeedsSender(draft.oncePer) && !sender) status = 'sender';
      else if (onceKey && once.has(onceKey)) status = 'once';
      else if (onceKey && once.size >= MAX_EXECUTION_KEYS) status = 'capacity';
      else if (!actionKinds.length) status = 'unchanged';
      else if (timing && !Number.isFinite(timing.eligibleAt)) status = 'closed';
      else if (timing && timing.eligibleAt > now) status = 'deferred';
      if (status === 'ready') ready++;
      const showActions = status === 'ready' || status === 'deferred';
      const limits: PreviewLimit[] = [];
      if (timing && status === 'deferred') {
        if (candidateAt > now && draft.schedule) limits.push('schedule');
        if (candidateAt > now && trigger === 'verification.expiring') limits.push('verification');
        if (timing.delayUntil > candidateAt) limits.push('delay');
        if (timing.quotaUntil > now) limits.push('quota');
        if (timing.cooldownUntil > now) limits.push('cooldown');
        if (snooze && snooze > now) limits.push('snooze');
        const windowAt = draft.activeWindow
          ? nextInMailboxWindow(draft.activeWindow, timing.candidateAt)
          : timing.candidateAt;
        if (windowAt > timing.candidateAt) limits.push('window');
        if (timing.eligibleAt > windowAt) limits.push('quiet');
      }
      if (samples.length < 5) {
        const changes: Record<string, PreviewChange[]> = {
          messageState: [
            {
              labelKey: 'automation.actionMessageState',
              before: {
                key: email?.local_archived
                  ? 'inbox.listTabs.archivedShort'
                  : 'inbox.listTabs.inboxShort',
              },
              after: {
                key:
                  selected?.messageState === 'archive'
                    ? 'inbox.listTabs.archivedShort'
                    : 'inbox.listTabs.deletedShort',
              },
            },
          ],
          readState: [
            {
              labelKey: 'automation.actionReadState',
              before: { key: unread ? 'inbox.filterUnread' : 'automation.previewRead' },
              after: {
                key:
                  selected?.readState === 'unread'
                    ? 'inbox.filterUnread'
                    : 'automation.previewRead',
              },
            },
          ],
          starred: [
            {
              labelKey: 'automation.actionStarState',
              before: { key: starred ? 'automation.factStarred' : 'automation.previewUnstarred' },
              after: {
                key:
                  selected?.starred === 'star'
                    ? 'automation.factStarred'
                    : 'automation.previewUnstarred',
              },
            },
          ],
          inboxProfile:
            profile?.fields.flatMap((field) => {
              if (field === 'pinned')
                return [
                  {
                    labelKey: 'automation.addressRulePin',
                    before: !!profile.before.pinned,
                    after: !!profile.after.pinned,
                  },
                ];
              if (field === 'addressLabel')
                return previewAddressLabel(profile.before.addressLabel, profile.after.addressLabel);
              return [
                {
                  labelKey: 'automation.addressNicknameField',
                  before: profile.before.nickname,
                  after: profile.after.nickname,
                },
              ];
            }) ?? [],
        };
        samples.push({
          subject: email?.subject ?? '',
          address,
          status,
          checks:
            ruleMessage &&
            explainMailboxMatch(draft, ruleMessage, recipient, firstContact, metrics),
          eligibleAt:
            status === 'deferred'
              ? timing?.eligibleAt
              : status === 'timing'
                ? immediateEligibleAt
                : undefined,
          conflict,
          labelDiff: showActions && after !== before ? [before, after] : undefined,
          tagChange: showActions ? tagChange : undefined,
          workflow: showActions && workflow,
          threshold,
          limits,
          receipt: showActions ? receipt : receipt.filter((action) => action === 'quiet'),
          actionKinds: showActions ? actionKinds : undefined,
          actions: configured.map(({ kind }) => ({
            kind,
            checks:
              ruleMessage &&
              explainMailboxActionMatch(draft, kind, ruleMessage, recipient, firstContact, metrics),
            outcome:
              !showActions || !actionKinds.includes(kind)
                ? 'skipped'
                : kind === 'workflowId'
                  ? 'review'
                  : status === 'deferred' || (kind === 'digestMinutes' && digestAt)
                    ? 'deferred'
                    : 'ready',
            ...(showActions && kind === 'digestMinutes' && digestAt
              ? { eligibleAt: digestAt }
              : {}),
            ...(showActions && actionKinds.includes(kind) && changes[kind]?.length
              ? { changes: changes[kind] }
              : {}),
          })),
          archiveAt: showActions ? archiveAt : undefined,
        });
      }
    }
  }
  return {
    matches,
    ready,
    samples,
    unmatched,
    aggregate: trigger === 'activity.threshold' || trigger === 'address.deleted',
    missingSearch: trigger === 'savedSearch.matched' && !search,
  };
}
