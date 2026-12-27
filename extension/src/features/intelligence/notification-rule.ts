import type { Email } from '@/utils/types.js';

export interface MailboxNotificationOptions {
  notificationMode?: 'inherit' | 'notify' | 'silence';
  notificationSound?: 'inherit' | 'silent';
  notificationGrouping?: 'inherit' | 'separate';
  /** Persisted before the three explicit notification controls existed. */
  silenceNotifications?: boolean;
}

export interface RuleNotificationPreference {
  mode: 'inherit' | 'notify' | 'silence';
  silent: boolean;
  separate: boolean;
}

export function notificationPreference(
  rule: MailboxNotificationOptions
): RuleNotificationPreference {
  return {
    mode:
      rule.notificationMode === 'notify' ||
      rule.notificationMode === 'silence' ||
      rule.notificationMode === 'inherit'
        ? rule.notificationMode
        : rule.silenceNotifications
          ? 'silence'
          : 'inherit',
    silent: rule.notificationSound === 'silent',
    separate: rule.notificationGrouping === 'separate',
  };
}

export function hasNotificationRuleAction(rule: MailboxNotificationOptions): boolean {
  const preference = notificationPreference(rule);
  return preference.mode !== 'inherit' || preference.silent || preference.separate;
}

/** At most one digest: silent overrides and explicit separate messages remain individual.
 * This preserves the existing digest notification ID and its click routing. */
export function notificationBatches(
  emails: Email[],
  preferences: ReadonlyMap<string, RuleNotificationPreference>,
  digest: boolean,
  globalSound: boolean
): Array<{ emails: Email[]; digest: boolean; sound: boolean }> {
  const grouped: Email[] = [];
  const batches: Array<{ emails: Email[]; digest: boolean; sound: boolean }> = [];
  for (const email of emails) {
    const preference = preferences.get(email.id);
    if (preference?.mode === 'silence') continue;
    if (digest && !preference?.separate && !preference?.silent) grouped.push(email);
    else
      batches.push({ emails: [email], digest: false, sound: globalSound && !preference?.silent });
  }
  if (grouped.length)
    batches.unshift({ emails: grouped, digest: grouped.length > 1, sound: globalSound });
  return batches;
}
