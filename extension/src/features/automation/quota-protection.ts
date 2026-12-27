import { browser } from 'wxt/browser';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { withLock } from '@/utils/mutex.js';
import { getRawAddresses, parseNotificationSettings } from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Address } from '@/utils/types.js';
import { automationDigest, isAutomationQuietNow } from './execution-policy.js';
import { inboxMetrics } from './fields.js';

const SETTINGS = 'automationQuotaThreshold';
const ALERTS = 'automationQuotaAlerts';
const DAY = 86_400_000;
const ALERT_LOCK = 'automation_quota_alert_lock';

export async function loadQuotaThreshold(): Promise<number | undefined> {
  const threshold = (await browser.storage.local.get(SETTINGS))[SETTINGS];
  return typeof threshold === 'number' &&
    Number.isInteger(threshold) &&
    threshold > 0 &&
    threshold <= 1_000_000
    ? threshold
    : undefined;
}

export async function saveQuotaThreshold(threshold?: number) {
  if (
    threshold !== undefined &&
    (!Number.isInteger(threshold) || threshold < 1 || threshold > 1_000_000)
  )
    return false;
  await withLock(ALERT_LOCK, async () => {
    if (threshold !== (await loadQuotaThreshold()))
      await writeWithRetry({ [SETTINGS]: threshold ?? null, [ALERTS]: null });
  });
  return true;
}

function providerScope(address: Address) {
  return JSON.stringify([address.provider, address.instanceUrl || '']);
}

async function readQuotaState(addressId: string, now: number) {
  const threshold = await loadQuotaThreshold();
  if (threshold === undefined || !(await isFeatureEnabled('automation'))) return undefined;
  const addresses = (await getRawAddresses()).filter(
    ({ accountStatus }) => accountStatus !== 'deleted'
  );
  const target = addresses.find(({ id }) => id === addressId);
  if (!target) return undefined;
  const scope = providerScope(target);
  let selected: Address | undefined;
  let remaining: number | undefined;
  for (const address of addresses) {
    if (providerScope(address) !== scope) continue;
    const quota = inboxMetrics(address, undefined, () => false, now).providerQuotaRemaining;
    if (quota === undefined) continue;
    if (
      !selected ||
      (address.providerQuota?.observedAt ?? 0) > (selected.providerQuota?.observedAt ?? 0)
    ) {
      selected = address;
      remaining = quota;
    }
  }
  return remaining === undefined
    ? undefined
    : { threshold, remaining, scope, address: target.address };
}

export async function providerQuotaSilencesMail(addressId: string, now = Date.now()) {
  const state = await readQuotaState(addressId, now);
  return state !== undefined && state.remaining < state.threshold;
}

/** Alert once for the low-quota period per instance and UTC day. A fresh recovery
 * observation re-arms the alert. Unknown quota cannot clear or trigger the alert. */
export async function notifyLowProviderQuota(addressId: string) {
  if ((await loadQuotaThreshold()) === undefined) return;
  await withLock(ALERT_LOCK, async () => {
    const now = Date.now();
    const state = await readQuotaState(addressId, now);
    if (!state) return;
    const day = Math.floor(now / DAY);
    const { [ALERTS]: raw, notificationSettings } = await browser.storage.local.get([
      ALERTS,
      'notificationSettings',
    ]);
    const stored = raw as { day?: unknown; scopes?: unknown } | undefined;
    const sent = new Set<string>(
      stored?.day === day && Array.isArray(stored.scopes)
        ? stored.scopes.filter((scope): scope is string => typeof scope === 'string').slice(0, 256)
        : []
    );
    if (state.remaining >= state.threshold) {
      if (sent.delete(state.scope)) await writeWithRetry({ [ALERTS]: { day, scopes: [...sent] } });
      return;
    }
    const settings = parseNotificationSettings(notificationSettings);
    if (
      sent.has(state.scope) ||
      sent.size >= 256 ||
      !settings.enabled ||
      !browser.notifications?.create ||
      (await isAutomationQuietNow(now))
    )
      return;
    sent.add(state.scope);
    await writeWithRetry({ [ALERTS]: { day, scopes: [...sent] } });
    try {
      await browser.notifications.create(`quota:${await automationDigest(state.scope)}`, {
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: tSync('automation.quotaProtection'),
        message: tSync('automation.quotaAlert', {
          address: state.address,
          remaining: state.remaining,
        }),
        silent: !settings.soundEnabled,
      });
    } catch (error) {
      sent.delete(state.scope);
      await writeWithRetry({ [ALERTS]: { day, scopes: [...sent] } });
      throw error;
    }
  });
}
