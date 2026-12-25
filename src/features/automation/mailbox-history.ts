import { normalizeSubject } from '@/utils/email/email-threads.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { toMs } from '@/utils/time/time.js';
import type { Email } from '@/utils/types.js';

type Delivery = { time: number; message: Email; inbox: string };
export type SenderDeliveryFilter = (message: Email, inbox: string) => boolean;

export function indexMailboxHistory(...bags: Readonly<Record<string, Email[]>>[]) {
  const bySender = new Map<string, Delivery[]>();
  const firstBySubject = new Map<string, number>();
  const seen = new Set<string>();
  for (const bag of bags) {
    for (const [address, messages] of Object.entries(bag)) {
      for (const message of messages) {
        const sender = senderAddress(message.from);
        const time = toMs(message.received_at);
        if (!sender || !message.id || message.local_deleted || !Number.isFinite(time) || time <= 0)
          continue;
        const delivery = JSON.stringify([address.toLowerCase(), String(message.id), time]);
        if (seen.has(delivery)) continue;
        seen.add(delivery);
        const rows = bySender.get(sender);
        const row = { time, message, inbox: address };
        if (rows) rows.push(row);
        else bySender.set(sender, [row]);
        const subject = normalizeSubject(message.subject ?? '');
        if (subject) {
          const key = JSON.stringify([sender, subject]);
          firstBySubject.set(key, Math.min(time, firstBySubject.get(key) ?? Infinity));
        }
      }
    }
  }
  for (const rows of bySender.values()) rows.sort((a, b) => a.time - b.time);
  return (message: Email) => {
    const sender = senderAddress(message.from);
    const time = toMs(message.received_at);
    if (!sender || !Number.isFinite(time) || time <= 0) return undefined;
    const rows = bySender.get(sender) ?? [];
    const subject = normalizeSubject(message.subject ?? '');
    return {
      ruleSenderCount: (minutes: number, matches?: SenderDeliveryFilter) => {
        const start = upperBound(rows, time - minutes * 60_000);
        const end = upperBound(rows, time);
        if (!matches) return end - start;
        let count = 0;
        for (let index = start; index < end; index++) {
          const { message, inbox } = rows[index];
          if (matches(message, inbox)) count++;
        }
        return count;
      },
      ruleDuplicate: subject
        ? (firstBySubject.get(JSON.stringify([sender, subject])) ?? Infinity) < time
        : undefined,
    };
  };
}

function upperBound(times: readonly Delivery[], time: number): number {
  let start = 0;
  let end = times.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (times[mid].time <= time) start = mid + 1;
    else end = mid;
  }
  return start;
}
