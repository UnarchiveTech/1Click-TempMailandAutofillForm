import { browser } from 'wxt/browser';
import type { MailboxSchedule } from '@/features/intelligence/rule-validation.js';
import { addressTagsList } from '@/utils/address/address-tags.js';
import { parseNumberRecord } from '@/utils/storage/rmw.js';
import {
  getArchivedEmailsForAddress,
  getStoredEmailsForAddress,
} from '@/utils/storage/storage-keys.js';
import { toMs } from '@/utils/time/time.js';
import type { Address } from '@/utils/types.js';

export function isInactivityTarget(
  address: Address,
  condition: NonNullable<MailboxSchedule['inactivity']>
): boolean {
  if (address.accountStatus !== undefined && address.accountStatus !== 'active') return false;
  const tag = condition.tag?.trim().toLowerCase();
  return !tag || addressTagsList(address).some(({ name }) => name.toLowerCase() === tag);
}

export async function inboxMeetsInactivity(
  address: Address,
  condition: NonNullable<MailboxSchedule['inactivity']>,
  now = Date.now()
): Promise<boolean> {
  if (!isInactivityTarget(address, condition)) return false;
  if (!Number.isFinite(address.createdAt) || address.createdAt <= 0 || address.createdAt > now)
    return false;
  const [active, archived, { lastMessageTimestamps }] = await Promise.all([
    getStoredEmailsForAddress(address.id),
    getArchivedEmailsForAddress(address.id),
    browser.storage.local.get('lastMessageTimestamps'),
  ]);
  const known = parseNumberRecord(lastMessageTimestamps)[address.id];
  let activity = Math.max(address.createdAt, toMs(known));
  for (const message of [...active, ...archived]) {
    const received = toMs(message.received_at);
    if (Number.isFinite(received)) activity = Math.max(activity, received);
  }
  return now - activity >= condition.days * 86_400_000;
}
