import {
  type FirstContactSummary,
  mergeFirstContacts,
  summarizeFirstContacts,
} from '@/utils/email/first-contact.js';
import {
  archivedEmailsByAddressKey,
  getArchivedEmailsForAddress,
  getEmailStorageAddressIndex,
  getStoredEmailsForAddress,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';

export interface FirstContactSource {
  readIndex: () => Promise<Record<string, string>>;
  readStored: (addressId: string) => Promise<Email[]>;
  readArchived: (addressId: string) => Promise<Email[]>;
}

const storageSource: FirstContactSource = {
  readIndex: getEmailStorageAddressIndex,
  readStored: (id) => getStoredEmailsForAddress(id),
  readArchived: (id) => getArchivedEmailsForAddress(id),
};

/** Inboxes read side by side on a full load. */
const BATCH = 8;

interface Mailbox {
  /** The casing the logical mail maps use: the first index entry's. */
  address: string;
  ids: string[];
}

interface Cached {
  signature: string;
  stored: FirstContactSummary;
  archived: FirstContactSummary;
}

/** Two index entries for one address are one mailbox, merged by message id. */
function mergeById(bags: Email[][]): Email[] {
  const [first = [], ...rest] = bags;
  if (!rest.length) return first;
  const merged = [...first];
  const seen = new Set(merged.map((mail) => mail.id));
  for (const mail of rest.flat()) {
    if (seen.has(mail.id)) continue;
    seen.add(mail.id);
    merged.push(mail);
  }
  return merged;
}

/**
 * `firstContactKeys` over all stored and archived mail, re-reading only the
 * inboxes whose storage changed since the last refresh.
 */
export function createFirstContactIndex(source: FirstContactSource = storageSource) {
  const cache = new Map<string, Cached>();
  const changed = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();

  async function load({ address, ids }: Mailbox): Promise<Cached> {
    const [stored, archived] = await Promise.all([
      Promise.all(ids.map(source.readStored)),
      Promise.all(ids.map(source.readArchived)),
    ]);
    return {
      signature: JSON.stringify([address, ids]),
      stored: summarizeFirstContacts({ [address]: mergeById(stored) }),
      archived: summarizeFirstContacts({ [address]: mergeById(archived) }),
    };
  }

  async function run(): Promise<Set<string>> {
    const mailboxes = new Map<string, Mailbox>();
    for (const [id, address] of Object.entries(await source.readIndex())) {
      const lower = address.toLowerCase();
      const mailbox = mailboxes.get(lower);
      if (mailbox) mailbox.ids.push(id);
      else mailboxes.set(lower, { address, ids: [id] });
    }
    for (const lower of cache.keys()) if (!mailboxes.has(lower)) cache.delete(lower);

    // Taken before reading: a change that lands mid-read stays queued for the next run.
    const taken = new Set(changed);
    changed.clear();
    const stale = [...mailboxes].filter(
      ([lower, { address, ids }]) =>
        cache.get(lower)?.signature !== JSON.stringify([address, ids]) ||
        ids.some(
          (id) =>
            taken.has(storedEmailsByAddressKey(id)) || taken.has(archivedEmailsByAddressKey(id))
        )
    );
    try {
      for (let start = 0; start < stale.length; start += BATCH) {
        await Promise.all(
          stale.slice(start, start + BATCH).map(async ([lower, mailbox]) => {
            cache.set(lower, await load(mailbox));
          })
        );
      }
    } catch (error) {
      for (const key of taken) changed.add(key);
      // An inbox that failed must not keep answering from its old summary.
      for (const [lower] of stale) cache.delete(lower);
      throw error;
    }

    const ordered = [...mailboxes.keys()].flatMap((lower) => cache.get(lower) ?? []);
    return mergeFirstContacts([
      ...ordered.map((entry) => entry.stored),
      ...ordered.map((entry) => entry.archived),
    ]);
  }

  return {
    /** Storage keys from a change event. */
    markChanged(keys: Iterable<string>): void {
      for (const key of keys) changed.add(key);
    },
    /** Runs one at a time, so an older read cannot overwrite a newer one. */
    refresh(): Promise<Set<string>> {
      const next = queue.then(run, run);
      queue = next.catch(() => {});
      return next;
    },
  };
}
