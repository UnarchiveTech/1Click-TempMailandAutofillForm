/**
 * One-time repair for names that `validateTextInput` used to HTML-encode before
 * storing them: identity names, saved search filter names and address tags
 * (`O&#39;Brien` was saved, shown and autofilled literally).
 */

import { browser } from 'wxt/browser';
import { withAddressLock, withLock } from '../mutex.js';
import { writeWithRetry } from './storage-write.js';

export const DECODED_NAMES_FLAG = 'htmlEntityNamesDecoded_v1';

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Undo the old encoder, including the repeat encoding left by edit-and-save. */
export function decodeStoredName(value: string): string {
  let current = value;
  for (let pass = 0; pass < 10; pass += 1) {
    const next = current.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);
    if (next === current) break;
    current = next;
  }
  return current;
}

type Json = unknown;

const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function mapList(value: Json, fn: (item: Record<string, Json>) => Record<string, Json>): Json {
  return Array.isArray(value) ? value.map((item) => (isRecord(item) ? fn(item) : item)) : value;
}

function decodeFields(item: Record<string, Json>, fields: string[]): Record<string, Json> {
  const copy = { ...item };
  for (const field of fields) {
    const value = copy[field];
    if (typeof value === 'string') copy[field] = decodeStoredName(value);
  }
  return copy;
}

/** Call `visit` on every string value (not object keys) and rebuild with its result. */
function mapStrings(value: Json, visit: (s: string) => string): Json {
  if (typeof value === 'string') return visit(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, visit));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, visit)]));
}

const decodeIdentities = (list: Json) =>
  mapList(list, (item) => decodeFields(item, ['name', 'firstNames', 'lastNames']));

/** Address records carry their own tag names; record the ones that were encoded. */
const decodeAddressTags = (list: Json, encoded: Set<string>) =>
  mapList(list, (address) =>
    Array.isArray(address.tags)
      ? {
          ...address,
          tags: mapList(address.tags, (tag) => {
            if (typeof tag.name === 'string' && decodeStoredName(tag.name) !== tag.name) {
              encoded.add(tag.name.toLowerCase());
            }
            return decodeFields(tag, ['name']);
          }),
        }
      : address
  );

/** Stores that refer to a tag by name. */
const TAG_REFERENCE_KEYS = [
  'emailLabelCatalog',
  'mailboxTagCatalog',
  'automationRules_v1',
  'addressTagRules',
  'mailboxRules',
  'siteRules',
];

export async function decodeStoredNames(): Promise<void> {
  const area = browser.storage.local;
  if ((await area.get(DECODED_NAMES_FLAG))[DECODED_NAMES_FLAG]) return;
  await withAddressLock(() =>
    withLock('identities_lock', () =>
      withLock('email_labels_lock', async () => {
        const stored = await area.get([
          'identities',
          'addresses',
          'archivedAddressOverflow',
          'savedSearchFilters',
          'realModeSnapshot_v1',
          'realModeUserDataSnapshot_v1',
          ...TAG_REFERENCE_KEYS,
        ]);
        const next: Record<string, Json> = {};
        const encodedTags = new Set<string>();

        next.identities = decodeIdentities(stored.identities);
        next.savedSearchFilters = mapList(stored.savedSearchFilters, (item) =>
          decodeFields(item, ['name'])
        );
        next.addresses = decodeAddressTags(stored.addresses, encodedTags);
        next.archivedAddressOverflow = decodeAddressTags(
          stored.archivedAddressOverflow,
          encodedTags
        );
        const demoAddresses = stored.realModeSnapshot_v1;
        if (isRecord(demoAddresses)) {
          next.realModeSnapshot_v1 = {
            ...demoAddresses,
            addresses: decodeAddressTags(demoAddresses.addresses, encodedTags),
          };
        }
        const demoUserData = stored.realModeUserDataSnapshot_v1;
        if (isRecord(demoUserData)) {
          next.realModeUserDataSnapshot_v1 = {
            ...demoUserData,
            identities: decodeIdentities(demoUserData.identities),
          };
        }
        // Catalog-only tags (registered but on no address yet).
        for (const key of ['emailLabelCatalog', 'mailboxTagCatalog']) {
          mapStrings(stored[key], (s) => {
            if (decodeStoredName(s) !== s) encodedTags.add(s.toLowerCase());
            return s;
          });
        }
        // Elsewhere, only a string that IS one of those tag names is rewritten.
        for (const key of TAG_REFERENCE_KEYS) {
          next[key] = mapStrings(stored[key], (s) =>
            encodedTags.has(s.toLowerCase()) ? decodeStoredName(s) : s
          );
        }

        const patch: Record<string, Json> = { [DECODED_NAMES_FLAG]: true };
        for (const [key, value] of Object.entries(next)) {
          if (value !== undefined && JSON.stringify(value) !== JSON.stringify(stored[key])) {
            patch[key] = value;
          }
        }
        await writeWithRetry(patch);
      })
    )
  );
}
