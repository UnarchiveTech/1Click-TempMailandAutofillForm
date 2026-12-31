/**
 * Users' own API keys for providers with `auth.userKey`. Encrypted with the
 * master key and bound to the origin they were saved for, so editing a
 * provider's `apiUrl` cannot send a saved key somewhere else.
 */
import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { decryptSecret, encryptSecret } from '@/utils/security/crypto.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

export const PROVIDER_KEYS_KEY = 'providerKeys';

type StoredKey = { origin: string; key: string };

async function readKeys(): Promise<Record<string, StoredKey>> {
  const stored = await browser.storage.local.get(PROVIDER_KEYS_KEY);
  return (stored[PROVIDER_KEYS_KEY] ?? {}) as Record<string, StoredKey>;
}

/** The saved key, or '' when there is none, it is locked, or the origin differs. */
export async function getProviderKey(providerId: string, apiUrl: string): Promise<string> {
  const entry = (await readKeys())[providerId];
  if (!entry || entry.origin !== new URL(apiUrl).origin) return '';
  return decryptSecret(entry.key);
}

export async function hasProviderKey(providerId: string): Promise<boolean> {
  return Boolean((await readKeys())[providerId]);
}

/** An empty key removes the saved one. */
export async function setProviderKey(
  providerId: string,
  apiUrl: string,
  key: string
): Promise<void> {
  await withLock('vault_rekey_lock', async () => {
    const keys = await readKeys();
    if (key) keys[providerId] = { origin: new URL(apiUrl).origin, key: await encryptSecret(key) };
    else delete keys[providerId];
    await writeWithRetry({ [PROVIDER_KEYS_KEY]: keys });
  });
}
