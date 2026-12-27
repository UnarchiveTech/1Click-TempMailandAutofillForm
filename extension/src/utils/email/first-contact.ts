import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { toMs } from '@/utils/time/time.js';
import type { Email } from '@/utils/types.js';

/** Each sender's earliest delivery. Holds no message bodies. */
export type FirstContactSummary = Map<string, { time: number; key: string; delivery: string }>;

function keepEarliest(
  into: FirstContactSummary,
  sender: string,
  next: { time: number; key: string; delivery: string }
): void {
  const previous = into.get(sender);
  if (
    !previous ||
    next.time < previous.time ||
    (next.time === previous.time && next.delivery < previous.delivery)
  )
    into.set(sender, next);
}

export function summarizeFirstContacts(
  ...bags: Readonly<Record<string, Email[]>>[]
): FirstContactSummary {
  const first: FirstContactSummary = new Map();
  for (const bag of bags) {
    for (const [inbox, messages] of Object.entries(bag)) {
      for (const message of messages) {
        const sender = senderAddress(message.from);
        const time = toMs(message.received_at);
        if (!sender || !message.id || !Number.isFinite(time) || time <= 0) continue;
        const key = emailLabelKeyForEmail(message, inbox);
        const delivery = JSON.stringify([
          (message.original_inbox || inbox).toLowerCase(),
          message.id,
        ]);
        keepEarliest(first, sender, { time, key, delivery });
      }
    }
  }
  return first;
}

export function mergeFirstContacts(summaries: Iterable<FirstContactSummary>): Set<string> {
  const first: FirstContactSummary = new Map();
  for (const summary of summaries) {
    for (const [sender, entry] of summary) keepEarliest(first, sender, entry);
  }
  return new Set(Array.from(first.values(), ({ key }) => key));
}

/** Earliest retained delivery from each sender across active and archived inboxes. */
export function firstContactKeys(...bags: Readonly<Record<string, Email[]>>[]): Set<string> {
  return mergeFirstContacts([summarizeFirstContacts(...bags)]);
}
