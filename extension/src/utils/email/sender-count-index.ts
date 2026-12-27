import { browser } from 'wxt/browser';
import {
  createMailboxSummaryCache,
  type MailboxSource,
} from '@/utils/email/mailbox-summary-cache.js';
import { senderAddress } from '@/utils/email/sender-address.js';

export interface SenderCounts {
  /** Messages from the sender in the given mailbox, stored and archived. */
  here: number;
  /** Messages from the sender in every other mailbox. */
  other: number;
}

let shared: ReturnType<typeof createSenderCountIndex> | undefined;

/**
 * The page-wide index, so summaries outlive the message view. Its change
 * listener is added before the first read and lasts as long as the page.
 */
export function senderCounts(sender: string, mailbox: string): Promise<SenderCounts> {
  if (!shared) {
    const index = createSenderCountIndex();
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') index.markChanged(Object.keys(changes));
    });
    shared = index;
  }
  return shared.counts(sender, mailbox);
}

/** How much mail a sender has sent, re-reading only the inboxes that changed. */
export function createSenderCountIndex(source?: MailboxSource) {
  const cache = createMailboxSummaryCache((_address, stored, archived) => {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const bag of [stored, archived]) {
      for (const message of bag) {
        if (message.local_deleted) continue;
        const sender = senderAddress(message.from);
        const id = `${sender}\n${message.id}`;
        if (!sender || seen.has(id)) continue;
        seen.add(id);
        counts.set(sender, (counts.get(sender) || 0) + 1);
      }
    }
    return counts;
  }, source);
  return {
    markChanged: cache.markChanged,
    /** `sender` as `senderAddress` returns it. */
    async counts(sender: string, mailbox: string): Promise<SenderCounts> {
      const result = { here: 0, other: 0 };
      const current = mailbox.toLowerCase();
      for (const [address, counts] of await cache.refresh()) {
        result[address === current ? 'here' : 'other'] += counts.get(sender) || 0;
      }
      return result;
    },
  };
}
