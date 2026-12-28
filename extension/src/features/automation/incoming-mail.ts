import type { IncomingMailTrigger } from '@/features/intelligence/rule-validation.js';
import { mergeProviderMessage } from '@/utils/email/mail-cleanup.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import { verificationExpiresAt } from '@/utils/otp/verification-policy.js';
import type { Email } from '@/utils/types.js';
import type { MailContentChange } from './fields.js';
import type { IncomingMailEvent } from './mail-state-journal.js';

export const verificationLinks = (mail?: Email) =>
  (mail?.displayEvidence?.magicLinks?.length
    ? mail.displayEvidence.magicLinks
    : mail?.magicLinks) ?? [];

const verificationSnapshot = (mail?: Email) =>
  JSON.stringify([
    isRealOtp(mail?.otp) ? [mail?.otp, mail?.otpExpiresAt] : null,
    verificationLinks(mail).map(({ url, expiresAt }) => [url, expiresAt]),
  ]);

export function verificationWarningState(message: Email): string | undefined {
  return message.local_automation_verification ?? message.local_automation_otp;
}

export function verificationWarningExpiry(message: Email, maxAge: number, now: number) {
  const candidates = verificationLinks(message).map(({ expiresAt }) => expiresAt);
  if (isRealOtp(message.otp)) candidates.push(message.otpExpiresAt);
  return candidates.reduce<number>((earliest, detected) => {
    const expiry = verificationExpiresAt(message.received_at, detected, maxAge, now);
    return expiry > now && (!earliest || expiry < earliest) ? expiry : earliest;
  }, 0);
}

function changedContent(before: Email, after: Email): MailContentChange[] {
  const fields: MailContentChange[] = [];
  if (after.subject !== before.subject) fields.push('subject');
  if (after.from !== before.from || after.from_name !== before.from_name) fields.push('sender');
  if (
    after.body !== before.body ||
    after.body_html !== before.body_html ||
    after.body_plain !== before.body_plain
  )
    fields.push('body');
  if (attachmentSnapshot(after) !== attachmentSnapshot(before)) fields.push('attachments');
  return fields;
}

function attachmentSnapshot(message: Email): string {
  const details = message.attachments
    ?.map(({ filename, mimeType, partNumber }) => JSON.stringify([filename, mimeType, partNumber]))
    .sort();
  return JSON.stringify([Boolean(message.hasAttachment || details?.length), details ?? []]);
}

/** Only provider content changes produce a trigger. Poll bookkeeping, display
 * caches, and local labels never change these markers. */
export function observeIncomingMail(
  incoming: Email,
  subscribed: ReadonlySet<IncomingMailTrigger | 'mail.received'>,
  before?: Email
): { message: Email; events: IncomingMailEvent[] } {
  if (!subscribed.size || before?.local_deleted) return { message: before ?? incoming, events: [] };
  const hasBody = Boolean(incoming.body || incoming.body_html || incoming.body_plain);
  const next = before
    ? hasBody
      ? (mergeProviderMessage(incoming, before, true) ?? before)
      : {
          ...before,
          subject: incoming.subject || before.subject,
          from: incoming.from || before.from,
          from_name: incoming.from_name || before.from_name,
          attachments: incoming.attachments ?? before.attachments,
          hasAttachment: incoming.hasAttachment ?? before.hasAttachment,
        }
    : { ...incoming };
  const changedFields = before ? changedContent(before, next) : [];
  const contentChanged = changedFields.length > 0;
  const verificationChanged =
    subscribed.has('verification.expiring') &&
    verificationSnapshot(next) !== verificationSnapshot(before);
  if (before && !contentChanged && next.otp === before.otp && !verificationChanged)
    return { message: before, events: [] };
  const events: IncomingMailEvent[] = [];
  if (!before) {
    for (const trigger of ['mail.received', 'savedSearch.matched', 'counter.threshold'] as const) {
      if (!subscribed.has(trigger)) continue;
      next.local_automation_content ??= crypto.randomUUID();
      events.push({
        emailId: String(next.id),
        trigger,
        ...(trigger === 'mail.received' ? { contentRevision: next.local_automation_content } : {}),
        stateAt:
          trigger === 'mail.received' ? String(next.received_at) : next.local_automation_content,
      });
    }
  }
  if (contentChanged) {
    next.local_automation_content = crypto.randomUUID();
    if (subscribed.has('mail.updated'))
      events.push({
        emailId: String(next.id),
        trigger: 'mail.updated',
        stateAt: next.local_automation_content,
        changes: { fields: changedFields },
      });
  }
  if (next.otp !== before?.otp) {
    next.local_automation_otp = isRealOtp(next.otp) ? crypto.randomUUID() : undefined;
    if (next.local_automation_otp && subscribed.has('otp.detected'))
      events.push({
        emailId: String(next.id),
        trigger: 'otp.detected',
        stateAt: next.local_automation_otp,
      });
  }
  if (verificationChanged) {
    next.local_automation_verification = crypto.randomUUID();
    events.push({
      emailId: String(next.id),
      trigger: 'verification.expiring',
      stateAt: next.local_automation_verification,
      receivedAt: next.received_at,
      verificationExpiries: [
        ...(isRealOtp(next.otp) ? [next.otpExpiresAt] : []),
        ...verificationLinks(next).map(({ expiresAt }) => expiresAt),
      ],
    });
  }
  return { message: next, events };
}

export function retainedIncomingEvents(
  messages: Email[],
  events: IncomingMailEvent[]
): IncomingMailEvent[] {
  const byId = new Map(messages.map((mail) => [String(mail.id), mail]));
  return events.filter(({ emailId, trigger, stateAt }) => {
    const message = byId.get(emailId);
    return (
      message &&
      stateAt ===
        (trigger === 'mail.received'
          ? String(message.received_at)
          : trigger === 'mail.updated' ||
              trigger === 'savedSearch.matched' ||
              trigger === 'counter.threshold'
            ? message.local_automation_content
            : trigger === 'verification.expiring'
              ? verificationWarningState(message)
              : message.local_automation_otp)
    );
  });
}
