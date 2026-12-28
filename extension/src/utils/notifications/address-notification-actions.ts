import type { ProviderConfig } from '@/utils/email/provider-client.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import type { Address } from '@/utils/types.js';

export function canRenewFromNotification(
  record: Address,
  config: ProviderConfig,
  now = Date.now()
): boolean {
  if (
    record.accountStatus === 'deleted' ||
    record.autoExtend ||
    !config.expiry?.renewalMethod ||
    !(config.expiry.renewable || config.capabilities?.supportsRenew)
  )
    return false;
  if (
    config.expiry.renewal?.mode === 'providerManaged' ||
    config.expiry.renewal?.mode === 'automatic'
  )
    return false;
  if (record.expiresAt && record.expiresAt <= now) {
    if (config.expiry.renewal?.afterExpiry === 'unsupported') return false;
    const window = config.expiry.renewal?.recoveryWindowMs;
    if (window && now - record.expiresAt > window) return false;
  }
  return true;
}

/** The layout is encoded in the ID, so clicks survive service-worker restarts. */
export function addressNotificationActions(
  record: Address,
  config: ProviderConfig,
  renewed: boolean,
  supportsButtons: boolean
) {
  const renew = !renewed && canRenewFromNotification(record, config);
  return {
    id: `address-expiry:${renew && supportsButtons ? 'renew' : 'open'}:${encodeURIComponent(record.id)}`,
    buttons: supportsButtons
      ? [
          ...(renew
            ? [
                {
                  title:
                    config.expiry?.renewalLabel === 'autoExtend'
                      ? tSync('mailActions.extendNow')
                      : tSync('mailActions.renewNow'),
                },
              ]
            : []),
          { title: tSync('mailActions.openInbox') },
        ]
      : undefined,
  };
}

export function parseAddressNotification(
  id: string
): { addressId: string; renewal: boolean } | null {
  if (!id.startsWith('address-expiry:')) return null;
  const rest = id.slice('address-expiry:'.length);
  const match = /^(renew|open):(.*)$/.exec(rest);
  try {
    const addressId = match ? decodeURIComponent(match[2]) : rest;
    return addressId ? { addressId, renewal: match?.[1] === 'renew' } : null;
  } catch {
    return null;
  }
}
