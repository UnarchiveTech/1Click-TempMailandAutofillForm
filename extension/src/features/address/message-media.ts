import { browser } from 'wxt/browser';
import { senderAddress } from '@/utils/email/sender-address.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const MESSAGE_MEDIA_KEY = 'messageMediaPreferences';
type MediaPreference = 'ask' | 'always';
type MediaPreferences = {
  prompted?: boolean;
  domains?: Record<string, MediaPreference>;
};

export function messageMediaDomain(from: string | undefined): string | null {
  const domain = senderAddress(from).split('@')[1];
  return domain && /^[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(domain) ? domain.toLowerCase() : null;
}

export function allowedMessageMedia(
  showImages: boolean,
  preference: MediaPreference | undefined,
  allowedOnce: boolean
): boolean {
  return showImages || preference === 'always' || allowedOnce;
}

export async function readMessageMedia() {
  const stored = await browser.storage.local.get(['showImages', MESSAGE_MEDIA_KEY]);
  const preferences = (stored[MESSAGE_MEDIA_KEY] ?? {}) as MediaPreferences;
  return {
    showImages: stored.showImages === true,
    prompted: preferences.prompted === true,
    domains: preferences.domains ?? {},
  };
}

export async function claimMediaPreferencePrompt(): Promise<boolean> {
  return withLock('message_media_lock', async () => {
    const stored = await browser.storage.local.get(['showImages', MESSAGE_MEDIA_KEY]);
    const preferences = (stored[MESSAGE_MEDIA_KEY] ?? {}) as MediaPreferences;
    if (stored.showImages === true || preferences.prompted) return false;
    await writeWithRetry({ [MESSAGE_MEDIA_KEY]: { ...preferences, prompted: true } });
    return true;
  });
}

export async function rememberMessageMediaDomain(
  domain: string,
  preference: MediaPreference
): Promise<void> {
  await withLock('message_media_lock', async () => {
    const stored = await browser.storage.local.get(MESSAGE_MEDIA_KEY);
    const current = (stored[MESSAGE_MEDIA_KEY] ?? {}) as MediaPreferences;
    if (current.domains?.[domain] === 'always') return;
    await writeWithRetry({
      [MESSAGE_MEDIA_KEY]: {
        ...current,
        domains: { ...current.domains, [domain]: preference },
      },
    });
  });
}
