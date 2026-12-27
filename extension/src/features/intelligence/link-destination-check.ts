import { browser } from 'wxt/browser';
import { unfamiliarLinkHost } from '@/utils/email/link-destination.js';
import { logWarn } from '@/utils/logger.js';
import { getRetainedEmailsForAddress } from '@/utils/storage/storage-keys.js';
import type { Address, CredentialsHistoryItem, Email } from '@/utils/types.js';

/**
 * Looks up the sender and the sites signed up with this inbox. Returns the host
 * to warn about, or null. A failed lookup never stops the user opening a link.
 */
export async function checkLinkDestination(
  url: string,
  addressId: string | undefined,
  message?: Email | null
): Promise<string | null> {
  try {
    const stored = await browser.storage.local.get(['addresses', 'loginInfo']);
    const address = (stored.addresses as Address[] | undefined)?.find((a) => a.id === addressId);
    const source =
      message ??
      (addressId
        ? (await getRetainedEmailsForAddress(addressId)).find((m) =>
            m.magicLinks?.some((link) => link.url === url)
          )
        : undefined);
    if (!source) return null;
    const inbox = (address?.address || source.original_inbox || '').toLowerCase();
    const sites = ((stored.loginInfo as CredentialsHistoryItem[] | undefined) ?? [])
      .filter((login) => login.email?.toLowerCase() === inbox)
      .map((login) => login.domain);
    return unfamiliarLinkHost(url, source.from || '', sites);
  } catch (error) {
    logWarn('Could not check link destination', error);
    return null;
  }
}
