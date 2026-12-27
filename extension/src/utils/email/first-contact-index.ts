import { mergeFirstContacts, summarizeFirstContacts } from '@/utils/email/first-contact.js';
import {
  createMailboxSummaryCache,
  type MailboxSource,
} from '@/utils/email/mailbox-summary-cache.js';

/**
 * `firstContactKeys` over all stored and archived mail, re-reading only the
 * inboxes whose storage changed since the last refresh.
 */
export function createFirstContactIndex(source?: MailboxSource) {
  const cache = createMailboxSummaryCache(
    (address, stored, archived) => ({
      stored: summarizeFirstContacts({ [address]: stored }),
      archived: summarizeFirstContacts({ [address]: archived }),
    }),
    source
  );
  return {
    markChanged: cache.markChanged,
    async refresh(): Promise<Set<string>> {
      const entries = [...(await cache.refresh()).values()];
      return mergeFirstContacts([
        ...entries.map((entry) => entry.stored),
        ...entries.map((entry) => entry.archived),
      ]);
    },
  };
}
