import { withLock } from '@/utils/mutex.js';
import { readStoredObject } from '@/utils/storage/rmw.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const MAILBOX_AUTOMATION_PREFERENCES_KEY = 'automationRules';
const LOCK = 'automation_rule_storage_lock';

interface MailboxAutomationToggles {
  autoArchiveOnCopyOtp: boolean;
  autoArchiveOnRead: boolean;
  autoDeletePromo24h: boolean;
}

interface MailboxAutomationPreferences extends MailboxAutomationToggles {
  otpArchiveConsent?: 'offered' | 'configured';
}

export function parseMailboxAutomationPreferences(raw: unknown): MailboxAutomationPreferences {
  const stored =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<MailboxAutomationPreferences>)
      : {};
  const consent = stored.otpArchiveConsent;
  return {
    ...stored,
    // The old default could be saved even if the user only changed another toggle.
    autoArchiveOnCopyOtp: consent === 'configured' && stored.autoArchiveOnCopyOtp === true,
    autoArchiveOnRead: stored.autoArchiveOnRead === true,
    autoDeletePromo24h: stored.autoDeletePromo24h === true,
    otpArchiveConsent: consent === 'offered' || consent === 'configured' ? consent : undefined,
  };
}

export const loadMailboxAutomationPreferences = () =>
  readStoredObject(MAILBOX_AUTOMATION_PREFERENCES_KEY, parseMailboxAutomationPreferences);

async function writePreferences(preferences: MailboxAutomationPreferences) {
  await writeWithRetry({ [MAILBOX_AUTOMATION_PREFERENCES_KEY]: preferences });
  return preferences;
}

export function saveMailboxAutomationPreference(
  key: keyof MailboxAutomationToggles,
  enabled: boolean
) {
  return withLock(LOCK, async () => {
    const current = await loadMailboxAutomationPreferences();
    return writePreferences({
      ...current,
      [key]: enabled,
      ...(key === 'autoArchiveOnCopyOtp' ? { otpArchiveConsent: 'configured' } : {}),
    });
  });
}

export function decideAfterOtpCopy(): Promise<'archive' | 'offer' | 'keep'> {
  return withLock(LOCK, async () => {
    const current = await loadMailboxAutomationPreferences();
    if (current.autoArchiveOnCopyOtp) return 'archive';
    if (current.otpArchiveConsent) return 'keep';
    await writePreferences({ ...current, otpArchiveConsent: 'offered' });
    return 'offer';
  });
}

export function answerOtpArchiveOffer(enable: boolean): Promise<void> {
  return withLock(LOCK, async () => {
    const current = await loadMailboxAutomationPreferences();
    if (current.otpArchiveConsent !== 'offered') return;
    await writePreferences({
      ...current,
      autoArchiveOnCopyOtp: enable,
      otpArchiveConsent: 'configured',
    });
  });
}
