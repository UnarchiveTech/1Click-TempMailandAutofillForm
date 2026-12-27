import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { toMs } from '@/utils/time/time.js';
import type { Email } from '@/utils/types.js';

/** Earliest retained delivery from each sender across active and archived inboxes. */
export function firstContactKeys(...bags: Readonly<Record<string, Email[]>>[]): Set<string> {
  const first = new Map<string, { time: number; key: string; delivery: string }>();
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
        const previous = first.get(sender);
        if (
          !previous ||
          time < previous.time ||
          (time === previous.time && delivery < previous.delivery)
        )
          first.set(sender, { time, key, delivery });
      }
    }
  }
  return new Set(Array.from(first.values(), ({ key }) => key));
}
